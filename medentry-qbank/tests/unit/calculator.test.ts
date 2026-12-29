import { describe, expect, it } from 'vitest';
import { initial, keyboardKey, press, type Key } from '../../src/trainers/calculator.js';

const run = (sequence: string) => [...sequence].reduce((state, symbol) => {
  const key = keyboardKey(symbol === '=' ? 'Enter' : symbol);
  if (!key) throw Error('Unexpected test input');
  return press(state, key);
}, initial);

describe('QR calculator in completed Review', () => {
  it.each([
    ['8/3=', '2.66666666'], ['8/3==', '0.88888888'], ['100/7=', '14.2857142'],
    ['100/3=', '33.3333333'], ['1/999=', '0.00100100'], ['4-6=/3=', '-0.66666666'],
    ['1/3=*3=', '0.99999999'], ['1/3*3=', '1'], ['2/3=*3=', '2'],
    ['100/3=*3=', '99.9999999'], ['1/7=*7=', '1'], ['1/6=*6=', '1'],
    ['1/3=*1000000000=-333333333=', '0.30000001'],
    ['2/3=*1000000000=-666666666=', '0.70000004'],
    ['8/3=*100000000=-266666666=', '0.69999998'],
    ['3+=', '3'], ['3+==', '6'], ['3-=', '-3'], ['3-==', '-6'],
    ['3*=', '9'], ['3*==', '27'], ['3/=', '0.33333333'], ['3/==', '0.11111111'],
    ['5+*2=', '10'], ['5+6c3=', '8'], ['3+4=c=', '0'],
    ['999999999+1=', '1000000000'], ['9999999999+1=', '1.000e+10'],
    ['9876543210*2=', '1.975e+10'], ['1234567890*1111=', '1.372e+12'],
    ['0.1+0.2=', '0.3'], ['8+5%=', '8.4'], ['999999.99*2=', '1999999.98'],
  ])('reproduces the measured sequence %s', (sequence, display) => {
    expect(run(sequence).display).toBe(display);
  });

  it('preserves the magnitude of tiny values in the displayed exponent', () => {
    expect(Number(run('1/10000000=').display)).toBe(1e-7);
    expect(run('1/10000000=*10000000=').display).toBe('1');
  });

  it('keeps an error visible until ON/C, retaining the memory register', () => {
    const error = (['9', 'M+', 'CLEAR', '5', '÷', '0', '='] as Key[]).reduce(press, initial);
    expect(error.display).toBe('Error');
    for (const key of ['7', 'CLEAR_ENTRY', 'MRC', '+', '=', '√'] as const) expect(press(error, key)).toBe(error);
    const cleared = press(error, 'CLEAR');
    expect(press(cleared, '7').display).toBe('7');
    expect(press(cleared, 'MRC').display).toBe('9');
  });
});
