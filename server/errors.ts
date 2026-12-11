import type { ApiErrorBody, ErrorCode } from '../shared/types.js';

const STATUS_BY_CODE: Record<ErrorCode, number> = {
  BAD_REQUEST: 400,
  INVALID_JSON: 400,
  UNAUTHORIZED: 401,
  TOKEN_INVALID: 401,
  SESSION_RESET: 401,
  FORBIDDEN: 403,
  ROOM_NOT_FOUND: 404,
  DECK_NOT_FOUND: 404,
  SLIDE_NOT_FOUND: 404,
  SUBMISSION_NOT_FOUND: 404,
  FOLDER_NOT_FOUND: 404,
  ROOM_NOT_LIVE: 409,
  SLIDE_NOT_ACTIVE: 409,
  VOTING_LOCKED: 409,
  ALREADY_ANSWERED: 409,
  SUBMISSION_LIMIT_REACHED: 409,
  DUPLICATE_ENTRY: 409,
  VERSION_CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  INVALID_CHOICE: 422,
  TOO_MANY_CHOICES: 422,
  TEXT_EMPTY: 422,
  TEXT_TOO_LONG: 422,
  NAME_INVALID: 422,
  VALIDATION_FAILED: 422,
  RATE_LIMITED: 429,
  ROOM_FULL: 503,
  SERVER_BUSY: 503,
  ADMIN_PIN_REQUIRED: 503,
  USER_NOT_FOUND: 404,
  EMAIL_TAKEN: 409,
  USERNAME_TAKEN: 409,
  INVALID_CREDENTIALS: 401,
  ALREADY_COLLABORATOR: 409,
  INTERNAL: 500,
};

export function statusForErrorCode(code: ErrorCode): number {
  return STATUS_BY_CODE[code] ?? 500;
}

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly field?: string;
  readonly details?: unknown;
  readonly retryAfterS?: number;

  constructor(
    code: ErrorCode,
    message: string,
    opts?: {
      status?: number;
      field?: string;
      details?: unknown;
      retryAfterS?: number;
    },
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = opts?.status ?? statusForErrorCode(code);
    this.field = opts?.field;
    this.details = opts?.details;
    this.retryAfterS = opts?.retryAfterS;
  }

  toBody(): ApiErrorBody {
    const error: ApiErrorBody['error'] = {
      code: this.code,
      message: this.message,
    };
    if (this.field !== undefined) error.field = this.field;
    if (this.details !== undefined) error.details = this.details;
    return { ok: false, error };
  }
}
