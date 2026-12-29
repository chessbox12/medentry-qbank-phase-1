import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';

type Props = {
  title: string;
  children: ReactNode;
  error: string;
  busy: boolean;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
};

export function ClearAttemptDialog({ title, children, error, busy, confirmLabel = 'CLEAR', onCancel, onConfirm }: Props) {
  const heading = useId();
  const description = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const root = document.documentElement;
    const previousRoot = root.style.overflow;
    const previousBody = document.body.style.overflow;
    dialog.showModal();
    root.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    return () => {
      dialog.close();
      root.style.overflow = previousRoot;
      document.body.style.overflow = previousBody;
    };
  }, []);
  useLayoutEffect(() => {
    // Disabling both buttons during deletion otherwise strands focus on the
    // page body. Return to the safe action if a deletion fails.
    if (busy) ref.current?.focus();
    else cancel.current?.focus();
  }, [busy]);

  return <dialog ref={ref} className="modal clear-attempt-dialog" aria-labelledby={heading}
    aria-describedby={description} aria-busy={busy}
    onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }}
    onPointerDown={event => { if (event.target === event.currentTarget) event.preventDefault(); }}
    onKeyDown={event => {
      if (event.key !== 'Tab') return;
      event.preventDefault();
      if (busy) return;
      if (document.activeElement === cancel.current) confirm.current?.focus();
      else cancel.current?.focus();
    }}>
    <h2 id={heading}>{title}</h2>
    <p id={description}>{children}</p>
    {error && <p className="error-text" role="alert">{error}</p>}
    <div className="modal-actions">
      <button ref={cancel} className="button outline" disabled={busy} onClick={onCancel}>CANCEL</button>
      <button ref={confirm} className="button primary" disabled={busy} onClick={onConfirm}>{confirmLabel}</button>
    </div>
  </dialog>;
}
