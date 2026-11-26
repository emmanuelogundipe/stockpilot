export class ApiError extends Error {
  constructor(status, message, code = 'ERROR', details = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message, details) => new ApiError(400, message, 'VALIDATION', details);
export const unauthorized = (message = 'Authentication required', code = 'UNAUTHORIZED') =>
  new ApiError(401, message, code);
export const forbidden = (message = 'You do not have permission to do that', code = 'FORBIDDEN') =>
  new ApiError(403, message, code);
export const notFound = (message = 'Not found') => new ApiError(404, message, 'NOT_FOUND');
export const conflict = (message) => new ApiError(409, message, 'CONFLICT');

export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}
