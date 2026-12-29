import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  changePasswordSchema,
  loginSchema,
  type ChangePasswordInput,
  type LoginInput,
} from '@erp/shared';
import type { AuthUser } from '../../common/security/auth.types.js';
import { AllowInvited, CurrentUser, Public } from '../../common/security/decorators.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import {
  AuthService,
  getClearSessionCookieOptions,
  getSessionCookieOptions,
} from './auth.service.js';

@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(body);
    res.cookie(this.authService.getCookieName(), result.token, getSessionCookieOptions());
    return {
      data: {
        user: result.user,
        requiresPasswordChange: result.requiresPasswordChange,
      },
    };
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const cookieToken = (req.cookies as Record<string, unknown> | undefined)?.[
      this.authService.getCookieName()
    ];
    const authHeader = req.headers.authorization;
    const token =
      typeof cookieToken === 'string' && cookieToken.trim().length > 0
        ? cookieToken.trim()
        : typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
          ? authHeader.slice(7).trim()
          : null;

    await this.authService.revokeToken(token);
    res.clearCookie(this.authService.getCookieName(), getClearSessionCookieOptions());
    return { data: { ok: true } };
  }

  @AllowInvited()
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordInput,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.changePassword(user, body);
    res.cookie(this.authService.getCookieName(), result.token, getSessionCookieOptions());
    return {
      data: {
        user: result.user,
      },
    };
  }
}
