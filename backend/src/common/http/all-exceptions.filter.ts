import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import type { ApiError } from '@erp/shared';
import { logError } from '../observability/logger.js';
import { getRequestId } from '../observability/request-context.js';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    if (res.headersSent) return;

    const requestId = getRequestId();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();

      if (isApiErrorBody(body)) {
        res.status(status).json({
          error: {
            ...body.error,
            ...(requestId ? { requestId } : {}),
          },
        });
        return;
      }

      const message =
        typeof body === 'string'
          ? body
          : ((body as { message?: string | string[] }).message ?? exception.message);

      const payload: ApiError = {
        error: {
          code: statusToCode(status),
          message: Array.isArray(message) ? message.join('; ') : String(message),
          ...(requestId ? { requestId } : {}),
        },
      };
      res.status(status).json(payload);
      return;
    }

    logError('http.unhandled_exception', { err: exception });
    const payload: ApiError = {
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Internal server error',
        ...(requestId ? { requestId } : {}),
      },
    };
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json(payload);
  }
}

function isApiErrorBody(body: unknown): body is ApiError {
  return (
    typeof body === 'object' &&
    body !== null &&
    'error' in body &&
    typeof (body as ApiError).error?.code === 'string'
  );
}

function statusToCode(status: number): string {
  switch (status) {
    case HttpStatus.BAD_REQUEST:
      return 'BAD_REQUEST';
    case HttpStatus.UNAUTHORIZED:
      return 'UNAUTHORIZED';
    case HttpStatus.FORBIDDEN:
      return 'FORBIDDEN';
    case HttpStatus.NOT_FOUND:
      return 'NOT_FOUND';
    case HttpStatus.CONFLICT:
      return 'CONFLICT';
    case HttpStatus.UNPROCESSABLE_ENTITY:
      return 'UNPROCESSABLE_ENTITY';
    case HttpStatus.TOO_MANY_REQUESTS:
      return 'TOO_MANY_REQUESTS';
    default:
      return 'HTTP_ERROR';
  }
}
