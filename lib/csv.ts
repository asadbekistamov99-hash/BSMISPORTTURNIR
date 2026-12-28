export function escapeCsv(val: string | number | null | undefined): string {
  let str = String(val ?? '');
  // Excel runs text cells that start with these characters as formulas.
  if (typeof val === 'string' && /^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  return /[",\r\n;]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}
