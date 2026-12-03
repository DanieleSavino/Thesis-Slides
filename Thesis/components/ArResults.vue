<script setup lang="ts">
/**
 * Allreduce results (thesis §7.4): MeluXina, 4× A100 per node, p 4–128, median of 40 runs.
 * Panels: SIMPLE, and each algorithm at its best protocol (min of SIMPLE and LL per point, hollow marker = LL); series: Bine tree, NCCL tree, NCCL ring, Bine butterfly (send).
 * Chips at the scale where the Bine tree does best (p = 4 excluded, single node): Bine tree vs the best NCCL algorithm with SIMPLE, and with each at its best protocol.
 * step = $clicks selects the size (1 kB → 1 MB → 4 MB → 64 MB; 16 kB and 256 kB only via their buttons); the buttons override it.
 */
import { computed, ref, watch } from 'vue'
import { bestAt, gain } from './gain'
import D from './bineAllreduce.json'

const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })
const SIZES = ['1kB', '16kB', '256kB', '1MB', '4MB', '64MB']
const BY_STEP = ['1kB', '1MB', '4MB', '64MB']
const size = ref(BY_STEP[0])
watch(() => props.step, (s) => { size.value = BY_STEP[Math.min(s, BY_STEP.length - 1)] }, { immediate: true })
const lbl = (s: string) => s.replace('kB', ' kB').replace('MB', ' MB')

const PS = [4, 8, 16, 32, 64, 128], N = PS.length - 1
const ALGS = ['RING', 'BINE-BUTTERFLY-SEND', 'TREE', 'BINE-TREE'] as const
const NAMES: Record<string, string> = { 'BINE-TREE': 'Bine tree', TREE: 'NCCL tree', RING: 'NCCL ring', 'BINE-BUTTERFLY-SEND': 'Bine butterfly' }
const CLS: Record<string, string> = { 'BINE-TREE': 'bt', TREE: 'nt', RING: 'nr', 'BINE-BUTTERFLY-SEND': 'bf' }

const W = 400, H = 230, ML = 54, MR = 96, MT = 10, MB = 34
const PW = W - ML - MR, PH = H - MT - MB
const xs = (p: number) => ML + (Math.log2(p) - 2) / N * PW
const fmt = (us: number) => (us >= 1000 ? `${+(us / 1000).toPrecision(3)} ms` : `${+us.toPrecision(3)} µs`)
const tk = (us: number) => (us >= 1000 ? `${us / 1000} ms` : `${us} µs`)
const raw = (pr: string, a: string) => (D as any)[pr][a][size.value] as number[]
// BEST = each algorithm with its faster protocol at every point
const g = (pr: string, a: string) => (pr === 'BEST' ? raw('SIMPLE', a).map((u, i) => Math.min(u, raw('LL', a)[i])) : raw(pr, a))
const isLL = (pr: string, a: string, i: number) => pr === 'BEST' && raw('LL', a)[i] < raw('SIMPLE', a)[i]

// shared y domain over both panels
const dom = computed(() => {
  const v = ['SIMPLE', 'BEST'].flatMap((pr) => ALGS.flatMap((a) => g(pr, a)))
  return [Math.floor(Math.log10(Math.min(...v))), Math.ceil(Math.log10(Math.max(...v)))]
})
const ys = (u: number) => MT + PH - (Math.log10(u) - dom.value[0]) / (dom.value[1] - dom.value[0]) * PH
const ticks = computed(() => Array.from({ length: dom.value[1] - dom.value[0] + 1 }, (_, i) => 10 ** (dom.value[0] + i)))

const panels = computed(() => ['SIMPLE', 'BEST'].map((pr) => {
  const ser = ALGS.map((a) => { const v = g(pr, a); return { a, v, pts: v.map((u, i) => `${xs(PS[i])},${ys(u)}`).join(' '), ly: ys(v[N]) } })
  const order = [...ser].sort((x, y) => x.ly - y.ly)
  for (let i = 1; i < order.length; i++) if (order[i].ly - order[i - 1].ly < 14) order[i].ly = order[i - 1].ly + 14
  return { pr, ser, title: pr === 'BEST' ? 'Best protocol (SIMPLE or LL)' : 'SIMPLE' }
}))

// speedup of the Bine tree over the faster of NCCL tree and ring, naming which one it is, at the scale where the Bine tree does best
const chips = computed(() => {
  return Object.fromEntries((['SIMPLE', 'BEST'] as const).map((pr) => {
    const bt = g(pr, 'BINE-TREE'), tr = g(pr, 'TREE'), rg = g(pr, 'RING')
    const nccl = tr.map((u, i) => Math.min(u, rg[i]))
    const i = bestAt(nccl.map((u, j) => u / bt[j]))
    const r = nccl[i] / bt[i]
    const name = NAMES[tr[i] <= rg[i] ? 'TREE' : 'RING']
    const t = r === 1 ? `equal to ${name}` : r > 1 ? `Bine tree ${gain(r)} vs ${name}` : `${name} ${gain(1 / r)}`
    return [pr, { t, win: r >= 1, p: PS[i] }]
  }))
})

const hover = ref<{ pr: string; k: number } | null>(null)
function onMove(e: MouseEvent, pr: string) {
  const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect()
  const k = Math.round(((e.clientX - r.left) / r.width * W - ML) / PW * N)
  hover.value = k >= 0 && k <= N ? { pr, k } : null
}
</script>

<template>
  <div class="ar">
    <div class="ctl">
      <span class="clbl">vector</span>
      <button v-for="s in SIZES" :key="s" :class="{ on: size === s }" @click="size = s">{{ lbl(s) }}</button>
      <span class="legend">
        <template v-for="a in [...ALGS].reverse()" :key="a"><span class="sw" :class="CLS[a]" />{{ NAMES[a] }}</template>
        <span class="hk">● SIMPLE ○ LL</span>
      </span>
    </div>
    <div class="panels">
      <div v-for="P in panels" :key="P.pr" class="panel">
        <div class="name">{{ P.title }}</div>
        <svg :viewBox="`0 0 ${W} ${H}`" :width="W" :height="H" @mousemove="onMove($event, P.pr)" @mouseleave="hover = null">
          <g v-for="t in ticks" :key="t" class="gt" :style="{ transform: `translateY(${ys(t)}px)` }">
            <line :x1="ML" :x2="ML + PW" y1="0" y2="0" class="grid" />
            <text :x="ML - 6" y="4" class="ax end">{{ tk(t) }}</text>
          </g>
          <text v-for="p in PS" :key="p" :x="xs(p)" :y="MT + PH + 16" class="ax mid">{{ p }}</text>
          <text :x="ML + PW / 2" :y="H - 2" class="ax mid">ranks (4 GPUs per node)</text>
          <line v-if="hover && hover.pr === P.pr" :x1="xs(PS[hover.k])" :x2="xs(PS[hover.k])" :y1="MT" :y2="MT + PH" class="cross" />
          <g v-for="S in P.ser" :key="S.a">
            <path :d="`M ${S.pts}`" :style="{ d: `path('M ${S.pts}')` }" class="ln" :class="[CLS[S.a], { hero: S.a === 'BINE-TREE' }]" />
            <circle v-for="(u, i) in S.v" :key="i" :cx="xs(PS[i])" :cy="ys(u)" :r="S.a === 'BINE-TREE' ? 4 : 3.2" class="dot" :class="[CLS[S.a], { hol: isLL(P.pr, S.a, i) }]" />
            <text :x="ML + PW + 8" :y="S.ly + 4" class="dl">{{ NAMES[S.a] }}</text>
          </g>
          <g v-if="hover && hover.pr === P.pr" :transform="`translate(${Math.min(xs(PS[hover.k]) + 8, ML + PW - 178)},${MT + 2})`">
            <rect width="178" height="76" rx="5" class="tip" />
            <text x="8" y="15" class="tt b">p = {{ PS[hover.k] }}</text>
            <text v-for="(S, j) in [...P.ser].reverse()" :key="S.a" x="8" :y="30 + j * 14" class="tt">{{ NAMES[S.a] }}: {{ fmt(S.v[hover.k]) }}{{ P.pr === 'BEST' ? (isLL(P.pr, S.a, hover.k) ? ' (LL)' : ' (S)') : '' }}</text>
          </g>
        </svg>
        <!-- one chip per panel, centred under it: Bine tree vs the faster NCCL algorithm at its best p -->
        <span class="chip"><span class="spl">vs faster NCCL</span> <b :class="{ lose: !chips[P.pr].win }">{{ chips[P.pr].t }}</b> <i>p = {{ chips[P.pr].p }}</i></span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ar { display: flex; flex-direction: column; align-items: center; }
.ctl { display: flex; align-items: center; gap: .3rem; font-size: .78rem; margin-bottom: .3rem; }
.clbl { opacity: .6; margin-right: .2rem; }
button { border: 1px solid var(--ar-line); border-radius: 5px; padding: .05rem .45rem; background: transparent; color: inherit; }
button.on { background: var(--ar-ink); color: var(--ar-bg); border-color: var(--ar-ink); }
.hk { margin-left: .8rem; opacity: .7; }
.legend { margin-left: 1rem; display: inline-flex; align-items: center; gap: .3rem; }
.sw { display: inline-block; width: 14px; height: 3px; border-radius: 2px; margin-left: .5rem; }
.panels { display: flex; gap: 2rem; }
.panel { display: flex; flex-direction: column; align-items: center; }
.name { font-weight: 700; }
svg { overflow: visible; }
.grid { stroke: var(--ar-line); }
.ax { font-size: 11px; fill: currentColor; opacity: .6; }
.ax.end { text-anchor: end; } .ax.mid { text-anchor: middle; }
.cross { stroke: currentColor; stroke-opacity: .35; stroke-dasharray: 3 3; }
.ln { fill: none; stroke-width: 1.8; stroke-linejoin: round; transition: d .5s; } /* CSS d: the line morphs between sizes */
.ln.hero { stroke-width: 2.8; }
.dot { stroke: var(--ar-bg); stroke-width: 1.5; transition: cy .5s; }
.gt { transition: transform .5s; } /* grid rows slide when the y domain changes */
.dot.hol { fill: var(--ar-bg) !important; stroke-width: 1.8; }
.dot.hol.bt { stroke: var(--ar-bt); } .dot.hol.nt { stroke: var(--ar-nt); } .dot.hol.nr { stroke: var(--ar-nr); } .dot.hol.bf { stroke: var(--ar-bf); }
.dl { font-size: 11.5px; font-weight: 600; fill: currentColor; transition: y .5s; }
.tip { fill: var(--ar-bg); stroke: var(--ar-line); }
.tt { font-size: 11px; fill: currentColor; } .tt.b { font-weight: 700; }
.ln.bt { stroke: var(--ar-bt); } .dot.bt, .sw.bt { fill: var(--ar-bt); background: var(--ar-bt); }
.ln.nt { stroke: var(--ar-nt); } .dot.nt, .sw.nt { fill: var(--ar-nt); background: var(--ar-nt); }
.ln.nr { stroke: var(--ar-nr); } .dot.nr, .sw.nr { fill: var(--ar-nr); background: var(--ar-nr); }
.ln.bf { stroke: var(--ar-bf); } .dot.bf, .sw.bf { fill: var(--ar-bf); background: var(--ar-bf); }
.spl { opacity: .65; }
.chip { font-size: .85rem; margin-top: .3rem; white-space: nowrap; border: 1px solid var(--ar-line); border-radius: 6px; padding: .05rem .5rem; }
.chip b { margin-left: .25rem; }
.chip i { font-style: normal; opacity: .6; margin-left: .3rem; }
.lose { color: var(--ar-bad); }
</style>

<style>
.ar { --ar-bt: #059669; --ar-nt: #475569; --ar-nr: #c2410c; --ar-bf: #7c3aed; --ar-bad: #c2410c;
      --ar-line: #e2e8f0; --ar-ink: #0f172a; --ar-bg: #ffffff; }
html.dark .ar { --ar-bt: #10b981; --ar-nt: #cbd5e1; --ar-nr: #ea580c; --ar-bf: #a78bfa; --ar-bad: #fb923c;
      --ar-line: #334155; --ar-ink: #e2e8f0; --ar-bg: #121212; }
</style>
