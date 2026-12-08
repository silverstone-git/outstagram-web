/** A numeric answer for display: 91.68796768302391 -> 91.69, 0.000123456 -> 0.000123. */
export function fmtAnswer(v: number | string | null | undefined): string {
  const n = typeof v === 'string' ? Number(v) : v;
  if (n == null || !Number.isFinite(n)) return String(v ?? '');
  if (Number.isInteger(n)) return String(n);
  return String(Math.abs(n) >= 1 ? Math.round(n * 100) / 100 : Number(n.toPrecision(3)));
}
