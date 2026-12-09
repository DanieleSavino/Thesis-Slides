<script setup lang="ts">
/**
 * Butterfly → one tree detaches → Bine tree (thesis §2.2.7, §5.1), p = 8.
 * The butterfly allgather (distance halving, partners at 4, 2, 1) drawn unrolled in time:
 * columns = ranks, rows = steps. Block 0 travels along a binomial tree inside it; that tree is
 * pulled out (rows stay = steps, nodes slide sideways, wires shrink), then its ranks are relabeled
 * with the Bine remapping → the Bine tree of the construction slide (partners 3, 1, 1).
 * step = $clicks:
 *  0 the butterfly
 *  1 block 0's tree lights up inside it
 *  2, 3 the tree of block 4, then of block 7, alone (block 0's tree is hidden again)
 *  4 back to block 0's tree, still inside the butterfly
 *  5 the rest fades, the tree detaches and becomes the main picture
 *  6 relabel with the Bine remapping → Bine tree
 *  7 the Bine tree goes back into the Bine butterfly (columns unrolled as on the construction slide,
 *    … 6, 7, 0, 1 … 5; the one link that wraps around the ring is drawn as two stubs off the sides)
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'

const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })

const P = 8, S = 3
const COLORS = ['#2563eb', '#16a34a', '#ea580c', '#dc2626', '#9333ea', '#0891b2', '#ca8a04', '#db2777']
const mod = (x: number) => ((x % P) + P) % P
const dist = (a: number, b: number) => Math.min(mod(a - b), mod(b - a))

// block 0's tree in the butterfly, nodes named by rank: parent, arrival step, layout x (leaf units)
const PARENT = [-1, 0, 0, 2, 0, 4, 4, 6]
const STEP = [0, 3, 2, 3, 1, 3, 2, 3]
const TX = [1.75, 3, 2, 2, 0.5, 1, 0, 0]
// Bine remapping of the same tree (construction slide: unrolled positions 0, 1, −1, −2, 3, 2, 4, 5)
const BINE = [0, 1, 7, 6, 3, 2, 4, 5]
const BINO = [...Array(P).keys()]
const partner = (r: number, k: number) => r ^ (4 >> k)
// Bine butterfly allgather: step k uses Π(r, 2 − k), Π(r, i) = r ± ρᵢ (even +, odd −), ρ = 1, −1, 3
const RHO = [1, -1, 3]
const binePartner = (r: number, k: number) => { const x = RHO[S - 1 - k]; return r % 2 === 0 ? mod(r + x) : mod(r - x) }

// ---------- geometry: one SVG, butterfly and tree share the rows ----------
const W = 640, H = 250, X0 = 100, CW = 64, Y0 = 28, RH = 66, LEAF = 100, NR = 15
const colX = (r: number) => X0 + r * CW
// Bine butterfly columns: ranks unrolled from −2, i.e. 6, 7, 0, 1, …, 5
const colB = (r: number) => X0 + mod(r + 2) * CW
const rowY = (k: number) => Y0 + k * RH
const MID = X0 + 3.5 * CW
const treeX = (i: number) => MID + (TX[i] - 1.5) * LEAF
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

// ---------- animation: T goes 0 → 1 (highlight) → 2 (detach) ----------
// T: 0 butterfly · 1 inside the butterfly (trees shown one at a time, no morph) · 2 detached (relabel at click 6 does not move anything) · 3 back in the Bine butterfly
const goalOf = (s: number) => (s <= 0 ? 0 : s <= 4 ? 1 : s <= 6 ? 2 : 3)
const T = ref(goalOf(props.step))
let raf = 0
watch(() => goalOf(props.step), (goal) => {
  cancelAnimationFrame(raf)
  const from = T.value, t0 = performance.now(), dur = Math.abs(goal - from) * 650
  const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)
  const tick = (now: number) => {
    const u = dur ? Math.min(1, (now - t0) / dur) : 1
    // highlight first, then detach: ease each unit separately
    const v = from + (goal - from) * u
    T.value = v
    if (u < 1) raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
})
onBeforeUnmount(() => cancelAnimationFrame(raf))
const smooth = (t: number) => t * t * (3 - 2 * t)
// which tree is drawn inside the butterfly at clicks 1…4; tree 0 stays on from click 5 (the detach)
const SHOWN = [0, 4, 7, 0]
const shownAt = (s: number) => (s >= 1 && s <= SHOWN.length ? SHOWN[s - 1] : s > SHOWN.length ? 0 : -1)
const treeOn = (b: number) => shownAt(props.step) === b
const m = computed(() => smooth(Math.min(1, Math.max(0, T.value - 1))))
const e = computed(() => smooth(Math.min(1, Math.max(0, T.value - 2))))

// the other 7 trees inside the butterfly: block b's tree is block 0's tree XORed with b (the partners are XOR-shifts)
const others = BINO.slice(1).map((b) => ({
  b,
  color: COLORS[b],
  edges: BINO.slice(1).map((c) => {
    const A = { x: colX(PARENT[c] ^ b), y: rowY(STEP[PARENT[c]]) }
    const B = { x: A.x, y: rowY(STEP[c] - 1) }
    const C = { x: colX(c ^ b), y: rowY(STEP[c]) }
    return `M${A.x},${A.y} L${B.x},${B.y} L${C.x},${C.y}`
  }),
  nodes: BINO.map((c) => ({ c, x: colX(c ^ b), y: rowY(STEP[c]), label: c ^ b })),
}))

const bine = computed(() => props.step >= 6)
const lab = computed(() => (bine.value ? BINE : BINO))

// ---------- the butterfly ----------
const wires = computed(() => {
  const out: { x1: number; y1: number; x2: number; y2: number }[] = []
  for (let k = 0; k < S; k++) for (let r = 0; r < P; r++) {
    out.push({ x1: colX(r), y1: rowY(k), x2: colX(r), y2: rowY(k + 1) })
    out.push({ x1: colX(r), y1: rowY(k), x2: colX(partner(r, k)), y2: rowY(k + 1) })
  }
  return out
})
const bineWires = computed(() => {
  const out: { x1: number; y1: number; x2: number; y2: number; wrap?: boolean }[] = []
  for (let k = 0; k < S; k++) for (let r = 0; r < P; r++) {
    const a = colB(r), b = colB(binePartner(r, k))
    out.push({ x1: a, y1: rowY(k), x2: a, y2: rowY(k + 1) })
    // a link that wraps around the ring: leave through the nearer side, come back from the other
    if (Math.abs(a - b) > 4 * CW) out.push({ x1: a, y1: rowY(k), x2: a + (b > a ? -CW : CW), y2: rowY(k + 1), wrap: true })
    else out.push({ x1: a, y1: rowY(k), x2: b, y2: rowY(k + 1) })
  }
  return out
})
const RANKS_B = [6, 7, 0, 1, 2, 3, 4, 5]

// ---------- the tree, morphing from inside the butterfly to standalone ----------
const node = (i: number) => ({
  x: e.value > 0 ? lerp(treeX(i), colB(BINE[i]), e.value) : lerp(colX(i), treeX(i), m.value),
  y: rowY(STEP[i]),
})
const nodes = computed(() => BINO.map((i) => ({ i, ...node(i) })))
const edges = computed(() => BINO.slice(1).map((c) => {
  const p = PARENT[c], A = node(p), C = node(c)
  // inside the butterfly the block rides down the parent's wire, then crosses: the bend collapses as it detaches
  const bend = e.value > 0 ? 1 - e.value : m.value
  const B = { x: A.x, y: lerp(rowY(STEP[c] - 1), A.y, bend) }
  const dx = C.x - A.x, dy = C.y - A.y, l = Math.hypot(dx, dy) || 1
  return {
    c, d: `M${A.x},${A.y} L${B.x},${B.y} L${C.x},${C.y}`,
    k: dist(lab.value[p], lab.value[c]),
    lx: (A.x + C.x) / 2 + (dy / l) * 11, ly: (A.y + C.y) / 2 - (dx / l) * 11 + 4,
  }
}))
const total = computed(() => edges.value.reduce((t, e) => t + e.k, 0))
const rootPartners = computed(() => [4, 2, 1].map((c) => dist(lab.value[0], lab.value[c])).join(', '))

const title = computed(() => {
  const s = props.step
  if (s <= 0) return 'Butterfly allgather'
  if (s <= 4) return `Butterfly allgather · block ${SHOWN[s - 1]}`
  return ['Binomial tree', 'Bine tree', 'Bine butterfly allgather'][Math.min(s - 5, 2)]
})
const caption = computed(() => {
  const s = props.step
  if (s <= 0) return 'Butterfly allgather on 8 ranks: at each step every rank swaps all it holds with its partner at distance 4, 2, 1'
  if (s === 1) return 'Follow block 0 only: the links that carry it form a tree'
  if (s <= 3) return `Tree rooted at rank ${SHOWN[s - 1]}: the links that carry block ${SHOWN[s - 1]} — same shape, shifted`
  if (s === 4) return 'Back to block 0: 8 such trees run at once in the butterfly'
  if (s === 5) return 'Pull it out: it is the binomial tree of the construction slide'
  if (s === 6) return 'Relabel its ranks with the Bine remapping: the same tree becomes the Bine tree, every edge shorter'
  return 'Put it back: 8 Bine trees at once = the Bine butterfly, partners at distance 3, 1, 1 (ranks unrolled: … 6, 7, 0, 1 …)'
})
</script>

<template>
  <div class="br">
    <div class="head" :class="{ bine, tree: step >= 1 }">{{ title }}</div>
    <svg :viewBox="`0 0 ${W} ${H}`" :width="W" :height="H">
      <text v-for="k in S" :key="'s' + k" :x="X0 - 42" :y="rowY(k) + 4" class="sl">step {{ k }}</text>

      <!-- the butterfly, fading out as the tree detaches -->
      <g :style="{ opacity: 1 - m }">
        <line v-for="(w, j) in wires" :key="'w' + j" v-bind="w" class="wire" />
        <g v-for="r in P" :key="'c' + r">
          <circle v-for="k in S" :key="k" :cx="colX(r - 1)" :cy="rowY(k)" r="3.5" class="dot" />
          <circle :cx="colX(r - 1)" :cy="rowY(0)" :r="NR" :fill="COLORS[r - 1]" />
          <text :x="colX(r - 1)" :y="rowY(0)" dy="0.35em" class="lbl">{{ r - 1 }}</text>
        </g>
      </g>

      <!-- the other 7 trees, each shown alone on its own click, all fading out with the butterfly -->
      <g v-for="t in others" :key="'t' + t.b" class="fade" :style="{ opacity: (treeOn(t.b) ? 1 : 0) * (1 - m) }">
        <path v-for="(d, j) in t.edges" :key="'p' + j" :d="d" class="tedge other" :style="{ stroke: t.color }" />
        <g v-for="n in t.nodes" :key="'n' + n.c" :transform="`translate(${n.x},${n.y})`">
          <circle :r="NR" class="node" :class="{ root: n.label === t.b }" :style="{ fill: COLORS[n.label] }" />
          <text dy="0.35em" class="lbl">{{ n.label }}</text>
        </g>
      </g>

      <!-- the Bine butterfly, fading in as the Bine tree goes back -->
      <g :style="{ opacity: e }">
        <line v-for="(w, j) in bineWires" :key="'b' + j" :x1="w.x1" :y1="w.y1" :x2="w.x2" :y2="w.y2"
              class="wire" :class="{ wrap: w.wrap }" />
        <g v-for="(r, c) in RANKS_B" :key="'cb' + c">
          <circle v-for="k in S" :key="k" :cx="X0 + c * CW" :cy="rowY(k)" r="3.5" class="dot" />
          <circle :cx="X0 + c * CW" :cy="rowY(0)" :r="NR" :fill="COLORS[r]" />
          <text :x="X0 + c * CW" :y="rowY(0)" dy="0.35em" class="lbl">{{ r }}</text>
        </g>
      </g>

      <!-- block 0's tree -->
      <g class="fade" :style="{ opacity: treeOn(0) ? 1 : 0 }">
        <g v-for="ed in edges" :key="'e' + ed.c">
          <path :d="ed.d" class="tedge" :class="{ bine }" />
          <text :x="ed.lx" :y="ed.ly" class="dist" :class="{ far: ed.k > 1 }" :style="{ opacity: m * (1 - e) }">{{ ed.k }}</text>
        </g>
        <g v-for="n in nodes" :key="'n' + n.i" :transform="`translate(${n.x},${n.y})`">
          <circle :r="NR" class="node" :class="{ root: n.i === 0 }" :style="{ fill: COLORS[lab[n.i]] }" />
          <text dy="0.35em" class="lbl">{{ lab[n.i] }}</text>
        </g>
      </g>
    </svg>

    <div class="stat" :style="{ opacity: m }">
      Σ distance <b>{{ total }}</b> · rank 0's partners at distance <b>{{ rootPartners }}</b>
    </div>
    <div class="caption">{{ caption }}</div>
    <div class="price" :style="{ opacity: step >= 7 ? 1 : 0 }">
      Same 3 steps, same bytes · the price: the blocks a rank sends are not contiguous in the user buffer → redistribution
      (send · permute · block-by-block · double send)
    </div>
  </div>
</template>

<style scoped>
.br { display: flex; flex-direction: column; align-items: center; }
.head { font-weight: 700; font-size: 1.1rem; transition: color .5s; }
.head.tree { color: var(--br-bino); }
.head.bine { color: var(--br-bine); }
svg { overflow: visible; }
.sl { font-size: 11px; fill: currentColor; opacity: .5; }
.wire { stroke: currentColor; stroke-opacity: .25; stroke-width: 1.4; }
.dot { fill: currentColor; fill-opacity: .35; }
.wire.wrap { stroke-dasharray: 4 3; }
.tedge { fill: none; stroke: var(--br-bino); stroke-width: 3; stroke-linejoin: round; transition: stroke .5s; }
.tedge.bine { stroke: var(--br-bine); }
.tedge.other { stroke-width: 2.5; stroke-opacity: .85; }
.fade { transition: opacity .5s; }
.node { stroke: var(--br-stroke); stroke-width: 2; transition: fill .6s; }
.node.root { stroke: var(--br-root); stroke-width: 3; }
.lbl { fill: #fff; font-size: 13px; font-weight: 700; text-anchor: middle; font-family: ui-monospace, monospace; }
.dist { font-size: 12px; font-weight: 700; text-anchor: middle; fill: var(--br-muted); }
.dist.far { fill: #ef4444; }
.stat { font-size: .9rem; margin-top: .1rem; }
.caption { font-size: .95rem; text-align: center; min-height: 1.4rem; margin-top: .5rem; max-width: 46rem; }
.price { font-size: .8rem; text-align: center; opacity: 0; transition: opacity .4s; margin-top: .3rem; }
</style>

<style>
.br { --br-bino: #2563eb; --br-bine: #059669; --br-stroke: #ffffff; --br-root: #0f172a; --br-muted: #64748b; }
html.dark .br { --br-bino: #60a5fa; --br-bine: #34d399; --br-stroke: #0f172a; --br-root: #f8fafc; --br-muted: #94a3b8; }
</style>
