import Link from 'next/link';

export type StatusKind = 'empty' | '404' | '403';

function StatusIllustration({ kind }: { kind: StatusKind }) {
  if (kind === '403') {
    return (
      <svg width="110" height="110" viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="62" r="50" fill="#ffedd5" />
        <path d="M40 54 V42 C40 26 80 26 80 42 V54" fill="none" stroke="#ea580c" strokeWidth="8" strokeLinecap="round" />
        <rect x="30" y="50" width="60" height="46" rx="14" fill="#ea580c" />
        <circle cx="60" cy="70" r="6" fill="#fff" />
        <rect x="56" y="72" width="8" height="13" rx="4" fill="#fff" />
      </svg>
    );
  }
  if (kind === '404') {
    return (
      <svg width="110" height="110" viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="62" r="50" fill="#ffedd5" />
        <rect x="26" y="34" width="68" height="58" rx="12" transform="rotate(-8 60 63)" fill="#fff7ed" stroke="#ea580c" strokeWidth="5" />
        <circle cx="48" cy="58" r="5" fill="#ea580c" />
        <circle cx="72" cy="55" r="5" fill="#ea580c" />
        <path d="M46 78 Q60 68 75 77" fill="none" stroke="#ea580c" strokeWidth="5" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width="110" height="110" viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="62" r="50" fill="#ffedd5" />
      <path d="M44 44 C44 28 76 28 76 44" fill="none" stroke="#ea580c" strokeWidth="6" strokeLinecap="round" />
      <path d="M32 42 H88 L94 96 H26 Z" fill="#fff7ed" stroke="#ea580c" strokeWidth="5" strokeLinejoin="round" />
      <circle cx="64" cy="68" r="13" fill="#fff" stroke="#9a3412" strokeWidth="5" />
      <path d="M74 78 L84 88" stroke="#9a3412" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

export function StatusCard({
  kind = 'empty',
  code,
  title,
  description,
  primaryHref,
  primaryLabel,
  secondaryHref,
  secondaryLabel,
  primaryTestId,
}: {
  kind?: StatusKind;
  code?: string;
  title: string;
  description: string;
  primaryHref?: string;
  primaryLabel?: string;
  secondaryHref?: string;
  secondaryLabel?: string;
  primaryTestId?: string;
}) {
  return (
    <section className="status-panel" data-testid={`status-card-${kind}`}>
      <StatusIllustration kind={kind} />
      {code ? <div className="status-code">{code}</div> : null}
      <h2 className="status-title">{title}</h2>
      <p className="status-desc">{description}</p>
      {(primaryHref && primaryLabel) || (secondaryHref && secondaryLabel) ? (
        <div className="status-actions">
          {primaryHref && primaryLabel ? (
            <Link href={primaryHref} className="btn btn-primary" data-testid={primaryTestId}>
              {primaryLabel}
            </Link>
          ) : null}
          {secondaryHref && secondaryLabel ? (
            <Link href={secondaryHref} className="btn btn-outline">
              {secondaryLabel}
            </Link>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
