<script setup lang="ts">
/**
 * Allreduce results (thesis §7.4): MeluXina, 4× A100 per node, p 4–128, median of 40 runs.
 * One panel, each point = the faster of NCCL's SIMPLE and LL protocols for that algorithm; series: Bine tree (best of tree and hier-permutation), NCCL tree, NCCL ring, Bine butterfly (best of butterfly and hier, send and block-by-block).
 * Chip at the scale where Bine does best (p = 4 excluded, single node): the better of Bine tree and Bine butterfly vs the faster NCCL algorithm (tree or ring).
 * step = $clicks selects the size (256 kB → 1 MB → 4 MB → 64 MB; 1 kB and 16 kB only via their buttons); the buttons override it.
 */
import { computed, ref, watch } from 'vue'
import { bestAt, delta } from './gain'
import D from './bineAllreduce.json'

const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })
const SIZES = ['1kB', '16kB', '256kB', '1MB', '4MB', '64MB']
const BY_STEP = ['256kB', '1MB', '4MB', '64MB']
const size = ref(BY_STEP[0])
watch(() => props.step, (s) => { size.value = BY_STEP[Math.min(s, BY_STEP.length - 1)] }, { immediate: true })
const lbl = (s: string) => s.replace('kB', ' kB').replace('MB', ' MB')

const PS = [4, 8, 16, 32, 64, 128], N = PS.length - 1
const ALGS = ['RING', 'BINE-BUTTERFLY-SEND', 'TREE', 'BINE-TREE'] as const
const NAMES: Record<string, string> = { 'BINE-TREE': 'Bine tree', TREE: 'NCCL tree', RING: 'NCCL ring', 'BINE-BUTTERFLY-SEND': 'Bine butterfly' }
const CLS: Record<string, string> = { 'BINE-TREE': 'bt', TREE: 'nt', RING: 'nr', 'BINE-BUTTERFLY-SEND': 'bf' }

const W = 600, H = 265, ML = 54, MR = 96, MT = 10, MB = 34
const PW = W - ML - MR, PH = H - MT - MB
const xs = (p: number) => ML + (Math.log2(p) - 2) / N * PW
const fmt = (us: number) => (us >= 1000 ? `${+(us / 1000).toPrecision(3)} ms` : `${+us.toPrecision(3)} µs`)
const tk = (us: number) => (us >= 1000 ? `${us / 1000} ms` : `${us} µs`)
const raw = (pr: string, a: string) => ((D as any)[pr][a][size.value] as number[]).slice(0, PS.length)
// each algorithm with its faster protocol at every point
const g = (a: string) => raw('SIMPLE', a).map((u, i) => Math.min(u, raw('LL', a)[i]))

const dom = computed(() => {
  const v = ALGS.flatMap((a) => g(a))
  return [Math.floor(Math.log10(Math.min(...v))), Math.ceil(Math.log10(Math.max(...v)))]
})
const ys = (u: number) => MT + PH - (Math.log10(u) - dom.value[0]) / (dom.value[1] - dom.value[0]) * PH
const ticks = computed(() => Array.from({ length: dom.value[1] - dom.value[0] + 1 }, (_, i) => 10 ** (dom.value[0] + i)))

const panel = computed(() => {
  const ser = ALGS.map((a) => { const v = g(a); return { a, v, pts: v.map((u, i) => `${xs(PS[i])},${ys(u)}`).join(' '), ly: ys(v[N]) } })
  const order = [...ser].sort((x, y) => x.ly - y.ly)
  for (let i = 1; i < order.length; i++) if (order[i].ly - order[i - 1].ly < 14) order[i].ly = order[i - 1].ly + 14
  return { ser }
})

// best Bine variant (tree or butterfly) vs the faster of NCCL tree and ring, at the scale where Bine does best
const chip = computed(() => {
  const bt = g('BINE-TREE'), bf = g('BINE-BUTTERFLY-SEND'), tr = g('TREE'), rg = g('RING')
  const bine = bt.map((u, i) => Math.min(u, bf[i]))
  const nccl = tr.map((u, i) => Math.min(u, rg[i]))
  const i = bestAt(nccl.map((u, j) => u / bine[j]))
  const r = nccl[i] / bine[i]
  const who = bt[i] <= bf[i] ? 'tree' : 'butterfly'
  return { t: r === 1 ? 'equal' : `Bine ${who} ${delta(r)}`, win: r >= 1, p: PS[i] }
})

const hover = ref<number | null>(null)
function onMove(e: MouseEvent) {
  const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect()
  const k = Math.round(((e.clientX - r.left) / r.width * W - ML) / PW * N)
  hover.value = k >= 0 && k <= N ? k : null
}
</script>

<template>
  <div class="ar">
    <div class="ctl">
      <span class="clbl">vector</span>
      <button v-for="s in SIZES" :key="s" :class="{ on: size === s }" @click="size = s">{{ lbl(s) }}</button>
      <span class="legend">
        <template v-for="a in [...ALGS].reverse()" :key="a"><span class="sw" :class="CLS[a]" />{{ NAMES[a] }}</template>
      </span>
    </div>
    <div class="panels">
      <div class="panel">
        <svg :viewBox="`0 0 ${W} ${H}`" :width="W" :height="H" @mousemove="onMove" @mouseleave="hover = null">
          <g v-for="t in ticks" :key="t" class="gt" :style="{ transform: `translateY(${ys(t)}px)` }">
            <line :x1="ML" :x2="ML + PW" y1="0" y2="0" class="grid" />
            <text :x="ML - 6" y="4" class="ax end">{{ tk(t) }}</text>
          </g>
          <text v-for="p in PS" :key="p" :x="xs(p)" :y="MT + PH + 16" class="ax mid">{{ p }}</text>
          <text :x="ML + PW / 2" :y="H - 2" class="ax mid">ranks (4 GPUs per node)</text>
          <line v-if="hover !== null" :x1="xs(PS[hover])" :x2="xs(PS[hover])" :y1="MT" :y2="MT + PH" class="cross" />
          <g v-for="S in panel.ser" :key="S.a">
            <path :d="`M ${S.pts}`" :style="{ d: `path('M ${S.pts}')` }" class="ln" :class="[CLS[S.a], { hero: S.a === 'BINE-TREE' }]" />
            <circle v-for="(u, i) in S.v" :key="i" :cx="xs(PS[i])" :cy="ys(u)" :r="S.a === 'BINE-TREE' ? 4 : 3.2" class="dot" :class="CLS[S.a]" />
            <text :x="ML + PW + 8" :y="S.ly + 4" class="dl">{{ NAMES[S.a] }}</text>
          </g>
          <g v-if="hover !== null" :transform="`translate(${Math.min(xs(PS[hover]) + 8, ML + PW - 160)},${MT + 2})`">
            <rect width="160" height="76" rx="5" class="tip" />
            <text x="8" y="15" class="tt b">p = {{ PS[hover] }}</text>
            <text v-for="(S, j) in [...panel.ser].reverse()" :key="S.a" x="8" :y="30 + j * 14" class="tt">{{ NAMES[S.a] }}: {{ fmt(S.v[hover]) }}</text>
          </g>
        </svg>
        <!-- chip centred under the plot: best Bine variant vs the faster NCCL algorithm at its best p -->
        <span class="chip"><b :class="chip.win ? 'win' : 'lose'">{{ chip.t }}</b> <i>p = {{ chip.p }}</i></span>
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
.dl { font-size: 11.5px; font-weight: 600; fill: currentColor; transition: y .5s; }
.tip { fill: var(--ar-bg); stroke: var(--ar-line); }
.tt { font-size: 11px; fill: currentColor; } .tt.b { font-weight: 700; }
.ln.bt { stroke: var(--ar-bt); } .dot.bt, .sw.bt { fill: var(--ar-bt); background: var(--ar-bt); }
.ln.nt { stroke: var(--ar-nt); } .dot.nt, .sw.nt { fill: var(--ar-nt); background: var(--ar-nt); }
.ln.nr { stroke: var(--ar-nr); } .dot.nr, .sw.nr { fill: var(--ar-nr); background: var(--ar-nr); }
.ln.bf { stroke: var(--ar-bf); } .dot.bf, .sw.bf { fill: var(--ar-bf); background: var(--ar-bf); }
.chip { font-size: .85rem; margin-top: .3rem; white-space: nowrap; border: 1px solid var(--ar-line); border-radius: 6px; padding: .05rem .5rem; }
.chip i { font-style: normal; opacity: .6; margin-left: .3rem; }
.win { color: var(--ar-win); }
.lose { color: var(--ar-lose); }
</style>

<style>
.ar { --ar-bt: #059669; --ar-nt: #475569; --ar-nr: #c2410c; --ar-bf: #7c3aed; --ar-bad: #c2410c;
      --ar-line: #e2e8f0; --ar-ink: #0f172a; --ar-bg: #ffffff; --ar-win: #16a34a; --ar-lose: #dc2626; }
html.dark .ar { --ar-bt: #10b981; --ar-nt: #cbd5e1; --ar-nr: #ea580c; --ar-bf: #a78bfa; --ar-bad: #fb923c;
      --ar-line: #334155; --ar-ink: #e2e8f0; --ar-bg: #121212; --ar-win: #4ade80; --ar-lose: #f87171; }
</style>
