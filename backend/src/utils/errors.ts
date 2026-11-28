export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, message: string, code = 'APP_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const Errors = {
  badRequest: (msg: string, code = 'BAD_REQUEST') => new AppError(400, msg, code),
  unauthorized: (msg = 'Authentication required', code = 'UNAUTHORIZED') =>
    new AppError(401, msg, code),
  forbidden: (msg = 'Access denied', code = 'FORBIDDEN') => new AppError(403, msg, code),
  notFound: (msg = 'Resource not found', code = 'NOT_FOUND') => new AppError(404, msg, code),
  conflict: (msg: string, code = 'CONFLICT') => new AppError(409, msg, code),
  tooManyRequests: (msg = 'Too many requests, please try again later') =>
    new AppError(429, msg, 'RATE_LIMITED'),
};
