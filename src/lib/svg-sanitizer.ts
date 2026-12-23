const MAX_LOGO_BYTES = 250 * 1024;

export type AllowedLogoMime =
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'image/svg+xml';

/**
 * Strips dangerous elements, event handlers, and scriptable URIs from SVG markup.
 */
export function sanitizeSvg(rawSvg: string): string {
  const trimmed = rawSvg.trim();
  if (!/<svg[\s>]/i.test(trimmed) || !/<\/svg>/i.test(trimmed)) {
    throw new Error('Invalid SVG document.');
  }

  let clean = trimmed
    // Remove XML processing instructions / DOCTYPE that could contain entity attacks
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<!ENTITY[\s\S]*?>/gi, '')
    // Remove dangerous tags and their contents
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[\s\S]*?>/gi, '')
    .replace(/<link[\s\S]*?>/gi, '')
    .replace(/<meta[\s\S]*?>/gi, '')
    // Remove self-closing dangerous tags
    .replace(/<(script|foreignObject|iframe|object)\b[^>]*\/>/gi, '')
    // Strip inline event handlers (onload, onclick, onerror, etc.)
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    // Strip javascript:/vbscript:/data:text/html in href, xlink:href, src
    .replace(
      /\s+(xlink:href|href|src)\s*=\s*(?:"\s*(?:javascript|vbscript|data:text\/html)[^"]*"|'\s*(?:javascript|vbscript|data:text\/html)[^']*')/gi,
      ''
    )
    // Strip CSS expression() or javascript: in style attributes
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/url\s*\(\s*["']?\s*javascript:[^)]*\)/gi, '');

  clean = clean.trim();
  if (!/<svg[\s>]/i.test(clean)) {
    throw new Error('SVG rejected after sanitization.');
  }
  return clean;
}

function hasPngMagic(buf: Buffer): boolean {
  return (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  );
}

function hasJpegMagic(buf: Buffer): boolean {
  return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

function hasWebpMagic(buf: Buffer): boolean {
  return (
    buf.length >= 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  );
}

export function validateAndSanitizeLogo(
  buffer: Buffer,
  mimeType: string,
  maxBytes = MAX_LOGO_BYTES
): { mimeType: AllowedLogoMime; buffer: Buffer } {
  if (buffer.length === 0 || buffer.length > maxBytes) {
    throw new Error(`Logo file must be between 1 byte and ${Math.round(maxBytes / 1024)}KB.`);
  }

  if (mimeType === 'image/png') {
    if (!hasPngMagic(buffer)) throw new Error('Invalid PNG file signature.');
    return { mimeType, buffer };
  }
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    if (!hasJpegMagic(buffer)) throw new Error('Invalid JPEG file signature.');
    return { mimeType: 'image/jpeg', buffer };
  }
  if (mimeType === 'image/webp') {
    if (!hasWebpMagic(buffer)) throw new Error('Invalid WebP file signature.');
    return { mimeType, buffer };
  }
  if (mimeType === 'image/svg+xml') {
    const sanitized = sanitizeSvg(buffer.toString('utf8'));
    return { mimeType, buffer: Buffer.from(sanitized, 'utf8') };
  }

  throw new Error('Unsupported logo format. Use PNG, JPEG, WebP, or SVG.');
}
