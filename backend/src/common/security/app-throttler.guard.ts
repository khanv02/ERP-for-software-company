import { ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  InjectThrottlerOptions,
  InjectThrottlerStorage,
  ThrottlerGuard,
  type ThrottlerModuleOptions,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import { getJwtSecret } from './jwt-auth.guard.js';
import { extractSessionToken } from './token.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  constructor(
    @InjectThrottlerOptions() options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storageService: ThrottlerStorage,
    @Inject(Reflector) reflector: Reflector,
  ) {
    super(options, storageService, reflector);
  }

  protected override async getTracker(req: Record<string, unknown>): Promise<string> {
    const token = extractSessionToken(
      req as { cookies?: unknown; headers?: { authorization?: unknown } },
    );
    if (token) {
      try {
        const verified = jwt.verify(token, getJwtSecret(), {
          algorithms: ['HS256'],
        }) as JwtPayload | string;
        if (
          typeof verified !== 'string' &&
          typeof verified.sub === 'string' &&
          UUID_RE.test(verified.sub)
        ) {
          return `user:${verified.sub}`;
        }
      } catch {
        // Invalid or expired JWT falls back to IP throttling below
      }
    }

    const ips = req.ips as string[] | undefined;
    if (Array.isArray(ips) && ips.length > 0 && typeof ips[0] === 'string') {
      return `ip:${ips[0]}`;
    }
    const ip = typeof req.ip === 'string' && req.ip.length > 0 ? req.ip : 'unknown';
    return `ip:${ip}`;
  }

  override async canActivate(context: ExecutionContext): Promise<boolean> {
    if (process.env.THROTTLE_ENABLED === 'false') {
      return true;
    }
    return super.canActivate(context);
  }
}
