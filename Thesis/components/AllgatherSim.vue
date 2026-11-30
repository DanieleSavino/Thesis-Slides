<script setup lang="ts">
/**
 * Allgather on 8 ranks split in two groups (0–3 | 4–7) joined by one
 * oversubscribed global link. Each rank starts with its own block (its colour);
 * at the end every rank holds all 8 blocks.
 *
 *   ring      r → r+1, one block per step, p−1 steps
 *   binomial  recursive doubling: r ↔ r xor 2^k, log₂p steps
 *   bruck     PAT without buffer limit = Bruck, farthest dimension first: r → r − 2^(s−1−k), one direction
 *   halving   distance-halving butterfly: r ↔ r xor 2^(s−1−k), far partners get the small messages
 *   bine      even r ↔ r + δ_k, odd r ↔ r − δ_k, δ = 1, −1, 3, … (mod p)
 *
 * step (= $clicks): number of steps shown. Counts blocks crossing the global link.
 */
import { computed } from 'vue'

type Algo = 'ring' | 'binomial' | 'halving' | 'bine' | 'bruck'
const props = withDefaults(defineProps<{ algos?: Algo[]; step?: number; sequential?: boolean }>(), {
  algos: () => ['ring', 'binomial'],
  step: 0,
  sequential: false,
})

const P = 8
const HALF = P / 2
const COLORS = ['#2563eb', '#16a34a', '#ea580c', '#dc2626', '#9333ea', '#0891b2', '#ca8a04', '#db2777']
const mod = (x: number) => ((x % P) + P) % P
const group = (r: number) => (r < HALF ? 0 : 1)
const crosses = (a: number, b: number) => group(a) !== group(b)

interface Msg { a: number; b: number; both: boolean; nAB: number; nBA: number }
interface Step { msgs: Msg[]; have: boolean[][] }

const META: Record<Algo, { name: string; sub: string }> = {
  ring: { name: 'Ring', sub: 'neighbour → neighbour' },
  binomial: { name: 'Binomial', sub: 'recursive doubling' },
  halving: { name: 'Butterfly', sub: 'distance halving: 4, 2, 1' },
  bruck: { name: 'PAT', sub: 'Bruck, far → near: −4, −2, −1' },
  bine: { name: 'Bine', sub: 'partners at ±1, ∓1, ±3' },
}

function simulate(algo: Algo): Step[] {
  let have = Array.from({ length: P }, (_, r) => Array.from({ length: P }, (_, b) => b === r))
  const out: Step[] = []
  const nSteps = algo === 'ring' ? P - 1 : Math.log2(P)
  for (let s = 0; s < nSteps; s++) {
    const next = have.map((h) => [...h])
    const msgs: Msg[] = []
    if (algo === 'bruck') {
      const d = 1 << (nSteps - 1 - s)
      for (let r = 0; r < P; r++) {
        const to = mod(r - d)
        for (let b = 0; b < P; b++) if (have[r][b]) next[to][b] = true
        msgs.push({ a: r, b: to, both: false, nAB: have[r].filter(Boolean).length, nBA: 0 })
      }
    } else if (algo === 'ring') {
      for (let r = 0; r < P; r++) {
        const to = mod(r + 1)
        next[to][mod(r - s)] = true
        msgs.push({ a: r, b: to, both: false, nAB: 1, nBA: 0 })
      }
    } else {
      const delta = (1 - (-2) ** (s + 1)) / 3
      for (let r = 0; r < P; r++) {
        const q = algo === 'binomial' ? r ^ (1 << s) : algo === 'halving' ? r ^ (1 << (nSteps - 1 - s))
          : mod(r % 2 === 0 ? r + delta : r - delta)
        if (q < r) continue
        const ca = have[r].filter(Boolean).length
        const cb = have[q].filter(Boolean).length
        for (let b = 0; b < P; b++) if (have[r][b] || have[q][b]) { next[r][b] = true; next[q][b] = true }
        msgs.push({ a: r, b: q, both: true, nAB: ca, nBA: cb })
      }
    }
    have = next
    out.push({ msgs, have })
  }
  return out
}

const sims = Object.fromEntries((['ring', 'binomial', 'halving', 'bine', 'bruck'] as Algo[]).map((a) => [a, simulate(a)])) as Record<Algo, Step[]>

function totals(algo: Algo, upto: number) {
  let total = 0
  let peak = 0
  sims[algo].slice(0, upto).forEach(({ msgs }) => {
    let ab = 0, ba = 0 // per direction: group A→B and B→A
    msgs.filter((m) => crosses(m.a, m.b)).forEach((m) => {
      if (group(m.a) === 0) { ab += m.nAB; ba += m.nBA } else { ba += m.nAB; ab += m.nBA }
    })
    total += ab + ba
    peak = Math.max(peak, ab, ba)
  })
  return { xTotal: total, peak }
}
const MAX_TOTAL = Math.max(...props.algos.map((a) => totals(a, sims[a].length).xTotal))

// ---------- geometry ----------
const CW = 50
const GAP = 46
const X0 = 26
const Y = 92 // node centre
const W = 2 * X0 + (P - 1) * CW + GAP
const H = 140
const px = (r: number) => X0 + r * CW + (r >= HALF ? GAP : 0)
const linkX = (px(HALF - 1) + px(HALF)) / 2

function arc(m: Msg) {
  const xa = px(m.a), xb = px(m.b)
  const h = Math.min(74, 14 + Math.abs(xb - xa) * 0.2)
  const y0 = Y - 16
  return `M ${xa} ${y0} Q ${(xa + xb) / 2} ${y0 - 2 * h} ${xb} ${y0}`
}

const uid = Math.random().toString(36).slice(2, 8)

// sequential: the rows run one after the other (row 2 starts when row 1 is done); a row not started is dimmed
const rows = computed(() => { let offset = 0; return props.algos.map((algo) => {
  const steps = sims[algo]
  const local = props.sequential ? props.step - offset : props.step
  const waiting = props.sequential && offset > 0 && local <= 0
  offset += steps.length
  const n = Math.max(0, Math.min(local, steps.length))
  const have = n === 0 ? Array.from({ length: P }, (_, r) => Array.from({ length: P }, (_, b) => b === r)) : steps[n - 1].have
  const prev = n <= 1 ? Array.from({ length: P }, (_, r) => Array.from({ length: P }, (_, b) => b === r)) : steps[n - 2].have
  const msgs = n > 0 && local <= steps.length ? steps[n - 1].msgs : []
  return { algo, ...META[algo], n, total: steps.length, have, prev, msgs, waiting, done: n === steps.length, ...totals(algo, n) }
}) })
</script>

<template>
  <div class="ag">
    <div v-for="row in rows" :key="row.algo" class="row" :class="{ dim: row.waiting }">
      <div class="who">
        <div class="name" :class="'a-' + row.algo">{{ row.name }}</div>
        <div class="sub">{{ row.sub }}</div>
        <div class="steps">
          step <b>{{ row.n }}</b>/{{ row.total }}
          <span class="ok" :style="{ opacity: row.done ? 1 : 0 }">✓</span>
        </div>
      </div>

      <svg :viewBox="`0 0 ${W} ${H}`" :width="W" :height="H">
        <defs>
          <marker v-for="c in ['x', 'l']" :id="`${uid}-${c}`" :key="c" viewBox="0 0 10 10" refX="7" refY="5"
                  markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" :class="c === 'x' ? 'fx' : 'fl'" />
          </marker>
        </defs>
        <!-- groups + global link -->
        <rect :x="px(0) - 22" :y="Y - 22" :width="px(HALF - 1) - px(0) + 44" height="56" rx="8" class="grp" />
        <rect :x="px(HALF) - 22" :y="Y - 22" :width="px(P - 1) - px(HALF) + 44" height="56" rx="8" class="grp" />
        <line :x1="px(HALF - 1) + 22" :x2="px(HALF) - 22" :y1="Y + 6" :y2="Y + 6" class="glink" />
        <text :x="linkX" :y="Y + 26" class="glabel">global</text>
        <!-- messages of the current step -->
        <path v-for="(m, i) in row.msgs" :key="`${row.algo}-${row.n}-${i}`" :d="arc(m)" pathLength="1"
              class="arc" :class="crosses(m.a, m.b) ? 'x' : 'l'"
              :marker-end="`url(#${uid}-${crosses(m.a, m.b) ? 'x' : 'l'})`"
              :marker-start="m.both ? `url(#${uid}-${crosses(m.a, m.b) ? 'x' : 'l'})` : undefined" />
        <!-- ranks + the blocks they hold -->
        <g v-for="r in P" :key="r" :transform="`translate(${px(r - 1)},${Y})`">
          <circle r="11" :fill="COLORS[r - 1]" />
          <text dy="0.35em" class="lbl">{{ r - 1 }}</text>
          <rect v-for="b in P" :key="b" :x="-19.5 + (b - 1) * 5" y="16" width="4" height="9" rx="1"
                class="blk" :class="{ on: row.have[r - 1][b - 1], new: row.have[r - 1][b - 1] && !row.prev[r - 1][b - 1] && row.n > 0 }"
                :style="row.have[r - 1][b - 1] ? { fill: COLORS[b - 1] } : {}" />
        </g>
      </svg>

      <div class="stats">
        <div class="k">blocks over the global link</div>
        <div class="bar"><div class="fill" :class="'a-' + row.algo" :style="{ width: `${(100 * row.xTotal) / MAX_TOTAL}%` }" /></div>
        <div class="v"><b>{{ row.xTotal }}</b> total · busiest step <b>{{ row.peak }}</b> per direction</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ag { display: flex; flex-direction: column; gap: .4rem; }
.row { display: grid; grid-template-columns: 120px auto 210px; align-items: center; gap: 1rem; transition: opacity .4s; }
.row.dim { opacity: .15; }
.name { font-weight: 700; font-size: 1.1rem; }
.name.a-ring { color: var(--ag-ring); }
.name.a-binomial, .name.a-halving { color: var(--ag-binomial); }
.name.a-bruck { color: var(--ag-pat); }
.name.a-bine { color: var(--ag-bine); }
.sub { font-size: .72rem; opacity: .65; }
.steps { font-size: .85rem; margin-top: .2rem; }
.ok { color: var(--ag-bine); font-weight: 700; transition: opacity .3s; }
svg { overflow: visible; }
.grp { fill: var(--ag-grp); stroke: currentColor; stroke-opacity: .15; }
.glink { stroke: var(--ag-x); stroke-width: 3; stroke-dasharray: 4 3; }
.glabel { fill: var(--ag-x); font-size: 10px; text-anchor: middle; font-weight: 700; }
.lbl { fill: #fff; font-size: 11px; font-weight: 700; text-anchor: middle; font-family: ui-monospace, monospace; }
.blk { fill: none; stroke: currentColor; stroke-opacity: .25; stroke-width: .8; transition: fill .3s; }
.blk.on { stroke: none; }
.blk.new { animation: pop .5s ease-out; transform-box: fill-box; transform-origin: center; }
@keyframes pop { from { transform: scale(2.2); opacity: 0; } to { transform: scale(1); opacity: 1; } }
.arc { fill: none; stroke-width: 2.2; stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw .6s ease-out forwards; }
.arc.x { stroke: var(--ag-x); stroke-width: 2.8; }
.arc.l { stroke: currentColor; stroke-opacity: .45; }
.fx { fill: var(--ag-x); }
.fl { fill: currentColor; fill-opacity: .45; }
@keyframes draw { to { stroke-dashoffset: 0; } }
.stats { font-size: .78rem; }
.k { opacity: .7; }
.bar { height: 10px; border-radius: 5px; background: var(--ag-grp); margin: .25rem 0; overflow: hidden; }
.fill { height: 100%; border-radius: 5px; transition: width .5s; }
.fill.a-ring { background: var(--ag-ring); }
.fill.a-binomial, .fill.a-halving { background: var(--ag-binomial); }
.fill.a-bruck { background: var(--ag-pat); }
.fill.a-bine { background: var(--ag-bine); }
</style>

<style>
.ag { --ag-ring: #c2410c; --ag-binomial: #2563eb; --ag-bine: #059669; --ag-x: #dc2626; --ag-grp: #f1f5f9; --ag-pat: #475569; }
html.dark .ag { --ag-ring: #fb923c; --ag-binomial: #60a5fa; --ag-bine: #34d399; --ag-x: #f87171; --ag-grp: #1e293b; --ag-pat: #cbd5e1; }
</style>
