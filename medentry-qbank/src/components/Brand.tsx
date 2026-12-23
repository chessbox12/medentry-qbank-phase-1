export function Brand({ compact = false }: { compact?: boolean }) {
  return compact ? <div className="brand-mark" aria-label="MedEntry">M<span>E</span></div> : (
    <div className="brand" aria-label="MedEntry">Med<span>Entr</span><b>y</b></div>
  );
}
