import { useEffect, useImperativeHandle, useReducer, useRef, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent, type Ref } from 'react';
import { X } from 'lucide-react';
import { initial, keyboardKey, keys, press } from '../trainers/calculator';

// Seven segments clockwise from the top, with the centre bar last.
// Keep the actual number in the live output for copy and screen readers.
const segments = [
  'M1 0H14L11.5 3H3.5Z',
  'M15 1V12L12 10V4Z',
  'M15 14V25L12 22V16Z',
  'M1 26H14L11.5 23H3.5Z',
  'M0 14V25L3 22V16Z',
  'M0 1V12L3 10V4Z',
  'M1 13L3.5 11.5H11.5L14 13L11.5 14.5H3.5Z',
];
const digitPaths = ['012345', '12', '01643', '01623', '5612', '05623', '056234', '012', '0123456', '012356']
  .map(active => [...active].map(i => segments[Number(i)]).join(''));

function CalculatorDigits({ value }: { value: string }) {
  // Numeric results outside the keypad format (such as exponents) must
  // remain legible instead of being reduced to the supported glyphs.
  if (!/^\d+(?:\.\d*)?$/.test(value)) return value;
  const point = value.indexOf('.');
  const width = value.length * 20 - (point < 0 ? 5 : 16);
  return <>
    <span className="visually-hidden">{value}</span>
    <svg aria-hidden="true" focusable="false" width={width} height="26"
      viewBox={`0 0 ${width} 26`} fill="currentColor" preserveAspectRatio="none">
      {[...value].map((digit, index) => digit === '.'
        ? <rect key={index} x={index * 20} y={23} width={3} height={3} />
        : <path key={index} transform={`translate(${index * 20 - (point >= 0 && index > point ? 11 : 0)})`}
          d={digitPaths[Number(digit)]} />)}
    </svg>
  </>;
}

export function CalculatorPanel({ onClose, ref }: { onClose: () => void; ref?: Ref<{ focus: () => void }> }) {
  const [{ display, memory }, dispatch] = useReducer(press, initial);
  const closeButton = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ target: HTMLElement; id: number; offsetX: number; offsetY: number } | null>(null);
  const typing = useRef(false);
  useImperativeHandle(ref, () => ({
    focus() {
      if (!panel.current?.contains(document.activeElement)) closeButton.current?.focus();
    },
  }), []);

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
    if (drag.current || !panel.current || !event.isPrimary || event.button !== 0
      || closeButton.current?.contains(event.target as Node)) return;
    // Moving the panel must not blur the keypad or cancel a typed expression.
    // If the question had focus, return keyboard input to the calculator.
    event.preventDefault();
    if (!panel.current.contains(document.activeElement)) closeButton.current?.focus({ preventScroll: true });
    const bounds = panel.current.getBoundingClientRect();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    drag.current = { target, id: event.pointerId, offsetX: event.clientX - bounds.left, offsetY: event.clientY - bounds.top };
  };

  const stopDrag = (event?: PointerEvent<HTMLElement>) => {
    const origin = drag.current;
    if (!origin || (event && event.pointerId !== origin.id)) return;
    drag.current = null;
    if (origin.target.hasPointerCapture(origin.id)) origin.target.releasePointerCapture(origin.id);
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
    const endGesture = () => stopDrag();
    window.addEventListener('blur', endGesture);
    window.addEventListener('resize', endGesture);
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
      endGesture();
      window.removeEventListener('blur', endGesture);
      window.removeEventListener('resize', endGesture);
      window.removeEventListener('keydown', closeWithEscape);
      // Expiry can close the calculator and mount a decision in one render.
      // Its layout effect has already focused the dialog before this cleanup.
      if (returnFocus?.isConnected && !returnFocus.matches(':disabled')
        && !document.querySelector('dialog[open], [aria-modal="true"]:not(dialog)')) returnFocus.focus();
    };
  }, []);

  // Clicking the readout or casing must keep keys inside the calculator.
  // Otherwise C can select the underlying answer. Only keypad focus should
  // restore native Enter activation after typing an expression.
  return <div ref={panel} className="calculator" role="dialog" aria-label="Calculator" tabIndex={-1}
    onKeyDown={handleKey} onFocus={event => {
      if (event.target !== event.currentTarget) typing.current = false;
    }}>
    <header onPointerDown={startDrag} onPointerMove={move}
      onPointerUp={stopDrag} onPointerCancel={stopDrag} onLostPointerCapture={stopDrag}>
      <svg aria-hidden="true" width="14" height="18" viewBox="0 0 14 18" fill="none" stroke="currentColor" strokeWidth="1.6">
        <rect x="1" y="1" width="12" height="16" rx="2.5" />
        <path d="M1 6h12" />
      </svg>Calculator
      <button ref={closeButton} type="button" className="icon-button" onClick={onClose} aria-label="Close calculator"><X size={18} /></button>
    </header>
    <div className="calculator-screen">
      {memory !== 0 && <span className="calculator-memory" aria-label="Memory in use">M</span>}
      {display === 'Error' && <span className="calculator-error" aria-hidden="true">E</span>}
      <output className={`calculator-display${/^-?\d+$/.test(display) ? ' whole' : ''}${display === 'Error' ? ' error' : ''}`} aria-live="polite">
        {display === 'Error' ? <span className="visually-hidden">Error</span>
          : <>{display.startsWith('-') && <span className="calculator-sign">-</span>}
            <CalculatorDigits value={display.replace(/^-/, '')} /></>}
      </output>
    </div>
    <div className="calculator-model"><span>TEXAS INSTRUMENTS</span>TI-108</div>
    <div className="calculator-grid">
      {keys.map((key) => (
        <button key={key} type="button" aria-label={key}
          className={key === '=' ? 'equals' : /^[\d.]$/.test(key) ? 'number' : undefined}
          onClick={() => { typing.current = false; dispatch(key); }}>
          {key === 'CLEAR' ? 'ON/C' : key === '×' ? 'x' : key}
        </button>
      ))}
    </div>
  </div>;
}
