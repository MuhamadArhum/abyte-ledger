/** Application-level error carrying an HTTP status, stable code and optional field errors. */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldErrors?: Record<string, string[]>;

  constructor(status: number, code: string, message: string, fieldErrors?: Record<string, string[]>) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

export function badRequest(message: string, fieldErrors?: Record<string, string[]>, code = 'VALIDATION_ERROR') {
  return new AppError(400, code, message, fieldErrors);
}

export function notFound(message = 'The requested record was not found.') {
  return new AppError(404, 'NOT_FOUND', message);
}

export function conflict(message: string, code = 'CONFLICT') {
  return new AppError(409, code, message);
}

export function forbidden(message = 'Request blocked by security policy.', code = 'FORBIDDEN') {
  return new AppError(403, code, message);
}

export function payloadTooLarge(message = 'Request body is too large.') {
  return new AppError(413, 'PAYLOAD_TOO_LARGE', message);
}

export function unprocessable(message: string, fieldErrors?: Record<string, string[]>) {
  return new AppError(422, 'UNPROCESSABLE_ENTITY', message, fieldErrors);
}
