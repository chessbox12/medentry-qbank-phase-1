export const keys = [
  '+/-', '√', '%', '÷',
  'MRC', 'M —', 'M+', '×',
  '7', '8', '9', '-',
  '4', '5', '6', '+',
  '1', '2', '3', '=',
  'CLEAR', '0', '.',
] as const;

export type Key = typeof keys[number] | 'CLEAR_ENTRY';
type Operator = '+' | '-' | '×' | '÷';
type CalculatorState = {
  display: string;
  memory: number;
  pending: { left: number; operator: Operator } | null;
  repeat: { operator: Operator; operand: number } | null;
  mode: 'input' | 'waiting' | 'result' | 'recalled';
};

export const initial: CalculatorState = { display: '0', memory: 0, pending: null, repeat: null, mode: 'input' };

export function keyboardKey(key: string): Key | undefined {
  switch (key) {
    case 'Enter': return '=';
    case '*': return '×';
    case '/': return '÷';
    case 'c': case 'Backspace': return 'CLEAR_ENTRY';
    case '+': case '-': case '.': case '%': return key;
    default: return /^\d$/.test(key) ? key as Key : undefined;
  }
}

function calculate(left: number, operator: Operator, right: number) {
  switch (operator) {
    case '+': return left + right;
    case '-': return left - right;
    case '×': return left * right;
    case '÷': return left / right;
  }
}

export function press(state: CalculatorState, key: Key): CalculatorState {
  const { display, memory, pending, repeat, mode } = state;
  const value = Number(display);
  const result = (number: number, nextRepeat: CalculatorState['repeat'] = null): CalculatorState => Number.isFinite(number)
    ? { ...state, display: String(Number(number.toFixed(8))), repeat: nextRepeat, mode: 'result' }
    : { ...initial, memory, display: 'Error', mode: 'result' };

  if (key === 'CLEAR') return { ...initial, memory };
  if (key === 'CLEAR_ENTRY') return { ...initial, memory, pending };
  if (/^[\d.]$/.test(key)) {
    const current = mode === 'input' ? display : '0';
    // The ten-character entry limit includes the leading zero and decimal point.
    if (current.length >= 10 || (key === '.' && current.includes('.'))) return state;
    const next = current === '0' && key !== '.' ? key : current + key;
    return { ...state, display: next, repeat: null, mode: 'input' };
  }
  if (display === 'Error') return state;
  if (key === 'MRC') {
    // A second consecutive recall clears the register but leaves the value visible.
    return mode === 'recalled'
      ? { ...state, memory: 0, mode: 'result' }
      : { ...result(memory), mode: 'recalled' };
  }
  if (key === 'M+' || key === 'M —') {
    const updated = key === 'M+' ? memory + value : memory - value;
    return Number.isFinite(updated) ? { ...state, memory: updated, repeat: null, mode: 'result' } : result(updated);
  }
  if (key === '+/-') return result(-value);
  if (key === '√') return result(Math.sqrt(value));
  if (key === '=' || key === '%') {
    if (key === '=' && mode === 'waiting') return state;
    if (!pending) {
      if (key === '%') return { ...state, repeat: null, mode: 'result' };
      return repeat ? result(calculate(value, repeat.operator, repeat.operand), repeat) : state;
    }
    const { left, operator } = pending;
    const right = key === '=' ? value : (operator === '+' || operator === '-' ? left : 1) * value / 100;
    // Repeated multiplication retains the first factor (2 × 3 = = gives 12).
    const operand = operator === '×' ? left : right;
    const next = result(calculate(left, operator, right), key === '=' ? { operator, operand } : null);
    return { ...next, pending: null };
  }
  if (key === '+' || key === '-' || key === '×' || key === '÷') {
    const left = pending && mode !== 'waiting' ? calculate(pending.left, pending.operator, value) : pending?.left ?? value;
    const next = result(left);
    if (next.display === 'Error') return next;
    return { ...next, pending: { left, operator: key }, mode: 'waiting' };
  }
  return state;
}
