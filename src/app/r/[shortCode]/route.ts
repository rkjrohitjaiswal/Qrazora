import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/db';
import { resolveAndTrackRedirect, type RedirectResolution } from '@/lib/qr-service';
import {
  buildEmailString,
  buildPhoneString,
  buildSmsString,
  buildUpiUrl,
  buildVcardString,
  buildWhatsappUrl,
  type EmailPayload,
  type MultilinkPayload,
  type PhonePayload,
  type SmsPayload,
  type TextPayload,
  type UpiPayload,
  type VcardPayload,
  type WhatsappPayload,
  type WifiPayload,
} from '@/lib/qr-payload';
import { extractGeoFromHeaders } from '@/lib/analytics-parser';
import { isSafeDestinationUrl, shortCodeSchema } from '@/lib/validation';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { logError } from '@/lib/error-logger';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderCardHtml(title: string, badge: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} — Qrazora</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #F7F8FC; color: #17243A; font-family: system-ui, -apple-system, sans-serif; padding: 24px; }
    .card { max-width: 480px; width: 100%; background: #FFFFFF; border: 1px solid #E8EDF5; border-radius: 18px; padding: 32px; box-shadow: 0 4px 20px rgba(23,36,58,0.06); text-align: center; }
    .badge { display: inline-block; font-size: 11px; font-weight: 600; letter-spacing: 0.12em; text-transform: uppercase; color: #13A895; background: #E6F7EF; border: 1px solid rgba(19,168,149,0.25); border-radius: 999px; padding: 4px 12px; margin-bottom: 16px; }
    h1 { margin: 0 0 10px; font-size: 22px; font-weight: 700; color: #17243A; }
    p { margin: 0 0 12px; color: #66758A; font-size: 14px; line-height: 1.6; }
    .btn { display: block; width: 100%; padding: 12px 18px; border-radius: 12px; background: #2457D6; color: #FFFFFF; font-weight: 600; font-size: 14px; text-decoration: none; border: none; cursor: pointer; margin-top: 12px; }
    .btn:hover { background: #1D46B0; }
    .link-item { display: block; width: 100%; padding: 12px 16px; border-radius: 12px; border: 1px solid #E8EDF5; background: #F7F8FC; color: #17243A; text-decoration: none; font-size: 14px; font-weight: 500; margin-top: 10px; transition: border-color .15s, color .15s; }
    .link-item:hover { border-color: #2457D6; color: #2457D6; }
    .input { width: 100%; padding: 11px 14px; border-radius: 12px; border: 1px solid #E8EDF5; background: #FFFFFF; color: #17243A; font-size: 14px; margin-top: 12px; }
    .input:focus { outline: none; border-color: #2457D6; box-shadow: 0 0 0 3px rgba(36,87,214,0.14); }
    .box { text-align: left; background: #F7F8FC; border: 1px solid #E8EDF5; color: #17243A; border-radius: 12px; padding: 14px 16px; margin-top: 14px; font-size: 13px; word-break: break-word; }
    .err { color: #b91c1c; background: #fef2f2; border: 1px solid #fecaca; border-radius: 10px; padding: 8px 12px; font-size: 13px; margin-top: 10px; }
  </style>
</head>
<body>
  <main class="card">
    <div class="badge">${escapeHtml(badge)}</div>
    ${bodyHtml}
  </main>
</body>
</html>`;
}

function htmlResponse(html: string, status = 200): NextResponse {
  return new NextResponse(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
    },
  });
}

function renderPasswordPrompt(shortCode: string, title: string, invalid = false): NextResponse {
  const errBlock = invalid
    ? '<div class="err">Incorrect password. Please try again.</div>'
    : '';
  const body = `
    <h1>Protected QR Code</h1>
    <p>Enter the password to unlock <strong>${escapeHtml(title)}</strong>.</p>
    ${errBlock}
    <form method="POST" action="/r/${encodeURIComponent(shortCode)}">
      <input class="input" type="password" name="password" placeholder="Enter password" required autofocus />
      <button class="btn" type="submit">Unlock Destination</button>
    </form>
  `;
  return htmlResponse(renderCardHtml('Protected QR', 'Qrazora Protected QR', body), invalid ? 401 : 200);
}

function renderActiveResolution(
  resolution: Extract<RedirectResolution, { status: 'active' }>,
  shortCode: string,
  format?: string | null
): NextResponse {
  const { qrType, title, destinationUrl, payload } = resolution;

  if (qrType === 'url') {
    if (!isSafeDestinationUrl(destinationUrl)) {
      return htmlResponse(
        renderCardHtml(
          'Blocked',
          'Qrazora Dynamic QR',
          '<h1>Unsafe Destination Blocked</h1><p>The destination URL failed security validation.</p>'
        ),
        400
      );
    }
    return NextResponse.redirect(destinationUrl, {
      status: 302,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        Pragma: 'no-cache',
        Expires: '0',
      },
    });
  }

  if (qrType === 'whatsapp') {
    const waUrl = buildWhatsappUrl(payload as unknown as WhatsappPayload);
    return NextResponse.redirect(waUrl, {
      status: 302,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        Pragma: 'no-cache',
        Expires: '0',
      },
    });
  }

  if (qrType === 'vcard') {
    const v = payload as unknown as VcardPayload;
    const vcf = buildVcardString(v);
    if (format === 'vcf') {
      return new NextResponse(vcf, {
        status: 200,
        headers: {
          'Content-Type': 'text/vcard; charset=utf-8',
          'Content-Disposition': `attachment; filename="contact-${shortCode}.vcf"`,
          'Cache-Control': 'no-store',
        },
      });
    }
    const fullName = [v.firstName, v.lastName].filter(Boolean).join(' ');
    const details = [
      v.organization ? `<p>${escapeHtml(v.organization)}${v.title ? ` • ${escapeHtml(v.title)}` : ''}</p>` : '',
      v.phone ? `<div class="box"><strong>Phone:</strong> ${escapeHtml(v.phone)}</div>` : '',
      v.email ? `<div class="box"><strong>Email:</strong> ${escapeHtml(v.email)}</div>` : '',
      v.website && isSafeDestinationUrl(v.website)
        ? `<a class="link-item" href="${escapeHtml(v.website)}" rel="noopener noreferrer">Visit Website</a>`
        : '',
    ].join('');
    return htmlResponse(
      renderCardHtml(
        fullName || title,
        'Qrazora Contact Card',
        `<h1>${escapeHtml(fullName || title)}</h1>${details}<a class="btn" href="/r/${encodeURIComponent(shortCode)}?format=vcf">Download Contact (.vcf)</a>`
      )
    );
  }

  if (qrType === 'multilink') {
    const ml = payload as unknown as MultilinkPayload;
    const linksHtml = (ml.links ?? [])
      .filter((l) => isSafeDestinationUrl(l.url))
      .map(
        (l) =>
          `<a class="link-item" href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.label)}</a>`
      )
      .join('');
    return htmlResponse(
      renderCardHtml(
        ml.heading || title,
        'Qrazora Multi-Link',
        `<h1>${escapeHtml(ml.heading || title)}</h1>${ml.bio ? `<p>${escapeHtml(ml.bio)}</p>` : ''}${linksHtml}`
      )
    );
  }

  if (qrType === 'wifi') {
    const w = payload as unknown as WifiPayload;
    return htmlResponse(
      renderCardHtml(
        title,
        'Qrazora Wi-Fi',
        `<h1>${escapeHtml(w.ssid || title)}</h1>
         <div class="box">
           <div><strong>Network (SSID):</strong> ${escapeHtml(w.ssid)}</div>
           <div style="margin-top:6px;"><strong>Security:</strong> ${escapeHtml(w.encryption || 'WPA')}</div>
           ${w.encryption !== 'nopass' && w.password ? `<div style="margin-top:6px;"><strong>Password:</strong> <code>${escapeHtml(w.password)}</code></div>` : ''}
         </div>`
      )
    );
  }

  if (qrType === 'text') {
    const t = payload as unknown as TextPayload;
    return htmlResponse(
      renderCardHtml(
        title,
        'Qrazora Text Note',
        `<h1>${escapeHtml(title)}</h1><div class="box">${escapeHtml(t.text ?? '')}</div>`
      )
    );
  }

  if (qrType === 'email') {
    const uri = buildEmailString(payload as unknown as EmailPayload);
    return htmlResponse(
      renderCardHtml(
        title,
        'Qrazora Email',
        `<h1>${escapeHtml(title)}</h1><p>Open your mail app to send an email.</p><a class="btn" href="${escapeHtml(uri)}">Compose Email</a>`
      )
    );
  }

  if (qrType === 'phone') {
    const uri = buildPhoneString(payload as unknown as PhonePayload);
    return htmlResponse(
      renderCardHtml(
        title,
        'Qrazora Call',
        `<h1>${escapeHtml(title)}</h1><a class="btn" href="${escapeHtml(uri)}">Call ${escapeHtml(String((payload as unknown as PhonePayload).number ?? ''))}</a>`
      )
    );
  }

  if (qrType === 'sms') {
    const uri = buildSmsString(payload as unknown as SmsPayload);
    return htmlResponse(
      renderCardHtml(
        title,
        'Qrazora SMS',
        `<h1>${escapeHtml(title)}</h1><a class="btn" href="${escapeHtml(uri)}">Send SMS</a>`
      )
    );
  }

  if (qrType === 'upi') {
    const u = payload as unknown as UpiPayload;
    const uri = buildUpiUrl(u);
    return htmlResponse(
      renderCardHtml(
        title,
        'Qrazora UPI Payment',
        `<h1>Pay ${escapeHtml(u.pn || title)}</h1>
         <p>UPI ID: <code>${escapeHtml(u.pa)}</code>${u.am ? ` • ₹${escapeHtml(u.am)}` : ''}</p>
         <a class="btn" href="${escapeHtml(uri)}">Open UPI App</a>`
      )
    );
  }

  return htmlResponse(
    renderCardHtml('Not Found', 'Qrazora Dynamic QR', '<h1>QR Code Not Found</h1>'),
    404
  );
}

async function handleResolve(
  request: NextRequest,
  shortCodeRaw: string,
  passwordAttempt?: string
): Promise<NextResponse> {
  const ip = getClientIp(request.headers);
  const rate = await checkDistributedRateLimit(`redirect:${ip}`, 120, 60_000);
  if (!rate.allowed) {
    return htmlResponse(
      renderCardHtml(
        'Too Many Requests',
        'Qrazora Dynamic QR',
        '<h1>Slow Down</h1><p>Too many scan requests. Please try again shortly.</p>'
      ),
      429
    );
  }

  const parsedCode = shortCodeSchema.safeParse(shortCodeRaw);
  if (!parsedCode.success) {
    return htmlResponse(
      renderCardHtml(
        'Invalid QR',
        'Qrazora Dynamic QR',
        '<h1>Invalid QR Code</h1><p>This Qrazora link is malformed or invalid.</p>'
      ),
      404
    );
  }

  try {
    await connectToDatabase();
    const geo = extractGeoFromHeaders(request.headers);
    const resolution = await resolveAndTrackRedirect(
      parsedCode.data,
      {
        userAgent: request.headers.get('user-agent') ?? '',
        referer: request.headers.get('referer') ?? '',
        ip,
        country: geo.country,
        city: geo.city,
      },
      passwordAttempt
    );

    if (resolution.status === 'not_found') {
      return htmlResponse(
        renderCardHtml(
          'Not Found',
          'Qrazora Dynamic QR',
          '<h1>QR Code Not Found</h1><p>This dynamic QR code does not exist or has been removed.</p>'
        ),
        404
      );
    }
    if (resolution.status === 'paused') {
      return htmlResponse(
        renderCardHtml(
          'Paused',
          'Qrazora Dynamic QR',
          '<h1>QR Code Temporarily Paused</h1><p>The owner has temporarily paused this QR code. Please check back later.</p>'
        ),
        503
      );
    }
    if (resolution.status === 'expired') {
      return htmlResponse(
        renderCardHtml(
          'Expired',
          'Qrazora Dynamic QR',
          '<h1>QR Code Expired</h1><p>This dynamic QR code has passed its expiration date.</p>'
        ),
        410
      );
    }
    if (resolution.status === 'scan_limit_reached') {
      return htmlResponse(
        renderCardHtml(
          'Limit Reached',
          'Qrazora Dynamic QR',
          '<h1>Scan Limit Reached</h1><p>This dynamic QR code has reached its maximum allowed scans.</p>'
        ),
        410
      );
    }
    if (resolution.status === 'password_required') {
      return renderPasswordPrompt(parsedCode.data, resolution.title, false);
    }
    if (resolution.status === 'password_invalid') {
      return renderPasswordPrompt(parsedCode.data, resolution.title, true);
    }

    const format = request.nextUrl.searchParams.get('format');
    return renderActiveResolution(resolution, parsedCode.data, format);
  } catch (err) {
    logError({
      environment: 'server',
      location: `${request.method} /r/[shortCode]`,
      error: err,
    });
    return htmlResponse(
      renderCardHtml(
        'Unavailable',
        'Qrazora Dynamic QR',
        '<h1>Service Temporarily Unavailable</h1><p>Unable to resolve this QR code right now. Please try again in a moment.</p>'
      ),
      503
    );
  }
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ shortCode: string }> }
) {
  const { shortCode } = await context.params;
  return handleResolve(request, shortCode);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ shortCode: string }> }
) {
  const { shortCode } = await context.params;
  let passwordAttempt = '';

  const contentType = request.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    const body = (await request.json().catch(() => null)) as { password?: string } | null;
    passwordAttempt = typeof body?.password === 'string' ? body.password : '';
  } else {
    const formData = await request.formData().catch(() => null);
    const raw = formData?.get('password');
    passwordAttempt = typeof raw === 'string' ? raw : '';
  }

  return handleResolve(request, shortCode, passwordAttempt);
}
