import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';

export function StudioThemeBoundary({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div data-theme="studio" className={`studio-theme ${className}`}>
      {children}
    </div>
  );
}

export function SaasCard({
  children,
  variant = 'default',
  padding = 'md',
  className = '',
}: {
  children: ReactNode;
  variant?: 'default' | 'subtle' | 'elevated';
  padding?: 'none' | 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const variantClass =
    variant === 'elevated'
      ? 'saas-card-elevated'
      : variant === 'subtle'
        ? 'saas-card-subtle'
        : 'saas-card';

  const padClass =
    padding === 'none'
      ? ''
      : padding === 'sm'
        ? 'p-4'
        : padding === 'lg'
          ? 'p-6 sm:p-8'
          : 'p-5 sm:p-6';

  return <div className={`${variantClass} ${padClass} ${className}`}>{children}</div>;
}

export function SaasButton({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'accent' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizeClass =
    size === 'sm'
      ? 'px-3 py-1.5 text-xs'
      : size === 'lg'
        ? 'px-5 py-3 text-sm'
        : 'px-4 py-2.5 text-sm';

  const variantClass =
    variant === 'primary'
      ? 'saas-btn-primary'
      : variant === 'secondary'
        ? 'saas-btn-secondary'
        : variant === 'accent'
          ? 'rounded-xl bg-[var(--color-accent)] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50'
          : variant === 'danger'
            ? 'rounded-xl bg-red-600 font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50'
            : 'rounded-xl px-3 py-2 font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)]';

  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-2 ${sizeClass} ${variantClass} ${className}`}
    >
      {children}
    </button>
  );
}

export function SaasInput({
  className = '',
  hasError = false,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { hasError?: boolean }) {
  return (
    <input
      {...props}
      className={`saas-input w-full px-3.5 py-2.5 text-sm ${
        hasError ? 'border-red-500 focus:border-red-500' : ''
      } ${className}`}
    />
  );
}

export function SaasBadge({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'primary' | 'accent' | 'success' | 'warning' | 'danger';
  className?: string;
}) {
  const toneClass =
    tone === 'primary'
      ? 'bg-[var(--color-primary)]/12 text-[var(--color-primary)] border-[var(--color-primary)]/20'
      : tone === 'accent' || tone === 'success'
        ? 'saas-badge-success border-[var(--color-accent)]/20'
        : tone === 'warning'
          ? 'saas-badge-warning border-amber-300/40'
          : tone === 'danger'
            ? 'bg-red-50 text-red-700 border-red-200'
            : 'bg-[var(--bg-canvas)] text-[var(--text-muted)] border-[var(--border-subtle)]';

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${toneClass} ${className}`}
    >
      {children}
    </span>
  );
}

export function SaasTableShell({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`saas-table-wrap ${className}`}>{children}</div>;
}

export function SaasModal({
  open,
  title,
  description,
  onClose,
  children,
  maxWidthClass = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  maxWidthClass?: string;
}) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#10141D]/55 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`saas-modal w-full ${maxWidthClass} p-6`}>
        <div className="mb-4">
          <h3 className="font-heading text-lg font-semibold text-[var(--text-primary)]">
            {title}
          </h3>
          {description && (
            <p className="mt-1 text-sm text-[var(--text-muted)]">{description}</p>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}

export function SaasSkeleton({ className = 'h-4 w-full' }: { className?: string }) {
  return <div aria-hidden="true" className={`saas-skeleton ${className}`} />;
}
