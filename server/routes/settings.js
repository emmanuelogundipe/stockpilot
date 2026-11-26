import { Router } from 'express';
import { all, get, getSettings, run, setSetting } from '../db/index.js';
import { config } from '../config.js';
import { asyncHandler, badRequest, conflict, notFound } from '../lib/http.js';
import { hashSecret, verifySecret } from '../lib/password.js';
import { int, oneOf, optionalStr, str } from '../lib/validate.js';
import { publicUser, requireAdmin, requireEmployee, requireOwner, writeAudit } from '../middleware/auth.js';

export const settingsRouter = Router();

async function readSettings() {
  const values = await getSettings();
  return {
    businessName: values.business_name || 'StockPilot',
    businessAddress: values.business_address || '',
    businessPhone: values.business_phone || '',
    businessEmail: values.business_email || '',
    currency: values.currency || config.defaultCurrency,
    receiptFooter: values.receipt_footer || '',
    adminSessionMinutes: Math.min(60, Math.max(1, Number(values.admin_session_minutes) || config.adminSessionMinutes)),
  };
}

settingsRouter.get(
  '/settings',
  requireEmployee,
  asyncHandler(async (req, res) => {
    const settings = await readSettings();
    let pinIsDefault;
    if (req.user.role === 'owner') {
      const stored = (await getSettings()).admin_pin_hash;
      pinIsDefault = stored ? await verifySecret('5588', stored) : true;
    }
    res.json({ settings, pinIsDefault });
  }),
);

settingsRouter.patch(
  '/settings',
  requireOwner,
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const updates = {};

    if (body.businessName !== undefined) updates.business_name = str(body.businessName, 'Business name', { max: 120 });
    if (body.businessAddress !== undefined)
      updates.business_address = optionalStr(body.businessAddress, 'Address', { max: 240 }) || '';
    if (body.businessPhone !== undefined)
      updates.business_phone = optionalStr(body.businessPhone, 'Phone', { max: 40 }) || '';
    if (body.businessEmail !== undefined)
      updates.business_email = optionalStr(body.businessEmail, 'Email', { max: 160 }) || '';
    if (body.currency !== undefined) {
      const currency = str(body.currency, 'Currency', { max: 3 }).toUpperCase();
      if (!/^[A-Z]{3}$/.test(currency)) throw badRequest('Currency must be a 3-letter ISO code');
      updates.currency = currency;
    }
    if (body.receiptFooter !== undefined)
      updates.receipt_footer = optionalStr(body.receiptFooter, 'Receipt footer', { max: 400 }) || '';
    if (body.adminSessionMinutes !== undefined) {
      updates.admin_session_minutes = String(int(body.adminSessionMinutes, 'Admin session minutes', { min: 5, max: 60 }));
    }

    if (!Object.keys(updates).length) throw conflict('No settings were provided');
    for (const [key, value] of Object.entries(updates)) await setSetting(key, value);
    await writeAudit(req.user, 'settings_updated', 'settings', null, { keys: Object.keys(updates) });
    res.json({ settings: await readSettings() });
  }),
);

settingsRouter.get(
  '/staff',
  requireOwner,
  asyncHandler(async (_req, res) => {
    const rows = await all(
      `SELECT id, name, email, role, staff_code, phone, active, last_login_at, created_at
       FROM users ORDER BY role = 'owner' DESC, name ASC`,
    );
    res.json({ staff: rows.map(publicUser) });
  }),
);

async function generateStaffCode(role) {
  const prefix = role === 'owner' ? 'OWN' : role === 'manager' ? 'MGR' : 'CSH';
  for (let i = 1; i < 1000; i += 1) {
    const code = `${prefix}-${String(i).padStart(3, '0')}`;
    if (!(await get('SELECT id FROM users WHERE staff_code = :code', { code }))) return code;
  }
  return `${prefix}-${Date.now().toString().slice(-6)}`;
}

settingsRouter.post(
  '/staff',
  requireOwner,
  asyncHandler(async (req, res) => {
    const name = str(req.body?.name, 'Full name', { max: 120 });
    const email = str(req.body?.email, 'Email', { max: 200 }).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw badRequest('Enter a valid email address');
    const password = str(req.body?.password, 'Password', { min: 8, max: 200 });
    const role = oneOf(req.body?.role || 'cashier', 'Role', ['cashier', 'manager']);
    const phone = optionalStr(req.body?.phone, 'Phone', { max: 40 });
    if (await get('SELECT id FROM users WHERE email = :email', { email })) {
      throw conflict('An account with this email already exists');
    }
    const staffCode = await generateStaffCode(role);
    const result = await run(
      `INSERT INTO users (name, email, password_hash, role, staff_code, phone)
       VALUES (:name, :email, :hash, :role, :staffCode, :phone)`,
      { name, email, hash: await hashSecret(password), role, staffCode, phone },
    );
    const id = Number(result.lastInsertRowid);
    await writeAudit(req.user, 'staff_created', 'user', id, { role, staffCode });
    res.status(201).json({ staff: publicUser(await get('SELECT * FROM users WHERE id = :id', { id })) });
  }),
);

settingsRouter.patch(
  '/staff/:id',
  requireOwner,
  asyncHandler(async (req, res) => {
    const id = int(req.params.id, 'Staff id', { min: 1 });
    const existing = await get('SELECT * FROM users WHERE id = :id', { id });
    if (!existing) throw notFound('Staff member not found');

    const body = req.body || {};
    const updates = {};
    if (body.name !== undefined) updates.name = str(body.name, 'Full name', { max: 120 });
    if (body.phone !== undefined) updates.phone = optionalStr(body.phone, 'Phone', { max: 40 });
    if (body.role !== undefined) updates.role = oneOf(body.role, 'Role', ['manager', 'cashier']);
    if (body.active !== undefined) updates.active = body.active ? 1 : 0;
    if (body.password !== undefined)
      updates.password_hash = await hashSecret(str(body.password, 'Password', { min: 8, max: 200 }));

    if (!Object.keys(updates).length) throw conflict('No staff fields were provided');
    if (existing.role === 'owner') {
      if (updates.active === 0) throw conflict('The owner account cannot be deactivated');
      if (updates.role) throw conflict('The owner account role cannot be changed');
    }
    if (updates.active === 0) {
      const activeOwners = await get(`SELECT COUNT(*) AS count FROM users WHERE role = 'owner' AND active = 1`);
      if (existing.role === 'owner' && activeOwners.count <= 1) {
        throw conflict('At least one active owner account is required');
      }
      if (existing.id === req.user.id) throw conflict('You cannot deactivate your own account');
    }

    const sets = Object.keys(updates).map((key) => `${key} = :${key}`);
    await run(`UPDATE users SET ${sets.join(', ')} WHERE id = :id`, { ...updates, id });
    await writeAudit(req.user, 'staff_updated', 'user', id, { fields: Object.keys(updates) });
    res.json({ staff: publicUser(await get('SELECT * FROM users WHERE id = :id', { id })) });
  }),
);

settingsRouter.get(
  '/admin/backup',
  requireOwner,
  asyncHandler(async (_req, res) => {
    const safeSettings = { ...(await getSettings()) };
    delete safeSettings.admin_pin_hash;
    const backup = {
      exportedAt: new Date().toISOString(),
      version: 1,
      business: await readSettings(),
      settings: safeSettings,
      users: await all(
        `SELECT id, name, email, role, staff_code, phone, active, last_login_at, created_at FROM users ORDER BY id`,
      ),
      products: await all('SELECT * FROM products ORDER BY id'),
      sales: await all('SELECT * FROM sales ORDER BY id'),
      saleItems: await all('SELECT * FROM sale_items ORDER BY id'),
      expenses: await all('SELECT * FROM expenses ORDER BY id'),
      stockMovements: await all('SELECT * FROM stock_movements ORDER BY id'),
    };
    const filename = `stockpilot-backup-${new Date().toISOString().slice(0, 10)}.json`;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(JSON.stringify(backup, null, 2));
  }),
);
