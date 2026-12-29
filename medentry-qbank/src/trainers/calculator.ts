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
  // The keypad truncates the visible text without discarding all the
  // remaining significant digits when an answer is used again.
  register: number | null;
  memory: number;
  pending: { left: number; operator: Operator } | null;
  repeat: { operator: Operator; operand: number } | null;
  mode: 'input' | 'waiting' | 'result' | 'recalled';
};

export const initial: CalculatorState = { display: '0', register: null, memory: 0, pending: null, repeat: null, mode: 'input' };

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

function formattedResult(value: number) {
  const magnitude = Math.abs(value);
  if (magnitude >= 1e10) return value.toExponential(3);
  // Preserve an exponent on tiny non-zero values. Clipping just the
  // mantissa would show 1 instead of 0.0000001.
  if (magnitude !== 0 && magnitude < 1e-6) return value.toExponential(3);
  return (value < 0 ? '-' : '') + String(magnitude).slice(0, 10);
}

export function press(state: CalculatorState, key: Key): CalculatorState {
  const { display, memory, pending, repeat, mode } = state;
  const value = state.register ?? Number(display);
  const result = (number: number, nextRepeat: CalculatorState['repeat'] = null): CalculatorState => {
    const register = Number(number.toPrecision(10));
    if (!Number.isFinite(register)) return { ...initial, memory, display: 'Error', mode: 'result' };
    return { ...state, display: formattedResult(register), register, repeat: nextRepeat, mode: 'result' };
  };

  if (key === 'CLEAR') return { ...initial, memory };
  if (display === 'Error') return state;
  if (key === 'CLEAR_ENTRY') return { ...initial, memory, pending };
  if (/^[\d.]$/.test(key)) {
    const current = mode === 'input' ? display : '0';
    // The ten-character entry limit includes the leading zero and decimal point.
    if (current.length >= 10 || (key === '.' && current.includes('.'))) return state;
    const next = current === '0' && key !== '.' ? key : current + key;
    return { ...state, display: next, register: null, repeat: null, mode: 'input' };
  }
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
    if (key === '=' && mode === 'waiting' && pending) {
      // An omitted second operand squares a product, takes the reciprocal
      // of a divisor, or applies the signed number to zero.
      const { operator, left } = pending;
      const base = operator === '×' ? left : operator === '÷' ? 1 : 0;
      return { ...result(calculate(base, operator, left), { operator, operand: left }), pending: null };
    }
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
