<script setup lang="ts">
/**
 * Broadcast on a small 2-level fat tree (8 GPUs, 4 leaf switches, 2 aggregation, 1 core).
 * Same root, three algorithms; each send is drawn along the links it actually uses.
 * Click a GPU to make it the root. step = $clicks.
 */
import { computed, ref } from 'vue'

const props = withDefaults(defineProps<{ step?: number; root?: number }>(), { step: 0, root: 1 })
const root = ref(props.root)

const P = 8
const COLORS = ['#2563eb', '#16a34a', '#ea580c', '#dc2626', '#9333ea', '#0891b2', '#ca8a04', '#db2777']
const mod = (x: number) => ((x % P) + P) % P

// schedules relative to the root (positions, mod p)
const REL: Record<string, { name: string; sub: string; steps: [number, number][][] }> = {
  ring: { name: 'Ring', sub: 'neighbour to neighbour', steps: Array.from({ length: P - 1 }, (_, s) => [[s, s + 1]] as [number, number][]) },
  binomial: { name: 'Binomial', sub: 'DHLV · distance 4, 2, 1', steps: [[[0, 4]], [[0, 2], [4, 6]], [[0, 1], [2, 3], [4, 5], [6, 7]]] },
  bine: { name: 'Bine', sub: 'DHLV · distance 3, 1, 1', steps: [[[0, 3]], [[0, -1], [3, 4]], [[0, 1], [-1, -2], [3, 2], [4, 5]]] },
}

// ---------- topology ----------
const W = 290
const gpuX = (r: number) => 22 + r * 35.3
const leafX = (l: number) => (gpuX(2 * l) + gpuX(2 * l + 1)) / 2
const aggX = (a: number) => (leafX(2 * a) + leafX(2 * a + 1)) / 2
const CORE = { x: W / 2, y: 18 }
const YA = 72, YL = 126, YG = 182

/** links on the path a → b, as ids: g<r> (gpu–leaf), l<i> (leaf–agg), a<j> (agg–core) */
function path(a: number, b: number) {
  const ids: string[] = [`g${a}`]
  const la = a >> 1, lb = b >> 1, aa = a >> 2, ab = b >> 2
  if (la !== lb) ids.push(`l${la}`)
  if (aa !== ab) ids.push(`a${aa}`, `a${ab}`)
  if (la !== lb) ids.push(`l${lb}`)
  ids.push(`g${b}`)
  return ids
}
/** polyline through the switches for a → b, shifted by dx so parallel sends don't overlap */
function route(a: number, b: number, dx: number) {
  const pts: [number, number][] = [[gpuX(a), YG - 13]]
  const la = a >> 1, lb = b >> 1, aa = a >> 2, ab = b >> 2
  pts.push([leafX(la), YL])
  if (la !== lb) pts.push([aggX(aa), YA])
  if (aa !== ab) pts.push([CORE.x, CORE.y], [aggX(ab), YA])
  if (la !== lb) pts.push([leafX(lb), YL])
  pts.push([gpuX(b), YG - 13])
  return pts.map(([x, y]) => `${x + dx},${y}`).join(' ')
}
const viaCore = (a: number, b: number) => (a >> 2) !== (b >> 2)
const uid = Math.random().toString(36).slice(2, 8)

const LINKS = [
  ...[0, 1].map((j) => ({ id: `a${j}`, x1: CORE.x, y1: CORE.y, x2: aggX(j), y2: YA, top: true })),
  ...[0, 1, 2, 3].map((i) => ({ id: `l${i}`, x1: aggX(i >> 1), y1: YA, x2: leafX(i), y2: YL, top: false })),
  ...Array.from({ length: P }, (_, r) => ({ id: `g${r}`, x1: leafX(r >> 1), y1: YL, x2: gpuX(r), y2: YG, top: false })),
]

function stats(key: string, rt: number, upto: number) {
  let hops = 0, core = 0
  REL[key].steps.slice(0, upto).flat().forEach(([a, b]) => {
    const p = path(mod(rt + a), mod(rt + b))
    hops += p.length
    if (p.includes('a0')) core++
  })
  return { hops, core }
}
const AVG = Object.fromEntries(Object.keys(REL).map((k) => {
  let h = 0, c = 0
  for (let r = 0; r < P; r++) { const s = stats(k, r, 99); h += s.hops; c += s.core }
  return [k, { hops: h / P, core: c / P }]
}))

const panels = computed(() => Object.entries(REL).map(([key, def]) => {
  const n = Math.min(props.step, def.steps.length)
  const sends = def.steps.slice(0, n).flat().map(([a, b]) => [mod(root.value + a), mod(root.value + b)])
  const cur = n > 0 && props.step <= def.steps.length
    ? def.steps[n - 1].map(([a, b]) => [mod(root.value + a), mod(root.value + b)]) : []
  const has = new Set([root.value, ...sends.map(([, b]) => b)])
  const use: Record<string, number> = {}
  cur.forEach(([a, b]) => path(a, b).forEach((id) => { use[id] = (use[id] ?? 0) + 1 }))
  return { key, name: def.name, sub: def.sub, n, total: def.steps.length, has, cur, use, done: n === def.steps.length, ...stats(key, root.value, n) }
}))
</script>

<template>
  <div class="tn">
    <div v-for="p in panels" :key="p.key" class="panel">
      <div class="name" :class="p.key">{{ p.name }}</div>
      <div class="sub">{{ p.sub }}</div>
      <svg :viewBox="`0 0 ${W} 205`" :width="W" height="205">
        <!-- links -->
        <line v-for="l in LINKS" :key="l.id" v-bind="{ x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2 }"
              class="link" :class="{ top: l.top, hot: l.top && p.use[l.id] }" />
        <defs>
          <marker v-for="r in P" :id="`${uid}-${r - 1}`" :key="r" viewBox="0 0 10 10" refX="6" refY="5"
                  markerWidth="4" markerHeight="4" orient="auto">
            <path d="M0,0 L10,5 L0,10 z" :fill="COLORS[r - 1]" />
          </marker>
        </defs>
        <!-- sends of the current step: one arrow each, coloured like the receiver -->
        <polyline v-for="([a, b], i) in p.cur" :key="`${p.key}-${p.n}-${root}-${i}`"
                  :points="route(a, b, (i - (p.cur.length - 1) / 2) * 4)" pathLength="1"
                  class="send" :style="{ stroke: COLORS[b] }" :marker-end="`url(#${uid}-${b})`" />
        <!-- switches -->
        <rect :x="CORE.x - 16" :y="CORE.y - 9" width="32" height="18" rx="3" class="sw core" />
        <rect v-for="j in 2" :key="'a' + j" :x="aggX(j - 1) - 14" :y="YA - 8" width="28" height="16" rx="3" class="sw" />
        <rect v-for="i in 4" :key="'l' + i" :x="leafX(i - 1) - 12" :y="YL - 7" width="24" height="14" rx="3" class="sw" />
        <!-- GPUs (click to change root) -->
        <g v-for="r in P" :key="r" :transform="`translate(${gpuX(r - 1)},${YG})`" class="gpu" @click="root = r - 1">
          <circle r="12" :class="{ src: p.cur.some(([a]) => a === r - 1) }"
                  :style="p.has.has(r - 1) ? { fill: COLORS[r - 1], stroke: COLORS[r - 1] } : { stroke: COLORS[r - 1] }" />
          <circle v-if="r - 1 === root" r="16" class="rootring" />
          <text dy="0.35em" :class="{ on: p.has.has(r - 1) }">{{ r - 1 }}</text>
        </g>
      </svg>
      <div class="stat">
        step <b>{{ p.n }}</b>/{{ p.total }} <span class="ok" :style="{ opacity: p.done ? 1 : 0 }">✓</span>
        · link hops <b>{{ p.hops }}</b> · via core <b :class="{ bad: p.core > 1 }">{{ p.core }}</b>
      </div>
      <div class="sends">
        <template v-if="p.cur.length">
          <span v-for="([a, b], i) in p.cur" :key="i" :class="{ bad: viaCore(a, b) }">{{ a }}→{{ b }}{{ viaCore(a, b) ? ' (core)' : '' }}</span>
        </template>
        <span v-else class="muted">{{ p.done ? 'done' : '' }}</span>
      </div>
      <div class="stat avg" :style="{ opacity: step > 7 ? 1 : 0 }">
        avg over all 8 roots: <b>{{ AVG[p.key].hops }}</b> hops · <b>{{ AVG[p.key].core }}</b> via core
      </div>
    </div>
  </div>
</template>

<style scoped>
.tn { display: flex; justify-content: center; gap: 1.6rem; }
.panel { display: flex; flex-direction: column; align-items: center; }
.name { font-weight: 700; font-size: 1.05rem; }
.name.ring { color: var(--tn-ring); }
.name.binomial { color: var(--tn-binomial); }
.name.bine { color: var(--tn-bine); }
svg { overflow: visible; }
.link { stroke: currentColor; stroke-opacity: .2; stroke-width: 2; transition: stroke .3s, stroke-width .3s; }
.link.top { stroke: var(--tn-x); stroke-opacity: .45; stroke-dasharray: 4 3; }
.link.hot { stroke: var(--tn-x); stroke-opacity: 1; stroke-dasharray: none; }
.send { fill: none; stroke-width: 3; stroke-linejoin: round; stroke-linecap: round; stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw .8s ease-out forwards; }
@keyframes draw { to { stroke-dashoffset: 0; } }
.sub { font-size: .72rem; opacity: .65; }
.sends { font-size: .75rem; min-height: 1.2rem; display: flex; gap: .55rem; font-family: ui-monospace, monospace; }
.muted { opacity: .5; }
.sw { fill: var(--tn-sw); }
.sw.core { fill: var(--tn-x); }
.gpu { cursor: pointer; }
.gpu circle { fill: var(--tn-bg); stroke-width: 2.5; transition: fill .35s; }
.gpu circle.src { stroke: var(--tn-accent) !important; stroke-width: 4; }
.gpu .rootring { fill: none !important; stroke: currentColor !important; stroke-width: 1.5; stroke-dasharray: 3 2; }
.gpu text { font-size: 11px; font-weight: 700; text-anchor: middle; fill: currentColor; font-family: ui-monospace, monospace; }
.gpu text.on { fill: #fff; }
.stat { font-size: .8rem; }
.ok { color: var(--tn-bine); font-weight: 700; transition: opacity .3s; }
.bad { color: var(--tn-x); }
.avg { margin-top: .3rem; padding: .2rem .6rem; border-radius: 6px; background: var(--tn-avg); transition: opacity .4s; }
</style>

<style>
.tn { --tn-ring: #475569; --tn-binomial: #2563eb; --tn-bine: #059669; --tn-x: #dc2626; --tn-accent: #d97706; --tn-sw: #1f4560; --tn-bg: #ffffff; --tn-avg: #f1f5f9; }
html.dark .tn { --tn-ring: #cbd5e1; --tn-binomial: #60a5fa; --tn-bine: #34d399; --tn-x: #f87171; --tn-accent: #f59e0b; --tn-sw: #64748b; --tn-bg: #121212; --tn-avg: #1e293b; }
</style>
