import { expect, test } from 'vitest';
import { themedValue } from '../../src/theme-palette.js';

function luminance(hex: string) {
  const channels = [...hex.slice(1)].map(c => c + c);
  const [r, g, b] = (hex.length === 4 ? channels : hex.slice(1).match(/../g)!).map(pair => {
    const v = parseInt(pair, 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test('dark text on feedback surfaces and mock list rows stays readable after switching schemes', () => {
  for (const [foreground, background] of [
    ['#000', '#fef2f2'], ['#667085', '#fffafa'], ['#4e4e4e', '#fffafa'], ['#333', '#f4f4f5'],
    ['#6b7280', '#f9fafb'], ['#232323', '#ffe9cc'], ['#232323', '#fff4c8'], ['#744900', '#fff4d7'],
    ['var(--red)', '#fff1ef'], ['var(--blue)', 'white'],
  ]) {
    const dark = (key: string, token: string) => {
      const result = themedValue(key, token);
      expect(result.startsWith('light-dark(' + token + ', ')).toBe(true);
      return luminance(result.split(', ')[1].slice(0, -1));
    };
    const ratio = (dark('color', foreground) + 0.05) / (dark('background', background) + 0.05);
    expect(ratio, foreground + ' on ' + background).toBeGreaterThanOrEqual(4.5);
  }
});

test('brand fills, media, native themed values and trainer highlights are unchanged', () => {
  for (const value of ['var(--red)', '#f2473a', 'url("/white.svg")', 'light-dark(#fff, #222)', '#ddf3cd', '#ffe1df']) {
    expect(themedValue('background', value)).toBe(value);
  }
  expect(themedValue('color', '#fff')).toBe('#fff');
});
