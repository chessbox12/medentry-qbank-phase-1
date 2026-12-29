export function Brand({ compact = false }: { compact?: boolean }) {
  return <div className={`brand-lockup ${compact ? 'is-compact' : ''}`} role="img" aria-label="MedEntry">
    <span className="brand" aria-hidden="true">Med<span>Entr</span><b>y</b></span>
    <svg className="brand-mark" viewBox="0 0 26 24" width="26" height="24" fill="none" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3.4 18.1a11.5 11.5 0 1 1 17.2 2.3c-2.4 2.1-6.3.6-6.3-2.6v-2.1" />
        <path d="M9.1 7.6H7.8v4.6a4 4 0 0 0 8 0V7.6h-1.3" />
      </g>
      <circle cx="5.2" cy="20.3" r="2.6" fill="#f2473a" />
    </svg>
  </div>;
}
