import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export function signSession(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      name: user.name,
      scope: 'session',
    },
    config.jwtSecret,
    { expiresIn: `${config.sessionHours}h`, issuer: 'stockpilot' },
  );
}

export function signAdmin(user, minutes = config.adminSessionMinutes, pinVersion = '1') {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      name: user.name,
      scope: 'admin',
      pv: String(pinVersion),
    },
    config.jwtSecret,
    { expiresIn: `${minutes}m`, issuer: 'stockpilot' },
  );
}

export function verifyToken(token) {
  return jwt.verify(token, config.jwtSecret, { issuer: 'stockpilot' });
}
