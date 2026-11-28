<script setup lang="ts">
/**
 * Broadcast from rank 0 on p = 8 ranks placed on a ring, step by step:
 *   Ring      p−1 steps, always to the neighbour
 *   Binomial  log p steps, partners at distance 4, 2, 1 (crossing the ring)
 *   Bine      log p steps, partners at (modulo) distance 3, 1, 1
 * step (= $clicks): number of communication steps shown.
 */
import { computed } from 'vue'

const props = withDefaults(defineProps<{ step?: number; algos?: string[] }>(), {
  step: 0,
  algos: () => ['ring', 'binomial', 'bine'],
})

const P = 8
const COLORS = ['#2563eb', '#16a34a', '#ea580c', '#dc2626', '#9333ea', '#0891b2', '#ca8a04', '#db2777']
const mod = (x: number) => ((x % P) + P) % P
const ringDist = (a: number, b: number) => Math.min(mod(a - b), mod(b - a))

type Send = [number, number]
const schedules: { name: string; key: string; sub: string; steps: Send[][] }[] = [
  {
    name: 'Ring', key: 'ring', sub: 'neighbours only · p−1 steps',
    steps: Array.from({ length: P - 1 }, (_, s) => [[s, s + 1]] as Send[]),
  },
  {
    name: 'Binomial tree', key: 'binomial', sub: 'log₂p steps · far partners',
    steps: [[[0, 4]], [[0, 2], [4, 6]], [[0, 1], [2, 3], [4, 5], [6, 7]]],
  },
  {
    name: 'Bine tree', key: 'bine', sub: 'log₂p steps · close partners',
    steps: [[[0, 3]], [[0, 7], [3, 4]], [[0, 1], [7, 6], [3, 2], [4, 5]]],
  },
]

const R = 70
const C = 95
const pos = (r: number) => {
  const a = -Math.PI / 2 + (2 * Math.PI * r) / P
  return { x: C + R * Math.cos(a), y: C + R * Math.sin(a) }
}

const rows = computed(() => schedules.filter((s) => props.algos.includes(s.key)).map((s) => {
  const n = Math.min(props.step, s.steps.length)
  const has = new Set([0])
  const past: Send[] = []
  s.steps.slice(0, n).forEach((st) => st.forEach(([a, b]) => { has.add(b); past.push([a, b]) }))
  const current = n > 0 && props.step <= s.steps.length ? s.steps[n - 1] : []
  const hops = past.reduce((t, [a, b]) => t + ringDist(a, b), 0)
  return { ...s, n, has, past, current, hops, done: n === s.steps.length }
}))

function chord(a: number, b: number) {
  const A = pos(a), B = pos(b)
  // shorten so the arrow stops at the node border
  const dx = B.x - A.x, dy = B.y - A.y, l = Math.hypot(dx, dy)
  const k = 15 / l
  return { x1: A.x + dx * k, y1: A.y + dy * k, x2: B.x - dx * k, y2: B.y - dy * k }
}
const isCur = (cur: Send[], a: number, b: number) => cur.some(([x, y]) => x === a && y === b)
</script>

<template>
  <div class="ps">
    <div v-for="row in rows" :key="row.key" class="cell">
      <div class="name" :class="row.key">{{ row.name }}</div>
      <div class="sub">{{ row.sub }}</div>
      <svg viewBox="0 0 190 190" width="190" height="190">
        <defs>
          <marker :id="`ah-${row.key}`" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
            <path d="M0,0 L10,5 L0,10 z" class="ahead" />
          </marker>
        </defs>
        <circle :cx="C" :cy="C" :r="R" class="ring" />
        <line v-for="([a, b], k) in row.past" :key="k" v-bind="chord(a, b)"
              class="send" :class="{ cur: isCur(row.current, a, b) }" :marker-end="`url(#ah-${row.key})`" />
        <g v-for="r in P" :key="r" :transform="`translate(${pos(r - 1).x},${pos(r - 1).y})`">
          <circle r="13" class="node" :style="row.has.has(r - 1) ? { fill: COLORS[r - 1], stroke: COLORS[r - 1] } : { stroke: COLORS[r - 1] }" />
          <text dy="0.35em" class="lbl" :class="{ on: row.has.has(r - 1) }">{{ r - 1 }}</text>
        </g>
      </svg>
      <div class="stat">
        step <b>{{ row.n }}</b> / {{ row.steps.length }}
        <span class="done" :style="{ opacity: row.done ? 1 : 0 }">✓ done</span>
      </div>
      <div class="stat muted">Σ ring distance <b>{{ row.hops }}</b></div>
    </div>
  </div>
</template>

<style scoped>
.ps { display: flex; justify-content: center; gap: 5rem; }
.cell { display: flex; flex-direction: column; align-items: center; }
.name { font-weight: 700; font-size: 1.05rem; }
.name.ring { color: var(--ps-ring); }
.name.binomial { color: var(--ps-binomial); }
.name.bine { color: var(--ps-bine); }
.sub { font-size: 0.75rem; opacity: 0.7; }
.ring { fill: none; stroke: currentColor; stroke-opacity: 0.15; stroke-width: 2; }
.node { fill: var(--ps-bg); stroke-width: 2.5; transition: fill .35s; }
.lbl { font-size: 12px; font-weight: 700; text-anchor: middle; fill: currentColor; font-family: ui-monospace, monospace; }
.lbl.on { fill: #fff; }
.send { stroke: currentColor; stroke-opacity: 0.35; stroke-width: 2; }
.send.cur { stroke: var(--ps-accent); stroke-opacity: 1; stroke-width: 3; }
.ahead { fill: var(--ps-accent); }
.stat { font-size: 0.85rem; }
.muted { opacity: 0.7; }
.done { color: var(--ps-bine); font-weight: 700; margin-left: .4rem; transition: opacity .3s; }
</style>

<style>
.ps { --ps-ring: #475569; --ps-binomial: #2563eb; --ps-bine: #059669; --ps-accent: #d97706; --ps-bg: #ffffff; }
html.dark .ps { --ps-ring: #cbd5e1; --ps-binomial: #60a5fa; --ps-bine: #34d399; --ps-accent: #f59e0b; --ps-bg: #121212; }
</style>
