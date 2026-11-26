import { get, getSetting, run } from '../db/index.js';
import { verifyToken } from '../lib/jwt.js';
import { asyncHandler, forbidden, unauthorized } from '../lib/http.js';

function bearer(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

export function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    staffCode: row.staff_code,
    phone: row.phone,
    active: Boolean(row.active),
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
  };
}

async function loadUser(payload) {
  const user = await get(
    `SELECT id, name, email, role, staff_code, phone, active, last_login_at, created_at
     FROM users WHERE id = :id`,
    { id: payload.sub },
  );
  if (!user) throw unauthorized('This account no longer exists', 'ACCOUNT_DISABLED');
  if (!user.active) throw unauthorized('This account has been deactivated', 'ACCOUNT_DISABLED');
  return user;
}

async function authenticate(req) {
  const token = bearer(req);
  if (!token) throw unauthorized('Please sign in to continue');
  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    throw unauthorized('Your session has expired. Please sign in again.', 'SESSION_EXPIRED');
  }
  if (payload.scope === 'admin') {
    const version = await getSetting('admin_pin_version', '1');
    if (String(payload.pv ?? '') !== String(version)) {
      throw unauthorized('Admin session ended. Enter your owner PIN again.', 'ADMIN_LOCKED');
    }
  } else if (payload.scope !== 'session') {
    throw unauthorized('Invalid session token');
  }
  const user = await loadUser(payload);
  req.user = user;
  req.authScope = payload.scope;
  req.tokenPayload = payload;
  return user;
}

/** Any signed-in employee: session or unlocked admin token. */
export const requireEmployee = asyncHandler(async (req, _res, next) => {
  await authenticate(req);
  next();
});

/** Owner/manager only, and only with an unlocked admin (PIN) token. */
export function requireAdmin(roles = ['owner', 'manager']) {
  return asyncHandler(async (req, _res, next) => {
    const user = await authenticate(req);
    if (req.authScope !== 'admin') {
      throw unauthorized('Owner verification required. Enter your 4-digit PIN to continue.', 'ADMIN_LOCKED');
    }
    if (!roles.includes(user.role)) {
      throw forbidden('Your role does not have access to this area.', 'ROLE_FORBIDDEN');
    }
    next();
  });
}

export const requireOwner = requireAdmin(['owner']);

export async function writeAudit(actor, action, entity, entityId = null, meta = null) {
  await run(
    `INSERT INTO audit_logs (actor_id, actor_name, action, entity, entity_id, meta)
     VALUES (:actorId, :actorName, :action, :entity, :entityId, :meta)`,
    {
      actorId: actor?.id ?? null,
      actorName: actor?.name ?? 'System',
      action,
      entity,
      entityId: entityId === null ? null : String(entityId),
      meta: meta ? JSON.stringify(meta) : null,
    },
  );
}
