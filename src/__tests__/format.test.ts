import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatDateTimeUtc, formatNumber, formatShortDate } from '@/lib/format';

describe('Deterministic SSR/Client Formatting', () => {
  it('formats numbers deterministically with en-IN grouping', () => {
    expect(formatNumber(500000)).toBe('5,00,000');
    expect(formatNumber(1234567)).toBe('12,34,567');
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(Number.NaN)).toBe('0');
  });

  it('formats ISO dates deterministically in UTC across timezones', () => {
    expect(formatShortDate('2026-12-23T23:30:00.000Z')).toBe('23 Dec 2026');
    expect(formatShortDate('invalid-date')).toBe('—');
    expect(formatDateTimeUtc('2026-12-23T10:15:00.000Z')).toContain('2026');
  });

  it('ensures UserDashboard has no bare locale-dependent toLocaleString or toLocaleDateString calls', () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/UserDashboard.tsx'),
      'utf8'
    );
    expect(src).not.toMatch(/\.toLocaleString\(/);
    expect(src).not.toMatch(/\.toLocaleDateString\(/);
  });
});
