import { useState } from 'react';
import { X } from 'lucide-react';

export function CalculatorPanel({ onClose }: { onClose: () => void }) {
  const [display, setDisplay] = useState('0');
  const [stored, setStored] = useState<number | null>(null);
  const [operator, setOperator] = useState('');

  const input = (value: string) => setDisplay((current) => current === '0' ? value : `${current}${value}`);
  const choose = (value: string) => {
    setStored(Number(display));
    setOperator(value);
    setDisplay('0');
  };
  const equals = () => {
    if (stored === null || !operator) return;
    const value = Number(display);
    const result = operator === '+' ? stored + value : operator === '-' ? stored - value : operator === '×' ? stored * value : value === 0 ? 0 : stored / value;
    setDisplay(String(Number(result.toFixed(8))));
    setStored(null);
    setOperator('');
  };

  return <div className="calculator" role="dialog" aria-label="Calculator">
    <header><strong>Calculator</strong><button className="icon-button" onClick={onClose} aria-label="Close calculator"><X size={18} /></button></header>
    <output className="calculator-display">{display}</output>
    <div className="calculator-grid">{['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '-', '0', '.', '=', '+'].map((value) => <button key={value} onClick={() => value === '=' ? equals() : ['+', '-', '×', '÷'].includes(value) ? choose(value) : input(value)}>{value}</button>)}<button className="clear" onClick={() => { setDisplay('0'); setStored(null); setOperator(''); }}>CLEAR</button></div>
  </div>;
}
