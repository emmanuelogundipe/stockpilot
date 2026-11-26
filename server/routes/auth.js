import { Router } from 'express';
import { get, getSetting, run, setSetting } from '../db/index.js';
import { config, DEFAULT_ADMIN_PIN } from '../config.js';
import { ApiError, asyncHandler, badRequest, unauthorized } from '../lib/http.js';
import { hashSecret, verifySecret, dummyHash } from '../lib/password.js';
import { signAdmin, signSession } from '../lib/jwt.js';
import { rateLimit } from '../lib/rate-limit.js';
import { PIN_RE, str } from '../lib/validate.js';
import { publicUser, requireAdmin, requireEmployee, requireOwner, writeAudit } from '../middleware/auth.js';

export const authRouter = Router();

const BUSINESS_SETTING_KEYS = [
  'business_name',
  'business_address',
  'business_phone',
  'business_email',
  'currency',
  'receipt_footer',
  'admin_session_minutes',
];

async function businessSettings() {
  const map = await getSettingsMap();
  return {
    name: map.business_name || config.appName,
    address: map.business_address,
    phone: map.business_phone,
    email: map.business_email,
    currency: map.currency || config.defaultCurrency,
    receiptFooter: map.receipt_footer,
    adminSessionMinutes: Math.min(60, Math.max(1, Number(map.admin_session_minutes) || config.adminSessionMinutes)),
  };
}

async function getSettingsMap() {
  const map = {};
  for (const key of BUSINESS_SETTING_KEYS) map[key] = await getSetting(key, '');
  return map;
}

async function verifyAdminPin(pin) {
  const stored = await getSetting('admin_pin_hash', null);
  if (!stored) return pin === DEFAULT_ADMIN_PIN;
  return verifySecret(pin, stored);
}

async function adminPayload(user) {
  const settings = await businessSettings();
  const minutes = settings.adminSessionMinutes;
  const version = await getSetting('admin_pin_version', '1');
  const token = signAdmin(user, minutes, version);
  return {
    adminToken: token,
    expiresAt: new Date(Date.now() + minutes * 60_000).toISOString(),
    sessionMinutes: minutes,
  };
}

authRouter.post(
  '/login',
  rateLimit({ windowMs: 15 * 60_000, max: config.isProduction ? 12 : 200, keyPrefix: 'login' }),
  asyncHandler(async (req, res) => {
    const email = str(req.body?.email, 'Email', { max: 200 }).toLowerCase();
    const password = str(req.body?.password, 'Password', { max: 200 });

    const user = await get('SELECT * FROM users WHERE email = :email', { email });
    const valid = user
      ? await verifySecret(password, user.password_hash)
      : await verifySecret(password, dummyHash());

    if (!user || !valid) {
      throw unauthorized('Email or password is incorrect', 'INVALID_CREDENTIALS');
    }
    if (!user.active) {
      throw unauthorized('This account has been deactivated. Contact the owner.', 'ACCOUNT_DISABLED');
    }

    await run(`UPDATE users SET last_login_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = :id`, {
      id: user.id,
    });
    await writeAudit(user, 'login', 'user', user.id);

    res.json({
      token: signSession(user),
      user: publicUser(user),
      settings: await businessSettings(),
      adminAvailable: user.role === 'owner' || user.role === 'manager',
    });
  }),
);

authRouter.get(
  '/me',
  requireEmployee,
  asyncHandler(async (req, res) => {
    res.json({
      user: publicUser(req.user),
      settings: await businessSettings(),
      adminAvailable: req.user.role === 'owner' || req.user.role === 'manager',
      adminUnlocked: req.authScope === 'admin',
    });
  }),
);

authRouter.post(
  '/admin/unlock',
  rateLimit({ windowMs: 10 * 60_000, max: config.isProduction ? 8 : 200, keyPrefix: 'unlock' }),
  requireEmployee,
  asyncHandler(async (req, res) => {
    if (!['owner', 'manager'].includes(req.user.role)) {
      throw new ApiError(403, 'This account cannot unlock admin views', 'ROLE_FORBIDDEN');
    }
    const pin = String(req.body?.pin ?? '');
    if (!PIN_RE.test(pin)) throw badRequest('Enter your 4-digit PIN', 'INVALID_PIN');
    const ok = await verifyAdminPin(pin);
    if (!ok) {
      await writeAudit(req.user, 'admin_unlock_failed', 'user', req.user.id);
      throw unauthorized('Incorrect PIN. Try again.', 'INVALID_PIN');
    }
    const payload = await adminPayload(req.user);
    await writeAudit(req.user, 'admin_unlock', 'user', req.user.id);
    res.json({ ...payload, user: publicUser(req.user) });
  }),
);

authRouter.post(
  '/admin/refresh',
  requireAdmin(['owner', 'manager']),
  asyncHandler(async (req, res) => {
    const payload = await adminPayload(req.user);
    res.json(payload);
  }),
);

authRouter.post(
  '/admin/lock',
  requireAdmin(['owner', 'manager']),
  asyncHandler(async (req, res) => {
    await writeAudit(req.user, 'admin_lock', 'user', req.user.id);
    res.json({ locked: true });
  }),
);

authRouter.post(
  '/admin/change-pin',
  requireOwner,
  asyncHandler(async (req, res) => {
    const currentPin = String(req.body?.currentPin ?? '');
    const newPin = String(req.body?.newPin ?? '');
    if (!PIN_RE.test(currentPin) || !PIN_RE.test(newPin)) {
      throw badRequest('Both the current and new PIN must be exactly 4 digits', 'INVALID_PIN');
    }
    if (currentPin === newPin) throw badRequest('Choose a PIN that is different from the current one', 'INVALID_PIN');
    if (!(await verifyAdminPin(currentPin))) {
      throw unauthorized('Current PIN is incorrect', 'INVALID_PIN');
    }
    const weak = ['0000', '1111', '2222', '3333', '4444', '5555', '6666', '7777', '8888', '9999', '1234', '4321'];
    if (weak.includes(newPin)) {
      throw badRequest('That PIN is too easy to guess. Choose another 4-digit code.', 'WEAK_PIN');
    }
    await setSetting('admin_pin_hash', await hashSecret(newPin));
    await setSetting('admin_pin_version', String(Number(await getSetting('admin_pin_version', '1')) + 1));
    await writeAudit(req.user, 'admin_pin_changed', 'settings', null);
    res.json({ ok: true });
  }),
);

export { businessSettings };
