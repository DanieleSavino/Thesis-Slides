/** Speedup label: below 2× as "+x%" (1.24 → "+24%"), from 2× on as "x.y×". */
export const gain = (r: number) => (r >= 2 ? `${r.toFixed(1)}×` : `+${Math.round((r - 1) * 100)}%`)
