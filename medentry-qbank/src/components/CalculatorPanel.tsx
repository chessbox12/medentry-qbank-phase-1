import { useEffect, useReducer, useRef, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent } from 'react';
import { Calculator, X } from 'lucide-react';
import { initial, keyboardKey, keys, press } from '../trainers/calculator';

export function CalculatorPanel({ onClose }: { onClose: () => void }) {
  const [{ display, memory }, dispatch] = useReducer(press, initial);
  const closeButton = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; offsetX: number; offsetY: number } | null>(null);
  const typing = useRef(false);

  const handleKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return;
    // Keep native Enter activation for focused buttons. Enter evaluates only
    // after typing an expression directly, until focus moves or a key is clicked.
    const key = keyboardKey(event.key);
    if (!key || (key === '=' && !typing.current)) return;
    event.preventDefault();
    typing.current = true;
    dispatch(key);
  };

  const startDrag = (event: PointerEvent<HTMLElement>) => {
    if (!event.isPrimary || event.button !== 0 || closeButton.current?.contains(event.target as Node)) return;
    const bounds = panel.current!.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, offsetX: event.clientX - bounds.left, offsetY: event.clientY - bounds.top };
  };

  const move = (event: PointerEvent<HTMLElement>) => {
    const origin = drag.current;
    if (origin?.id !== event.pointerId || !panel.current) return;
    panel.current.style.setProperty('--calculator-x', `${event.clientX - origin.offsetX}px`);
    panel.current.style.setProperty('--calculator-y', `${event.clientY - origin.offsetY}px`);
  };

  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useEffect(() => {
    const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButton.current?.focus();
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // Leave Escape available for the top dialog, including native cancel.
      const source = event.target instanceof Element ? event.target.closest('dialog, [role="dialog"], [role="alertdialog"]') : null;
      if (source && source !== panel.current) return;
      const modals = document.querySelectorAll('dialog[open], [aria-modal="true"]:not(dialog)');
      if (Array.from(modals).some((modal) => !modal.contains(panel.current))) return;
      event.preventDefault();
      onCloseRef.current();
    };
    window.addEventListener('keydown', closeWithEscape);
    return () => {
      window.removeEventListener('keydown', closeWithEscape);
      if (returnFocus?.isConnected && !returnFocus.matches(':disabled')) returnFocus.focus();
    };
  }, []);

  return <div ref={panel} className="calculator" role="dialog" aria-label="Calculator"
    onKeyDown={handleKey} onFocus={() => { typing.current = false; }} onClick={() => { typing.current = false; }}>
    <header onPointerDown={startDrag} onPointerMove={move} onLostPointerCapture={() => { drag.current = null; }}>
      <Calculator size={16} aria-hidden="true" />Calculator
      <button ref={closeButton} type="button" className="icon-button" onClick={onClose} aria-label="Close calculator"><X size={18} /></button>
    </header>
    <div className="calculator-screen">
      {memory !== 0 && <span className="calculator-memory" aria-label="Memory in use">M</span>}
      {display === 'Error' && <span className="calculator-error" aria-hidden="true">E</span>}
      <output className={`calculator-display${/^-?\d+$/.test(display) ? ' whole' : ''}${display === 'Error' ? ' error' : ''}`} aria-live="polite">
        {display === 'Error' ? <span className="visually-hidden">Error</span>
          : display.startsWith('-') ? <><span className="calculator-sign">-</span>{display.slice(1)}</> : display}
      </output>
    </div>
    <div className="calculator-model"><span>TEXAS INSTRUMENTS</span>TI-108</div>
    <div className="calculator-grid">
      {keys.map((key) => (
        <button key={key} type="button" aria-label={key}
          className={key === '=' ? 'equals' : /^[\d.]$/.test(key) ? 'number' : undefined}
          onClick={() => dispatch(key)}>
          {key === 'CLEAR' ? 'ON/C' : key === '×' ? 'x' : key}
        </button>
      ))}
    </div>
  </div>;
}
