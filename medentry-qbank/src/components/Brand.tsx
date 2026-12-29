export function Brand({ compact = false }: { compact?: boolean }) {
  return <div className={`brand-lockup ${compact ? 'is-compact' : ''}`} role="img" aria-label="MedEntry">
    <span className="brand" aria-hidden="true">Med<span>Entr</span><b>y</b></span>
    <span className="brand-mark" aria-hidden="true">M<span>E</span></span>
  </div>;
}
