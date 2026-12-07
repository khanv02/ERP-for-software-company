import { HttpException, HttpStatus } from '@nestjs/common';
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';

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

const PG_HINT_MAP: Record<string, { status: HttpStatus; code: string }> = {
  LOCKED_RECORD: { status: HttpStatus.CONFLICT, code: 'LOCKED_RECORD' },
  PERIOD_LOCKED: { status: HttpStatus.CONFLICT, code: 'PERIOD_LOCKED' },
  ALREADY_LOCKED: { status: HttpStatus.CONFLICT, code: 'ALREADY_LOCKED' },
  PERIOD_OVERLAP: { status: HttpStatus.CONFLICT, code: 'PERIOD_OVERLAP' },
  INVALID_STATUS: { status: HttpStatus.CONFLICT, code: 'INVALID_STATUS' },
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
};

/**
 * Translate PostgREST / PostgreSQL errors (including T9 trigger/RPC hints)
 * into standardized HTTP errors.
 */
export function throwIfSupabaseError(error: PostgrestError | null): void {
  if (!error) return;

  if (error.hint && PG_HINT_MAP[error.hint]) {
    const mapped = PG_HINT_MAP[error.hint];
    throw new AppException(mapped.status, mapped.code, error.message);
  }

  switch (error.code) {
    case '23505':
      throw new AppException(HttpStatus.CONFLICT, 'DUPLICATE_RECORD', 'Record already exists', {
        detail: error.details,
      });
    case '23503':
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'INVALID_REFERENCE',
        'Referenced record does not exist',
        { detail: error.details },
      );
    case '23514':
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'CONSTRAINT_VIOLATION',
        error.message,
      );
    case '42501':
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'You do not have permission to perform this action',
      );
    case 'PGRST116':
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Record not found');
    default:
      throw new AppException(
        HttpStatus.INTERNAL_SERVER_ERROR,
        'DATABASE_ERROR',
        error.message,
      );
  }
}

export function assertNonEmptyPatch(patch: Record<string, unknown>): void {
  if (Object.keys(patch).length === 0) {
    throw new AppException(HttpStatus.BAD_REQUEST, 'EMPTY_PATCH', 'No fields provided to update');
  }
}

export async function throwStatusTransitionError(
  client: SupabaseClient,
  table: string,
  label: string,
  id: string,
  expectedStatus: string,
): Promise<never> {
  const { data: existing } = await client
    .from(table)
    .select('status')
    .eq('id', id)
    .maybeSingle();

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
