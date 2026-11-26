import { ApiError } from './http.js';

export function str(value, field, { min = 1, max = 200, trim = true } = {}) {
  if (typeof value !== 'string') throw new ApiError(400, `${field} is required`, 'VALIDATION');
  const out = trim ? value.trim() : value;
  if (out.length < min) throw new ApiError(400, `${field} must be at least ${min} characters`, 'VALIDATION');
  if (out.length > max) throw new ApiError(400, `${field} must be at most ${max} characters`, 'VALIDATION');
  return out;
}

export function optionalStr(value, field, { max = 500 } = {}) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new ApiError(400, `${field} must be text`, 'VALIDATION');
  if (value.length > max) throw new ApiError(400, `${field} must be at most ${max} characters`, 'VALIDATION');
  return value.trim() || null;
}

export function int(value, field, { min = -2147483648, max = 2147483647, fallback } = {}) {
  if ((value === undefined || value === null || value === '') && fallback !== undefined) return fallback;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isSafeInteger(n)) throw new ApiError(400, `${field} must be a whole number`, 'VALIDATION');
  if (n < min || n > max) throw new ApiError(400, `${field} must be between ${min} and ${max}`, 'VALIDATION');
  return n;
}

export function oneOf(value, field, allowed) {
  if (!allowed.includes(value)) {
    throw new ApiError(400, `${field} must be one of: ${allowed.join(', ')}`, 'VALIDATION');
  }
  return value;
}

export function dateOnly(value, field, { required = true } = {}) {
  if (!required && (value === undefined || value === null || value === '')) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) {
    throw new ApiError(400, `${field} must be a date in YYYY-MM-DD format`, 'VALIDATION');
  }
  const d = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) {
    throw new ApiError(400, `${field} is not a valid date`, 'VALIDATION');
  }
  return value;
}

export function clientUuid(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > 64 || !/^[A-Za-z0-9-]+$/.test(value)) {
    throw new ApiError(400, 'clientUuid is invalid', 'VALIDATION');
  }
  return value;
}

export const PIN_RE = /^\d{4}$/;
