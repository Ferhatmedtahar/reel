import type { ErrorCode } from '@app/shared';

export type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500;

/** Throw these anywhere. The exception filter is the only thing that turns them into responses. */
export class AppException extends Error {
  constructor(
    readonly status: ErrorStatus,
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class BadRequestException extends AppException {
  constructor(message = 'Bad request', details?: unknown) {
    super(400, 'bad_request', message, details);
  }
}

export class ValidationException extends AppException {
  constructor(details: unknown) {
    super(400, 'validation_failed', 'Validation failed', details);
  }
}

export class UnauthorizedException extends AppException {
  constructor(message = 'Authentication required') {
    super(401, 'unauthorized', message);
  }
}

export class ForbiddenException extends AppException {
  constructor(message = 'Forbidden') {
    super(403, 'forbidden', message);
  }
}

export class NotFoundException extends AppException {
  constructor(message = 'Not found') {
    super(404, 'not_found', message);
  }
}

export class ConflictException extends AppException {
  constructor(message = 'Conflict') {
    super(409, 'conflict', message);
  }
}

export class RateLimitException extends AppException {
  constructor(readonly retryAfterSeconds: number) {
    super(429, 'rate_limited', 'Too many requests');
  }
}

export class PayloadTooLargeException extends AppException {
  constructor(message = 'Payload too large') {
    super(413, 'payload_too_large', message);
  }
}
