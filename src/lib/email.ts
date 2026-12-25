export interface EmailDeliveryResult {
  sent: boolean;
  provider: string;
  reason?: string;
}

export interface VerificationEmailPayload {
  to: string;
  name: string;
  verificationUrl: string;
}

export interface PasswordResetEmailPayload {
  to: string;
  name: string;
  resetUrl: string;
}

export interface EmailProvider {
  readonly name: string;
  sendVerificationEmail(payload: VerificationEmailPayload): Promise<EmailDeliveryResult>;
  sendPasswordResetEmail(payload: PasswordResetEmailPayload): Promise<EmailDeliveryResult>;
}

export function isEmailProviderConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim());
}

class ResendEmailProvider implements EmailProvider {
  readonly name = 'resend';

  private async send(to: string, subject: string, html: string): Promise<EmailDeliveryResult> {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    const from = process.env.EMAIL_FROM?.trim();
    if (!apiKey || !from) {
      return {
        sent: false,
        provider: this.name,
        reason: 'Missing RESEND_API_KEY or EMAIL_FROM.',
      };
    }

    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from, to: [to], subject, html }),
        signal: AbortSignal.timeout(8000),
      });

      if (!res.ok) {
        return {
          sent: false,
          provider: this.name,
          reason: `Provider returned HTTP ${res.status}.`,
        };
      }

      return { sent: true, provider: this.name };
    } catch (err) {
      const isTimeout =
        err instanceof Error &&
        (err.name === 'TimeoutError' || err.name === 'AbortError');
      return {
        sent: false,
        provider: this.name,
        reason: isTimeout
          ? 'Email provider request timed out.'
          : 'Email provider request failed.',
      };
    }
  }

  async sendVerificationEmail(payload: VerificationEmailPayload): Promise<EmailDeliveryResult> {
    const html = `
      <div style="font-family:system-ui,-apple-system,sans-serif;background:#F7F8FC;color:#17243A;padding:32px;">
        <div style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #E8EDF5;border-radius:16px;padding:32px;">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#13A895;margin-bottom:8px;">QRAZORA</div>
          <h2 style="color:#17243A;margin-top:0;font-size:20px;">Verify your Qrazora account</h2>
          <p style="color:#66758A;font-size:14px;line-height:1.6;">Hi ${escapeHtml(payload.name)},</p>
          <p style="color:#66758A;font-size:14px;line-height:1.6;">Confirm your email address to activate full access to Qrazora Dynamic QR Studio.</p>
          <p style="margin:24px 0;">
            <a href="${encodeURI(payload.verificationUrl)}" style="display:inline-block;background:#2457D6;color:#FFFFFF;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:600;font-size:14px;">
              Verify Email Address
            </a>
          </p>
          <p style="font-size:12px;color:#66758A;margin-bottom:0;">This link expires in 24 hours and can only be used once.</p>
        </div>
      </div>
    `;
    return this.send(payload.to, 'Verify your Qrazora email', html);
  }

  async sendPasswordResetEmail(payload: PasswordResetEmailPayload): Promise<EmailDeliveryResult> {
    const html = `
      <div style="font-family:system-ui,-apple-system,sans-serif;background:#F7F8FC;color:#17243A;padding:32px;">
        <div style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #E8EDF5;border-radius:16px;padding:32px;">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#13A895;margin-bottom:8px;">QRAZORA</div>
          <h2 style="color:#17243A;margin-top:0;font-size:20px;">Reset your Qrazora password</h2>
          <p style="color:#66758A;font-size:14px;line-height:1.6;">Hi ${escapeHtml(payload.name)},</p>
          <p style="color:#66758A;font-size:14px;line-height:1.6;">We received a request to reset your Qrazora password. Click below to choose a new password:</p>
          <p style="margin:24px 0;">
            <a href="${encodeURI(payload.resetUrl)}" style="display:inline-block;background:#2457D6;color:#FFFFFF;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:600;font-size:14px;">
              Reset Password
            </a>
          </p>
          <p style="font-size:12px;color:#66758A;margin-bottom:0;">This link expires in 1 hour and can only be used once. If you did not request this, you can safely ignore this email.</p>
        </div>
      </div>
    `;
    return this.send(payload.to, 'Reset your Qrazora password', html);
  }
}

class UnconfiguredEmailProvider implements EmailProvider {
  readonly name = 'unconfigured';

  async sendVerificationEmail(): Promise<EmailDeliveryResult> {
    return {
      sent: false,
      provider: this.name,
      reason: 'Email delivery is not configured (set RESEND_API_KEY and EMAIL_FROM).',
    };
  }

  async sendPasswordResetEmail(): Promise<EmailDeliveryResult> {
    return {
      sent: false,
      provider: this.name,
      reason: 'Email delivery is not configured (set RESEND_API_KEY and EMAIL_FROM).',
    };
  }
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

let customTestProvider: EmailProvider | null = null;

export function setEmailProviderForTests(provider: EmailProvider | null): void {
  customTestProvider = provider;
}

export function getEmailProvider(): EmailProvider {
  if (customTestProvider) return customTestProvider;
  if (isEmailProviderConfigured()) return new ResendEmailProvider();
  return new UnconfiguredEmailProvider();
}
