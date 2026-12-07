/**
 * Bine's speedup over the other algorithm, from r = t_other / t_bine, symmetric in both directions:
 * Bine faster → "+x%" below 2×, "+x.y×" from 2× on; Bine slower → the same on t_bine / t_other with "−".
 * One decimal under 1 % so a small difference still shows a number.
 */
export const delta = (r: number) => {
  const sign = r >= 1 ? '+' : '−'
  const s = r >= 1 ? r : 1 / r
  if (s >= 2) return `${sign}${s.toFixed(1)}×`
  const p = (s - 1) * 100
  return `${sign}${p < 0.95 ? p.toFixed(1) : Math.round(p)}%`
}
/**
 * Index of the scale where Bine does best, given the per-p speedups — the chips report that p, not the largest one.
 * NaN entries (missing points) are never picked unless all are missing.
 * skip4 drops p = 4: with 4 GPUs per node it is a single node (NVLink only), not a network run.
 */
export const bestAt = (sp: number[], skip4 = true) => {
  let b = skip4 && sp.length > 1 ? 1 : 0
  for (let i = b + 1; i < sp.length; i++) if (!isNaN(sp[i]) && !(sp[i] <= sp[b])) b = i // NaN = missing point
  return b
}
