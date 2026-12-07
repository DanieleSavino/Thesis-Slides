<script setup lang="ts">
/**
 * Broadcast from rank 0 on p = 8 ranks placed on a ring, step by step:
 *   Ring      a chain from the root, pipelined: the vector is split in k chunks that follow
 *             each other, so p + k − 2 slots of n/k bytes (thesis §2.2.1, Eq. 2.4)
 *   Binomial  log p steps, the whole vector per edge, partners at distance 4, 2, 1
 *   Bine      log p steps, partners at (modulo) distance 3, 1, 1
 * step (= $clicks): number of slots/steps shown.
 * sequential: the algorithms run one after the other (ring slots 1..10, then binomial 11..13);
 *   a row not started yet is dimmed. Each row shows what it is good for once it is done.
 */
import { computed } from 'vue'

const props = withDefaults(defineProps<{ step?: number; algos?: string[]; sequential?: boolean }>(), {
  step: 0,
  sequential: false,
  algos: () => ['ring', 'binomial', 'bine'],
})

const P = 8
const K = 4, SLOTS = P + K - 2 // chunks in the pipeline, and the slots they need
const COLORS = ['#2563eb', '#16a34a', '#ea580c', '#dc2626', '#9333ea', '#0891b2', '#ca8a04', '#db2777']
const CHUNK = ['#2563eb', '#9333ea', '#db2777', '#ca8a04']
const mod = (x: number) => ((x % P) + P) % P
const ringDist = (a: number, b: number) => Math.min(mod(a - b), mod(b - a))

type Send = [number, number, number?] // from, to, chunk
interface Sched { name: string; key: string; sub: string; good: string; note: string; unit: string; pipe?: boolean; steps: Send[][] }

// slot s: chunk c = s − i travels on the link i → i + 1, as long as it has left the root and not arrived
const ringSteps: Send[][] = Array.from({ length: SLOTS }, (_, s) =>
  Array.from({ length: P - 1 }, (_, i) => [i, i + 1, s - i] as Send)
    .filter((x) => (x[2] as number) >= 0 && (x[2] as number) < K))

const schedules: Sched[] = [
  {
    name: 'Ring', key: 'ring', sub: `neighbours only · ${K} chunks pipelined`, unit: 'slot', pipe: true,
    good: 'best for large messages', note: 'steps grow with p, but every link stays busy', steps: ringSteps,
  },
  {
    name: 'Binomial tree', key: 'binomial', sub: 'log₂p steps · far partners', unit: 'step',
    good: 'best for small messages', note: 'but the first send crosses half the ring',
    steps: [[[0, 4]], [[0, 2], [4, 6]], [[0, 1], [2, 3], [4, 5], [6, 7]]],
  },
  {
    name: 'Bine tree', key: 'bine', sub: 'log₂p steps · close partners', unit: 'step',
    good: 'few steps and close partners', note: 'no edge longer than 3',
    steps: [[[0, 3]], [[0, 7], [3, 4]], [[0, 1], [7, 6], [3, 2], [4, 5]]],
  },
]

const R = 70
const C = 95
const pos = (r: number) => {
  const a = -Math.PI / 2 + (2 * Math.PI * r) / P
  return { x: C + R * Math.cos(a), y: C + R * Math.sin(a) }
}

const rows = computed(() => {
  let offset = 0
  return schedules.filter((s) => props.algos.includes(s.key)).map((s) => {
  const local = props.sequential ? props.step - offset : props.step
  const waiting = props.sequential && local <= 0 && offset > 0
  offset += s.steps.length
  const n = Math.max(0, Math.min(local, s.steps.length))
  const has = new Set([0])
  const links = new Map<string, Send>() // one chord per link, however many chunks crossed it
  s.steps.slice(0, n).forEach((st) => st.forEach(([a, b]) => { has.add(b); links.set(`${a}-${b}`, [a, b]) }))
  const current = n > 0 && local <= s.steps.length ? s.steps[n - 1] : []
  const past = [...links.values()]
  const hops = past.reduce((t, [a, b]) => t + ringDist(a, b), 0)
  // chunks held by each rank, once the vector is split: the root has them all from the start
  const held = (r: number) => (!s.pipe ? (has.has(r) ? K : 0) : r === 0 ? K : Math.max(0, Math.min(K, n - r + 1)))
  return { ...s, n, has, past, current, hops, held, waiting, done: n === s.steps.length }
  })
})

function chord(a: number, b: number) {
  const A = pos(a), B = pos(b)
  // shorten so the arrow stops at the node border
  const dx = B.x - A.x, dy = B.y - A.y, l = Math.hypot(dx, dy)
  const k = 15 / l
  return { x1: A.x + dx * k, y1: A.y + dy * k, x2: B.x - dx * k, y2: B.y - dy * k }
}
const curChunk = (cur: Send[], a: number, b: number) => {
  const m = cur.find(([x, y]) => x === a && y === b)
  return m ? (m[2] ?? -1) : -2 // −2 = not moving now, −1 = moving, no chunk colour
}
</script>

<template>
  <div class="ps">
    <div v-for="row in rows" :key="row.key" class="cell" :class="{ dim: row.waiting }">
      <div class="name" :class="'a-' + row.key">{{ row.name }}</div>
      <div class="sub">{{ row.sub }}</div>
      <svg viewBox="0 0 190 190" width="168" height="168">
        <defs>
          <marker :id="`ah-${row.key}`" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
            <path d="M0,0 L10,5 L0,10 z" class="ahead" />
          </marker>
          <marker v-for="(c, k) in CHUNK" :id="`ah-${row.key}-${k}`" :key="k" viewBox="0 0 10 10" refX="8" refY="5"
                  markerWidth="5" markerHeight="5" orient="auto">
            <path d="M0,0 L10,5 L0,10 z" :fill="c" />
          </marker>
        </defs>
        <circle :cx="C" :cy="C" :r="R" class="ring" />
        <line v-for="([a, b], k) in row.past" :key="k" v-bind="chord(a, b)"
              class="send" :class="{ cur: curChunk(row.current, a, b) > -2 }"
              :style="curChunk(row.current, a, b) >= 0 ? { stroke: CHUNK[curChunk(row.current, a, b)] } : {}"
              :marker-end="curChunk(row.current, a, b) >= 0
                ? `url(#ah-${row.key}-${curChunk(row.current, a, b)})` : `url(#ah-${row.key})`" />
        <g v-for="r in P" :key="r" :transform="`translate(${pos(r - 1).x},${pos(r - 1).y})`">
          <circle r="13" class="node" :style="row.has.has(r - 1) ? { fill: COLORS[r - 1], stroke: COLORS[r - 1] } : { stroke: COLORS[r - 1] }" />
          <text dy="0.35em" class="lbl" :class="{ on: row.has.has(r - 1) }">{{ r - 1 }}</text>
          <template v-if="row.pipe">
            <rect v-for="c in K" :key="c" :x="-13 + (c - 1) * 7" y="15" width="5" height="8" rx="1"
                  class="chk" :style="row.held(r - 1) >= c ? { fill: CHUNK[c - 1], stroke: 'none' } : {}" />
          </template>
        </g>
      </svg>
      <div class="stat">
        {{ row.unit }} <b>{{ row.n }}</b> / {{ row.steps.length }}
        <span class="done" :style="{ opacity: row.done ? 1 : 0 }">✓ done</span>
      </div>
      <div class="stat muted">Σ ring distance <b>{{ row.hops }}</b></div>
      <div class="good" :style="{ opacity: row.done ? 1 : 0 }">{{ row.good }}</div>
      <div class="note" :style="{ opacity: row.done ? 1 : 0 }">{{ row.note }}</div>
    </div>
  </div>
</template>

<style scoped>
.ps { display: flex; justify-content: center; gap: 5rem; }
.cell { display: flex; flex-direction: column; align-items: center; width: 260px; text-align: center; transition: opacity .4s; }
.cell.dim { opacity: .15; }
.good { margin-top: .3rem; font-size: 1rem; font-weight: 700; transition: opacity .4s; }
.note { font-size: .75rem; opacity: .7; transition: opacity .4s; }
.name { font-weight: 700; font-size: 1.05rem; }
.name.a-ring { color: var(--ps-ring); }
.name.a-binomial { color: var(--ps-binomial); }
.name.a-bine { color: var(--ps-bine); }
.sub { font-size: 0.75rem; opacity: 0.7; }
.ring { fill: none; stroke: currentColor; stroke-opacity: 0.15; stroke-width: 2; }
.node { fill: var(--ps-bg); stroke-width: 2.5; transition: fill .35s; }
.lbl { font-size: 12px; font-weight: 700; text-anchor: middle; fill: currentColor; font-family: ui-monospace, monospace; }
.lbl.on { fill: #fff; }
.chk { fill: none; stroke: currentColor; stroke-opacity: .3; stroke-width: .7; transition: fill .25s; }
.send { stroke: currentColor; stroke-opacity: 0.35; stroke-width: 2; }
.send.cur { stroke: var(--ps-accent); stroke-opacity: 1; stroke-width: 3; }
.ahead { fill: var(--ps-accent); }
.stat { font-size: 0.85rem; position: relative; }
.muted { opacity: 0.7; }
.done { position: absolute; left: 100%; white-space: nowrap; color: var(--ps-bine); font-weight: 700; margin-left: .4rem; transition: opacity .3s; }
</style>

<style>
.ps { --ps-ring: #c2410c; --ps-binomial: #2563eb; --ps-bine: #059669; --ps-accent: #d97706; --ps-bg: #ffffff; }
html.dark .ps { --ps-ring: #fb923c; --ps-binomial: #60a5fa; --ps-bine: #34d399; --ps-accent: #f59e0b; --ps-bg: #121212; }
</style>
