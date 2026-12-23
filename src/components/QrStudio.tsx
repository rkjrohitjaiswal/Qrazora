'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ImagePlus,
  Link2,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type QRCodeStylingType from 'qr-code-styling';
import type { QrCodeDTO } from '@/lib/qr-service';
import type { QrMode, QrType } from '@/models/QrCode';
import { buildPermanentRedirectUrl, isTemporaryDeploymentUrl } from '@/lib/env';
import { buildStaticQrContent } from '@/lib/qr-payload';
import {
  SaasBadge,
  SaasButton,
  SaasCard,
  SaasInput,
  StudioThemeBoundary,
} from '@/components/ui/SaasPrimitives';

interface QrStudioProps {
  isAuthenticated: boolean;
  canSaveDynamicQr?: boolean;
  allowAdvancedControls?: boolean;
  canonicalBaseUrl: string;
  initialQr?: QrCodeDTO | null;
}

type DotStyle = 'square' | 'dots' | 'rounded' | 'classy' | 'classy-rounded';
type CornerStyle = 'square' | 'dot' | 'extra-rounded';
type ErrorCorrection = 'L' | 'M' | 'Q' | 'H';
type FrameStyle = 'none' | 'minimal' | 'badge' | 'card';

const MAX_LOGO_BYTES = 250 * 1024;

const QR_TYPE_OPTIONS: { value: QrType; label: string }[] = [
  { value: 'url', label: 'Website URL' },
  { value: 'vcard', label: 'vCard Contact' },
  { value: 'wifi', label: 'Wi-Fi Network' },
  { value: 'multilink', label: 'Multi-Link Page' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'upi', label: 'UPI Payment' },
  { value: 'email', label: 'Email' },
  { value: 'phone', label: 'Phone Call' },
  { value: 'sms', label: 'SMS' },
  { value: 'text', label: 'Plain Text' },
];

const DEFAULT_STYLE = {
  foregroundColor: '#10141D',
  backgroundColor: '#FFFFFF',
  gradientEnabled: false,
  gradientType: 'linear' as const,
  gradientColorSecondary: '#2457D6',
  frameStyle: 'none' as FrameStyle,
  frameText: 'SCAN ME',
  frameColor: '#2457D6',
  size: 280,
  margin: 12,
  dotStyle: 'rounded' as DotStyle,
  cornerStyle: 'extra-rounded' as CornerStyle,
  errorCorrectionLevel: 'H' as ErrorCorrection,
};

export function QrStudio({
  isAuthenticated,
  canSaveDynamicQr = true,
  allowAdvancedControls = false,
  canonicalBaseUrl,
  initialQr = null,
}: QrStudioProps) {
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const printContainerRef = useRef<HTMLDivElement | null>(null);
  const qrInstanceRef = useRef<QRCodeStylingType | null>(null);
  const printQrInstanceRef = useRef<QRCodeStylingType | null>(null);

  const [savedQr, setSavedQr] = useState<QrCodeDTO | null>(initialQr);
  const [title, setTitle] = useState(initialQr?.title ?? 'Visiting Card — Primary');
  const [qrMode, setQrMode] = useState<QrMode>(initialQr?.qrMode ?? 'dynamic');
  const [qrType, setQrType] = useState<QrType>(initialQr?.qrType ?? 'url');
  const [destinationUrl, setDestinationUrl] = useState(
    initialQr?.destinationUrl ?? 'https://qrazora.rohitkumarjaiswal.in'
  );
  const [permanentDomain, setPermanentDomain] = useState(() => {
    if (canonicalBaseUrl) return canonicalBaseUrl;
    if (typeof window !== 'undefined') return window.location.origin;
    return 'https://qrazora.rohitkumarjaiswal.in';
  });

  // Typed payloads
  const initP = (initialQr?.payload ?? {}) as Record<string, unknown>;
  const [vcard, setVcard] = useState({
    firstName: String(initP.firstName ?? ''),
    lastName: String(initP.lastName ?? ''),
    phone: String(initP.phone ?? ''),
    email: String(initP.email ?? ''),
    organization: String(initP.organization ?? ''),
    title: String(initP.title ?? ''),
    website: String(initP.website ?? ''),
  });
  const [wifi, setWifi] = useState({
    ssid: String(initP.ssid ?? ''),
    password: String(initP.password ?? ''),
    encryption: (initP.encryption as 'WPA' | 'WEP' | 'nopass') ?? 'WPA',
    hidden: Boolean(initP.hidden ?? false),
  });
  const [emailData, setEmailData] = useState({
    to: String(initP.to ?? ''),
    subject: String(initP.subject ?? ''),
    body: String(initP.body ?? ''),
  });
  const [phoneData, setPhoneData] = useState({ number: String(initP.number ?? '') });
  const [smsData, setSmsData] = useState({
    number: String(initP.number ?? ''),
    message: String(initP.message ?? ''),
  });
  const [textData, setTextData] = useState({ text: String(initP.text ?? '') });
  const [whatsappData, setWhatsappData] = useState({
    phone: String(initP.phone ?? ''),
    message: String(initP.message ?? ''),
  });
  const [upiData, setUpiData] = useState({
    pa: String(initP.pa ?? ''),
    pn: String(initP.pn ?? ''),
    am: String(initP.am ?? ''),
    tn: String(initP.tn ?? ''),
  });
  const [multilinkData, setMultilinkData] = useState<{
    heading: string;
    bio: string;
    links: { label: string; url: string }[];
  }>({
    heading: String(initP.heading ?? 'My Links'),
    bio: String(initP.bio ?? ''),
    links:
      Array.isArray(initP.links) && initP.links.length > 0
        ? (initP.links as { label: string; url: string }[])
        : [{ label: 'Website', url: 'https://qrazora.rohitkumarjaiswal.in' }],
  });

  // Dynamic security & limits
  const [expiresAt, setExpiresAt] = useState(
    initialQr?.expiresAt ? initialQr.expiresAt.slice(0, 16) : ''
  );
  const [maxScans, setMaxScans] = useState(
    initialQr?.maxScans ? String(initialQr.maxScans) : ''
  );
  const [qrPassword, setQrPassword] = useState('');

  // Style state
  const [foregroundColor, setForegroundColor] = useState(
    initialQr?.style.foregroundColor ?? DEFAULT_STYLE.foregroundColor
  );
  const [backgroundColor, setBackgroundColor] = useState(
    initialQr?.style.backgroundColor ?? DEFAULT_STYLE.backgroundColor
  );
  const [gradientEnabled, setGradientEnabled] = useState(
    initialQr?.style.gradientEnabled ?? DEFAULT_STYLE.gradientEnabled
  );
  const [gradientType, setGradientType] = useState<'linear' | 'radial'>(
    initialQr?.style.gradientType ?? DEFAULT_STYLE.gradientType
  );
  const [gradientColorSecondary, setGradientColorSecondary] = useState(
    initialQr?.style.gradientColorSecondary ?? DEFAULT_STYLE.gradientColorSecondary
  );
  const [frameStyle, setFrameStyle] = useState<FrameStyle>(
    initialQr?.style.frameStyle ?? DEFAULT_STYLE.frameStyle
  );
  const [frameText, setFrameText] = useState(
    initialQr?.style.frameText ?? DEFAULT_STYLE.frameText
  );
  const [frameColor, setFrameColor] = useState(
    initialQr?.style.frameColor ?? DEFAULT_STYLE.frameColor
  );
  const [size, setSize] = useState(initialQr?.style.size ?? DEFAULT_STYLE.size);
  const [margin, setMargin] = useState(initialQr?.style.margin ?? DEFAULT_STYLE.margin);
  const [dotStyle, setDotStyle] = useState<DotStyle>(
    initialQr?.style.dotStyle ?? DEFAULT_STYLE.dotStyle
  );
  const [cornerStyle, setCornerStyle] = useState<CornerStyle>(
    initialQr?.style.cornerStyle ?? DEFAULT_STYLE.cornerStyle
  );
  const [errorCorrectionLevel, setErrorCorrectionLevel] = useState<ErrorCorrection>(
    initialQr?.style.errorCorrectionLevel ?? DEFAULT_STYLE.errorCorrectionLevel
  );
  const [logoDataUrl, setLogoDataUrl] = useState(initialQr?.style.logoDataUrl ?? '');
  const [logoUrl, setLogoUrl] = useState(initialQr?.style.logoUrl ?? '');
  const [uploadingLogo, setUploadingLogo] = useState(false);

  // UI feedback
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!canonicalBaseUrl && typeof window !== 'undefined') {
      setPermanentDomain(window.location.origin);
    }
  }, [canonicalBaseUrl]);

  const currentPayload = useMemo((): Record<string, unknown> => {
    switch (qrType) {
      case 'vcard':
        return vcard;
      case 'wifi':
        return wifi;
      case 'email':
        return emailData;
      case 'phone':
        return phoneData;
      case 'sms':
        return smsData;
      case 'text':
        return textData;
      case 'whatsapp':
        return whatsappData;
      case 'upi':
        return upiData;
      case 'multilink':
        return multilinkData;
      default:
        return {};
    }
  }, [
    emailData,
    multilinkData,
    phoneData,
    qrType,
    smsData,
    textData,
    upiData,
    vcard,
    whatsappData,
    wifi,
  ]);

  const encodedQrValue = useMemo(() => {
    if (qrMode === 'dynamic' && savedQr) {
      return buildPermanentRedirectUrl(savedQr.shortCode, permanentDomain);
    }
    if (qrMode === 'static' || qrType !== 'url') {
      return (
        buildStaticQrContent(qrType, destinationUrl, currentPayload) ||
        'https://qrazora.rohitkumarjaiswal.in'
      );
    }
    return destinationUrl.trim() || 'https://qrazora.rohitkumarjaiswal.in';
  }, [qrMode, savedQr, permanentDomain, qrType, destinationUrl, currentPayload]);

  const isTempDomain = useMemo(
    () => isTemporaryDeploymentUrl(permanentDomain),
    [permanentDomain]
  );

  const activeLogoSrc = logoUrl || logoDataUrl || undefined;
  const lowContrastWarning =
    foregroundColor.trim().toLowerCase() === backgroundColor.trim().toLowerCase();

  useEffect(() => {
    let active = true;

    async function renderQr() {
      const { default: QRCodeStyling } = await import('qr-code-styling');
      if (!active) return;

      const dotsOptions = gradientEnabled
        ? {
            type: dotStyle,
            gradient: {
              type: gradientType,
              rotation: 0.785,
              colorStops: [
                { offset: 0, color: foregroundColor },
                { offset: 1, color: gradientColorSecondary },
              ],
            },
          }
        : {
            color: foregroundColor,
            type: dotStyle,
          };

      const options = {
        width: size,
        height: size,
        margin,
        data: encodedQrValue,
        image: activeLogoSrc,
        qrOptions: { errorCorrectionLevel },
        dotsOptions,
        backgroundOptions: { color: backgroundColor },
        cornersSquareOptions: { color: foregroundColor, type: cornerStyle },
        cornersDotOptions: { color: foregroundColor },
        imageOptions: {
          crossOrigin: 'anonymous' as const,
          margin: 6,
          imageSize: 0.32,
          hideBackgroundDots: true,
        },
      };

      if (!qrInstanceRef.current) {
        qrInstanceRef.current = new QRCodeStyling(options);
        if (previewContainerRef.current) {
          previewContainerRef.current.innerHTML = '';
          qrInstanceRef.current.append(previewContainerRef.current);
        }
      } else {
        qrInstanceRef.current.update(options);
      }

      const printOptions = {
        ...options,
        width: 240,
        height: 240,
        margin: 8,
        dotsOptions: { color: '#090A0C', type: dotStyle },
        backgroundOptions: { color: '#FFFFFF' },
        cornersSquareOptions: { color: '#090A0C', type: cornerStyle },
        cornersDotOptions: { color: '#090A0C' },
      };

      if (!printQrInstanceRef.current) {
        printQrInstanceRef.current = new QRCodeStyling(printOptions);
        if (printContainerRef.current) {
          printContainerRef.current.innerHTML = '';
          printQrInstanceRef.current.append(printContainerRef.current);
        }
      } else {
        printQrInstanceRef.current.update(printOptions);
      }
    }

    renderQr();

    return () => {
      active = false;
    };
  }, [
    encodedQrValue,
    foregroundColor,
    backgroundColor,
    gradientEnabled,
    gradientType,
    gradientColorSecondary,
    size,
    margin,
    dotStyle,
    cornerStyle,
    errorCorrectionLevel,
    activeLogoSrc,
  ]);

  async function handleLogoUpload(event: React.ChangeEvent<HTMLInputElement>) {
    setErrorMsg(null);
    const file = event.target.files?.[0];
    if (!file) return;

    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
    if (!allowedTypes.includes(file.type)) {
      setErrorMsg('Logo must be a PNG, JPEG, WebP, or SVG image.');
      return;
    }

    if (file.size > MAX_LOGO_BYTES) {
      setErrorMsg('Logo file is too large. Please choose an image under 250KB.');
      return;
    }

    if (isAuthenticated && canSaveDynamicQr) {
      setUploadingLogo(true);
      try {
        const fd = new FormData();
        fd.append('file', file);
        const res = await fetch('/api/qr/upload-logo', { method: 'POST', body: fd });
        const data = await res.json();
        if (!res.ok) {
          setErrorMsg(data.error || 'Logo upload failed.');
          return;
        }
        setLogoUrl(data.logoUrl);
        setLogoDataUrl('');
        setErrorCorrectionLevel('H');
        return;
      } catch {
        setErrorMsg('Network error uploading logo.');
        return;
      } finally {
        setUploadingLogo(false);
      }
    }

    // Guest preview fallback (PNG/JPEG/WebP only for untrusted client preview)
    if (file.type === 'image/svg+xml') {
      setErrorMsg('Sign in and verify email to upload sanitized SVG logos.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoDataUrl(reader.result);
        setLogoUrl('');
        setErrorCorrectionLevel('H');
      }
    };
    reader.readAsDataURL(file);
  }

  function applyPreset(preset: 'studio' | 'print' | 'mint') {
    if (preset === 'studio') {
      setForegroundColor('#10141D');
      setBackgroundColor('#FFFFFF');
      setGradientEnabled(true);
      setGradientColorSecondary('#2457D6');
      setFrameColor('#2457D6');
    } else if (preset === 'print') {
      setForegroundColor('#10141D');
      setBackgroundColor('#FFFFFF');
      setGradientEnabled(false);
      setFrameColor('#10141D');
    } else {
      setForegroundColor('#13A895');
      setBackgroundColor('#10141D');
      setGradientEnabled(true);
      setGradientColorSecondary('#2457D6');
      setFrameColor('#13A895');
    }
  }

  function resetCustomization() {
    setForegroundColor(DEFAULT_STYLE.foregroundColor);
    setBackgroundColor(DEFAULT_STYLE.backgroundColor);
    setGradientEnabled(DEFAULT_STYLE.gradientEnabled);
    setGradientType(DEFAULT_STYLE.gradientType);
    setGradientColorSecondary(DEFAULT_STYLE.gradientColorSecondary);
    setFrameStyle(DEFAULT_STYLE.frameStyle);
    setFrameText(DEFAULT_STYLE.frameText);
    setFrameColor(DEFAULT_STYLE.frameColor);
    setSize(DEFAULT_STYLE.size);
    setMargin(DEFAULT_STYLE.margin);
    setDotStyle(DEFAULT_STYLE.dotStyle);
    setCornerStyle(DEFAULT_STYLE.cornerStyle);
    setErrorCorrectionLevel(DEFAULT_STYLE.errorCorrectionLevel);
    setLogoDataUrl('');
    setLogoUrl('');
  }

  async function handleSaveDynamicQr() {
    setErrorMsg(null);
    setSuccessMsg(null);
    setSaving(true);

    const payload: Record<string, unknown> = {
      title,
      qrMode,
      qrType,
      destinationUrl,
      payload: currentPayload,
      style: {
        foregroundColor,
        backgroundColor,
        size,
        margin,
        dotStyle,
        cornerStyle,
        errorCorrectionLevel,
        logoDataUrl,
        logoUrl,
        gradientEnabled,
        gradientType,
        gradientColorSecondary,
        frameStyle,
        frameText,
        frameColor,
      },
    };

    if (allowAdvancedControls) {
      payload.expiresAt = expiresAt ? new Date(expiresAt).toISOString() : null;
      payload.maxScans = maxScans ? Number(maxScans) : null;
      if (qrPassword) payload.password = qrPassword;
    }

    try {
      const endpoint = savedQr ? `/api/qr/${savedQr.id}` : '/api/qr';
      const method = savedQr ? 'PATCH' : 'POST';

      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to save QR code.');
        return;
      }

      setSavedQr(data.item);
      setQrPassword('');
      setSuccessMsg(
        savedQr
          ? 'QR updated — printed short code remains unchanged!'
          : qrMode === 'static'
            ? 'Static QR saved to your library!'
            : `Dynamic QR created! Permanent short code: ${data.item.shortCode}`
      );
    } catch {
      setErrorMsg('Network error while saving QR code.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDownload(extension: 'png' | 'svg') {
    if (!qrInstanceRef.current) return;
    const safeName = (title || 'qrazora-qr')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    await qrInstanceRef.current.download({
      name: `${safeName || 'qrazora'}-${savedQr?.shortCode ?? 'preview'}`,
      extension,
    });
  }

  async function handleCopyUrl() {
    try {
      await navigator.clipboard.writeText(encodedQrValue);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMsg('Could not copy to clipboard.');
    }
  }

  return (
    <StudioThemeBoundary>
      <div className="no-print mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-6 lg:px-8">
        {/* Studio Header */}
        <header className="mb-7 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-semibold text-[var(--color-accent)]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>10 QR Types · Dynamic & Static · Print Ready</span>
            </div>
            <h1 className="font-heading text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl">
              Qrazora QR Studio
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-[var(--text-muted)]">
              Design scannable QR assets with live preview, gradients, frames, and permanent{' '}
              <code className="text-[var(--color-primary)]">/r/[shortCode]</code> routing.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            {isAuthenticated ? (
              <Link
                href="/dashboard"
                className="saas-btn-secondary inline-flex shrink-0 whitespace-nowrap items-center gap-2 px-4 py-2.5 text-sm"
              >
                <span>Back to Dashboard</span>
              </Link>
            ) : (
              <Link
                href="/login"
                className="saas-btn-primary inline-flex shrink-0 whitespace-nowrap items-center gap-2 px-4 py-2.5 text-sm"
              >
                <span>Sign in to Save Dynamic QRs</span>
              </Link>
            )}
          </div>
        </header>

        {errorMsg && (
          <div
            role="alert"
            className="mb-6 flex items-center gap-3 rounded-2xl border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="mb-6 flex items-center gap-3 rounded-2xl border border-[var(--color-accent)]/40 bg-[var(--bg-success)] px-4 py-3 text-sm text-[var(--text-primary)]"
          >
            <Check className="h-4 w-4 shrink-0 text-[var(--color-accent)]" />
            <span>{successMsg}</span>
          </div>
        )}

        {isTempDomain && qrMode === 'dynamic' && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-[var(--bg-warning)] px-4 py-3 text-sm text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <strong>Temporary domain detected ({permanentDomain}):</strong> Set{' '}
              <code>NEXT_PUBLIC_APP_URL</code> to your permanent domain before printing
              dynamic QR codes onto physical cards.
            </div>
          </div>
        )}

        {/* Three-Panel Creative Workspace */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
          {/* LEFT PANEL — QR CONTENT */}
          <div className="space-y-6 md:col-span-6 xl:col-span-4">
            <SaasCard>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Link2 className="h-5 w-5 text-[var(--color-primary)]" />
                  <h2 className="font-heading text-lg font-semibold text-[var(--text-primary)]">
                    1. QR Content
                  </h2>
                </div>
                <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 text-xs">
                  <button
                    type="button"
                    disabled={Boolean(savedQr)}
                    onClick={() => setQrMode('dynamic')}
                    className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                      qrMode === 'dynamic'
                        ? 'bg-[var(--color-primary)] text-white'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Dynamic
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(savedQr)}
                    onClick={() => setQrMode('static')}
                    className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                      qrMode === 'static'
                        ? 'bg-[var(--color-primary)] text-white'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Static
                  </button>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    QR Title
                  </label>
                  <SaasInput
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Visiting Card — Primary"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    QR Type
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {QR_TYPE_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setQrType(opt.value)}
                        className={`rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors ${
                          qrType === opt.value
                            ? 'border-[var(--color-primary)] bg-[var(--color-primary)]/15 text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Type-specific forms */}
                {qrType === 'url' && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Destination URL
                    </label>
                    <SaasInput
                      type="url"
                      value={destinationUrl}
                      onChange={(e) => setDestinationUrl(e.target.value)}
                      placeholder="https://example.com"
                      className="font-mono"
                    />
                  </div>
                )}

                {qrType === 'vcard' && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <SaasInput
                      type="text"
                      placeholder="First Name *"
                      value={vcard.firstName}
                      onChange={(e) => setVcard({ ...vcard, firstName: e.target.value })}
                    />
                    <SaasInput
                      type="text"
                      placeholder="Last Name"
                      value={vcard.lastName}
                      onChange={(e) => setVcard({ ...vcard, lastName: e.target.value })}
                    />
                    <SaasInput
                      type="tel"
                      placeholder="Phone (+91...)"
                      value={vcard.phone}
                      onChange={(e) => setVcard({ ...vcard, phone: e.target.value })}
                    />
                    <SaasInput
                      type="email"
                      placeholder="Email"
                      value={vcard.email}
                      onChange={(e) => setVcard({ ...vcard, email: e.target.value })}
                    />
                    <SaasInput
                      type="text"
                      placeholder="Company / Organization"
                      value={vcard.organization}
                      onChange={(e) =>
                        setVcard({ ...vcard, organization: e.target.value })
                      }
                    />
                    <SaasInput
                      type="text"
                      placeholder="Job Title"
                      value={vcard.title}
                      onChange={(e) => setVcard({ ...vcard, title: e.target.value })}
                    />
                  </div>
                )}

                {qrType === 'wifi' && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <SaasInput
                      type="text"
                      placeholder="Network Name (SSID) *"
                      value={wifi.ssid}
                      onChange={(e) => setWifi({ ...wifi, ssid: e.target.value })}
                    />
                    <select
                      value={wifi.encryption}
                      onChange={(e) =>
                        setWifi({
                          ...wifi,
                          encryption: e.target.value as 'WPA' | 'WEP' | 'nopass',
                        })
                      }
                      aria-label="Wi-Fi Encryption"
                      className="saas-input px-3 py-2.5 text-sm"
                    >
                      <option value="WPA">WPA/WPA2</option>
                      <option value="WEP">WEP</option>
                      <option value="nopass">No Password</option>
                    </select>
                    {wifi.encryption !== 'nopass' && (
                      <SaasInput
                        type="password"
                        placeholder="Wi-Fi Password"
                        value={wifi.password}
                        onChange={(e) => setWifi({ ...wifi, password: e.target.value })}
                        className="sm:col-span-2"
                      />
                    )}
                  </div>
                )}

                {qrType === 'email' && (
                  <div className="space-y-2.5">
                    <SaasInput
                      type="email"
                      placeholder="Recipient Email *"
                      value={emailData.to}
                      onChange={(e) => setEmailData({ ...emailData, to: e.target.value })}
                    />
                    <SaasInput
                      type="text"
                      placeholder="Subject"
                      value={emailData.subject}
                      onChange={(e) =>
                        setEmailData({ ...emailData, subject: e.target.value })
                      }
                    />
                    <textarea
                      placeholder="Message body"
                      value={emailData.body}
                      onChange={(e) =>
                        setEmailData({ ...emailData, body: e.target.value })
                      }
                      rows={2}
                      className="saas-input w-full px-3.5 py-2.5 text-sm"
                    />
                  </div>
                )}

                {qrType === 'phone' && (
                  <SaasInput
                    type="tel"
                    placeholder="Phone Number (e.g. +919876543210)"
                    value={phoneData.number}
                    onChange={(e) => setPhoneData({ number: e.target.value })}
                  />
                )}

                {qrType === 'sms' && (
                  <div className="space-y-2.5">
                    <SaasInput
                      type="tel"
                      placeholder="Phone Number *"
                      value={smsData.number}
                      onChange={(e) => setSmsData({ ...smsData, number: e.target.value })}
                    />
                    <SaasInput
                      type="text"
                      placeholder="Pre-filled SMS message"
                      value={smsData.message}
                      onChange={(e) =>
                        setSmsData({ ...smsData, message: e.target.value })
                      }
                    />
                  </div>
                )}

                {qrType === 'text' && (
                  <textarea
                    placeholder="Enter plain text..."
                    value={textData.text}
                    onChange={(e) => setTextData({ text: e.target.value })}
                    rows={3}
                    className="saas-input w-full px-3.5 py-2.5 text-sm"
                  />
                )}

                {qrType === 'whatsapp' && (
                  <div className="space-y-2.5">
                    <SaasInput
                      type="tel"
                      placeholder="WhatsApp Number with country code *"
                      value={whatsappData.phone}
                      onChange={(e) =>
                        setWhatsappData({ ...whatsappData, phone: e.target.value })
                      }
                    />
                    <SaasInput
                      type="text"
                      placeholder="Pre-filled message"
                      value={whatsappData.message}
                      onChange={(e) =>
                        setWhatsappData({ ...whatsappData, message: e.target.value })
                      }
                    />
                  </div>
                )}

                {qrType === 'upi' && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <SaasInput
                      type="text"
                      placeholder="UPI ID (e.g. merchant@upi) *"
                      value={upiData.pa}
                      onChange={(e) => setUpiData({ ...upiData, pa: e.target.value })}
                    />
                    <SaasInput
                      type="text"
                      placeholder="Payee Name *"
                      value={upiData.pn}
                      onChange={(e) => setUpiData({ ...upiData, pn: e.target.value })}
                    />
                    <SaasInput
                      type="text"
                      placeholder="Amount (INR, optional)"
                      value={upiData.am}
                      onChange={(e) => setUpiData({ ...upiData, am: e.target.value })}
                    />
                    <SaasInput
                      type="text"
                      placeholder="Transaction Note"
                      value={upiData.tn}
                      onChange={(e) => setUpiData({ ...upiData, tn: e.target.value })}
                    />
                  </div>
                )}

                {qrType === 'multilink' && (
                  <div className="space-y-2.5">
                    <SaasInput
                      type="text"
                      placeholder="Landing Page Heading *"
                      value={multilinkData.heading}
                      onChange={(e) =>
                        setMultilinkData({ ...multilinkData, heading: e.target.value })
                      }
                    />
                    <SaasInput
                      type="text"
                      placeholder="Short Bio (optional)"
                      value={multilinkData.bio}
                      onChange={(e) =>
                        setMultilinkData({ ...multilinkData, bio: e.target.value })
                      }
                    />
                    {multilinkData.links.map((link, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2">
                        <input
                          type="text"
                          placeholder="Label"
                          value={link.label}
                          onChange={(e) => {
                            const next = [...multilinkData.links];
                            next[idx] = { ...next[idx], label: e.target.value };
                            setMultilinkData({ ...multilinkData, links: next });
                          }}
                          className="saas-input col-span-4 px-2.5 py-2 text-xs"
                        />
                        <input
                          type="url"
                          placeholder="https://..."
                          value={link.url}
                          onChange={(e) => {
                            const next = [...multilinkData.links];
                            next[idx] = { ...next[idx], url: e.target.value };
                            setMultilinkData({ ...multilinkData, links: next });
                          }}
                          className="saas-input col-span-7 px-2.5 py-2 font-mono text-xs"
                        />
                        <button
                          type="button"
                          disabled={multilinkData.links.length <= 1}
                          aria-label="Remove link"
                          onClick={() => {
                            setMultilinkData({
                              ...multilinkData,
                              links: multilinkData.links.filter((_, i) => i !== idx),
                            });
                          }}
                          className="col-span-1 flex items-center justify-center rounded-xl border border-red-500/30 text-red-300 disabled:opacity-30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    {multilinkData.links.length < 10 && (
                      <button
                        type="button"
                        onClick={() =>
                          setMultilinkData({
                            ...multilinkData,
                            links: [
                              ...multilinkData.links,
                              { label: 'New Link', url: 'https://' },
                            ],
                          })
                        }
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-primary)] hover:underline"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Link
                      </button>
                    )}
                  </div>
                )}

                {/* Dynamic Controls: Expiration, Scan Limit, Password */}
                {qrMode === 'dynamic' && (
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--color-accent)]">
                        <Lock className="h-3.5 w-3.5" />
                        <span>Advanced Controls</span>
                      </div>
                      {!allowAdvancedControls && (
                        <SaasBadge tone="neutral" className="shrink-0 whitespace-nowrap">
                          Starter+
                        </SaasBadge>
                      )}
                    </div>
                    <div className="space-y-2.5">
                      <input
                        type="datetime-local"
                        value={expiresAt}
                        disabled={!allowAdvancedControls}
                        onChange={(e) => setExpiresAt(e.target.value)}
                        title="Expiration Date"
                        aria-label="Expiration Date"
                        className="saas-input w-full px-3 py-2 text-xs disabled:opacity-45"
                      />
                      <div className="grid grid-cols-2 gap-2.5">
                        <input
                          type="number"
                          min={1}
                          placeholder="Max Scans"
                          value={maxScans}
                          disabled={!allowAdvancedControls}
                          onChange={(e) => setMaxScans(e.target.value)}
                          aria-label="Max Scans"
                          className="saas-input w-full px-3 py-2 text-xs disabled:opacity-45"
                        />
                        <input
                          type="password"
                          placeholder={
                            savedQr?.hasPassword ? 'New password' : 'Scan password'
                          }
                          value={qrPassword}
                          disabled={!allowAdvancedControls}
                          onChange={(e) => setQrPassword(e.target.value)}
                          aria-label="Scan password"
                          className="saas-input w-full px-3 py-2 text-xs disabled:opacity-45"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </SaasCard>
          </div>

          {/* CENTER PANEL — LIVE QR PREVIEW & BOTTOM ACTIONS */}
          <div className="md:col-span-6 xl:col-span-4">
            <SaasCard className="xl:sticky xl:top-24">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-heading text-lg font-semibold text-[var(--text-primary)]">
                    2. Live Preview
                  </h2>
                  <p className="truncate text-xs text-[var(--text-muted)]">
                    {title || 'Untitled QR'}
                  </p>
                </div>
                <SaasBadge
                  tone={savedQr ? 'success' : 'primary'}
                  className="shrink-0 whitespace-nowrap"
                >
                  {savedQr ? `${qrMode.toUpperCase()} · Linked` : `${qrMode.toUpperCase()} Preview`}
                </SaasBadge>
              </div>

              <div className="flex min-h-[340px] flex-col items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-6">
                <div
                  className={
                    frameStyle === 'minimal'
                      ? 'rounded-2xl border-2 p-3'
                      : frameStyle === 'badge' || frameStyle === 'card'
                        ? 'rounded-2xl border-2 p-4 text-center'
                        : ''
                  }
                  style={frameStyle !== 'none' ? { borderColor: frameColor } : undefined}
                >
                  <div
                    ref={previewContainerRef}
                    className="flex items-center justify-center overflow-hidden rounded-xl shadow-[0_10px_32px_rgba(0,0,0,0.45)]"
                  />
                  {(frameStyle === 'badge' || frameStyle === 'card') && (
                    <div
                      className="mt-3 rounded-lg px-3 py-1 text-xs font-bold uppercase tracking-widest text-white"
                      style={{ backgroundColor: frameColor }}
                    >
                      {frameText || 'SCAN ME'}
                    </div>
                  )}
                </div>

                {lowContrastWarning && (
                  <p className="mt-3 text-center text-xs font-medium text-amber-300">
                    Foreground and background colors are identical — adjust contrast for scannability.
                  </p>
                )}
              </div>

              <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Encoded QR Payload
                </div>
                <div className="flex items-center justify-between gap-2">
                  <code className="truncate font-mono text-xs text-[var(--color-accent)]">
                    {encodedQrValue}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="saas-btn-secondary shrink-0 px-2.5 py-1 text-xs"
                  >
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              {/* BOTTOM ACTIONS */}
              <div className="mt-5 space-y-3">
                {isAuthenticated && canSaveDynamicQr ? (
                  <SaasButton
                    type="button"
                    onClick={handleSaveDynamicQr}
                    disabled={saving}
                    className="w-full"
                  >
                    {saving ? (
                      <RefreshCw className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    <span>
                      {savedQr
                        ? 'Update Dynamic QR'
                        : qrMode === 'static'
                          ? 'Save Static QR'
                          : 'Save / Create Dynamic QR'}
                    </span>
                  </SaasButton>
                ) : isAuthenticated ? (
                  <Link
                    href="/dashboard"
                    className="flex w-full items-center justify-center rounded-xl border border-amber-500/40 bg-[var(--bg-warning)] px-4 py-2.5 text-center text-xs font-semibold text-amber-200"
                  >
                    Verify Email in Workspace to Mint Dynamic QRs
                  </Link>
                ) : (
                  <Link
                    href="/login"
                    className="saas-btn-primary flex w-full items-center justify-center gap-2 px-4 py-2.5 text-sm"
                  >
                    Sign in to Save Dynamic QR
                  </Link>
                )}

                {savedQr && (
                  <button
                    type="button"
                    onClick={() => {
                      setSavedQr(null);
                      setSuccessMsg(null);
                    }}
                    className="saas-btn-secondary w-full px-4 py-2 text-xs"
                  >
                    Start Fresh QR
                  </button>
                )}

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownload('png')}
                    className="saas-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold"
                  >
                    <Download className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                    <span>PNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload('svg')}
                    className="saas-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold"
                  >
                    <Download className="h-3.5 w-3.5 text-[var(--color-accent)]" />
                    <span>SVG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="saas-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold"
                  >
                    <Printer className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                    <span>Print</span>
                  </button>
                </div>
              </div>
            </SaasCard>
          </div>

          {/* RIGHT PANEL — CUSTOMIZATION */}
          <div className="md:col-span-12 xl:col-span-4">
            <SaasCard>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Sliders className="h-5 w-5 text-[var(--color-accent)]" />
                  <h2 className="font-heading text-lg font-semibold text-[var(--text-primary)]">
                    3. Customization
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={resetCustomization}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset</span>
                </button>
              </div>

              <div className="mb-5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => applyPreset('print')}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--color-primary)]"
                >
                  Classic Print
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('studio')}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--color-primary)] hover:border-[var(--color-primary)]"
                >
                  Studio Blue
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('mint')}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--color-accent)] hover:border-[var(--color-accent)]"
                >
                  Midnight Mint
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-1">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Foreground
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={foregroundColor}
                        onChange={(e) => setForegroundColor(e.target.value)}
                        aria-label="Foreground color picker"
                        className="h-9 w-10 cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5"
                      />
                      <input
                        type="text"
                        value={foregroundColor}
                        onChange={(e) => setForegroundColor(e.target.value)}
                        className="saas-input w-full px-2.5 py-2 font-mono text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Background
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={backgroundColor}
                        onChange={(e) => setBackgroundColor(e.target.value)}
                        aria-label="Background color picker"
                        className="h-9 w-10 cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5"
                      />
                      <input
                        type="text"
                        value={backgroundColor}
                        onChange={(e) => setBackgroundColor(e.target.value)}
                        className="saas-input w-full px-2.5 py-2 font-mono text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* Gradient */}
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                  <label className="flex cursor-pointer items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Foreground Gradient
                    </span>
                    <input
                      type="checkbox"
                      checked={gradientEnabled}
                      onChange={(e) => setGradientEnabled(e.target.checked)}
                      className="h-4 w-4 accent-[var(--color-primary)]"
                    />
                  </label>
                  {gradientEnabled && (
                    <div className="mt-3 grid grid-cols-2 gap-2.5">
                      <select
                        value={gradientType}
                        onChange={(e) =>
                          setGradientType(e.target.value as 'linear' | 'radial')
                        }
                        aria-label="Gradient type"
                        className="saas-input px-2.5 py-2 text-xs"
                      >
                        <option value="linear">Linear</option>
                        <option value="radial">Radial</option>
                      </select>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={gradientColorSecondary}
                          onChange={(e) => setGradientColorSecondary(e.target.value)}
                          aria-label="Gradient secondary color"
                          className="h-9 w-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
                        />
                        <input
                          type="text"
                          value={gradientColorSecondary}
                          onChange={(e) => setGradientColorSecondary(e.target.value)}
                          className="saas-input w-full px-2 py-2 font-mono text-xs"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Dot & Corner styles */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Dot Style
                    </label>
                    <select
                      value={dotStyle}
                      onChange={(e) => setDotStyle(e.target.value as DotStyle)}
                      className="saas-input w-full px-3 py-2 text-xs"
                    >
                      <option value="rounded">Rounded</option>
                      <option value="square">Square</option>
                      <option value="dots">Dots</option>
                      <option value="classy">Classy</option>
                      <option value="classy-rounded">Classy Rounded</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Corner Style
                    </label>
                    <select
                      value={cornerStyle}
                      onChange={(e) => setCornerStyle(e.target.value as CornerStyle)}
                      className="saas-input w-full px-3 py-2 text-xs"
                    >
                      <option value="extra-rounded">Extra Rounded</option>
                      <option value="square">Square</option>
                      <option value="dot">Dot</option>
                    </select>
                  </div>
                </div>

                {/* Frame & CTA */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Frame Style
                    </label>
                    <select
                      value={frameStyle}
                      onChange={(e) => setFrameStyle(e.target.value as FrameStyle)}
                      className="saas-input w-full px-3 py-2 text-xs"
                    >
                      <option value="none">No Frame</option>
                      <option value="minimal">Minimal Border</option>
                      <option value="badge">CTA Badge</option>
                      <option value="card">Visiting Card</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      CTA Label
                    </label>
                    <input
                      type="text"
                      maxLength={32}
                      value={frameText}
                      onChange={(e) => setFrameText(e.target.value)}
                      disabled={frameStyle === 'none'}
                      className="saas-input w-full px-3 py-2 text-xs disabled:opacity-40"
                    />
                  </div>
                </div>

                {frameStyle !== 'none' && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Frame Accent Color
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={frameColor}
                        onChange={(e) => setFrameColor(e.target.value)}
                        aria-label="Frame color picker"
                        className="h-9 w-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5"
                      />
                      <input
                        type="text"
                        value={frameColor}
                        onChange={(e) => setFrameColor(e.target.value)}
                        className="saas-input flex-1 px-3 py-2 font-mono text-xs"
                      />
                    </div>
                  </div>
                )}

                {/* Sliders */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      <span>Size</span>
                      <span className="font-mono text-[var(--color-primary)]">{size}px</span>
                    </div>
                    <input
                      type="range"
                      min={160}
                      max={512}
                      step={8}
                      value={size}
                      onChange={(e) => setSize(Number(e.target.value))}
                      className="w-full accent-[var(--color-primary)]"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      <span>Margin</span>
                      <span className="font-mono text-[var(--color-accent)]">{margin}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={36}
                      step={2}
                      value={margin}
                      onChange={(e) => setMargin(Number(e.target.value))}
                      className="w-full accent-[var(--color-accent)]"
                    />
                  </div>
                </div>

                {/* Logo Upload */}
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Center Brand Logo (PNG, JPEG, WebP, SVG &le; 250KB)
                  </label>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <label className="saas-btn-secondary inline-flex cursor-pointer items-center gap-2 px-3.5 py-2 text-xs">
                      <ImagePlus className="h-4 w-4 text-[var(--color-primary)]" />
                      <span>{uploadingLogo ? 'Uploading...' : 'Upload Logo'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        onChange={handleLogoUpload}
                        className="hidden"
                      />
                    </label>
                    {activeLogoSrc && (
                      <button
                        type="button"
                        onClick={() => {
                          setLogoDataUrl('');
                          setLogoUrl('');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-950/30 px-3 py-2 text-xs text-red-200 hover:bg-red-950/50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </SaasCard>
          </div>
        </div>
      </div>

      {/* Print-Only Visiting Card Sheet */}
      <div className="print-only hidden p-8 text-black">
        <div className="mx-auto max-w-md rounded-2xl border-2 border-black p-6 text-center">
          <div className="text-xs font-bold uppercase tracking-widest">Qrazora</div>
          <h2 className="mt-1 text-xl font-bold">{title}</h2>
          <div ref={printContainerRef} className="my-4 flex justify-center" />
          <p className="break-all font-mono text-xs">{encodedQrValue}</p>
        </div>
      </div>
    </StudioThemeBoundary>
  );
}
