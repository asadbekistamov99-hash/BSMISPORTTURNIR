import { describe, expect, it } from 'vitest';
import { makeBracket } from './bracket';
describe('single elimination bracket', () => {
  it('pads non-power-of-two participants with byes', () => { const slots = makeBracket(['a','b','c','d','e']); expect(slots).toHaveLength(4); expect(slots.flatMap((s) => [s.a,s.b]).filter(Boolean)).toHaveLength(5); });
  it('returns no bracket for empty input', () => expect(makeBracket([])).toEqual([]));
});
