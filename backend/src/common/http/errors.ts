import { HttpException, HttpStatus } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { logError } from '../observability/logger.js';

export class AppException extends HttpException {
  constructor(
    status: HttpStatus,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super({ error: { code, message, ...(details !== undefined ? { details } : {}) } }, status);
  }
}

export interface PgErrorLike {
  code?: string;
  hint?: string;
  message?: string;
  detail?: string;
  constraint?: string;
}

const PG_HINT_MAP: Record<string, { status: HttpStatus; code: string }> = {
  LOCKED_RECORD: { status: HttpStatus.CONFLICT, code: 'LOCKED_RECORD' },
  PERIOD_LOCKED: { status: HttpStatus.CONFLICT, code: 'PERIOD_LOCKED' },
  ALREADY_LOCKED: { status: HttpStatus.CONFLICT, code: 'ALREADY_LOCKED' },
  PERIOD_OVERLAP: { status: HttpStatus.CONFLICT, code: 'PERIOD_OVERLAP' },
  INVALID_STATUS: { status: HttpStatus.CONFLICT, code: 'INVALID_STATUS' },
  PENDING_ITEMS_EXIST: { status: HttpStatus.CONFLICT, code: 'PENDING_ITEMS_EXIST' },
  SELF_APPROVAL_FORBIDDEN: { status: HttpStatus.FORBIDDEN, code: 'SELF_APPROVAL_FORBIDDEN' },
  AUDIT_LOG_IMMUTABLE: { status: HttpStatus.FORBIDDEN, code: 'AUDIT_LOG_IMMUTABLE' },
  NOT_FOUND: { status: HttpStatus.NOT_FOUND, code: 'NOT_FOUND' },
  INSUFFICIENT_LEAVE: { status: HttpStatus.UNPROCESSABLE_ENTITY, code: 'INSUFFICIENT_LEAVE' },
  UNBALANCED_JOURNAL: { status: HttpStatus.UNPROCESSABLE_ENTITY, code: 'UNBALANCED_JOURNAL' },
  MISSING_CONTROL_ACCOUNT: {
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    code: 'MISSING_CONTROL_ACCOUNT',
  },
  INVALID_OFFSET_ACCOUNT: {
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    code: 'INVALID_OFFSET_ACCOUNT',
  },
  INACTIVE_ACCOUNT: {
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    code: 'INACTIVE_ACCOUNT',
  },
  NO_BILLABLE_TIMESHEETS: {
    status: HttpStatus.CONFLICT,
    code: 'NO_BILLABLE_TIMESHEETS',
  },
  INVALID_BILLING_RATE: {
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    code: 'INVALID_BILLING_RATE',
  },
  INVALID_DATE_RANGE: {
    status: HttpStatus.BAD_REQUEST,
    code: 'INVALID_DATE_RANGE',
  },
  SYSTEM_ROLE_PROTECTED: {
    status: HttpStatus.CONFLICT,
    code: 'SYSTEM_ROLE_PROTECTED',
  },
  ROLE_IN_USE: {
    status: HttpStatus.CONFLICT,
    code: 'ROLE_IN_USE',
  },
};

function isPgErrorLike(err: unknown): err is PgErrorLike {
  return (
    typeof err === 'object' &&
    err !== null &&
    ('code' in err || 'hint' in err)
  );
}

/**
 * Translate PostgreSQL (`pg`) errors (including P0001 trigger/RPC hints)
 * into standardized HTTP errors without leaking raw DB messages on 500s.
 */
export function handlePgError(error: unknown): never {
  if (error instanceof HttpException) {
    throw error;
  }

  if (isPgErrorLike(error)) {
    if (error.hint && PG_HINT_MAP[error.hint]) {
      const mapped = PG_HINT_MAP[error.hint];
      throw new AppException(
        mapped.status,
        mapped.code,
        error.message || 'Business rule violation',
      );
    }

    switch (error.code) {
      case '23505':
        throw new AppException(
          HttpStatus.CONFLICT,
          'DUPLICATE_RECORD',
          'Record already exists',
        );
      case '23503':
        throw new AppException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'INVALID_REFERENCE',
          'Referenced record does not exist',
        );
      case '23514':
        throw new AppException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'CONSTRAINT_VIOLATION',
          'Input violates a database domain constraint',
        );
      case '23502':
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'MISSING_REQUIRED_FIELD',
          'A required field is missing',
        );
      case '22007':
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'INVALID_INPUT_FORMAT',
          'Invalid date or timestamp format',
        );
      case '22008':
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'INVALID_DATE_VALUE',
          'Date or numeric value out of range',
        );
      case '22P02':
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'INVALID_INPUT_SYNTAX',
          'Invalid identifier or input syntax',
        );
      case '42501':
        throw new AppException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'You do not have permission to perform this action',
        );
      case '40001':
        throw new AppException(
          HttpStatus.CONFLICT,
          'SERIALIZATION_FAILURE',
          'Concurrent modification conflict; please retry',
        );
      case '40P01':
        throw new AppException(
          HttpStatus.CONFLICT,
          'DEADLOCK_DETECTED',
          'Concurrent update conflict; please retry',
        );
      case '55P03':
        throw new AppException(
          HttpStatus.CONFLICT,
          'LOCK_TIMEOUT',
          'Resource is locked by another operation; please retry',
        );
      case '57014':
        throw new AppException(
          HttpStatus.GATEWAY_TIMEOUT,
          'QUERY_TIMEOUT',
          'Database query timed out; please narrow your request and retry',
        );
      default:
        break;
    }
  }

  logError('db.unhandled_error', { err: error });
  throw new AppException(
    HttpStatus.INTERNAL_SERVER_ERROR,
    'DATABASE_ERROR',
    'Internal database error',
  );
}

export function assertNonEmptyPatch(patch: Record<string, unknown>): void {
  if (Object.keys(patch).length === 0) {
    throw new AppException(HttpStatus.BAD_REQUEST, 'EMPTY_PATCH', 'No fields provided to update');
  }
}

const ALLOWED_STATUS_TABLES = new Set([
  'leave_requests',
  'timesheets',
  'invoices',
  'payroll_periods',
  'journal_entries',
]);

export async function throwStatusTransitionError(
  client: PoolClient,
  table: string,
  label: string,
  id: string,
  expectedStatus: string,
): Promise<never> {
  if (!ALLOWED_STATUS_TABLES.has(table)) {
    throw new AppException(HttpStatus.INTERNAL_SERVER_ERROR, 'INTERNAL_ERROR', 'Invalid table');
  }

  const res = await client.query<{ status: string }>(
    `SELECT status FROM public.${table} WHERE id = $1`,
    [id],
  );
  const existing = res.rows[0];

  if (!existing) {
    throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', `${label} not found`);
  }
  if (existing.status === 'locked') {
    throw new AppException(
      HttpStatus.CONFLICT,
      'LOCKED_RECORD',
      `Locked ${label.toLowerCase()} cannot be modified`,
    );
  }
  throw new AppException(
    HttpStatus.CONFLICT,
    'INVALID_STATUS',
    `${label} must be in ${expectedStatus} status`,
  );
}
