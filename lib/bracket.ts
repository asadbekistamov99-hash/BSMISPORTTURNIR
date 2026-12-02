export type BracketSlot = { a: string | null; b: string | null; bye?: boolean };
export function makeBracket(names: string[]): BracketSlot[] {
  if (!names.length) return [];
  const size = 2 ** Math.ceil(Math.log2(names.length));
  const padded = [...names, ...Array(size - names.length).fill(null)];
  const slots: BracketSlot[] = [];
  for (let i = 0; i < padded.length; i += 2) slots.push({ a: padded[i], b: padded[i + 1], bye: !padded[i] || !padded[i + 1] });
  return slots;
}
export function securePick<T>(items: T[], randomValues: Uint32Array = crypto.getRandomValues(new Uint32Array(items.length))): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) { const j = randomValues[i] % (i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
