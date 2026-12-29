import { Injectable } from '@nestjs/common';

export interface InviteEmailInput {
  to: string;
  fullName: string;
  role: string;
  temporaryPassword?: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Outbound notifications via Resend (email) and Slack Incoming Webhook.
 * Uses native fetch with a short timeout and never throws into committed mutations.
 */
@Injectable()
export class NotificationService {
  // shortcut: fire-and-forget HTTP delivery; move to BullMQ on Redis when delivery retries/auditing are needed
  async sendInviteEmail(input: InviteEmailInput): Promise<boolean> {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!apiKey) return false;

    const from = process.env.RESEND_FROM_EMAIL?.trim() || 'ERP <onboarding@resend.dev>';
    const loginUrl = `${(process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/+$/, '')}/login`;
    const pwdBlock = input.temporaryPassword
      ? `<p>Temporary password: <code>${escapeHtml(input.temporaryPassword)}</code> (you will be asked to set a new password on first sign-in).</p>`
      : '<p>Sign in with the credentials provided by your administrator.</p>';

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
        console.error(`Resend invite email failed (${res.status})`);
        return false;
      }
      return true;
    } catch (err) {
      console.error('Resend invite email error:', err);
      return false;
    }
  }

  async sendSlackAlert(text: string): Promise<boolean> {
    const webhookUrl = process.env.SLACK_WEBHOOK_URL?.trim();
    if (!webhookUrl) return false;

    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        console.error(`Slack webhook failed (${res.status})`);
        return false;
      }
      return true;
    } catch (err) {
      console.error('Slack webhook error:', err);
      return false;
    }
  }
}
