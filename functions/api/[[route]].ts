import {
  INITIAL_EXPENSES,
  INITIAL_PRODUCTS,
  INITIAL_SALES,
  INITIAL_SETTINGS,
} from '../../src/data/seedData';
import type {
  CreditPaymentRecord,
  Expense,
  LicenseRecord,
  Product,
  Sale,
  ShopLicenseState,
  ShopSettings,
  UserAccount,
  UserRole,
} from '../../src/types/pos';

interface KVStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

interface CfEnv {
  POS_KV?: KVStore;
  SESSION_SECRET?: string;
  ADMIN_PASSCODE?: string;
  VENDOR_MASTER_KEY?: string;
}

interface StoredUser extends UserAccount {
  passwordHash: string;
}

interface StoredShopLicense {
  licenseKey: string;
  planLabel: string;
  customerName: string;
  activatedAt: string;
  expiresAt: string;
  maxUsers: number;
  status: 'trial' | 'active' | 'revoked';
}

interface PosStore {
  users: StoredUser[];
  products: Product[];
  sales: Sale[];
  expenses: Expense[];
  settings: ShopSettings;
  licenses: LicenseRecord[];
  shopLicense: StoredShopLicense;
  trial15Claimed?: boolean;
  vendorMasterHash?: string;
}

interface SessionPayload {
  sub: string;
  username: string;
  role: UserRole;
  scope?: 'user' | 'vendor';
  exp: number;
}

const MAX_USERS = 10;
const STORE_KEY = 'thazin_pos_store_v1';
const TOKEN_TTL_MS = 1000 * 60 * 60 * 12;

let fallbackStore: PosStore | null = null;
let fallbackSecret: string | null = null;

function addCalendarMonths(baseDate: Date, months: number): Date {
  const result = new Date(baseDate.getTime());
  const targetMonth = result.getMonth() + months;
  const day = result.getDate();
  result.setDate(1);
  result.setMonth(targetMonth);
  const maxDayInMonth = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(day, maxDayInMonth));
  return result;
}

function createDefaultTrialLicense(): StoredShopLicense {
  const now = new Date();
  const expires = new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000);
  return {
    licenseKey: 'TRIAL15DAY',
    planLabel: '၁၅ ရက် အစမ်းသုံး (TRIAL15DAY)',
    customerName: 'Trial Shop',
    activatedAt: now.toISOString(),
    expiresAt: expires.toISOString(),
    maxUsers: MAX_USERS,
    status: 'trial',
  };
}

function generateLicenseKey(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  let chars = '';
  for (let i = 0; i < 12; i++) {
    chars += alphabet[bytes[i] % alphabet.length];
  }
  return `TZPOS-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

function getSigningSecret(env: CfEnv): string {
  if (env.SESSION_SECRET && env.SESSION_SECRET.trim()) {
    return env.SESSION_SECRET.trim();
  }
  if (!fallbackSecret) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    fallbackSecret = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return fallbackSecret;
}

function defaultStore(): PosStore {
  return {
    users: [],
    products: INITIAL_PRODUCTS,
    sales: INITIAL_SALES,
    expenses: INITIAL_EXPENSES,
    settings: INITIAL_SETTINGS,
    licenses: [],
    shopLicense: createDefaultTrialLicense(),
    trial15Claimed: true,
  };
}

async function readStore(env: CfEnv): Promise<PosStore> {
  if (env.POS_KV) {
    const raw = await env.POS_KV.get(STORE_KEY);
    if (!raw) {
      const init = defaultStore();
      await env.POS_KV.put(STORE_KEY, JSON.stringify(init));
      return init;
    }
    const parsed = JSON.parse(raw) as Partial<PosStore>;
    if (!Array.isArray(parsed.licenses)) parsed.licenses = [];
    if (!parsed.shopLicense) parsed.shopLicense = createDefaultTrialLicense();
    return parsed as PosStore;
  }
  if (!fallbackStore) {
    fallbackStore = defaultStore();
  }
  return fallbackStore;
}

async function writeStore(env: CfEnv, store: PosStore): Promise<void> {
  if (env.POS_KV) {
    await env.POS_KV.put(STORE_KEY, JSON.stringify(store));
    return;
  }
  fallbackStore = store;
}

function computeShopLicenseState(store: PosStore): ShopLicenseState {
  const sl = store.shopLicense;
  const linkedRecord = store.licenses.find((l) => l.licenseKey === sl.licenseKey);

  if (sl.status === 'revoked' || linkedRecord?.status === 'revoked') {
    return { ...sl, status: 'revoked', daysRemaining: 0, trial15Claimed: Boolean(store.trial15Claimed) };
  }

  const effectiveExpiresAt = linkedRecord?.expiresAt || sl.expiresAt;
  const diffMs = new Date(effectiveExpiresAt).getTime() - Date.now();
  if (diffMs <= 0) {
    return {
      ...sl,
      expiresAt: effectiveExpiresAt,
      status: 'expired',
      daysRemaining: 0,
      trial15Claimed: Boolean(store.trial15Claimed),
    };
  }

  const daysRemaining = Math.max(1, Math.ceil(diffMs / (24 * 60 * 60 * 1000)));
  return {
    ...sl,
    expiresAt: effectiveExpiresAt,
    status: sl.status === 'trial' ? 'trial' : 'active',
    daysRemaining,
    trial15Claimed: Boolean(store.trial15Claimed),
  };
}

function computeEffectiveLicenseRecord(lic: LicenseRecord): LicenseRecord {
  if (lic.status === 'revoked' || lic.status === 'unused') return lic;
  if (lic.expiresAt && new Date(lic.expiresAt).getTime() <= Date.now()) {
    return { ...lic, status: 'expired' };
  }
  return lic;
}

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(new ArrayBuffer(16));
  crypto.getRandomValues(salt);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return `pbkdf2:${toHex(salt)}:${toHex(derived)}`;
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2') return false;
  const salt = fromHex(parts[1]);
  const expected = fromHex(parts[2]);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
      keyMaterial,
      256
    )
  );
  return timingSafeEqualBytes(expected, derived);
}

function toBase64Url(input: Uint8Array): string {
  let str = '';
  for (const b of input) str += String.fromCharCode(b);
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(input: string): Uint8Array<ArrayBuffer> {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function signToken(
  user: UserAccount,
  env: CfEnv,
  scope: 'user' | 'vendor' = 'user'
): Promise<string> {
  const payload: SessionPayload = {
    sub: user.id,
    username: user.username,
    role: user.role,
    scope,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(getSigningSecret(env)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encoded))
  );
  return `${encoded}.${toBase64Url(sig)}`;
}

async function verifyToken(token: string, env: CfEnv): Promise<SessionPayload | null> {
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const encoded = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!encoded || !sig) return null;

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(getSigningSecret(env)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const expectedSig = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encoded))
  );
  if (!timingSafeEqualBytes(fromBase64Url(sig), expectedSig)) return null;

  try {
    const payload = JSON.parse(
      new TextDecoder().decode(fromBase64Url(encoded))
    ) as SessionPayload;
    if (!payload.sub || !payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function sanitizeUser(u: StoredUser): UserAccount {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    role: u.role,
    active: u.active,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
  };
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function isValidUsername(username: string): boolean {
  return /^[a-zA-Z0-9_.-]{3,32}$/.test(username);
}

function isValidRole(role: unknown): role is UserRole {
  return role === 'admin' || role === 'manager' || role === 'cashier';
}

export async function onRequest(context: {
  request: Request;
  env: CfEnv;
}): Promise<Response> {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api/, '');
  const method = request.method.toUpperCase();

  // Public Auth Status
  if (method === 'GET' && path === '/auth/status') {
    const store = await readStore(env);
    const hasEnvAdmin = Boolean(env.ADMIN_PASSCODE?.trim());
    const licState = computeShopLicenseState(store);
    return json({
      needsSetup: store.users.length === 0 && !hasEnvAdmin,
      hasEnvAdmin,
      maxUsers: licState.maxUsers || MAX_USERS,
    });
  }

  // First-Run Setup
  if (method === 'POST' && path === '/auth/setup') {
    if (env.ADMIN_PASSCODE?.trim()) {
      return json({ error: 'ADMIN_PASSCODE သတ်မှတ်ထားပြီးဖြစ်ပါသည်။' }, 403);
    }
    const store = await readStore(env);
    if (store.users.length > 0) {
      return json({ error: 'Admin အကောင့် ဖွင့်လှစ်ပြီးဖြစ်ပါသည်။' }, 409);
    }
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const username = String(body.username || '').trim().toLowerCase();
    const displayName = String(body.displayName || '').trim();
    const password = String(body.password || '');
    if (!isValidUsername(username) || !displayName || password.length < 6) {
      return json({ error: 'Username, အမည်နှင့် ၆ လုံးအထက် Password ထည့်သွင်းပါ။' }, 400);
    }
    const nowIso = new Date().toISOString();
    const admin: StoredUser = {
      id: `u-${crypto.randomUUID()}`,
      username,
      displayName,
      role: 'admin',
      active: true,
      createdAt: nowIso,
      lastLoginAt: nowIso,
      passwordHash: await hashPassword(password),
    };
    store.users.push(admin);
    await writeStore(env, store);
    const safe = sanitizeUser(admin);
    return json({ token: await signToken(safe, env, 'user'), user: safe }, 201);
  }

  // Login
  if (method === 'POST' && path === '/auth/login') {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    const envPass = env.ADMIN_PASSCODE?.trim();

    if (
      envPass &&
      username === 'admin' &&
      timingSafeEqualBytes(
        new TextEncoder().encode(password),
        new TextEncoder().encode(envPass)
      )
    ) {
      const envUser: UserAccount = {
        id: 'env-admin',
        username: 'admin',
        displayName: 'System Admin',
        role: 'admin',
        active: true,
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
      };
      return json({ token: await signToken(envUser, env, 'user'), user: envUser });
    }

    const store = await readStore(env);
    const user = store.users.find((u) => u.username === username);
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      return json({ error: 'Username သို့မဟုတ် Password မှားယွင်းနေပါသည်။' }, 401);
    }
    if (!user.active) {
      return json({ error: 'ဤအကောင့်ကို ပိတ်ထားပါသည်။' }, 403);
    }
    user.lastLoginAt = new Date().toISOString();
    await writeStore(env, store);
    const safe = sanitizeUser(user);
    return json({ token: await signToken(safe, env, 'user'), user: safe });
  }

  // Authenticate Bearer Token
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return json({ error: 'အကောင့်ဝင်ရောက်ရန် လိုအပ်ပါသည်။' }, 401);
  }
  const payload = await verifyToken(authHeader.slice(7).trim(), env);
  if (!payload || payload.scope === 'vendor') {
    return json({ error: 'Session သက်တမ်းကုန်ဆုံးသွားပါပြီ။' }, 401);
  }

  const store = await readStore(env);
  let authUser: UserAccount;
  if (payload.sub === 'env-admin' && env.ADMIN_PASSCODE?.trim()) {
    authUser = {
      id: 'env-admin',
      username: 'admin',
      displayName: 'System Admin',
      role: 'admin',
      active: true,
      createdAt: new Date().toISOString(),
    };
  } else {
    const found = store.users.find((u) => u.id === payload.sub);
    if (!found || !found.active) {
      return json({ error: 'အသုံးပြုသူအကောင့် မတွေ့ရှိပါ။' }, 401);
    }
    authUser = sanitizeUser(found);
  }

  if (method === 'GET' && path === '/auth/me') {
    return json({ user: authUser });
  }

  if (method === 'POST' && path === '/auth/change-password') {
    if (authUser.id === 'env-admin') {
      return json({ error: 'Environment Admin password ကို Secrets မှသာ ပြောင်းနိုင်ပါသည်။' }, 400);
    }
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');
    if (newPassword.length < 6) {
      return json({ error: 'စကားဝှက်အသစ်သည် အနည်းဆုံး ၆ လုံး ရှိရပါမည်။' }, 400);
    }
    const user = store.users.find((u) => u.id === authUser.id);
    if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) {
      return json({ error: 'လက်ရှိစကားဝှက် မှားယွင်းနေပါသည်။' }, 401);
    }
    user.passwordHash = await hashPassword(newPassword);
    await writeStore(env, store);
    return json({ ok: true });
  }

  // Shop License Status & Activation
  if (method === 'GET' && path === '/license/status') {
    return json({ license: computeShopLicenseState(store) });
  }

  if (method === 'POST' && path === '/license/activate') {
    if (authUser.role !== 'admin') return json({ error: 'ခွင့်ပြုချက်မရှိပါ။' }, 403);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const rawKey = String(body.licenseKey || '').trim().toUpperCase();
    if (!rawKey) return json({ error: 'လိုင်စင် Key ထည့်သွင်းပါ။' }, 400);

    if (rawKey === 'TRIAL15DAY') {
      if (store.trial15Claimed) {
        return json(
          { error: 'TRIAL15DAY (၁၅ ရက် အစမ်းသုံး) ကို ဤဆိုင်တွင် အသုံးပြုပြီးဖြစ်ပါသည်။' },
          400
        );
      }
      const now = new Date();
      const expires = new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000);
      store.shopLicense = {
        licenseKey: 'TRIAL15DAY',
        planLabel: '၁၅ ရက် အစမ်းသုံး (TRIAL15DAY)',
        customerName: 'Trial Shop',
        activatedAt: now.toISOString(),
        expiresAt: expires.toISOString(),
        maxUsers: MAX_USERS,
        status: 'trial',
      };
      store.trial15Claimed = true;
      await writeStore(env, store);
      return json({ license: computeShopLicenseState(store) });
    }

    const record = store.licenses.find((l) => l.licenseKey.toUpperCase() === rawKey);
    if (!record) return json({ error: 'ဤလိုင်စင် Key ကို စနစ်ထဲတွင် မတွေ့ရှိပါ။' }, 404);
    const effective = computeEffectiveLicenseRecord(record);
    if (effective.status === 'revoked') {
      return json({ error: 'ဤလိုင်စင် Key ကို Admin မှ ပိတ်သိမ်းထားပါသည်။' }, 403);
    }
    if (effective.status === 'expired') {
      return json({ error: 'ဤလိုင်စင် Key သည် သက်တမ်းကုန်ဆုံးပြီး ဖြစ်ပါသည်။' }, 400);
    }

    const now = new Date();
    const currentState = computeShopLicenseState(store);
    if (record.status === 'unused') {
      const baseDate =
        currentState.status === 'active' && new Date(currentState.expiresAt) > now
          ? new Date(currentState.expiresAt)
          : now;
      const nextExpiry = addCalendarMonths(baseDate, record.planMonths);
      record.status = 'active';
      record.activatedAt = now.toISOString();
      record.expiresAt = nextExpiry.toISOString();
    }

    store.shopLicense = {
      licenseKey: record.licenseKey,
      planLabel: `${record.planMonths} လစာ လိုင်စင်`,
      customerName: record.customerName,
      activatedAt: record.activatedAt || now.toISOString(),
      expiresAt: record.expiresAt || addCalendarMonths(now, record.planMonths).toISOString(),
      maxUsers: record.maxUsers || MAX_USERS,
      status: 'active',
    };
    await writeStore(env, store);
    return json({ license: computeShopLicenseState(store) });
  }

  // Admin Key Generator & License Management Dashboard
  if (path.startsWith('/vendor')) {
    if (authUser.role !== 'admin') return json({ error: 'ခွင့်ပြုချက်မရှိပါ။' }, 403);
    const hasEnvVendorKey = Boolean(env.VENDOR_MASTER_KEY?.trim());

    if (method === 'GET' && path === '/vendor/status') {
      return json({
        needsVendorSetup: false,
        hasEnvVendorKey,
      });
    }

    if (method === 'POST' && path === '/vendor/setup') {
      if (hasEnvVendorKey) return json({ error: 'VENDOR_MASTER_KEY သတ်မှတ်ထားပြီးဖြစ်ပါသည်။' }, 403);
      if (store.vendorMasterHash) return json({ error: 'Vendor စကားဝှက် သတ်မှတ်ပြီးဖြစ်ပါသည်။' }, 409);
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const passcode = String(body.passcode || '');
      if (passcode.length < 6) return json({ error: 'စကားဝှက် ၆ လုံးအထက် ထည့်ပါ။' }, 400);
      store.vendorMasterHash = await hashPassword(passcode);
      await writeStore(env, store);
      const vendorToken = await signToken(
        {
          id: 'vendor-owner',
          username: 'vendor',
          displayName: 'License Vendor',
          role: 'admin',
          active: true,
          createdAt: new Date().toISOString(),
        },
        env,
        'vendor'
      );
      return json({ vendorToken }, 201);
    }

    if (method === 'POST' && path === '/vendor/login') {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const passcode = String(body.passcode || '');
      const envKey = env.VENDOR_MASTER_KEY?.trim();
      const matchesEnv = Boolean(
        envKey &&
          timingSafeEqualBytes(
            new TextEncoder().encode(passcode),
            new TextEncoder().encode(envKey)
          )
      );
      const matchesStored = Boolean(
        store.vendorMasterHash && (await verifyPassword(passcode, store.vendorMasterHash))
      );
      if (!matchesEnv && !matchesStored) {
        return json({ error: 'Vendor Master စကားဝှက် မှားယွင်းနေပါသည်။' }, 401);
      }
      const vendorToken = await signToken(
        {
          id: 'vendor-owner',
          username: 'vendor',
          displayName: 'License Vendor',
          role: 'admin',
          active: true,
          createdAt: new Date().toISOString(),
        },
        env,
        'vendor'
      );
      return json({ vendorToken });
    }

    if (hasEnvVendorKey) {
      const vendorToken = (request.headers.get('X-Vendor-Token') || '').trim();
      const vendorPayload = vendorToken ? await verifyToken(vendorToken, env) : null;
      if (!vendorPayload || vendorPayload.scope !== 'vendor') {
        return json({ error: 'Vendor Master စကားဝှက်ဖြင့် ဝင်ရောက်ရန် လိုအပ်ပါသည်။' }, 401);
      }
    }

    if (method === 'GET' && path === '/vendor/licenses') {
      return json({ licenses: store.licenses.map(computeEffectiveLicenseRecord) });
    }

    if (method === 'POST' && path === '/vendor/licenses') {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const customerName = String(body.customerName || '').trim();
      const shopName = String(body.shopName || '').trim();
      const phone = String(body.phone || '').trim();
      const planMonths = Math.max(1, Math.min(36, Math.round(Number(body.planMonths) || 1)));
      const monthlyPriceKs = Math.max(0, Math.round(Number(body.monthlyPriceKs) || 0));
      const maxUsers = Math.max(1, Math.min(10, Math.round(Number(body.maxUsers) || 10)));
      const notes = String(body.notes || '').trim();
      if (!customerName || !shopName) {
        return json({ error: 'Customer အမည်နှင့် ဆိုင်အမည် ထည့်သွင်းပါ။' }, 400);
      }
      let licenseKey = generateLicenseKey();
      while (store.licenses.some((l) => l.licenseKey === licenseKey)) {
        licenseKey = generateLicenseKey();
      }
      const created: LicenseRecord = {
        id: `lic-${crypto.randomUUID()}`,
        licenseKey,
        customerName,
        shopName,
        phone,
        planMonths,
        monthlyPriceKs,
        totalPaidKs: planMonths * monthlyPriceKs,
        maxUsers,
        status: 'unused',
        createdAt: new Date().toISOString(),
        notes: notes || undefined,
      };
      store.licenses.unshift(created);
      await writeStore(env, store);
      return json({ license: created }, 201);
    }

    const renewMatch = path.match(/^\/vendor\/licenses\/([^/]+)\/renew$/);
    if (renewMatch && method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const addMonths = Math.max(1, Math.min(36, Math.round(Number(body.addMonths) || 1)));
      const feeKs = body.feeKs !== undefined ? Math.max(0, Math.round(Number(body.feeKs) || 0)) : null;
      const lic = store.licenses.find((l) => l.id === renewMatch[1]);
      if (!lic) return json({ error: 'မတွေ့ရှိပါ။' }, 404);
      const now = new Date();
      if (lic.status === 'unused') {
        lic.planMonths += addMonths;
      } else {
        const baseDate =
          lic.expiresAt && new Date(lic.expiresAt) > now ? new Date(lic.expiresAt) : now;
        lic.expiresAt = addCalendarMonths(baseDate, addMonths).toISOString();
        lic.planMonths += addMonths;
        lic.status = 'active';
      }
      lic.totalPaidKs += feeKs !== null ? feeKs : addMonths * lic.monthlyPriceKs;
      if (store.shopLicense.licenseKey === lic.licenseKey && lic.expiresAt) {
        store.shopLicense.expiresAt = lic.expiresAt;
        store.shopLicense.planLabel = `${lic.planMonths} လစာ လိုင်စင်`;
        store.shopLicense.status = 'active';
      }
      await writeStore(env, store);
      return json({
        license: computeEffectiveLicenseRecord(lic),
        shopLicense: computeShopLicenseState(store),
      });
    }

    const licMatch = path.match(/^\/vendor\/licenses\/([^/]+)$/);
    if (licMatch && method === 'PATCH') {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const lic = store.licenses.find((l) => l.id === licMatch[1]);
      if (!lic) return json({ error: 'မတွေ့ရှိပါ။' }, 404);
      if (body.action === 'revoke') {
        lic.status = 'revoked';
        if (store.shopLicense.licenseKey === lic.licenseKey) store.shopLicense.status = 'revoked';
      } else if (body.action === 'restore') {
        lic.status = lic.activatedAt ? 'active' : 'unused';
        if (store.shopLicense.licenseKey === lic.licenseKey) store.shopLicense.status = 'active';
      }
      await writeStore(env, store);
      return json({
        license: computeEffectiveLicenseRecord(lic),
        shopLicense: computeShopLicenseState(store),
      });
    }

    if (licMatch && method === 'DELETE') {
      const lic = store.licenses.find((l) => l.id === licMatch[1]);
      if (!lic) return json({ error: 'မတွေ့ရှိပါ။' }, 404);
      if (store.shopLicense.licenseKey === lic.licenseKey) {
        return json({ error: 'လက်ရှိဆိုင်တွင် အသုံးပြုနေသော လိုင်စင်ကို ဖျက်၍မရပါ။' }, 400);
      }
      store.licenses = store.licenses.filter((l) => l.id !== licMatch[1]);
      await writeStore(env, store);
      return json({ ok: true });
    }

    return json({ error: 'Not found' }, 404);
  }

  // Users CRUD (Admin Only)
  if (path === '/users' && method === 'GET') {
    if (authUser.role !== 'admin') return json({ error: 'ခွင့်ပြုချက်မရှိပါ။' }, 403);
    const licState = computeShopLicenseState(store);
    return json({ users: store.users.map(sanitizeUser), maxUsers: licState.maxUsers || MAX_USERS });
  }

  // POS State (accessible so UI can show license banner)
  if (method === 'GET' && path === '/pos/state') {
    return json({
      products: store.products,
      sales: store.sales,
      expenses: store.expenses,
      settings: store.settings,
      license: computeShopLicenseState(store),
    });
  }

  // Enforce active license on operational mutations
  const shopLicState = computeShopLicenseState(store);
  const isLicenseBlocked = shopLicState.status === 'expired' || shopLicState.status === 'revoked';

  if (path === '/users' && method === 'POST') {
    if (authUser.role !== 'admin') return json({ error: 'ခွင့်ပြုချက်မရှိပါ။' }, 403);
    if (isLicenseBlocked) {
      return json({ error: 'လိုင်စင်သက်တမ်းကုန်ဆုံးနေပါသည်။', code: 'LICENSE_INACTIVE' }, 402);
    }
    const limit = shopLicState.maxUsers || MAX_USERS;
    if (store.users.length >= limit) {
      return json({ error: `အများဆုံး အသုံးပြုသူ ${limit} ဦး ပြည့်သွားပါပြီ။` }, 400);
    }
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const username = String(body.username || '').trim().toLowerCase();
    const displayName = String(body.displayName || '').trim();
    const password = String(body.password || '');
    const role = body.role;
    if (!isValidUsername(username) || !displayName || password.length < 6 || !isValidRole(role)) {
      return json({ error: 'အချက်အလက် မပြည့်စုံပါ။' }, 400);
    }
    if (store.users.some((u) => u.username === username)) {
      return json({ error: 'Username တူနေပါသည်။' }, 409);
    }
    const created: StoredUser = {
      id: `u-${crypto.randomUUID()}`,
      username,
      displayName,
      role,
      active: true,
      createdAt: new Date().toISOString(),
      passwordHash: await hashPassword(password),
    };
    store.users.push(created);
    await writeStore(env, store);
    return json({ user: sanitizeUser(created) }, 201);
  }

  const userMatch = path.match(/^\/users\/([^/]+)$/);
  if (userMatch && method === 'PATCH') {
    if (authUser.role !== 'admin') return json({ error: 'ခွင့်ပြုချက်မရှိပါ။' }, 403);
    const target = store.users.find((u) => u.id === userMatch[1]);
    if (!target) return json({ error: 'မတွေ့ရှိပါ။' }, 404);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    if (body.displayName) target.displayName = String(body.displayName).trim();
    if (body.role && isValidRole(body.role)) target.role = body.role;
    if (body.active !== undefined) target.active = Boolean(body.active);
    if (body.password && String(body.password).length >= 6) {
      target.passwordHash = await hashPassword(String(body.password));
    }
    await writeStore(env, store);
    return json({ user: sanitizeUser(target) });
  }

  if (userMatch && method === 'DELETE') {
    if (authUser.role !== 'admin') return json({ error: 'ခွင့်ပြုချက်မရှိပါ။' }, 403);
    store.users = store.users.filter((u) => u.id !== userMatch[1]);
    await writeStore(env, store);
    return json({ ok: true });
  }

  // Operational POS mutations require active license
  if (isLicenseBlocked && path.startsWith('/pos/')) {
    return json(
      {
        error: 'လစဉ်လိုင်စင် သက်တမ်းကုန်ဆုံးနေပါသည်။ ဆက်လက်အသုံးပြုရန် လိုင်စင် Key ထည့်သွင်းပါ။',
        code: 'LICENSE_INACTIVE',
      },
      402
    );
  }

  if (method === 'POST' && path === '/pos/sales') {
    const newSale = (await request.json()) as Sale;
    store.sales.unshift(newSale);
    store.products = store.products.map((product) => {
      const sold = newSale.items.find((i) => i.productId === product.id);
      if (!sold) return product;
      return {
        ...product,
        stock: Math.max(0, Number((product.stock - sold.qty).toFixed(2))),
        updatedAt: new Date().toISOString(),
      };
    });
    await writeStore(env, store);
    return json({ sale: newSale, products: store.products }, 201);
  }

  const creditMatch = path.match(/^\/pos\/sales\/([^/]+)\/collect-credit$/);
  if (creditMatch && method === 'POST') {
    const record = (await request.json()) as CreditPaymentRecord;
    const sale = store.sales.find((s) => s.id === creditMatch[1]);
    if (!sale) return json({ error: 'မတွေ့ရှိပါ။' }, 404);
    const amt = Math.min(sale.balanceDue, record.amount);
    sale.paidAmount += amt;
    sale.balanceDue = Math.max(0, sale.balanceDue - amt);
    sale.status = sale.balanceDue === 0 ? 'paid' : 'credit';
    sale.creditPayments = [...(sale.creditPayments || []), { ...record, amount: amt }];
    await writeStore(env, store);
    return json({ sale });
  }

  if (authUser.role === 'cashier') {
    return json({ error: 'ခွင့်ပြုချက်မရှိပါ။' }, 403);
  }

  const voidMatch = path.match(/^\/pos\/sales\/([^/]+)\/void$/);
  if (voidMatch && method === 'POST') {
    const sale = store.sales.find((s) => s.id === voidMatch[1]);
    if (!sale || sale.status === 'void') return json({ error: 'မတွေ့ရှိပါ။' }, 404);
    sale.status = 'void';
    sale.balanceDue = 0;
    store.products = store.products.map((product) => {
      const sold = sale.items.find((i) => i.productId === product.id);
      if (!sold) return product;
      return {
        ...product,
        stock: Number((product.stock + sold.qty).toFixed(2)),
        updatedAt: new Date().toISOString(),
      };
    });
    await writeStore(env, store);
    return json({ sale, products: store.products });
  }

  if (method === 'POST' && path === '/pos/products') {
    const product = (await request.json()) as Product;
    store.products.unshift(product);
    await writeStore(env, store);
    return json({ product }, 201);
  }

  const prodMatch = path.match(/^\/pos\/products\/([^/]+)$/);
  if (prodMatch && method === 'PUT') {
    const updated = (await request.json()) as Product;
    const idx = store.products.findIndex((p) => p.id === prodMatch[1]);
    if (idx === -1) return json({ error: 'မတွေ့ရှိပါ။' }, 404);
    store.products[idx] = { ...updated, id: prodMatch[1] };
    await writeStore(env, store);
    return json({ product: store.products[idx] });
  }

  if (prodMatch && method === 'DELETE') {
    store.products = store.products.filter((p) => p.id !== prodMatch[1]);
    await writeStore(env, store);
    return json({ ok: true });
  }

  const restockMatch = path.match(/^\/pos\/products\/([^/]+)\/restock$/);
  if (restockMatch && method === 'POST') {
    const body = (await request.json()) as {
      addedQty: number;
      newCostPrice?: number;
      logExpense?: Expense;
    };
    const product = store.products.find((p) => p.id === restockMatch[1]);
    if (!product) return json({ error: 'မတွေ့ရှိပါ။' }, 404);
    product.stock = Number((product.stock + body.addedQty).toFixed(2));
    if (body.newCostPrice !== undefined) product.costPrice = body.newCostPrice;
    product.updatedAt = new Date().toISOString();
    if (body.logExpense && body.logExpense.amount > 0) {
      store.expenses.unshift(body.logExpense);
    }
    await writeStore(env, store);
    return json({ product, expenses: store.expenses });
  }

  if (method === 'POST' && path === '/pos/expenses') {
    const expense = (await request.json()) as Expense;
    store.expenses.unshift(expense);
    await writeStore(env, store);
    return json({ expense }, 201);
  }

  const expMatch = path.match(/^\/pos\/expenses\/([^/]+)$/);
  if (expMatch && method === 'DELETE') {
    store.expenses = store.expenses.filter((e) => e.id !== expMatch[1]);
    await writeStore(env, store);
    return json({ ok: true });
  }

  if (authUser.role === 'admin' && method === 'PUT' && path === '/pos/settings') {
    store.settings = (await request.json()) as ShopSettings;
    await writeStore(env, store);
    return json({ settings: store.settings });
  }

  if (authUser.role === 'admin' && method === 'POST' && path === '/pos/import') {
    const body = (await request.json()) as Partial<PosStore>;
    if (Array.isArray(body.products)) store.products = body.products;
    if (Array.isArray(body.sales)) store.sales = body.sales;
    if (Array.isArray(body.expenses)) store.expenses = body.expenses;
    if (body.settings) store.settings = body.settings;
    await writeStore(env, store);
    return json({
      products: store.products,
      sales: store.sales,
      expenses: store.expenses,
      settings: store.settings,
    });
  }

  if (authUser.role === 'admin' && method === 'POST' && path === '/pos/reset') {
    store.products = INITIAL_PRODUCTS;
    store.sales = INITIAL_SALES;
    store.expenses = INITIAL_EXPENSES;
    store.settings = INITIAL_SETTINGS;
    await writeStore(env, store);
    return json({
      products: store.products,
      sales: store.sales,
      expenses: store.expenses,
      settings: store.settings,
    });
  }

  return json({ error: 'Not found' }, 404);
}
