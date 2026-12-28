import { expect, it } from 'vitest';
import { escapeCsv } from './csv';

it('neutralises spreadsheet formulas and quotes separators', () => {
  expect(escapeCsv('=HYPERLINK("http://x","y")')).toBe(`"'=HYPERLINK(""http://x"",""y"")"`);
  for (const start of ['+', '-', '@', '\t']) expect(escapeCsv(`${start}1`)).toBe(`'${start}1`);
  expect(escapeCsv('a\rb')).toBe('"a\rb"');
  expect(escapeCsv('Futbol, 1-kurs')).toBe('"Futbol, 1-kurs"');
  expect(escapeCsv(-3)).toBe('-3');
  expect(escapeCsv(null)).toBe('');
});
