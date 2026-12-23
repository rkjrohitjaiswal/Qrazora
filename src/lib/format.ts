const DETERMINISTIC_LOCALE = 'en-IN';

const numberFormatter = new Intl.NumberFormat(DETERMINISTIC_LOCALE);

const shortDateFormatter = new Intl.DateTimeFormat(DETERMINISTIC_LOCALE, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

const dateTimeUtcFormatter = new Intl.DateTimeFormat(DETERMINISTIC_LOCALE, {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
});

/**
 * Formats numbers deterministically using `en-IN` on both SSR and client hydration.
 */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return numberFormatter.format(value);
}

/**
 * Formats ISO dates deterministically in UTC using `en-IN` on both SSR and client hydration.
 */
export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return shortDateFormatter.format(date);
}

/**
 * Formats ISO date-time strings deterministically in UTC using `en-IN`.
 */
export function formatDateTimeUtc(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return dateTimeUtcFormatter.format(date);
}
