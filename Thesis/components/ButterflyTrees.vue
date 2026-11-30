<script setup lang="ts">
/**
 * A butterfly is p trees superposed (thesis §2.2.7): in the allgather the block of rank r travels
 * along the tree rooted at r, so swapping the binomial tree for the Bine tree gives the Bine butterfly.
 * Shown in the implemented order (thesis §5.1, Fig. 5.1): the distance-doubling schedule
 * Π(r, i) = r ± ρᵢ, ρ = 1, −1, 3, whose step i is a reduce-scatter step; the allgather is its reverse.
 * The per-block trees are then exactly the trees of the construction slide (Σ 12 hops vs 9, max 4 vs 3).
 * Left: the butterfly unrolled in time (columns = ranks, rows = steps, one wire per rank).
 * Right: the tree of one block, level by level, with the ring hop on every edge.
 * step = $clicks:
 *  0 the butterfly: at every step a rank exchanges half of what it holds with one partner
 *  1 follow one block: its contributions converge along a binomial tree rooted on its owner (Σ 12)
 *  2 the same tree, re-rooted on the rank that owns the block
 *  3 all p trees at once: at step i every wire carries 2^(s−1−i) blocks, one per tree crossing it
 *  4 the Bine tree has the same shape and shorter hops (1, 1, 3 → Σ 9): swap it in
 *  5 the p Bine trees superposed = the Bine butterfly, the schedule NCCL stores
 */
import { computed } from 'vue'

const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })

const P = 8, S = 3
const COLORS = ['#2563eb', '#16a34a', '#ea580c', '#dc2626', '#9333ea', '#0891b2', '#ca8a04', '#db2777']
const mod = (x: number) => ((x % P) + P) % P
const hop = (a: number, b: number) => { const d = mod(a - b); return Math.min(d, P - d) }

// The stored schedule (thesis Eq. 5.3–5.4), step i of the reduce-scatter:
//   standard butterfly  Π(r, i) = r ⊕ 2^i          → partner distance 1, 2, 4
//   Bine butterfly      Π(r, i) = r ± ρᵢ, ρ = 1, −1, 3 → partner distance 1, 1, 3
const RHO = [1, -1, 3]
const partnerOf = (bine: boolean, r: number, i: number) =>
  bine ? (r % 2 === 0 ? mod(r + RHO[i]) : mod(r - RHO[i])) : r ^ (1 << i)

interface Edge { k: number; from: number; to: number }
interface Sim { pairs: [number, number][][]; trees: Edge[][]; holds: boolean[][][] }

/**
 * Runs the allgather — the table read backwards, step k uses Π(·, s−1−k) — and records, for every
 * block, the edges that carried it: its tree. Time-reversing it gives the reduce-scatter shown here.
 */
function simulate(bine: boolean): Sim {
  let have = Array.from({ length: P }, (_, r) => Array.from({ length: P }, (_, b) => b === r))
  const pairs: [number, number][][] = [], trees: Edge[][] = Array.from({ length: P }, () => []), holds: boolean[][][] = []
  for (let k = 0; k < S; k++) {
    holds.push(have)
    const ps = [] as [number, number][]
    for (let r = 0; r < P; r++) { const q = partnerOf(bine, r, S - 1 - k); if (r < q) ps.push([r, q]) }
    const next = have.map((h) => [...h])
    ps.forEach(([a, q]) => {
      for (let b = 0; b < P; b++) {
        if (have[a][b] && !have[q][b]) { trees[b].push({ k, from: a, to: q }); next[q][b] = true }
        if (have[q][b] && !have[a][b]) { trees[b].push({ k, from: q, to: a }); next[a][b] = true }
      }
    })
    pairs.push(ps); have = next
  }
  holds.push(have)
  return { pairs, trees, holds }
}
/** Reduce-scatter = the allgather backwards: steps in reverse, every edge the other way round. */
const reverse = (s: Sim): Sim => ({
  pairs: [...s.pairs].reverse(),
  trees: s.trees.map((t) => t.map((e) => ({ k: S - 1 - e.k, from: e.to, to: e.from }))),
  holds: [...s.holds].reverse(),
})
const SIM = { bino: reverse(simulate(false)), bine: reverse(simulate(true)) }
// sanity: p valid trees, every rank sends its contribution exactly once
Object.values(SIM).forEach((s) => s.trees.forEach((t) => {
  if (t.length !== P - 1 || new Set(t.map((e) => e.from)).size !== P - 1) console.warn('ButterflyTrees: not a tree')
}))

const bine = computed(() => props.step >= 4)
const sim = computed(() => (bine.value ? SIM.bine : SIM.bino))
// one block (clicks 1, 4), a second root to show it is the same tree (click 2), all p trees (clicks 3, 5)
const all = computed(() => props.step === 3 || props.step >= 5)
const active = computed(() => (props.step === 0 ? [] : all.value ? [...Array(P).keys()] : props.step === 2 ? [3] : [0]))
const ringBlock = computed(() => active.value[0] ?? 0)

// ---------- butterfly unrolled in time ----------
const CW = 50, X0 = 112, RY = [22, 86, 150, 214]
const px = (r: number) => X0 + r * CW
interface Seg { x1: number; y1: number; x2: number; y2: number }
const seg = (a: number, k: number, b: number): Seg => ({ x1: px(a), y1: RY[k], x2: px(b), y2: RY[k + 1] })
/** shifts a segment sideways so the trees sharing a wire read as a bundle of strands */
function off(s: Seg, o: number): Seg {
  const dx = s.x2 - s.x1, dy = s.y2 - s.y1, l = Math.hypot(dx, dy) || 1
  const nx = (-dy / l) * o, ny = (dx / l) * o
  return { x1: s.x1 + nx, y1: s.y1 + ny, x2: s.x2 + nx, y2: s.y2 + ny }
}
const SPREAD = 1.4 // px between strands of neighbouring trees

const exchanges = computed(() => sim.value.pairs.flatMap((ps, k) =>
  ps.flatMap(([a, b]) => [seg(a, k, b), seg(b, k, a)])))

// the highlighted trees: the diagonals that moved a block, plus the wires that kept it
const strands = computed(() => active.value.flatMap((b) => {
  const o = (b - (P - 1) / 2) * SPREAD * (all.value ? 1 : 0)
  const moves = sim.value.trees[b].map((e) => ({ b, k: e.k, ...off(seg(e.from, e.k, e.to), o) }))
  const keeps = sim.value.holds.slice(1).flatMap((h, k) =>
    h.map((_, r) => r).filter((r) => h[r][b]).map((r) => ({ b, k, ...off(seg(r, k, r), o) })))
  return [...moves, ...keeps]
}))

const steps = computed(() => sim.value.pairs.map((ps, k) => ({
  k, y: (RY[k] + RY[k + 1]) / 2, d: hop(ps[0][0], ps[0][1]), n: 2 ** (S - 1 - k),
})))

// ---------- the tree of one block, drawn level by level ----------
// Both variants give the same binomial shape; only the ranks on the nodes and the hop lengths change.
const NR = 12, TX = 39, TY = 20, TCW = 56, TRH = 50
const treeView = computed(() => {
  const t = sim.value.trees[ringBlock.value]
  const kids: Record<number, number[]> = {}
  t.forEach((e) => (kids[e.to] = [...(kids[e.to] ?? []), e.from]))
  const size = (n: number): number => 1 + (kids[n] ?? []).reduce((a, c) => a + size(c), 0)
  const at: Record<number, { x: number; y: number }> = {}
  let leaf = 0
  const walk = (n: number, d: number): number => {
    const ch = [...(kids[n] ?? [])].sort((a, b) => size(b) - size(a))
    const xs = ch.map((c) => walk(c, d + 1))
    const x = xs.length ? (xs[0] + xs[xs.length - 1]) / 2 : leaf++
    at[n] = { x: TX + x * TCW, y: TY + d * TRH }
    return x
  }
  walk(ringBlock.value, 0)
  const nodes = Object.keys(at).map((r) => ({ r: +r, ...at[+r] }))
  const edges = t.map((e) => {
    const a = at[e.from], b = at[e.to], h = hop(e.from, e.to)
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy)
    return {
      h, x1: a.x + (dx / l) * NR, y1: a.y + (dy / l) * NR,
      x2: b.x - (dx / l) * NR, y2: b.y - (dy / l) * NR,
      lx: (a.x + b.x) / 2 - (dy / l) * 9, ly: (a.y + b.y) / 2 + (dx / l) * 9 + 3,
    }
  })
  return { nodes, edges }
})

const stat = (s: Sim) => {
  const t = s.trees[0]
  return { per: s.pairs.map((ps) => hop(ps[0][0], ps[0][1])), sum: t.reduce((a, e) => a + hop(e.from, e.to), 0), max: Math.max(...t.map((e) => hop(e.from, e.to))) }
}
const STATS = { bino: stat(SIM.bino), bine: stat(SIM.bine) }
// the blocks rank 0 hands over at each step: what it still holds, minus what it keeps
const sent = (s: Sim) => s.holds.slice(0, S).map((h, k) =>
  h[0].map((v, b) => (v && !s.holds[k + 1][0][b] ? b : -1)).filter((b) => b >= 0))
const SENT = { bino: sent(SIM.bino), bine: sent(SIM.bine) }
const setTxt = (xs: number[]) => `{${xs.join(',')}}`

const caption = computed(() => [
  'Reduce-scatter: at step i a rank hands half of what it holds to its partner — r ⊕ 1, then ⊕ 2, then ⊕ 4',
  'Follow one block: the wires that carry its contributions form a binomial tree rooted on the rank that owns it',
  'Every block has its own, rooted on its owner (here block 3) — p trees, one per rank, the same tree re-rooted',
  'The butterfly IS those p trees superposed: at step i a wire carries 2ˢ⁻¹⁻ⁱ blocks, one per tree crossing it',
  'Swap the tree: the Bine tree of the construction slide, same shape, hops 1, 1, 3 instead of 1, 2, 4 — Σ 9 vs 12',
  'Superpose the p Bine trees and out comes the Bine butterfly: Π(r, i) = r ± ρᵢ, the schedule the kernels store',
][Math.min(props.step, 5)])
</script>

<template>
  <div class="bt">
    <div class="panes">
      <!-- the butterfly unrolled in time -->
      <div class="pane">
        <div class="hd" :class="bine ? 'c-bine' : 'c-bino'">
          {{ bine ? 'Bine butterfly' : 'Butterfly' }}
          <span class="sub">{{ bine ? 'distance doubling · Π(r, i) = r ± ρᵢ, ρ = 1, −1, 3' : 'distance doubling · Π(r, i) = r ⊕ 2ⁱ' }}</span>
        </div>
        <svg viewBox="0 0 480 240" width="480" height="240">
          <!-- per-step label -->
          <g v-for="s in steps" :key="'s' + s.k">
            <text x="98" :y="s.y - 3" class="sl end">step {{ s.k }} · hop {{ s.d }}</text>
            <text x="98" :y="s.y + 11" class="sl end dim">{{ s.n }} block{{ s.n > 1 ? 's' : '' }} each way</text>
          </g>
          <!-- the wires and the exchanges of each step -->
          <line v-for="r in P" :key="'w' + r" :x1="px(r - 1)" :y1="RY[0]" :x2="px(r - 1)" :y2="RY[S]" class="wire" />
          <g :key="bine ? 'bine' : 'bino'" class="fade">
            <line v-for="(e, i) in exchanges" :key="'e' + i" v-bind="e" class="wire xch" />
            <!-- the highlighted trees, one strand per block -->
            <line v-for="(t, i) in strands" :key="'t' + i" v-bind="t" class="strand" :class="{ thin: all }"
                  :style="{ stroke: COLORS[t.b] }" />
          </g>
          <!-- ranks on top, time dots below -->
          <g v-for="r in P" :key="'n' + r">
            <circle v-for="k in [1, 2, 3]" :key="k" :cx="px(r - 1)" :cy="RY[k]" r="3.4" class="dot" />
            <circle :cx="px(r - 1)" :cy="RY[0]" r="11" :fill="COLORS[r - 1]" />
            <text :x="px(r - 1)" :y="RY[0] + 4" class="rl">{{ r - 1 }}</text>
          </g>
        </svg>
        <div class="legend">grey = the other exchanges · the ranks wrap: 7 and 0 are neighbours</div>
      </div>

      <!-- the tree of one block -->
      <div class="pane" :style="{ opacity: step >= 1 ? 1 : 0 }">
        <div class="hd">
          <span :style="{ color: COLORS[ringBlock] }">block {{ ringBlock }}</span>
          <span class="sub">the tree its contributions travel up</span>
        </div>
        <svg viewBox="0 0 246 186" width="246" height="186">
          <g :key="bine ? 'bine' : 'bino'" class="fade">
            <g v-for="(e, i) in treeView.edges" :key="'e' + i">
              <line :x1="e.x1" :y1="e.y1" :x2="e.x2" :y2="e.y2" class="tedge"
                    :class="{ far: e.h >= 4 }" :style="{ stroke: COLORS[ringBlock] }" />
              <text :x="e.lx" :y="e.ly" class="hop" :class="{ far: e.h >= 4 }">{{ e.h }}</text>
            </g>
            <g v-for="n in treeView.nodes" :key="'n' + n.r">
              <circle :cx="n.x" :cy="n.y" :r="NR" :style="{ fill: COLORS[n.r] }" />
              <text :x="n.x" :y="n.y + 4" class="rl">{{ n.r }}</text>
            </g>
          </g>
        </svg>
        <div class="legend">edge labels = hops on the ring of 8</div>
        <div class="rows">
          <div class="st" :class="{ off: bine }">
            <b class="c-bino">binomial</b> hops {{ STATS.bino.per.join(' · ') }} → <b>Σ {{ STATS.bino.sum }}</b>, max {{ STATS.bino.max }}
          </div>
          <div class="st" :class="{ off: !bine }" :style="{ opacity: bine ? 1 : 0 }">
            <b class="c-bine">Bine</b> hops {{ STATS.bine.per.join(' · ') }} → <b>Σ {{ STATS.bine.sum }}</b>, max {{ STATS.bine.max }}
          </div>
          <div class="st held" :style="{ opacity: step >= 1 ? 1 : 0 }">
            rank 0 sends {{ (bine ? SENT.bine : SENT.bino).map(setTxt).join(' → ') }}
          </div>
        </div>
      </div>
    </div>

    <div class="caption">{{ caption }}</div>
    <div class="price" :style="{ opacity: step >= 5 ? 1 : 0 }">
      Same log₂p steps, same <span class="mono">nβ</span> term · the price: the blocks of a step are contiguous in the position
      space <span class="mono">ν</span>, not in the user buffer → <b>redistribution</b>, four strategies
    </div>
  </div>
</template>

<style scoped>
.bt { display: flex; flex-direction: column; align-items: center; }
.panes { display: flex; align-items: flex-start; gap: 1.4rem; }
.pane { display: flex; flex-direction: column; align-items: center; transition: opacity .4s; }
svg { overflow: visible; }
.hd { font-weight: 700; font-size: .92rem; }
.hd .sub { font-weight: 400; font-size: .72rem; opacity: .65; margin-left: .35rem; }
.c-bino { color: var(--bt-bino); } .c-bine { color: var(--bt-bine); }
.sl { font-size: 11px; fill: currentColor; font-weight: 700; }
.sl.end { text-anchor: end; }
.sl.dim { font-weight: 400; opacity: .6; }
.wire { stroke: currentColor; stroke-opacity: .16; stroke-width: 1.2; }
.wire.xch { stroke-opacity: .17; }
.strand { stroke-width: 3.4; stroke-linecap: round; }
.strand.thin { stroke-width: 1.3; stroke-opacity: .8; }
.fade { animation: fade .45s ease-out; }
@keyframes fade { from { opacity: 0 } to { opacity: 1 } }
.dot { fill: currentColor; fill-opacity: .3; }
.rl { fill: #fff; font-size: 11px; font-weight: 700; text-anchor: middle; font-family: ui-monospace, monospace; }
.tedge { stroke-width: 2; stroke-linecap: round; }
.tedge.far { stroke-width: 3.4; }
.hop { font-size: 10px; fill: currentColor; opacity: .6; text-anchor: middle; font-weight: 700; }
.hop.far { fill: var(--bt-far); opacity: 1; }
.rows { display: flex; flex-direction: column; gap: .12rem; margin-top: .1rem; font-size: .76rem; width: 320px; }
.st { transition: opacity .4s; }
.st.off { opacity: .3; }
.st.held { font-family: ui-monospace, monospace; font-size: .72rem; opacity: .85; margin-top: .2rem; }
.legend { font-size: .68rem; opacity: .55; margin-top: .1rem; }
.caption { font-size: .95rem; text-align: center; min-height: 1.4rem; margin-top: .35rem; }
.price { font-size: .8rem; text-align: center; opacity: 0; transition: opacity .4s; margin-top: .15rem; }
.price .mono { font-family: ui-monospace, monospace; }
</style>

<style>
.bt { --bt-bino: #2563eb; --bt-bine: #059669; --bt-bg: #ffffff; --bt-far: #dc2626; }
html.dark .bt { --bt-bino: #60a5fa; --bt-bine: #34d399; --bt-bg: #121212; --bt-far: #f87171; }
</style>
