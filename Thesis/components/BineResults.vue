<script setup lang="ts">
/**
 * Bine vs NCCL ring, broadcast and reduce, MeluXina (4×A100 per node), root 0, median latency.
 * Each point = the faster of NCCL's SIMPLE and LL protocols for that algorithm. Data: ~/Documents/meluxina/plots_backup (same runs as thesis §4.4), in µs.
 * step = $clicks selects the size (br: 16 kB → 1 MB → 64 MB; ar: 16 B → 1 kB → 1 MB → 4 MB); the buttons override it.
 */
import { computed, ref, watch } from 'vue'
import { bestAt, delta } from './gain'
import BR from './bineBcastReduce.json'
import AR from './bineAgRs.json'

const props = withDefaults(defineProps<{ step?: number; set?: 'br' | 'ar' }>(), { step: 0, set: 'br' })

// br: broadcast/reduce on MeluXina (p 4–128); ar: allgather/reduce-scatter on Leonardo (p 4–128, best Bine butterfly strategy;
// a null point (missing run) is skipped)
const CFG = {
  br: { data: BR, colls: [['Bcast', 'Broadcast'], ['Reduce', 'Reduce']], ps: [4, 8, 16, 32, 64, 128], by: ['16kB', '1MB', '64MB'], lbl: 'message' },
  ar: { data: AR, colls: [['Allgather', 'Allgather'], ['ReduceScatter', 'Reduce-scatter']], ps: [4, 8, 16, 32, 64, 128], by: ['16B', '1kB', '1MB', '4MB'], lbl: 'block', sizes: ['16B', '32B', '64B', '128B', '256B', '512B', '1kB', '16kB', '256kB', '1MB', '4MB', '64MB'] },
}[props.set]
const DATA = CFG.data
const PS = CFG.ps
const NP = PS.length - 1
const SIZES: string[] = (CFG as any).sizes ?? Object.keys((DATA as any)[CFG.colls[0][0]].SIMPLE.RING)
const BY_STEP = CFG.by
const size = ref(BY_STEP[0])
watch(() => props.step, (s) => { size.value = BY_STEP[Math.min(s, BY_STEP.length - 1)] }, { immediate: true })

const W = 420, H = 250, ML = 54, MR = 16, MT = 12, MB = 34
const PW = W - ML - MR, PH = H - MT - MB
const xs = (p: number) => ML + (Math.log2(p) - 2) / NP * PW

type Coll = string
type Alg = 'BINE' | 'RING'
// missing points (null) become NaN: skipped by the lines, dots, axis domain and chips
const raw = (c: Coll, a: Alg, pr: 'SIMPLE' | 'LL') => ((DATA as any)[c][pr][a][size.value] as (number | null)[]).map((u) => u ?? NaN)
// faster protocol at every point; NaN only if both are missing
const series = (c: Coll, a: Alg) => { const l = raw(c, a, 'LL'); return raw(c, a, 'SIMPLE').map((u, k) => (isNaN(u) ? l[k] : isNaN(l[k]) ? u : Math.min(u, l[k]))) }
const KEYS = ['RING', 'BINE'] as const

const dom = computed(() => {
  const v = CFG.colls.map((x) => x[0]).flatMap((c) => KEYS.flatMap((a) => series(c, a))).filter((u) => !isNaN(u))
  return [Math.floor(Math.log10(Math.min(...v))), Math.ceil(Math.log10(Math.max(...v)))]
})
const ys = (us: number) => MT + PH - (Math.log10(us) - dom.value[0]) / (dom.value[1] - dom.value[0]) * PH
const yTicks = computed(() => Array.from({ length: dom.value[1] - dom.value[0] + 1 }, (_, k) => 10 ** (dom.value[0] + k)))
const fmt = (us?: number) => (us === undefined || isNaN(us) ? '—' : us >= 1000 ? `${+(us / 1000).toPrecision(3)} ms` : `${+us.toPrecision(3)} µs`)
const tick = (us: number) => (us >= 1000 ? `${us / 1000} ms` : `${us} µs`)

const spTxt = (sp: number) => (sp === 1 ? 'equal' : `Bine ${delta(sp)}`)
const panels = computed(() => CFG.colls.map(([c, name]) => {
  const line = (v: number[]) => v.flatMap((u, k) => (isNaN(u) ? [] : [`${xs(PS[k])},${ys(u)}`])).join(' ')
  const ser = KEYS.map((a) => { const v = series(c, a); return { k: a, a: a.toLowerCase(), v, pts: line(v) } })
  // chip at the scale where Bine does best (p = 4 is a single node here, so it does not count)
  const bine = series(c, 'BINE'), sp = series(c, 'RING').map((u, k) => u / bine[k]), i = bestAt(sp)
  return { c, name, ser, s: spTxt(sp[i]), w: sp[i] >= 1, p: PS[i] }
}))

const hover = ref<{ c: Coll; k: number } | null>(null)
function onMove(e: MouseEvent, c: Coll) {
  const svg = e.currentTarget as SVGSVGElement
  const pt = svg.getBoundingClientRect()
  const x = (e.clientX - pt.left) / pt.width * W
  const k = Math.round((x - ML) / PW * NP)
  hover.value = k >= 0 && k <= NP ? { c, k } : null
}
</script>

<template>
  <div class="br">
    <div class="ctl">
      <span class="clbl">{{ CFG.lbl }}</span>
      <button v-for="s in SIZES" :key="s" :class="{ on: size === s }" @click="size = s">{{ s.replace(/(\d)([kM]?B)$/, '$1 $2') }}</button>
      <span class="legend"><span class="sw swb" />Bine <span class="sw swr" />NCCL ring</span>
    </div>
    <div class="panels">
      <div v-for="P in panels" :key="P.c" class="panel">
        <div class="name">{{ P.name }}</div>
        <svg :viewBox="`0 0 ${W} ${H}`" :width="W" :height="H" @mousemove="onMove($event, P.c)" @mouseleave="hover = null">
          <!-- grid + axes -->
          <g v-for="t in yTicks" :key="t" class="gt" :style="{ transform: `translateY(${ys(t)}px)` }">
            <line :x1="ML" :x2="ML + PW" y1="0" y2="0" class="grid" />
            <text :x="ML - 6" y="4" class="ax end">{{ tick(t) }}</text>
          </g>
          <g v-for="p in PS" :key="p">
            <text :x="xs(p)" :y="MT + PH + 16" class="ax mid">{{ p }}</text>
          </g>
          <text :x="ML + PW / 2" :y="H - 2" class="ax mid">ranks (4 GPUs per node)</text>
          <!-- crosshair -->
          <line v-if="hover && hover.c === P.c" :x1="xs(PS[hover.k])" :x2="xs(PS[hover.k])" :y1="MT" :y2="MT + PH" class="cross" />
          <!-- series -->
          <g v-for="S in P.ser" :key="S.k">
            <path :d="`M ${S.pts}`" :style="{ d: `path('M ${S.pts}')` }" class="ln" :class="S.a" />
            <template v-for="(u, k) in S.v" :key="k"><circle v-if="!isNaN(u)" :cx="xs(PS[k])" :cy="ys(u)" r="4" class="dot" :class="S.a" /></template>
          </g>
          <!-- tooltip -->
          <g v-if="hover && hover.c === P.c" :transform="`translate(${Math.min(xs(PS[hover.k]) + 8, ML + PW - 150)},${MT + 4})`">
            <rect width="150" height="50" rx="5" class="tip" />
            <text x="8" y="15" class="tt b">p = {{ PS[hover.k] }}</text>
            <text x="8" y="30" class="tt"><tspan class="tk bine">■</tspan> Bine: {{ fmt(P.ser[1].v[hover.k]) }}</text>
            <text x="8" y="44" class="tt"><tspan class="tk ring">■</tspan> NCCL ring: {{ fmt(P.ser[0].v[hover.k]) }}</text>
          </g>
        </svg>
        <div class="sp">
          <span class="chip"><b :class="P.w ? 'win' : 'lose'">{{ P.s }}</b> <i>p = {{ P.p }}</i></span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.br { display: flex; flex-direction: column; align-items: center; }
.ctl { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: .25rem; font-size: .78rem; margin-bottom: .3rem; max-width: 100%; }
.clbl { opacity: .6; margin-right: .2rem; }
.clbl.ml { margin-left: 1rem; }
button { border: 1px solid var(--br-line); border-radius: 5px; padding: .05rem .35rem; white-space: nowrap; background: transparent; color: inherit; }
button.on { background: var(--br-ink); color: var(--br-bg); border-color: var(--br-ink); }
.legend { margin-left: .9rem; white-space: nowrap; display: inline-flex; align-items: center; gap: .3rem; }
.sw { display: inline-block; width: 14px; height: 3px; border-radius: 2px; margin-left: .5rem; }
.sw.swb { background: var(--br-bine); } .sw.swr { background: var(--br-ring); }
.panels { display: flex; gap: 2rem; }
.panel { display: flex; flex-direction: column; align-items: center; }
.name { font-weight: 700; }
svg { overflow: visible; }
.grid { stroke: var(--br-line); stroke-width: 1; }
.ax { font-size: 11px; fill: currentColor; opacity: .6; }
.ax.end { text-anchor: end; } .ax.mid { text-anchor: middle; }
.cross { stroke: currentColor; stroke-opacity: .35; stroke-dasharray: 3 3; }
.ln { fill: none; stroke-width: 2; stroke-linejoin: round; transition: d .5s; } /* CSS d: the line morphs between sizes */
.gt { transition: transform .5s; } /* grid rows slide when the y domain changes */
.ln.bine { stroke: var(--br-bine); } .ln.ring { stroke: var(--br-ring); }
.dot { stroke: var(--br-bg); stroke-width: 2; transition: cy .5s; }
.dot.bine { fill: var(--br-bine); } .dot.ring { fill: var(--br-ring); }
.win { color: var(--br-win); }
.lose { color: var(--br-lose); }
.dl { font-size: 12px; font-weight: 600; fill: currentColor; transition: y .5s; }
.tip { fill: var(--br-bg); stroke: var(--br-line); }
.tt { font-size: 11px; fill: currentColor; } .tt.b { font-weight: 700; }
.tk.bine { fill: var(--br-bine); } .tk.ring { fill: var(--br-ring); }
.sp { font-size: .85rem; margin-top: .2rem; display: flex; gap: .5rem; align-items: center; white-space: nowrap; }
.spl { opacity: .65; }
.chip { border: 1px solid var(--br-line); border-radius: 6px; padding: .05rem .5rem; }
.chip i { font-style: normal; opacity: .6; margin-left: .3rem; }
</style>

<style>
.br { --br-bine: #059669; --br-ring: #c2410c; --br-line: #e2e8f0; --br-ink: #0f172a; --br-bg: #ffffff; --br-win: #16a34a; --br-lose: #dc2626; }
html.dark .br { --br-bine: #059669; --br-ring: #ea580c; --br-line: #334155; --br-ink: #e2e8f0; --br-bg: #121212; --br-win: #4ade80; --br-lose: #f87171; }
</style>
