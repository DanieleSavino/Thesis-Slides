<script setup lang="ts">
/**
 * Bine vs NCCL ring, broadcast and reduce, MeluXina (4×A100 per node), root 0, median latency.
 * SIMPLE solid, LL dashed. Data: ~/Documents/meluxina/plots_backup (same runs as thesis §4.4), in µs.
 * step = $clicks selects the size (br: 16 kB → 1 MB → 64 MB; ar: 16 B → 1 kB → 1 MB); the buttons override it.
 */
import { computed, ref, watch } from 'vue'
import { bestAt, gain } from './gain'
import BR from './bineBcastReduce.json'
import AR from './bineAgRs.json'

const props = withDefaults(defineProps<{ step?: number; set?: 'br' | 'ar' }>(), { step: 0, set: 'br' })

// br: broadcast/reduce on MeluXina (p 4–128); ar: allgather/reduce-scatter on Leonardo (p 4–64, best Bine strategy;
// 16 B–512 B only up to p = 32, their lines stop there; a null point (dropped noisy run) is skipped)
const CFG = {
  br: { data: BR, colls: [['Bcast', 'Broadcast'], ['Reduce', 'Reduce']], ps: [4, 8, 16, 32, 64, 128], by: ['16kB', '1MB', '64MB'], lbl: 'message' },
  ar: { data: AR, colls: [['Allgather', 'Allgather'], ['ReduceScatter', 'Reduce-scatter']], ps: [4, 8, 16, 32, 64], by: ['16B', '1kB', '1MB'], lbl: 'block', sizes: ['16B', '32B', '64B', '128B', '256B', '512B', '1kB', '16kB', '256kB', '1MB'] },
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
type Pr = 'SIMPLE' | 'LL'
// missing points (null) become NaN: skipped by the lines, dots, axis domain and chips
const series = (c: Coll, a: 'BINE' | 'RING', pr: Pr = 'SIMPLE') => ((DATA as any)[c][pr][a][size.value] as (number | null)[]).map((u) => u ?? NaN)
const KEYS = [['RING', 'LL'], ['BINE', 'LL'], ['RING', 'SIMPLE'], ['BINE', 'SIMPLE']] as const

const dom = computed(() => {
  const v = CFG.colls.map((x) => x[0]).flatMap((c) => KEYS.flatMap(([a, pr]) => series(c, a, pr))).filter((u) => !isNaN(u))
  return [Math.floor(Math.log10(Math.min(...v))), Math.ceil(Math.log10(Math.max(...v)))]
})
const ys = (us: number) => MT + PH - (Math.log10(us) - dom.value[0]) / (dom.value[1] - dom.value[0]) * PH
const yTicks = computed(() => Array.from({ length: dom.value[1] - dom.value[0] + 1 }, (_, k) => 10 ** (dom.value[0] + k)))
const fmt = (us?: number) => (us === undefined || isNaN(us) ? '—' : us >= 1000 ? `${+(us / 1000).toPrecision(3)} ms` : `${+us.toPrecision(3)} µs`)
const tick = (us: number) => (us >= 1000 ? `${us / 1000} ms` : `${us} µs`)

const spTxt = (sp: number) => (sp === 1 ? 'equal' : sp > 1 ? `Bine ${gain(sp)}` : `Ring ${gain(1 / sp)}`)
const panels = computed(() => CFG.colls.map(([c, name]) => {
  const line = (v: number[]) => v.flatMap((u, k) => (isNaN(u) ? [] : [`${xs(PS[k])},${ys(u)}`])).join(' ')
  const ser = KEYS.map(([a, pr]) => { const v = series(c, a, pr); return { k: a + pr, a: a.toLowerCase(), ll: pr === 'LL', v, pts: line(v) } })
  // chips at the scale where Bine does best (p = 4 is a single node here, so it does not count)
  const best = (a: 'BINE' | 'RING') => series(c, a, 'SIMPLE').map((u, k) => Math.min(u, series(c, a, 'LL')[k]))
  const sp = (ring: number[], bine: number[]) => ring.map((u, k) => u / bine[k])
  const s1 = sp(series(c, 'RING', 'SIMPLE'), series(c, 'BINE', 'SIMPLE')), i1 = bestAt(s1)
  const s2 = sp(best('RING'), best('BINE')), i2 = bestAt(s2)
  return { c, name, ser,
    s1: spTxt(s1[i1]), w1: s1[i1] >= 1, p1: PS[i1],
    s2: spTxt(s2[i2]), w2: s2[i2] >= 1, p2: PS[i2] }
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
      <span class="legend"><span class="sw swb" />Bine <span class="sw swr" />NCCL ring
        <span class="sw neutral" />SIMPLE <span class="sw neutral dash" />LL</span>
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
            <path :d="`M ${S.pts}`" :style="{ d: `path('M ${S.pts}')` }" class="ln" :class="[S.a, { ll: S.ll }]" />
            <template v-for="(u, k) in S.v" :key="k"><circle v-if="!isNaN(u)" :cx="xs(PS[k])" :cy="ys(u)" :r="S.ll ? 3 : 4" class="dot" :class="[S.a, { hol: S.ll }]" /></template>
          </g>
          <!-- tooltip -->
          <g v-if="hover && hover.c === P.c" :transform="`translate(${Math.min(xs(PS[hover.k]) + 8, ML + PW - 150)},${MT + 4})`">
            <rect width="150" height="50" rx="5" class="tip" />
            <text x="8" y="15" class="tt b">p = {{ PS[hover.k] }} <tspan class="op">SIMPLE · LL</tspan></text>
            <text x="8" y="30" class="tt"><tspan class="tk bine">■</tspan> {{ fmt(P.ser[3].v[hover.k]) }} · {{ fmt(P.ser[1].v[hover.k]) }}</text>
            <text x="8" y="44" class="tt"><tspan class="tk ring">■</tspan> {{ fmt(P.ser[2].v[hover.k]) }} · {{ fmt(P.ser[0].v[hover.k]) }}</text>
          </g>
        </svg>
        <div class="sp">
          <span class="chip">SIMPLE <b :class="{ lose: !P.w1 }">{{ P.s1 }}</b> <i>p = {{ P.p1 }}</i></span>
          <span class="chip">SIMPLE + LL <b :class="{ lose: !P.w2 }">{{ P.s2 }}</b> <i>p = {{ P.p2 }}</i></span>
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
.ln.ll { stroke-dasharray: 5 3; stroke-width: 1.8; }
.dot.hol { fill: var(--br-bg); stroke-width: 1.6; }
.dot.hol.bine { stroke: var(--br-bine); } .dot.hol.ring { stroke: var(--br-ring); }
.sw.neutral { background: currentColor; opacity: .7; margin-left: .9rem; }
.sw.dash { background: repeating-linear-gradient(90deg, currentColor 0 4px, transparent 4px 7px); margin-left: .5rem; }
.op { font-weight: 400; opacity: .6; }
.lose { color: var(--br-ring); }
.dl { font-size: 12px; font-weight: 600; fill: currentColor; transition: y .5s; }
.tip { fill: var(--br-bg); stroke: var(--br-line); }
.tt { font-size: 11px; fill: currentColor; } .tt.b { font-weight: 700; }
.tk.bine { fill: var(--br-bine); } .tk.ring { fill: var(--br-ring); }
.sp { font-size: .85rem; margin-top: .2rem; display: flex; gap: .5rem; align-items: center; white-space: nowrap; }
.spl { opacity: .65; }
.chip { border: 1px solid var(--br-line); border-radius: 6px; padding: .05rem .5rem; }
.chip b { margin-left: .25rem; }
.chip i { font-style: normal; opacity: .6; margin-left: .3rem; }
</style>

<style>
.br { --br-bine: #059669; --br-ring: #c2410c; --br-line: #e2e8f0; --br-ink: #0f172a; --br-bg: #ffffff; }
html.dark .br { --br-bine: #059669; --br-ring: #ea580c; --br-line: #334155; --br-ink: #e2e8f0; --br-bg: #121212; }
</style>
