import { Injectable } from '@nestjs/common';
import { logError } from '../observability/logger.js';

export interface InviteEmailInput {
  to: string;
  fullName: string;
  role: string;
  temporaryPassword?: string;
}

export type DeliveryOutcome = 'delivered' | 'unconfigured' | 'retryable' | 'permanent';

export interface DeliveryResult {
  outcome: DeliveryOutcome;
  error?: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function classifyHttpStatus(status: number): DeliveryOutcome {
  if (status >= 200 && status < 300) return 'delivered';
  if (status === 408 || status === 429 || status >= 500) return 'retryable';
  return 'permanent';
}

/**
 * Outbound notifications via Resend (email) and Slack Incoming Webhook.
 * Uses native fetch with a short timeout and returns structured delivery outcomes
 * for the PostgreSQL transactional outbox worker.
 */
@Injectable()
export class NotificationService {
  async deliverInviteEmail(input: InviteEmailInput): Promise<DeliveryResult> {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!apiKey) {
      return { outcome: 'unconfigured', error: 'RESEND_API_KEY not configured' };
    }

    const from = process.env.RESEND_FROM_EMAIL?.trim() || 'ERP <onboarding@resend.dev>';
    const loginUrl = `${(process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/+$/, '')}/login`;
    const pwdBlock = input.temporaryPassword
      ? `<p>Temporary password: <code>${escapeHtml(input.temporaryPassword)}</code> (you will be asked to set a new password on first sign-in).</p>`
      : '<p>Sign in with the credentials provided by your administrator. You will be asked to set a new password on first sign-in.</p>';

    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [input.to],
          subject: 'Your ERP account has been provisioned',
          html: `<p>Hello ${escapeHtml(input.fullName)},</p><p>An ERP account with role <strong>${escapeHtml(input.role)}</strong> has been created for <code>${escapeHtml(input.to)}</code>.</p>${pwdBlock}<p><a href="${escapeHtml(loginUrl)}">Sign in to ERP</a></p>`,
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        const outcome = classifyHttpStatus(res.status);
        logError('notification.resend_failed', { status: res.status, outcome });
        return { outcome, error: `Resend HTTP ${res.status}` };
      }
      return { outcome: 'delivered' };
    } catch (err) {
      logError('notification.resend_error', { err });
      return {
        outcome: 'retryable',
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async sendInviteEmail(input: InviteEmailInput): Promise<boolean> {
    const result = await this.deliverInviteEmail(input);
    return result.outcome === 'delivered';
  }

  async deliverSlackAlert(text: string): Promise<DeliveryResult> {
    const webhookUrl = process.env.SLACK_WEBHOOK_URL?.trim();
    if (!webhookUrl) {
      return { outcome: 'unconfigured', error: 'SLACK_WEBHOOK_URL not configured' };
    }

    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        const outcome = classifyHttpStatus(res.status);
        logError('notification.slack_failed', { status: res.status, outcome });
        return { outcome, error: `Slack HTTP ${res.status}` };
      }
      return { outcome: 'delivered' };
    } catch (err) {
      logError('notification.slack_error', { err });
      return {
        outcome: 'retryable',
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async sendSlackAlert(text: string): Promise<boolean> {
    const result = await this.deliverSlackAlert(text);
    return result.outcome === 'delivered';
  }
}
