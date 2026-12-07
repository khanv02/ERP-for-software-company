import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { isUserRole } from '@erp/shared';
import type { AuthenticatedRequest } from './auth.types.js';
import { IS_PUBLIC_KEY } from './decorators.js';
import { AppException } from './errors.js';
import { SupabaseService } from './supabase.service.js';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(SupabaseService) private readonly supabase: SupabaseService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new AppException(HttpStatus.UNAUTHORIZED, 'UNAUTHORIZED', 'Missing bearer token');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new AppException(HttpStatus.UNAUTHORIZED, 'UNAUTHORIZED', 'Empty bearer token');
    }

    const admin = this.supabase.getAdminClient();
    const { data: userData, error: authError } = await admin.auth.getUser(token);
    if (authError || !userData.user) {
      throw new AppException(HttpStatus.UNAUTHORIZED, 'UNAUTHORIZED', 'Invalid or expired token');
    }

    const { data: profile, error: profileError } = await admin
      .from('profiles')
      .select('role, status, email')
      .eq('id', userData.user.id)
      .single();

    if (profileError || !profile || !isUserRole(profile.role)) {
      throw new AppException(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'User profile not provisioned');
    }

    if (profile.status === 'inactive') {
      throw new AppException(HttpStatus.FORBIDDEN, 'ACCOUNT_INACTIVE', 'User account is inactive');
    }

    req.user = {
      id: userData.user.id,
      email: profile.email ?? userData.user.email ?? '',
      role: profile.role,
      status: profile.status,
      accessToken: token,
    };

    return true;
  }
}
