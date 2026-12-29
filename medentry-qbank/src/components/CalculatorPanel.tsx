import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

export function CalculatorPanel({ onClose }: { onClose: () => void }) {
  const [display, setDisplay] = useState('0');
  const [stored, setStored] = useState<number | null>(null);
  const [operator, setOperator] = useState('');
  const [waitingForOperand, setWaitingForOperand] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useEffect(() => {
    const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButton.current?.focus();
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onCloseRef.current();
    };
    window.addEventListener('keydown', closeWithEscape);
    return () => {
      window.removeEventListener('keydown', closeWithEscape);
      if (returnFocus?.isConnected && !returnFocus.matches(':disabled')) returnFocus.focus();
    };
  }, []);

  const input = (value: string) => {
    setDisplay((current) => {
      if (waitingForOperand || current === 'Error') {
        setWaitingForOperand(false);
        return value === '.' ? '0.' : value;
      }
      if (value === '.' && current.includes('.')) return current;
      return current === '0' ? (value === '.' ? '0.' : value) : `${current}${value}`;
    });
  };
  const calculate = (left: number, right: number, selectedOperator: string) => {
    if (selectedOperator === '+') return left + right;
    if (selectedOperator === '-') return left - right;
    if (selectedOperator === '×') return left * right;
    return right === 0 ? null : left / right;
  };
  const formatResult = (value: number) => String(Number(value.toFixed(8)));
  const choose = (value: string) => {
    if (display === 'Error') return;
    if (stored !== null && operator && !waitingForOperand) {
      const result = calculate(stored, Number(display), operator);
      if (result === null) {
        setDisplay('Error');
        setStored(null);
        setOperator('');
        setWaitingForOperand(true);
        return;
      }
      setStored(result);
      setDisplay(formatResult(result));
    } else if (stored === null) setStored(Number(display));
    setOperator(value);
    setWaitingForOperand(true);
  };
  const equals = () => {
    if (stored === null || !operator || display === 'Error') return;
    const value = Number(display);
    const result = calculate(stored, value, operator);
    setDisplay(result === null ? 'Error' : formatResult(result));
    setStored(null);
    setOperator('');
    setWaitingForOperand(true);
  };

  return <div className="calculator" role="dialog" aria-label="Calculator">
    <header><strong>Calculator</strong><button ref={closeButton} className="icon-button" onClick={onClose} aria-label="Close calculator"><X size={18} /></button></header>
    <output className="calculator-display" aria-live="polite">{display}</output>
    <div className="calculator-grid">{['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '-', '0', '.', '=', '+'].map((value) => <button key={value} onClick={() => value === '=' ? equals() : ['+', '-', '×', '÷'].includes(value) ? choose(value) : input(value)}>{value}</button>)}<button className="clear" onClick={() => { setDisplay('0'); setStored(null); setOperator(''); setWaitingForOperand(false); }}>CLEAR</button></div>
  </div>;
}
