import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  INITIAL_EXPENSES,
  INITIAL_PRODUCTS,
  INITIAL_SALES,
  INITIAL_SETTINGS,
} from './src/data/seedData.ts';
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
} from './src/types/pos.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const MAX_USERS = 10;
const TOKEN_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const SESSION_SIGNING_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_FILE = path.resolve(DATA_DIR, 'pos_store.json');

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

interface AuthedRequest extends Request {
  authUser?: UserAccount;
}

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
  const bytes = crypto.randomBytes(12);
  let chars = '';
  for (let i = 0; i < 12; i++) {
    chars += alphabet[bytes[i] % alphabet.length];
  }
  return `TZPOS-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

function ensureStoreFile(): PosStore {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_FILE)) {
    const initial: PosStore = {
      users: [],
      products: INITIAL_PRODUCTS,
      sales: INITIAL_SALES,
      expenses: INITIAL_EXPENSES,
      settings: INITIAL_SETTINGS,
      licenses: [],
      shopLicense: createDefaultTrialLicense(),
      trial15Claimed: true,
    };
    fs.writeFileSync(STORE_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  const raw = fs.readFileSync(STORE_FILE, 'utf8');
  const parsed = JSON.parse(raw) as Partial<PosStore>;
  let changed = false;
  if (!Array.isArray(parsed.licenses)) {
    parsed.licenses = [];
    changed = true;
  }
  if (!parsed.shopLicense) {
    parsed.shopLicense = createDefaultTrialLicense();
    changed = true;
  }
  const normalized = parsed as PosStore;
  if (changed) {
    writeStore(normalized);
  }
  return normalized;
}

function readStore(): PosStore {
  return ensureStoreFile();
}

function writeStore(store: PosStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${STORE_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpFile, STORE_FILE);
}

function computeShopLicenseState(store: PosStore): ShopLicenseState {
  const sl = store.shopLicense;
  const linkedRecord = store.licenses.find((l) => l.licenseKey === sl.licenseKey);

  if (sl.status === 'revoked' || linkedRecord?.status === 'revoked') {
    return {
      ...sl,
      status: 'revoked',
      daysRemaining: 0,
      trial15Claimed: Boolean(store.trial15Claimed),
    };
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

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function constantTimeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signSessionToken(user: UserAccount, scope: 'user' | 'vendor' = 'user'): string {
  const payload: SessionPayload = {
    sub: user.id,
    username: user.username,
    role: user.role,
    scope,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');

  if (!constantTimeStringEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SessionPayload;
    if (!parsed.sub || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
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

function isValidUsername(username: string): boolean {
  return /^[a-zA-Z0-9_.-]{3,32}$/.test(username);
}

function isValidRole(role: unknown): role is UserRole {
  return role === 'admin' || role === 'manager' || role === 'cashier';
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'အကောင့်ဝင်ရောက်ရန် လိုအပ်ပါသည်။' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload || payload.scope === 'vendor') {
    res.status(401).json({ error: 'Session သက်တမ်းကုန်ဆုံးသွားပါပြီ။ ပြန်လည်ဝင်ရောက်ပါ။' });
    return;
  }

  if (payload.sub === 'env-admin' && process.env.ADMIN_PASSCODE?.trim()) {
    req.authUser = {
      id: 'env-admin',
      username: 'admin',
      displayName: 'System Admin',
      role: 'admin',
      active: true,
      createdAt: new Date().toISOString(),
    };
    next();
    return;
  }

  const store = readStore();
  const user = store.users.find((u) => u.id === payload.sub);
  if (!user || !user.active) {
    res.status(401).json({ error: 'အသုံးပြုသူအကောင့် ပိတ်ထားပါသည် သို့မဟုတ် မတွေ့ရှိပါ။' });
    return;
  }

  req.authUser = sanitizeUser(user);
  next();
}

function requireRoles(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser || !roles.includes(req.authUser.role)) {
      res.status(403).json({ error: 'ဤလုပ်ဆောင်ချက်အတွက် ခွင့်ပြုချက် မရှိပါ။' });
      return;
    }
    next();
  };
}

function requireActiveLicense(_req: AuthedRequest, res: Response, next: NextFunction): void {
  const store = readStore();
  const state = computeShopLicenseState(store);
  if (state.status === 'expired' || state.status === 'revoked') {
    res.status(402).json({
      error:
        state.status === 'revoked'
          ? 'လိုင်စင်ကို ပိတ်သိမ်းထားပါသည်။ လိုင်စင် Key အသစ်ထည့်သွင်းပါ။'
          : 'လစဉ်လိုင်စင် သက်တမ်းကုန်ဆုံးသွားပါပြီ။ ဆက်လက်အသုံးပြုရန် သက်တမ်းတိုးပါ။',
      code: 'LICENSE_INACTIVE',
    });
    return;
  }
  next();
}

function requireVendor(req: AuthedRequest, res: Response, next: NextFunction): void {
  const hasEnvVendorKey = Boolean(process.env.VENDOR_MASTER_KEY?.trim());
  if (!hasEnvVendorKey && req.authUser?.role === 'admin') {
    next();
    return;
  }
  const vendorToken = String(req.headers['x-vendor-token'] || '').trim();
  if (!vendorToken) {
    res.status(401).json({ error: 'Vendor Master စကားဝှက်ဖြင့် ဝင်ရောက်ရန် လိုအပ်ပါသည်။' });
    return;
  }
  const payload = verifySessionToken(vendorToken);
  if (!payload || payload.scope !== 'vendor') {
    res.status(401).json({ error: 'Vendor session သက်တမ်းကုန်ဆုံးသွားပါပြီ။' });
    return;
  }
  next();
}

async function startServer() {
  ensureStoreFile();
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Auth Status
  app.get('/api/auth/status', (_req, res) => {
    const store = readStore();
    const hasEnvAdmin = Boolean(process.env.ADMIN_PASSCODE?.trim());
    const licState = computeShopLicenseState(store);
    res.json({
      needsSetup: store.users.length === 0 && !hasEnvAdmin,
      hasEnvAdmin,
      maxUsers: licState.maxUsers || MAX_USERS,
    });
  });

  // One-Time First-Run Admin Setup
  app.post('/api/auth/setup', (req, res) => {
    const hasEnvAdmin = Boolean(process.env.ADMIN_PASSCODE?.trim());
    if (hasEnvAdmin) {
      res.status(403).json({
        error: 'ADMIN_PASSCODE သတ်မှတ်ထားပြီးဖြစ်၍ First-Run Setup ပိတ်ထားပါသည်။',
      });
      return;
    }

    const store = readStore();
    if (store.users.length > 0) {
      res.status(409).json({
        error: 'Admin အကောင့် ဖွင့်လှစ်ပြီးဖြစ်ပါသည်။ Login ဝင်ရောက်ပါ။',
      });
      return;
    }

    const username = String(req.body?.username || '').trim().toLowerCase();
    const displayName = String(req.body?.displayName || '').trim();
    const password = String(req.body?.password || '');

    if (!isValidUsername(username)) {
      res.status(400).json({
        error: 'Username သည် အင်္ဂလိပ်စာလုံး/ဂဏန်း ၃ လုံးမှ ၃၂ လုံးအတွင်း ဖြစ်ရပါမည်။',
      });
      return;
    }
    if (!displayName || password.length < 6) {
      res.status(400).json({
        error: 'အမည်နှင့် အနည်းဆုံး စာလုံး ၆ လုံးပါသော စကားဝှက် ထည့်သွင်းပါ။',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const adminUser: StoredUser = {
      id: `u-${crypto.randomUUID()}`,
      username,
      displayName,
      role: 'admin',
      active: true,
      createdAt: nowIso,
      lastLoginAt: nowIso,
      passwordHash: hashPassword(password),
    };

    store.users.push(adminUser);
    writeStore(store);

    const safeUser = sanitizeUser(adminUser);
    const token = signSessionToken(safeUser, 'user');
    res.status(201).json({ token, user: safeUser });
  });

  // Login
  app.post('/api/auth/login', (req, res) => {
    const username = String(req.body?.username || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!username || !password) {
      res.status(400).json({ error: 'Username နှင့် Password ထည့်သွင်းပါ။' });
      return;
    }

    const envAdminPass = process.env.ADMIN_PASSCODE?.trim();
    if (envAdminPass && username === 'admin' && constantTimeStringEqual(password, envAdminPass)) {
      const envAdminUser: UserAccount = {
        id: 'env-admin',
        username: 'admin',
        displayName: 'System Admin',
        role: 'admin',
        active: true,
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
      };
      const token = signSessionToken(envAdminUser, 'user');
      res.json({ token, user: envAdminUser });
      return;
    }

    const store = readStore();
    const user = store.users.find((u) => u.username === username);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Username သို့မဟုတ် Password မှားယွင်းနေပါသည်။' });
      return;
    }

    if (!user.active) {
      res.status(403).json({ error: 'ဤအကောင့်ကို Admin မှ ယာယီပိတ်ထားပါသည်။' });
      return;
    }

    user.lastLoginAt = new Date().toISOString();
    writeStore(store);

    const safeUser = sanitizeUser(user);
    const token = signSessionToken(safeUser, 'user');
    res.json({ token, user: safeUser });
  });

  // Current User
  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.authUser });
  });

  // Change Own Password
  app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
    if (!req.authUser || req.authUser.id === 'env-admin') {
      res.status(400).json({ error: 'Environment Admin password ကို Secrets မှသာ ပြောင်းနိုင်ပါသည်။' });
      return;
    }
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    if (newPassword.length < 6) {
      res.status(400).json({ error: 'စကားဝှက်အသစ်သည် အနည်းဆုံး ၆ လုံး ရှိရပါမည်။' });
      return;
    }

    const store = readStore();
    const user = store.users.find((u) => u.id === req.authUser!.id);
    if (!user || !verifyPassword(currentPassword, user.passwordHash)) {
      res.status(401).json({ error: 'လက်ရှိစကားဝှက် မှားယွင်းနေပါသည်။' });
      return;
    }

    user.passwordHash = hashPassword(newPassword);
    writeStore(store);
    res.json({ ok: true });
  });

  // --- Shop License Status & Activation ---
  app.get('/api/license/status', requireAuth, (_req, res) => {
    const store = readStore();
    res.json({ license: computeShopLicenseState(store) });
  });

  app.post('/api/license/activate', requireAuth, requireRoles('admin'), (req, res) => {
    const rawKey = String(req.body?.licenseKey || '').trim().toUpperCase();
    if (!rawKey) {
      res.status(400).json({ error: 'လိုင်စင် Key ထည့်သွင်းပါ။' });
      return;
    }

    const store = readStore();

    // Official 15-Day Trial Key: TRIAL15DAY
    if (rawKey === 'TRIAL15DAY') {
      if (store.trial15Claimed) {
        res.status(400).json({
          error: 'TRIAL15DAY (၁၅ ရက် အစမ်းသုံး) ကို ဤဆိုင်တွင် အသုံးပြုပြီးဖြစ်ပါသည်။',
        });
        return;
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
      writeStore(store);
      res.json({ license: computeShopLicenseState(store) });
      return;
    }

    const record = store.licenses.find((l) => l.licenseKey.toUpperCase() === rawKey);
    if (!record) {
      res.status(404).json({ error: 'ဤလိုင်စင် Key ကို စနစ်ထဲတွင် မတွေ့ရှိပါ။' });
      return;
    }

    const effective = computeEffectiveLicenseRecord(record);
    if (effective.status === 'revoked') {
      res.status(403).json({ error: 'ဤလိုင်စင် Key ကို Admin မှ ပိတ်သိမ်းထားပါသည်။' });
      return;
    }
    if (effective.status === 'expired') {
      res.status(400).json({ error: 'ဤလိုင်စင် Key သည် သက်တမ်းကုန်ဆုံးပြီး ဖြစ်ပါသည်။' });
      return;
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

    writeStore(store);
    res.json({ license: computeShopLicenseState(store) });
  });

  // --- Admin Key Generator & License Management Dashboard ---
  app.get('/api/vendor/status', requireAuth, requireRoles('admin'), (_req, res) => {
    const hasEnvVendorKey = Boolean(process.env.VENDOR_MASTER_KEY?.trim());
    res.json({
      needsVendorSetup: false,
      hasEnvVendorKey,
    });
  });

  app.post('/api/vendor/setup', requireAuth, requireRoles('admin'), (req, res) => {
    const hasEnvVendorKey = Boolean(process.env.VENDOR_MASTER_KEY?.trim());
    if (hasEnvVendorKey) {
      res.status(403).json({ error: 'VENDOR_MASTER_KEY ကို Secrets တွင် သတ်မှတ်ထားပြီးဖြစ်ပါသည်။' });
      return;
    }
    const store = readStore();
    if (store.vendorMasterHash) {
      res.status(409).json({ error: 'Vendor စကားဝှက် သတ်မှတ်ပြီးဖြစ်ပါသည်။' });
      return;
    }
    const passcode = String(req.body?.passcode || '');
    if (passcode.length < 6) {
      res.status(400).json({ error: 'Vendor စကားဝှက်သည် အနည်းဆုံး စာလုံး ၆ လုံး ရှိရပါမည်။' });
      return;
    }
    store.vendorMasterHash = hashPassword(passcode);
    writeStore(store);

    const vendorToken = signSessionToken(
      {
        id: 'vendor-owner',
        username: 'vendor',
        displayName: 'License Vendor',
        role: 'admin',
        active: true,
        createdAt: new Date().toISOString(),
      },
      'vendor'
    );
    res.status(201).json({ vendorToken });
  });

  app.post('/api/vendor/login', requireAuth, requireRoles('admin'), (req, res) => {
    const passcode = String(req.body?.passcode || '');
    if (!passcode) {
      res.status(400).json({ error: 'Vendor Master စကားဝှက် ထည့်သွင်းပါ။' });
      return;
    }

    const envVendorKey = process.env.VENDOR_MASTER_KEY?.trim();
    const store = readStore();
    const matchesEnv = Boolean(envVendorKey && constantTimeStringEqual(passcode, envVendorKey));
    const matchesStored = Boolean(
      store.vendorMasterHash && verifyPassword(passcode, store.vendorMasterHash)
    );

    if (!matchesEnv && !matchesStored) {
      res.status(401).json({ error: 'Vendor Master စကားဝှက် မှားယွင်းနေပါသည်။' });
      return;
    }

    const vendorToken = signSessionToken(
      {
        id: 'vendor-owner',
        username: 'vendor',
        displayName: 'License Vendor',
        role: 'admin',
        active: true,
        createdAt: new Date().toISOString(),
      },
      'vendor'
    );
    res.json({ vendorToken });
  });

  app.get('/api/vendor/licenses', requireAuth, requireRoles('admin'), requireVendor, (_req, res) => {
    const store = readStore();
    const licenses = store.licenses.map(computeEffectiveLicenseRecord);
    res.json({ licenses });
  });

  app.post('/api/vendor/licenses', requireAuth, requireRoles('admin'), requireVendor, (req, res) => {
    const customerName = String(req.body?.customerName || '').trim();
    const shopName = String(req.body?.shopName || '').trim();
    const phone = String(req.body?.phone || '').trim();
    const planMonths = Math.max(1, Math.min(36, Math.round(Number(req.body?.planMonths) || 1)));
    const monthlyPriceKs = Math.max(0, Math.round(Number(req.body?.monthlyPriceKs) || 0));
    const maxUsers = Math.max(1, Math.min(10, Math.round(Number(req.body?.maxUsers) || 10)));
    const notes = String(req.body?.notes || '').trim();

    if (!customerName || !shopName) {
      res.status(400).json({ error: 'Customer အမည်နှင့် ဆိုင်အမည် ထည့်သွင်းပါ။' });
      return;
    }

    const store = readStore();
    let licenseKey = generateLicenseKey();
    while (store.licenses.some((l) => l.licenseKey === licenseKey)) {
      licenseKey = generateLicenseKey();
    }

    const newLicense: LicenseRecord = {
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

    store.licenses.unshift(newLicense);
    writeStore(store);
    res.status(201).json({ license: newLicense });
  });

  app.post(
    '/api/vendor/licenses/:id/renew',
    requireAuth,
    requireRoles('admin'),
    requireVendor,
    (req, res) => {
      const addMonths = Math.max(1, Math.min(36, Math.round(Number(req.body?.addMonths) || 1)));
      const feeKs =
        req.body?.feeKs !== undefined ? Math.max(0, Math.round(Number(req.body.feeKs) || 0)) : null;

      const store = readStore();
      const lic = store.licenses.find((l) => l.id === req.params.id);
      if (!lic) {
        res.status(404).json({ error: 'လိုင်စင် Key မတွေ့ရှိပါ။' });
        return;
      }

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

      writeStore(store);
      res.json({
        license: computeEffectiveLicenseRecord(lic),
        shopLicense: computeShopLicenseState(store),
      });
    }
  );

  app.patch(
    '/api/vendor/licenses/:id',
    requireAuth,
    requireRoles('admin'),
    requireVendor,
    (req, res) => {
      const store = readStore();
      const lic = store.licenses.find((l) => l.id === req.params.id);
      if (!lic) {
        res.status(404).json({ error: 'လိုင်စင် Key မတွေ့ရှိပါ။' });
        return;
      }

      if (req.body?.action === 'revoke') {
        lic.status = 'revoked';
        if (store.shopLicense.licenseKey === lic.licenseKey) {
          store.shopLicense.status = 'revoked';
        }
      } else if (req.body?.action === 'restore') {
        lic.status = lic.activatedAt ? 'active' : 'unused';
        if (store.shopLicense.licenseKey === lic.licenseKey) {
          store.shopLicense.status = 'active';
        }
      }

      writeStore(store);
      res.json({
        license: computeEffectiveLicenseRecord(lic),
        shopLicense: computeShopLicenseState(store),
      });
    }
  );

  app.delete(
    '/api/vendor/licenses/:id',
    requireAuth,
    requireRoles('admin'),
    requireVendor,
    (req, res) => {
      const store = readStore();
      const lic = store.licenses.find((l) => l.id === req.params.id);
      if (!lic) {
        res.status(404).json({ error: 'လိုင်စင် Key မတွေ့ရှိပါ။' });
        return;
      }
      if (store.shopLicense.licenseKey === lic.licenseKey) {
        res.status(400).json({ error: 'လက်ရှိဆိုင်တွင် အသုံးပြုနေသော လိုင်စင်ကို ဖျက်၍မရပါ။' });
        return;
      }
      store.licenses = store.licenses.filter((l) => l.id !== req.params.id);
      writeStore(store);
      res.json({ ok: true });
    }
  );

  // --- User Management (Max 10 Users, Admin Only) ---
  app.get('/api/users', requireAuth, requireRoles('admin'), (_req, res) => {
    const store = readStore();
    const licState = computeShopLicenseState(store);
    res.json({
      users: store.users.map(sanitizeUser),
      maxUsers: licState.maxUsers || MAX_USERS,
    });
  });

  app.post('/api/users', requireAuth, requireRoles('admin'), requireActiveLicense, (req, res) => {
    const store = readStore();
    const licState = computeShopLicenseState(store);
    const limit = licState.maxUsers || MAX_USERS;
    if (store.users.length >= limit) {
      res.status(400).json({
        error: `အများဆုံး အသုံးပြုသူ ${limit} ဦး ပြည့်သွားပါပြီ။`,
      });
      return;
    }

    const username = String(req.body?.username || '').trim().toLowerCase();
    const displayName = String(req.body?.displayName || '').trim();
    const password = String(req.body?.password || '');
    const role = req.body?.role;

    if (!isValidUsername(username)) {
      res.status(400).json({
        error: 'Username သည် အင်္ဂလိပ်စာလုံး/ဂဏန်း ၃-၃၂ လုံးအတွင်း ဖြစ်ရပါမည်။',
      });
      return;
    }
    if (!displayName || password.length < 6 || !isValidRole(role)) {
      res.status(400).json({ error: 'အမည်၊ Role နှင့် ၆ လုံးအထက် Password ထည့်သွင်းပါ။' });
      return;
    }
    if (store.users.some((u) => u.username === username)) {
      res.status(409).json({ error: 'ဤ Username ကို အသုံးပြုပြီးသား ဖြစ်နေပါသည်။' });
      return;
    }

    const newUser: StoredUser = {
      id: `u-${crypto.randomUUID()}`,
      username,
      displayName,
      role,
      active: true,
      createdAt: new Date().toISOString(),
      passwordHash: hashPassword(password),
    };

    store.users.push(newUser);
    writeStore(store);
    res.status(201).json({ user: sanitizeUser(newUser) });
  });

  app.patch('/api/users/:id', requireAuth, requireRoles('admin'), (req: AuthedRequest, res) => {
    const store = readStore();
    const target = store.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'အသုံးပြုသူ မတွေ့ရှိပါ။' });
      return;
    }

    const nextRole = req.body?.role !== undefined ? req.body.role : target.role;
    const nextActive = req.body?.active !== undefined ? Boolean(req.body.active) : target.active;
    const nextDisplayName =
      req.body?.displayName !== undefined ? String(req.body.displayName).trim() : target.displayName;
    const nextPassword =
      req.body?.password !== undefined ? String(req.body.password) : '';

    if (!isValidRole(nextRole) || !nextDisplayName) {
      res.status(400).json({ error: 'အချက်အလက် မမှန်ကန်ပါ။' });
      return;
    }
    if (nextPassword && nextPassword.length < 6) {
      res.status(400).json({ error: 'စကားဝှက်အသစ်သည် အနည်းဆုံး ၆ လုံး ရှိရပါမည်။' });
      return;
    }

    const activeAdmins = store.users.filter((u) => u.role === 'admin' && u.active);
    if (
      target.role === 'admin' &&
      target.active &&
      (nextRole !== 'admin' || !nextActive) &&
      activeAdmins.length <= 1 &&
      !process.env.ADMIN_PASSCODE?.trim()
    ) {
      res.status(400).json({ error: 'နောက်ဆုံး Admin အကောင့်ကို ပိတ်၍မရပါ။' });
      return;
    }

    target.displayName = nextDisplayName;
    target.role = nextRole;
    target.active = nextActive;
    if (nextPassword) {
      target.passwordHash = hashPassword(nextPassword);
    }

    writeStore(store);
    res.json({ user: sanitizeUser(target) });
  });

  app.delete('/api/users/:id', requireAuth, requireRoles('admin'), (req: AuthedRequest, res) => {
    const store = readStore();
    const idx = store.users.findIndex((u) => u.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'အသုံးပြုသူ မတွေ့ရှိပါ။' });
      return;
    }
    const target = store.users[idx];
    if (req.authUser?.id === target.id) {
      res.status(400).json({ error: 'လက်ရှိဝင်ရောက်ထားသော ကိုယ်ပိုင်အကောင့်ကို ဖျက်၍မရပါ။' });
      return;
    }

    const activeAdmins = store.users.filter((u) => u.role === 'admin' && u.active);
    if (target.role === 'admin' && target.active && activeAdmins.length <= 1) {
      res.status(400).json({ error: 'နောက်ဆုံး Admin အကောင့်ကို ဖျက်၍မရပါ။' });
      return;
    }

    store.users.splice(idx, 1);
    writeStore(store);
    res.json({ ok: true });
  });

  // --- Shared POS State Routes ---
  app.get('/api/pos/state', requireAuth, (_req, res) => {
    const store = readStore();
    res.json({
      products: store.products,
      sales: store.sales,
      expenses: store.expenses,
      settings: store.settings,
      license: computeShopLicenseState(store),
    });
  });

  app.post('/api/pos/sales', requireAuth, requireActiveLicense, (req, res) => {
    const newSale = req.body as Sale;
    if (!newSale || !Array.isArray(newSale.items) || newSale.items.length === 0) {
      res.status(400).json({ error: 'အရောင်းပစ္စည်းစာရင်း မပြည့်စုံပါ။' });
      return;
    }

    const store = readStore();
    store.sales.unshift(newSale);
    store.products = store.products.map((product) => {
      const soldItem = newSale.items.find((i) => i.productId === product.id);
      if (!soldItem) return product;
      return {
        ...product,
        stock: Math.max(0, Number((product.stock - soldItem.qty).toFixed(2))),
        updatedAt: new Date().toISOString(),
      };
    });

    writeStore(store);
    res.status(201).json({ sale: newSale, products: store.products });
  });

  app.post('/api/pos/sales/:id/collect-credit', requireAuth, requireActiveLicense, (req, res) => {
    const record = req.body as CreditPaymentRecord;
    if (!record || typeof record.amount !== 'number' || record.amount <= 0) {
      res.status(400).json({ error: 'ပေးချေငွေပမာဏ မမှန်ကန်ပါ။' });
      return;
    }

    const store = readStore();
    const sale = store.sales.find((s) => s.id === req.params.id);
    if (!sale) {
      res.status(404).json({ error: 'ပြေစာ မတွေ့ရှိပါ။' });
      return;
    }

    const amt = Math.min(sale.balanceDue, record.amount);
    sale.paidAmount += amt;
    sale.balanceDue = Math.max(0, sale.balanceDue - amt);
    sale.status = sale.balanceDue === 0 ? 'paid' : 'credit';
    sale.creditPayments = [...(sale.creditPayments || []), { ...record, amount: amt }];

    writeStore(store);
    res.json({ sale });
  });

  app.post(
    '/api/pos/sales/:id/void',
    requireAuth,
    requireRoles('admin', 'manager'),
    requireActiveLicense,
    (req, res) => {
      const store = readStore();
      const target = store.sales.find((s) => s.id === req.params.id);
      if (!target || target.status === 'void') {
        res.status(404).json({ error: 'ပြေစာ မတွေ့ရှိပါ သို့မဟုတ် ပယ်ဖျက်ပြီးဖြစ်ပါသည်။' });
        return;
      }

      target.status = 'void';
      target.balanceDue = 0;
      store.products = store.products.map((product) => {
        const soldItem = target.items.find((i) => i.productId === product.id);
        if (!soldItem) return product;
        return {
          ...product,
          stock: Number((product.stock + soldItem.qty).toFixed(2)),
          updatedAt: new Date().toISOString(),
        };
      });

      writeStore(store);
      res.json({ sale: target, products: store.products });
    }
  );

  app.post(
    '/api/pos/products',
    requireAuth,
    requireRoles('admin', 'manager'),
    requireActiveLicense,
    (req, res) => {
      const product = req.body as Product;
      if (!product || !product.name || product.retailPrice <= 0) {
        res.status(400).json({ error: 'ကုန်ပစ္စည်းအချက်အလက် မပြည့်စုံပါ။' });
        return;
      }
      const store = readStore();
      store.products.unshift(product);
      writeStore(store);
      res.status(201).json({ product });
    }
  );

  app.put(
    '/api/pos/products/:id',
    requireAuth,
    requireRoles('admin', 'manager'),
    requireActiveLicense,
    (req, res) => {
      const updated = req.body as Product;
      const store = readStore();
      const idx = store.products.findIndex((p) => p.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'ကုန်ပစ္စည်း မတွေ့ရှိပါ။' });
        return;
      }
      store.products[idx] = { ...updated, id: req.params.id };
      writeStore(store);
      res.json({ product: store.products[idx] });
    }
  );

  app.delete(
    '/api/pos/products/:id',
    requireAuth,
    requireRoles('admin', 'manager'),
    requireActiveLicense,
    (req, res) => {
      const store = readStore();
      store.products = store.products.filter((p) => p.id !== req.params.id);
      writeStore(store);
      res.json({ ok: true });
    }
  );

  app.post(
    '/api/pos/products/:id/restock',
    requireAuth,
    requireRoles('admin', 'manager'),
    requireActiveLicense,
    (req, res) => {
      const addedQty = Number(req.body?.addedQty);
      const newCostPrice =
        req.body?.newCostPrice !== undefined ? Number(req.body.newCostPrice) : undefined;
      const logExpense = req.body?.logExpense as Expense | undefined;

      if (Number.isNaN(addedQty) || addedQty <= 0) {
        res.status(400).json({ error: 'ထပ်ဖြည့်မည့် အရေအတွက် မမှန်ကန်ပါ။' });
        return;
      }

      const store = readStore();
      const product = store.products.find((p) => p.id === req.params.id);
      if (!product) {
        res.status(404).json({ error: 'ကုန်ပစ္စည်း မတွေ့ရှိပါ။' });
        return;
      }

      product.stock = Number((product.stock + addedQty).toFixed(2));
      if (newCostPrice !== undefined && !Number.isNaN(newCostPrice) && newCostPrice >= 0) {
        product.costPrice = newCostPrice;
      }
      product.updatedAt = new Date().toISOString();

      if (logExpense && logExpense.amount > 0) {
        store.expenses.unshift(logExpense);
      }

      writeStore(store);
      res.json({ product, expenses: store.expenses });
    }
  );

  app.post(
    '/api/pos/expenses',
    requireAuth,
    requireRoles('admin', 'manager'),
    requireActiveLicense,
    (req, res) => {
      const expense = req.body as Expense;
      if (!expense || !expense.title || expense.amount <= 0) {
        res.status(400).json({ error: 'ကုန်ကျစရိတ်အချက်အလက် မပြည့်စုံပါ။' });
        return;
      }
      const store = readStore();
      store.expenses.unshift(expense);
      writeStore(store);
      res.status(201).json({ expense });
    }
  );

  app.delete(
    '/api/pos/expenses/:id',
    requireAuth,
    requireRoles('admin', 'manager'),
    requireActiveLicense,
    (req, res) => {
      const store = readStore();
      store.expenses = store.expenses.filter((e) => e.id !== req.params.id);
      writeStore(store);
      res.json({ ok: true });
    }
  );

  app.put('/api/pos/settings', requireAuth, requireRoles('admin'), (req, res) => {
    const nextSettings = req.body as ShopSettings;
    if (!nextSettings || !nextSettings.shopName?.trim()) {
      res.status(400).json({ error: 'ဆိုင်အမည် ထည့်သွင်းပါ။' });
      return;
    }
    const store = readStore();
    store.settings = nextSettings;
    writeStore(store);
    res.json({ settings: store.settings });
  });

  app.post('/api/pos/import', requireAuth, requireRoles('admin'), (req, res) => {
    const { products, sales, expenses, settings } = req.body || {};
    const store = readStore();
    if (Array.isArray(products)) store.products = products;
    if (Array.isArray(sales)) store.sales = sales;
    if (Array.isArray(expenses)) store.expenses = expenses;
    if (settings && typeof settings === 'object') store.settings = settings;
    writeStore(store);
    res.json({
      products: store.products,
      sales: store.sales,
      expenses: store.expenses,
      settings: store.settings,
    });
  });

  app.post('/api/pos/reset', requireAuth, requireRoles('admin'), (_req, res) => {
    const store = readStore();
    store.products = INITIAL_PRODUCTS;
    store.sales = INITIAL_SALES;
    store.expenses = INITIAL_EXPENSES;
    store.settings = INITIAL_SETTINGS;
    writeStore(store);
    res.json({
      products: store.products,
      sales: store.sales,
      expenses: store.expenses,
      settings: store.settings,
    });
  });

  // Vite Dev Middleware or Production Static Serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`POS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
