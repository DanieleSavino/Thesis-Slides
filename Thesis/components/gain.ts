/** Speedup label: below 2× as "+x%" (1.24 → "+24%"), from 2× on as "x.y×"; one decimal under 1 % so a small gain still shows a number. */
export const gain = (r: number) => {
  if (r >= 2) return `${r.toFixed(1)}×`
  const p = (r - 1) * 100
  return `+${Math.abs(p) < 0.95 ? p.toFixed(1) : Math.round(p)}%`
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
