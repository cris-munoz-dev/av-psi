import type { ReactNode } from 'react';

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
      <div>
        <h1 className="font-headline-lg text-headline-lg text-on-surface">
          {title}
        </h1>
        {description && (
          <p className="font-body-md text-body-md text-on-surface-variant mt-2 max-w-3xl">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`bg-surface-container-lowest border border-outline-variant/30 rounded-lg p-6 ${className}`}
    >
      {children}
    </div>
  );
}

export function LoadingState({ label = 'Cargando…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-outline-variant/30 bg-surface-container-lowest p-6 text-on-surface-variant">
      <span className="material-symbols-outlined animate-spin text-primary">
        progress_activity
      </span>
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-error-container bg-error-container/40 p-4 text-sm text-on-error-container flex flex-col gap-3"
    >
      <span>{message}</span>
      {onRetry && (
        <button
          type="button"
          className="self-start underline font-label-md text-label-md"
          onClick={onRetry}
        >
          Reintentar
        </button>
      )}
    </div>
  );
}

export function Notice({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'success' | 'error';
  children: ReactNode;
}) {
  const classes =
    tone === 'success'
      ? 'border-primary/30 bg-primary-fixed/30 text-on-surface'
      : tone === 'error'
        ? 'border-error-container bg-error-container/40 text-on-error-container'
        : 'border-outline-variant/40 bg-surface-container-low text-on-surface-variant';
  return (
    <div role="status" className={`rounded border px-4 py-3 text-sm ${classes}`}>
      {children}
    </div>
  );
}

export function StatusBadge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'primary' | 'success' | 'warning' | 'error';
}) {
  const classes =
    tone === 'primary'
      ? 'bg-primary-fixed text-on-primary-fixed-variant'
      : tone === 'success'
        ? 'bg-secondary-container text-on-secondary-container'
        : tone === 'warning'
          ? 'bg-tertiary-fixed text-on-tertiary-fixed-variant'
          : tone === 'error'
            ? 'bg-error-container text-on-error-container'
            : 'bg-surface-container text-on-surface-variant';
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-caption font-caption ${classes}`}
    >
      {label}
    </span>
  );
}

export function PrimaryButton({
  children,
  onClick,
  type = 'button',
  disabled = false,
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit';
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`bg-primary text-on-primary font-label-md text-label-md px-5 py-2.5 rounded hover:opacity-90 transition-opacity disabled:opacity-50 ${className}`}
    >
      {children}
    </button>
  );
}

export function SecondaryButton({
  children,
  onClick,
  type = 'button',
  disabled = false,
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit';
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`border border-outline-variant/60 text-on-surface font-label-md text-label-md px-4 py-2.5 rounded hover:bg-surface-container transition-colors disabled:opacity-50 ${className}`}
    >
      {children}
    </button>
  );
}

export function FieldLabel({
  htmlFor,
  children,
}: {
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="font-label-md text-label-md text-tertiary"
    >
      {children}
    </label>
  );
}
