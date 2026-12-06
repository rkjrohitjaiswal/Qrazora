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
  Printer,
  RefreshCw,
  Save,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type QRCodeStylingType from 'qr-code-styling';
import type { QrCodeDTO } from '@/lib/qr-service';
import { buildPermanentRedirectUrl, isTemporaryDeploymentUrl } from '@/lib/env';

interface QrStudioProps {
  isAuthenticated: boolean;
  canonicalBaseUrl: string;
  initialQr?: QrCodeDTO | null;
}

type DotStyle = 'square' | 'dots' | 'rounded' | 'classy' | 'classy-rounded';
type CornerStyle = 'square' | 'dot' | 'extra-rounded';
type ErrorCorrection = 'L' | 'M' | 'Q' | 'H';

const MAX_LOGO_BYTES = 250 * 1024;

export function QrStudio({
  isAuthenticated,
  canonicalBaseUrl,
  initialQr = null,
}: QrStudioProps) {
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const printContainerRef = useRef<HTMLDivElement | null>(null);
  const qrInstanceRef = useRef<QRCodeStylingType | null>(null);
  const printQrInstanceRef = useRef<QRCodeStylingType | null>(null);

  const [savedQr, setSavedQr] = useState<QrCodeDTO | null>(initialQr);
  const [title, setTitle] = useState(initialQr?.title ?? 'Visiting Card — Primary');
  const [destinationUrl, setDestinationUrl] = useState(
    initialQr?.destinationUrl ?? 'https://qrazora.com'
  );
  const [permanentDomain, setPermanentDomain] = useState(() => {
    if (canonicalBaseUrl) return canonicalBaseUrl;
    if (typeof window !== 'undefined') return window.location.origin;
    return 'https://qrazora.com';
  });

  // Style state
  const [foregroundColor, setForegroundColor] = useState(
    initialQr?.style.foregroundColor ?? '#E87945'
  );
  const [backgroundColor, setBackgroundColor] = useState(
    initialQr?.style.backgroundColor ?? '#090A0C'
  );
  const [size, setSize] = useState(initialQr?.style.size ?? 300);
  const [margin, setMargin] = useState(initialQr?.style.margin ?? 12);
  const [dotStyle, setDotStyle] = useState<DotStyle>(
    initialQr?.style.dotStyle ?? 'rounded'
  );
  const [cornerStyle, setCornerStyle] = useState<CornerStyle>(
    initialQr?.style.cornerStyle ?? 'extra-rounded'
  );
  const [errorCorrectionLevel, setErrorCorrectionLevel] = useState<ErrorCorrection>(
    initialQr?.style.errorCorrectionLevel ?? 'H'
  );
  const [logoDataUrl, setLogoDataUrl] = useState(initialQr?.style.logoDataUrl ?? '');

  // UI feedback state
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Sync permanentDomain on mount if canonicalBaseUrl was empty
  useEffect(() => {
    if (!canonicalBaseUrl && typeof window !== 'undefined') {
      setPermanentDomain(window.location.origin);
    }
  }, [canonicalBaseUrl]);

  const encodedQrValue = useMemo(() => {
    if (savedQr) {
      return buildPermanentRedirectUrl(savedQr.shortCode, permanentDomain);
    }
    return destinationUrl.trim() || 'https://qrazora.com';
  }, [savedQr, permanentDomain, destinationUrl]);

  const isTempDomain = useMemo(
    () => isTemporaryDeploymentUrl(permanentDomain),
    [permanentDomain]
  );

  // Initialize and update live QR preview + print QR
  useEffect(() => {
    let active = true;

    async function renderQr() {
      const { default: QRCodeStyling } = await import('qr-code-styling');
      if (!active) return;

      const options = {
        width: size,
        height: size,
        margin,
        data: encodedQrValue,
        image: logoDataUrl || undefined,
        qrOptions: {
          errorCorrectionLevel,
        },
        dotsOptions: {
          color: foregroundColor,
          type: dotStyle,
        },
        backgroundOptions: {
          color: backgroundColor,
        },
        cornersSquareOptions: {
          color: foregroundColor,
          type: cornerStyle,
        },
        cornersDotOptions: {
          color: foregroundColor,
        },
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

      // Render high-contrast print version (always crisp dark-on-white for reliable scanning)
      const printOptions = {
        ...options,
        width: 240,
        height: 240,
        margin: 8,
        dotsOptions: {
          color: '#090A0C',
          type: dotStyle,
        },
        backgroundOptions: {
          color: '#FFFFFF',
        },
        cornersSquareOptions: {
          color: '#090A0C',
          type: cornerStyle,
        },
        cornersDotOptions: {
          color: '#090A0C',
        },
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
    size,
    margin,
    dotStyle,
    cornerStyle,
    errorCorrectionLevel,
    logoDataUrl,
  ]);

  function handleLogoUpload(event: React.ChangeEvent<HTMLInputElement>) {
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

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoDataUrl(reader.result);
        setErrorCorrectionLevel('H');
      }
    };
    reader.readAsDataURL(file);
  }

  function applyPreset(preset: 'copper' | 'print' | 'ivory') {
    if (preset === 'copper') {
      setForegroundColor('#E87945');
      setBackgroundColor('#090A0C');
    } else if (preset === 'print') {
      setForegroundColor('#090A0C');
      setBackgroundColor('#FFFFFF');
    } else {
      setForegroundColor('#F3F0ED');
      setBackgroundColor('#151619');
    }
  }

  async function handleSaveDynamicQr() {
    setErrorMsg(null);
    setSuccessMsg(null);
    setSaving(true);

    const payload = {
      title,
      destinationUrl,
      style: {
        foregroundColor,
        backgroundColor,
        size,
        margin,
        dotStyle,
        cornerStyle,
        errorCorrectionLevel,
        logoDataUrl,
      },
    };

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
        setErrorMsg(data.error || 'Failed to save dynamic QR code.');
        return;
      }

      setSavedQr(data.item);
      setSuccessMsg(
        savedQr
          ? 'Dynamic QR updated — printed QR code remains unchanged!'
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

  function handlePrint() {
    window.print();
  }

  return (
    <>
      <div className="no-print mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Hero Header */}
        <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-[#E87945]/35 bg-[#151619] px-3 py-1 text-xs font-medium text-[#E87945]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Visiting Card Ready • Permanent Dynamic Redirects</span>
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-[#F3F0ED] sm:text-4xl">
              Qrazora QR Studio
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-[#F3F0ED]/70">
              Mint a permanent <code className="text-[#E87945]">/r/[shortCode]</code> QR
              for print, customize its copper-grade styling, and update the destination
              anytime without reprinting.
            </p>
          </div>

          {!isAuthenticated && (
            <Link
              href="/admin/login"
              className="copper-btn inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm"
            >
              Sign in as Admin to Save Dynamic QRs
            </Link>
          )}
        </div>

        {/* Alerts */}
        {errorMsg && (
          <div className="mb-6 flex items-center gap-3 rounded-xl border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
            <span>{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="mb-6 flex items-center gap-3 rounded-xl border border-[#E87945]/50 bg-[#E87945]/10 px-4 py-3 text-sm text-[#F3F0ED]">
            <Check className="h-4 w-4 shrink-0 text-[#E87945]" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left Controls Column */}
          <div className="space-y-6 lg:col-span-7">
            {/* Destination & Dynamic Link Card */}
            <section className="copper-panel rounded-2xl p-6">
              <div className="mb-5 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Link2 className="h-5 w-5 text-[#E87945]" />
                  <h2 className="text-lg font-semibold text-[#F3F0ED]">
                    Dynamic Destination &amp; Identity
                  </h2>
                </div>
                {savedQr && (
                  <span className="rounded-full border border-[#E87945]/40 bg-[#E87945]/10 px-2.5 py-0.5 font-mono text-xs text-[#E87945]">
                    {savedQr.shortCode}
                  </span>
                )}
              </div>

              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[#F3F0ED]/70">
                    Card / Asset Title
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Founder Visiting Card"
                    className="copper-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[#F3F0ED]/70">
                    Destination URL (Editable Anytime)
                  </label>
                  <input
                    type="url"
                    value={destinationUrl}
                    onChange={(e) => setDestinationUrl(e.target.value)}
                    placeholder="https://example.com/profile"
                    className="copper-input w-full rounded-xl px-3.5 py-2.5 text-sm font-mono"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[#F3F0ED]/70">
                    Canonical Production Domain (Printed inside QR)
                  </label>
                  <input
                    type="url"
                    value={permanentDomain}
                    onChange={(e) => setPermanentDomain(e.target.value)}
                    placeholder="https://qrazora.com"
                    className="copper-input w-full rounded-xl px-3.5 py-2.5 text-sm font-mono"
                  />
                  {isTempDomain && (
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-400">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      Temporary local/preview URL detected. Set your permanent domain
                      before printing onto physical visiting cards.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  {isAuthenticated ? (
                    <button
                      type="button"
                      onClick={handleSaveDynamicQr}
                      disabled={saving}
                      className="copper-btn inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm"
                    >
                      {saving ? (
                        <RefreshCw className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                      <span>
                        {savedQr ? 'Update Dynamic QR' : 'Mint Permanent Dynamic QR'}
                      </span>
                    </button>
                  ) : (
                    <Link
                      href="/admin/login"
                      className="inline-flex items-center gap-2 rounded-xl border border-[#E87945]/40 bg-[#090A0C] px-4 py-2.5 text-sm font-medium text-[#E87945] hover:bg-[#E87945]/10"
                    >
                      Login to Mint Permanent /r/ Link
                    </Link>
                  )}

                  {savedQr && (
                    <button
                      type="button"
                      onClick={() => {
                        setSavedQr(null);
                        setSuccessMsg(null);
                      }}
                      className="rounded-xl border border-[#F3F0ED]/15 px-4 py-2.5 text-sm text-[#F3F0ED]/75 hover:border-[#E87945]/40 hover:text-[#F3F0ED]"
                    >
                      Start Fresh QR
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Styling Controls Card */}
            <section className="copper-panel rounded-2xl p-6">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Sliders className="h-5 w-5 text-[#E87945]" />
                  <h2 className="text-lg font-semibold text-[#F3F0ED]">
                    Studio Appearance &amp; Geometry
                  </h2>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => applyPreset('copper')}
                    className="rounded-lg border border-[#E87945]/35 bg-[#090A0C] px-2.5 py-1 text-xs text-[#E87945] hover:bg-[#E87945]/10"
                  >
                    Copper Dark
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('print')}
                    className="rounded-lg border border-[#F3F0ED]/20 bg-white px-2.5 py-1 text-xs font-medium text-[#090A0C] hover:bg-[#F3F0ED]"
                  >
                    Print Contrast
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('ivory')}
                    className="rounded-lg border border-[#F3F0ED]/20 bg-[#151619] px-2.5 py-1 text-xs text-[#F3F0ED] hover:border-[#E87945]/40"
                  >
                    Obsidian Ivory
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                {/* Foreground Color */}
                <div>
                  <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[#F3F0ED]/70">
                    Foreground Color
                  </label>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="color"
                      value={foregroundColor}
                      onChange={(e) => setForegroundColor(e.target.value)}
                      className="h-10 w-12 cursor-pointer rounded-lg border border-[#F3F0ED]/20 bg-[#090A0C] p-1"
                    />
                    <input
                      type="text"
                      value={foregroundColor}
                      onChange={(e) => setForegroundColor(e.target.value)}
                      className="copper-input flex-1 rounded-xl px-3 py-2 font-mono text-sm"
                    />
                  </div>
                </div>

                {/* Background Color */}
                <div>
                  <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[#F3F0ED]/70">
                    Background Color
                  </label>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="color"
                      value={backgroundColor}
                      onChange={(e) => setBackgroundColor(e.target.value)}
                      className="h-10 w-12 cursor-pointer rounded-lg border border-[#F3F0ED]/20 bg-[#090A0C] p-1"
                    />
                    <input
                      type="text"
                      value={backgroundColor}
                      onChange={(e) => setBackgroundColor(e.target.value)}
                      className="copper-input flex-1 rounded-xl px-3 py-2 font-mono text-sm"
                    />
                  </div>
                </div>

                {/* Size Slider */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs font-medium uppercase tracking-wider text-[#F3F0ED]/70">
                    <span>Export Size</span>
                    <span className="font-mono text-[#E87945]">{size}px</span>
                  </div>
                  <input
                    type="range"
                    min={160}
                    max={512}
                    step={8}
                    value={size}
                    onChange={(e) => setSize(Number(e.target.value))}
                    className="w-full accent-[#E87945]"
                  />
                </div>

                {/* Margin Slider */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs font-medium uppercase tracking-wider text-[#F3F0ED]/70">
                    <span>Quiet Zone Margin</span>
                    <span className="font-mono text-[#E87945]">{margin}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={32}
                    step={2}
                    value={margin}
                    onChange={(e) => setMargin(Number(e.target.value))}
                    className="w-full accent-[#E87945]"
                  />
                </div>

                {/* Dot Style */}
                <div>
                  <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[#F3F0ED]/70">
                    Module Pattern
                  </label>
                  <select
                    value={dotStyle}
                    onChange={(e) => setDotStyle(e.target.value as DotStyle)}
                    className="copper-input w-full rounded-xl px-3 py-2.5 text-sm"
                  >
                    <option value="rounded">Rounded</option>
                    <option value="square">Sharp Square</option>
                    <option value="dots">Circular Dots</option>
                    <option value="classy">Classy</option>
                    <option value="classy-rounded">Classy Rounded</option>
                  </select>
                </div>

                {/* Corner Style */}
                <div>
                  <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[#F3F0ED]/70">
                    Finder Corners
                  </label>
                  <select
                    value={cornerStyle}
                    onChange={(e) => setCornerStyle(e.target.value as CornerStyle)}
                    className="copper-input w-full rounded-xl px-3 py-2.5 text-sm"
                  >
                    <option value="extra-rounded">Extra Rounded</option>
                    <option value="square">Square</option>
                    <option value="dot">Dot</option>
                  </select>
                </div>

                {/* Error Correction */}
                <div>
                  <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[#F3F0ED]/70">
                    Error Correction
                  </label>
                  <select
                    value={errorCorrectionLevel}
                    onChange={(e) =>
                      setErrorCorrectionLevel(e.target.value as ErrorCorrection)
                    }
                    className="copper-input w-full rounded-xl px-3 py-2.5 text-sm"
                  >
                    <option value="H">H — High (30%, best with logo)</option>
                    <option value="Q">Q — Quartile (25%)</option>
                    <option value="M">M — Medium (15%)</option>
                    <option value="L">L — Low (7%)</option>
                  </select>
                </div>

                {/* Logo Upload */}
                <div>
                  <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[#F3F0ED]/70">
                    Center Brand Logo (Max 250KB)
                  </label>
                  <div className="flex items-center gap-2">
                    <label className="copper-input flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm hover:border-[#E87945]/60">
                      <ImagePlus className="h-4 w-4 text-[#E87945]" />
                      <span>{logoDataUrl ? 'Replace Logo' : 'Upload Logo'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        onChange={handleLogoUpload}
                        className="hidden"
                      />
                    </label>
                    {logoDataUrl && (
                      <button
                        type="button"
                        onClick={() => setLogoDataUrl('')}
                        title="Remove logo"
                        className="rounded-xl border border-red-500/35 bg-red-950/30 p-2.5 text-red-300 hover:bg-red-950/60"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Right Live Preview & Export Column */}
          <div className="lg:col-span-5">
            <div className="copper-panel sticky top-24 rounded-2xl p-6">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-[#F3F0ED]">Live Preview</h2>
                  <p className="text-xs text-[#F3F0ED]/60">
                    {savedQr
                      ? 'Encodes permanent dynamic redirect'
                      : 'Direct preview (mint to make dynamic)'}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                    savedQr
                      ? 'border border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                      : 'border border-[#E87945]/35 bg-[#E87945]/10 text-[#E87945]'
                  }`}
                >
                  {savedQr ? 'Dynamic Linked' : 'Studio Preview'}
                </span>
              </div>

              {/* QR Stage */}
              <div className="flex min-h-[340px] items-center justify-center rounded-2xl border border-[#E87945]/20 bg-[#090A0C] p-6">
                <div
                  ref={previewContainerRef}
                  className="flex items-center justify-center overflow-hidden rounded-xl shadow-[0_0_32px_rgba(232,121,69,0.12)]"
                />
              </div>

              {/* Encoded URL Readout */}
              <div className="mt-4 rounded-xl border border-[#F3F0ED]/10 bg-[#090A0C] p-3">
                <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-[#F3F0ED]/55">
                  Encoded QR Payload
                </div>
                <div className="flex items-center justify-between gap-2">
                  <code className="truncate font-mono text-xs text-[#E87945]">
                    {encodedQrValue}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="shrink-0 rounded-lg border border-[#F3F0ED]/15 px-2.5 py-1 text-xs text-[#F3F0ED]/80 hover:border-[#E87945]/50 hover:text-[#F3F0ED]"
                  >
                    {copied ? (
                      <span className="inline-flex items-center gap-1 text-emerald-300">
                        <Check className="h-3.5 w-3.5" /> Copied
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <Copy className="h-3.5 w-3.5" /> Copy
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {/* Export Actions */}
              <div className="mt-5 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleDownload('png')}
                  className="copper-btn inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm"
                >
                  <Download className="h-4 w-4" />
                  <span>Export PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownload('svg')}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E87945]/45 bg-[#090A0C] px-4 py-2.5 text-sm font-semibold text-[#E87945] transition hover:bg-[#E87945]/10"
                >
                  <Download className="h-4 w-4" />
                  <span>Export SVG</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handlePrint}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-[#F3F0ED]/15 bg-[#090A0C] px-4 py-2.5 text-sm font-medium text-[#F3F0ED]/85 transition hover:border-[#E87945]/45 hover:text-[#F3F0ED]"
              >
                <Printer className="h-4 w-4 text-[#E87945]" />
                <span>Print-Friendly Visiting Card Sheet</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Print-Friendly Visiting Card Sheet (visible only when printing) */}
      <div className="print-only hidden p-10 text-[#090A0C]">
        <div className="mx-auto max-w-md rounded-2xl border-2 border-[#090A0C] p-8 text-center">
          <div className="text-xs font-bold uppercase tracking-[0.25em] text-[#A84E32]">
            QRAZORA VERIFIED DYNAMIC QR
          </div>
          <h1 className="mt-2 text-2xl font-bold text-[#090A0C]">{title}</h1>
          <div
            ref={printContainerRef}
            className="my-6 flex items-center justify-center"
          />
          <div className="rounded-lg border border-neutral-300 bg-neutral-50 px-3 py-2 font-mono text-xs text-[#090A0C]">
            {encodedQrValue}
          </div>
          <p className="mt-3 text-xs text-neutral-600">
            Scan with any smartphone camera. Destination updates dynamically without
            reprinting.
          </p>
        </div>
      </div>
    </>
  );
}
