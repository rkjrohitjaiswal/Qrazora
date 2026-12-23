import type { QrType } from '@/models/QrCode';

export interface VcardPayload {
  firstName: string;
  lastName?: string;
  phone?: string;
  email?: string;
  organization?: string;
  title?: string;
  website?: string;
}

export interface WifiPayload {
  ssid: string;
  password?: string;
  encryption: 'WPA' | 'WEP' | 'nopass';
  hidden?: boolean;
}

export interface EmailPayload {
  to: string;
  subject?: string;
  body?: string;
}

export interface PhonePayload {
  number: string;
}

export interface SmsPayload {
  number: string;
  message?: string;
}

export interface TextPayload {
  text: string;
}

export interface WhatsappPayload {
  phone: string;
  message?: string;
}

export interface UpiPayload {
  pa: string;
  pn: string;
  am?: string;
  tn?: string;
}

export interface MultilinkItem {
  label: string;
  url: string;
}

export interface MultilinkPayload {
  heading: string;
  bio?: string;
  links: MultilinkItem[];
}

function escapeVcardField(val: string): string {
  return val
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

export function buildVcardString(v: VcardPayload): string {
  const first = escapeVcardField(v.firstName.trim());
  const last = escapeVcardField((v.lastName ?? '').trim());
  const fullName = [first, last].filter(Boolean).join(' ');

  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${last};${first};;;`,
    `FN:${fullName}`,
  ];

  if (v.organization?.trim()) {
    lines.push(`ORG:${escapeVcardField(v.organization.trim())}`);
  }
  if (v.title?.trim()) {
    lines.push(`TITLE:${escapeVcardField(v.title.trim())}`);
  }
  if (v.phone?.trim()) {
    lines.push(`TEL;TYPE=CELL:${v.phone.trim()}`);
  }
  if (v.email?.trim()) {
    lines.push(`EMAIL:${v.email.trim()}`);
  }
  if (v.website?.trim()) {
    lines.push(`URL:${v.website.trim()}`);
  }

  lines.push('END:VCARD');
  return lines.join('\r\n');
}

function escapeWifiField(val: string): string {
  return val.replace(/([\\;,:"])/g, '\\$1');
}

export function buildWifiString(w: WifiPayload): string {
  const enc = w.encryption || 'WPA';
  const ssid = escapeWifiField(w.ssid);
  const pass = enc === 'nopass' ? '' : escapeWifiField(w.password ?? '');
  const hidden = w.hidden ? 'true' : 'false';
  return `WIFI:T:${enc};S:${ssid};P:${pass};H:${hidden};;`;
}

export function buildEmailString(e: EmailPayload): string {
  const params = new URLSearchParams();
  if (e.subject?.trim()) params.set('subject', e.subject.trim());
  if (e.body?.trim()) params.set('body', e.body.trim());
  const query = params.toString();
  return `mailto:${e.to.trim()}${query ? `?${query}` : ''}`;
}

export function buildPhoneString(p: PhonePayload): string {
  return `tel:${p.number.trim()}`;
}

export function buildSmsString(s: SmsPayload): string {
  const msg = s.message?.trim();
  return msg
    ? `sms:${s.number.trim()}?body=${encodeURIComponent(msg)}`
    : `sms:${s.number.trim()}`;
}

export function buildWhatsappUrl(w: WhatsappPayload): string {
  const digits = w.phone.replace(/[^\d]/g, '');
  const msg = w.message?.trim();
  return msg
    ? `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/${digits}`;
}

export function buildUpiUrl(u: UpiPayload): string {
  const params = new URLSearchParams({
    pa: u.pa.trim(),
    pn: u.pn.trim(),
    cu: 'INR',
  });
  if (u.am?.trim()) params.set('am', u.am.trim());
  if (u.tn?.trim()) params.set('tn', u.tn.trim());
  return `upi://pay?${params.toString()}`;
}

export function buildStaticQrContent(
  qrType: QrType,
  destinationUrl: string,
  payload?: Record<string, unknown>
): string {
  const p = payload ?? {};
  switch (qrType) {
    case 'url':
      return destinationUrl.trim();
    case 'vcard':
      return buildVcardString(p as unknown as VcardPayload);
    case 'wifi':
      return buildWifiString(p as unknown as WifiPayload);
    case 'email':
      return buildEmailString(p as unknown as EmailPayload);
    case 'phone':
      return buildPhoneString(p as unknown as PhonePayload);
    case 'sms':
      return buildSmsString(p as unknown as SmsPayload);
    case 'text':
      return String((p as unknown as TextPayload).text ?? '');
    case 'whatsapp':
      return buildWhatsappUrl(p as unknown as WhatsappPayload);
    case 'upi':
      return buildUpiUrl(p as unknown as UpiPayload);
    case 'multilink': {
      const ml = p as unknown as MultilinkPayload;
      return ml.links?.[0]?.url || destinationUrl.trim();
    }
    default:
      return destinationUrl.trim();
  }
}
