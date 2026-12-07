<script setup lang="ts">
/**
 * Bine allgather on the PAT machinery (thesis §6.8), median latency, best strategy per point.
 *  left : Leonardo, 4 GPUs per node, p 4–64: Bine-PAT vs Bine butterfly vs NCCL ring
 * only = 'four' | 'one' shows a single panel.
 *  right: MeluXina, 1 GPU per node, p 4–32: Bine-PAT vs native PAT vs NCCL ring (native PAT needs 1 rank per node)
 * step = $clicks selects the block size (1 kB → 16 kB → 1 MB; only = 'one': 16 kB → 1 MB → 64 MB); the buttons override it.
 */
import { computed, ref, watch } from 'vue'
import { bestAt, delta } from './gain'
import D from './binePat.json'

const props = withDefaults(defineProps<{ step?: number; only?: 'four' | 'one' }>(), { step: 0 })
const SIZES = ['1kB', '16kB', '256kB', '1MB', '4MB', '64MB']
// the single 1-GPU-per-node panel starts at 16 kB and also steps to 64 MB
const BY_STEP = props.only === 'one' ? ['16kB', '1MB', '64MB'] : ['1kB', '16kB', '1MB']
const size = ref(BY_STEP[0])
watch(() => props.step, (s) => { size.value = BY_STEP[Math.min(s, BY_STEP.length - 1)] }, { immediate: true })
const lbl = (s: string) => s.replace('kB', ' kB').replace('MB', ' MB')

const NAMES: Record<string, string> = { BP: 'Bine-PAT', BF: 'Bine butterfly', PAT: 'native PAT', RING: 'NCCL ring' }
const SHORT: Record<string, string> = { BF: 'butterfly', PAT: 'native PAT', RING: 'ring' }
const PANELS = [
  { key: 'four', title: '4 GPUs per node', sub: 'Leonardo', series: ['RING', 'BF', 'BP'], vs: ['BF', 'RING'] },
  { key: 'one', title: '1 GPU per node', sub: 'MeluXina · native PAT runs only here', series: ['RING', 'PAT', 'BP'], vs: ['PAT', 'RING'] },
] as const

const W = props.only ? 600 : 400, H = props.only ? 265 : 230, ML = 54, MR = 100, MT = 10, MB = 34
const PW = W - ML - MR, PH = H - MT - MB
const fmt = (us: number) => (us >= 1000 ? `${+(us / 1000).toPrecision(3)} ms` : `${+us.toPrecision(3)} µs`)
const tick = (us: number) => (us >= 1000 ? `${+(us / 1000).toPrecision(3)} ms` : `${+us.toPrecision(3)} µs`)

const LEGEND = ['BP', 'BF', 'PAT', 'RING'].filter((k) => PANELS.some((P) => (!props.only || P.key === props.only) && (P.series as readonly string[]).includes(k)))
const panels = computed(() => PANELS.filter((P) => !props.only || P.key === props.only).map((P) => {
  const g = (D as any)[P.key]
  const ps: number[] = g.ps, n = ps.length - 1
  const xs = (p: number) => ML + (Math.log2(p) - 2) / Math.max(n, 1) * PW
  const all = P.series.flatMap((k) => g[k][size.value] as number[])
  // tight log domain (the series are close): data range plus 8 % padding, ticks at 1-2-5 steps
  const l0 = Math.log10(Math.min(...all)), l1 = Math.log10(Math.max(...all)), pad = Math.max((l1 - l0) * 0.08, 0.03)
  const lo = l0 - pad, hi = l1 + pad
  const ys = (u: number) => MT + PH - (Math.log10(u) - lo) / (hi - lo) * PH
  const cand = [] as number[]
  for (let e = Math.floor(lo) - 1; e <= Math.ceil(hi); e++) for (const m of [1, 2, 5]) cand.push(m * 10 ** e)
  let ticks = cand.filter((t) => Math.log10(t) >= lo && Math.log10(t) <= hi)
  if (ticks.length < 3) {
    const fine = [] as number[]
    for (let e = Math.floor(lo) - 1; e <= Math.ceil(hi); e++) for (const m of [1, 1.5, 2, 3, 4, 5, 6, 8]) fine.push(m * 10 ** e)
    ticks = fine.filter((t) => Math.log10(t) >= lo && Math.log10(t) <= hi)
  }
  if (ticks.length > 6) ticks = ticks.filter((_, i) => i % 2 === 0)
  const ser = P.series.map((k) => {
    const v = g[k][size.value] as number[]
    return { k, v, pts: v.map((u, i) => `${xs(ps[i])},${ys(u)}`).join(' '), ly: ys(v[n]) }
  })
  // de-collide end labels
  const order = [...ser].sort((a, b) => a.ly - b.ly)
  for (let i = 1; i < order.length; i++) if (order[i].ly - order[i - 1].ly < 14) order[i].ly = order[i - 1].ly + 14
  const bp = g.BP[size.value] as number[]
  // chips at the scale where Bine-PAT does best; on the 4-GPU panel p = 4 is a single node, on the 1-GPU one it already spans 4 nodes
  const chips = P.vs.map((k) => {
    const v = g[k][size.value] as number[]
    const i = bestAt(v.map((u, j) => u / bp[j]), P.key === 'four')
    const r = v[i] / bp[i]
    return { vs: SHORT[k], p: ps[i], txt: r === 1 ? 'equal' : `Bine-PAT ${delta(r)}`, win: r >= 1 }
  })
  return { ...P, ps, n, xs, ys, ser, chips, ticks }
}))

const hover = ref<{ key: string; k: number } | null>(null)
function onMove(e: MouseEvent, key: string, n: number) {
  const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect()
  const k = Math.round(((e.clientX - r.left) / r.width * W - ML) / PW * n)
  hover.value = k >= 0 && k <= n ? { key, k } : null
}
</script>

<template>
  <div class="pr">
    <div class="ctl">
      <span class="clbl">block</span>
      <button v-for="s in SIZES" :key="s" :class="{ on: size === s }" @click="size = s">{{ lbl(s) }}</button>
      <span class="legend">
        <template v-for="k in LEGEND" :key="k"><span class="sw" :class="'s-' + k" />{{ NAMES[k] }} </template>
      </span>
    </div>
    <div class="panels">
      <div v-for="P in panels" :key="P.key" class="panel">
        <div class="name">{{ P.title }} <span class="sub">{{ P.sub }}</span></div>
        <svg :viewBox="`0 0 ${W} ${H}`" :width="W" :height="H" @mousemove="onMove($event, P.key, P.n)" @mouseleave="hover = null">
          <g v-for="t in P.ticks" :key="t" class="gt" :style="{ transform: `translateY(${P.ys(t)}px)` }">
            <line :x1="ML" :x2="ML + PW" y1="0" y2="0" class="grid" />
            <text :x="ML - 6" y="4" class="ax end">{{ tick(t) }}</text>
          </g>
          <text v-for="p in P.ps" :key="p" :x="P.xs(p)" :y="MT + PH + 16" class="ax mid">{{ p }}</text>
          <text :x="ML + PW / 2" :y="H - 2" class="ax mid">ranks</text>
          <line v-if="hover && hover.key === P.key" :x1="P.xs(P.ps[hover.k])" :x2="P.xs(P.ps[hover.k])" :y1="MT" :y2="MT + PH" class="cross" />
          <g v-for="S in P.ser" :key="S.k">
            <path :d="`M ${S.pts}`" :style="{ d: `path('M ${S.pts}')` }" class="ln" :class="'s-' + S.k" />
            <template v-for="(u, i) in S.v" :key="i">
              <rect v-if="S.k === 'PAT'" :x="P.xs(P.ps[i]) - 4" :y="P.ys(u) - 4" width="8" height="8" class="dot" :class="'s-' + S.k" />
              <circle v-else :cx="P.xs(P.ps[i])" :cy="P.ys(u)" r="4" class="dot" :class="'s-' + S.k" />
            </template>
            <text :x="ML + PW + 8" :y="S.ly + 4" class="dl">{{ NAMES[S.k] }}</text>
          </g>
          <g v-if="hover && hover.key === P.key" :transform="`translate(${Math.min(P.xs(P.ps[hover.k]) + 8, ML + PW - 150)},${MT + 2})`">
            <rect width="150" :height="20 + P.ser.length * 14" rx="5" class="tip" />
            <text x="8" y="15" class="tt b">p = {{ P.ps[hover.k] }}</text>
            <text v-for="(S, j) in [...P.ser].reverse()" :key="S.k" x="8" :y="30 + j * 14" class="tt">{{ NAMES[S.k] }}: {{ fmt(S.v[hover.k]) }}</text>
          </g>
        </svg>
        <div class="sp">
          <span v-for="c in P.chips" :key="c.vs" class="chip"><span class="spl">vs {{ c.vs }}</span> <b :class="c.win ? 'win' : 'lose'">{{ c.txt }}</b> <i>p = {{ c.p }}</i></span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pr { display: flex; flex-direction: column; align-items: center; }
.ctl { display: flex; align-items: center; gap: .3rem; font-size: .78rem; margin-bottom: .3rem; }
.clbl { opacity: .6; margin-right: .2rem; }
button { border: 1px solid var(--pr-line); border-radius: 5px; padding: .05rem .45rem; background: transparent; color: inherit; }
button.on { background: var(--pr-ink); color: var(--pr-bg); border-color: var(--pr-ink); }
.legend { margin-left: 1rem; display: inline-flex; align-items: center; gap: .3rem; }
.sw { display: inline-block; width: 14px; height: 3px; border-radius: 2px; margin-left: .5rem; }
.panels { display: flex; gap: 2rem; }
.panel { display: flex; flex-direction: column; align-items: center; }
.name { font-weight: 700; }
.sub { font-weight: 400; font-size: .75rem; opacity: .6; margin-left: .3rem; }
svg { overflow: visible; }
.grid { stroke: var(--pr-line); }
.ax { font-size: 11px; fill: currentColor; opacity: .6; }
.ax.end { text-anchor: end; } .ax.mid { text-anchor: middle; }
.cross { stroke: currentColor; stroke-opacity: .35; stroke-dasharray: 3 3; }
.ln { fill: none; stroke-width: 2; stroke-linejoin: round; transition: d .5s; } /* CSS d: the line morphs between sizes */
.gt { transition: transform .5s; } /* grid rows slide when the y domain changes */
.dot { stroke: var(--pr-bg); stroke-width: 2; transition: cy .5s, y .5s; }
.dl { font-size: 12px; font-weight: 600; fill: currentColor; transition: y .5s; }
.tip { fill: var(--pr-bg); stroke: var(--pr-line); }
.tt { font-size: 11px; fill: currentColor; } .tt.b { font-weight: 700; }
.ln.s-BP { stroke: var(--pr-bp); } .dot.s-BP, .sw.s-BP { fill: var(--pr-bp); background: var(--pr-bp); }
.ln.s-BF { stroke: var(--pr-bf); } .dot.s-BF, .sw.s-BF { fill: var(--pr-bf); background: var(--pr-bf); }
.ln.s-PAT { stroke: var(--pr-pat); } .dot.s-PAT, .sw.s-PAT { fill: var(--pr-pat); background: var(--pr-pat); }
.ln.s-RING { stroke: var(--pr-ring); } .dot.s-RING, .sw.s-RING { fill: var(--pr-ring); background: var(--pr-ring); }
.sp { font-size: .85rem; margin-top: .2rem; display: flex; gap: .5rem; align-items: center; white-space: nowrap; }
.spl { opacity: .65; }
.chip .spl + b { margin-left: .25rem; }
.chip { border: 1px solid var(--pr-line); border-radius: 6px; padding: .05rem .5rem; }
.chip i { font-style: normal; opacity: .6; margin-left: .3rem; }
.win { color: var(--pr-win); }
.lose { color: var(--pr-lose); }
</style>

<style>
.pr { --pr-bp: #7c3aed; --pr-bf: #059669; --pr-pat: #475569; --pr-ring: #c2410c; --pr-bad: #c2410c;
      --pr-line: #e2e8f0; --pr-ink: #0f172a; --pr-bg: #ffffff; --pr-win: #16a34a; --pr-lose: #dc2626; }
html.dark .pr { --pr-bp: #a78bfa; --pr-bf: #059669; --pr-pat: #cbd5e1; --pr-ring: #ea580c; --pr-bad: #fb923c;
      --pr-line: #334155; --pr-ink: #e2e8f0; --pr-bg: #121212; --pr-win: #4ade80; --pr-lose: #f87171; }
</style>
