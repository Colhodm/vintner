export function fmtMoney(v: number, opts: { sign?: boolean } = {}): string {
  const sign = v < 0 ? '−' : opts.sign ? '+' : '';
  const a = Math.abs(v);
  let s: string;
  if (a >= 1e6) s = `$${(a / 1e6).toFixed(a >= 1e7 ? 1 : 2)}M`;
  else if (a >= 1e3) s = `$${Math.round(a / 1e3)}k`;
  else s = `$${Math.round(a)}`;
  return sign + s;
}
export const fmtInt = (v: number) => Math.round(v).toLocaleString('en-US');
