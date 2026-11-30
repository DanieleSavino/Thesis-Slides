<script setup lang="ts">
/**
 * Animated construction of a binomial tree vs. a Bine tree (De Sensi et al., SC'25).
 *
 *   T_j = T_{j-1}  +  copy of T_{j-1}, whose root is attached under the root.
 *   - Binomial: the copy is simply translated by +2^{j-1}.
 *   - Bine:     the copy is mirrored, then placed alternately right/left of the
 *               current tree; positions left of 0 wrap around the ring (−1 ≡ p−1).
 *
 * step (= $clicks): 0 → single node; one click per level, binomial first (clicks 1..L), then Bine
 *   (clicks L+1..2L); a click plays the level's sub-steps in sequence (duplicate, mirror for Bine, attach).
 *   Click 2L+1 shows the distances.
 * A copy keeps the rank/colour of the node it was copied from until it lands,
 * then takes the rank of the column it lands in.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'

const props = withDefaults(defineProps<{ step?: number; levels?: number }>(), {
  step: 0,
  levels: 3,
})

const L = props.levels
const N = 1 << L
const ids = Array.from({ length: N }, (_, i) => i)
const level = (i: number) => (i === 0 ? 0 : 32 - Math.clz32(i)) // 1-based highest bit
const parent = (i: number) => i & (i - 1)
const depth = (i: number) => i.toString(2).split('1').length - 1
const src = (i: number) => i - (1 << (level(i) - 1))
const mod = (x: number) => ((x % N) + N) % N

const COLORS = ['#2563eb', '#16a34a', '#ea580c', '#dc2626', '#9333ea', '#0891b2', '#ca8a04', '#db2777',
  '#4f46e5', '#059669', '#c2410c', '#be123c', '#7c3aed', '#0e7490', '#a16207', '#be185d']
const color = (r: number) => COLORS[r % COLORS.length]

type Kind = 'binomial' | 'bine'

/** Final position (unrolled rank) of each node + interval of each T_j. */
function build(kind: Kind) {
  const x: number[] = [0]
  const iv: [number, number][] = [[0, 0]] // iv[j] = interval of T_j
  for (let j = 1; j <= L; j++) {
    const [a, b] = iv[j - 1]
    const size = 1 << (j - 1)
    const sign = kind === 'binomial' || j % 2 === 1 ? 1 : -1
    for (let i = size; i < 2 * size; i++) {
      const s = x[src(i)]
      x[i] = kind === 'binomial' ? s + size : a + b - s + sign * size
    }
    iv[j] = sign > 0 ? [a, b + size] : [a - size, b]
  }
  return { x, iv }
}

const trees = { binomial: build('binomial'), bine: build('bine') }

// Sequential: first the binomial tree (2 clicks per level: duplicate, attach),
// then the Bine tree (3 clicks per level: duplicate, mirror, attach), then distances.
// p: 1 duplicate · 2 mirror · 3 attach · 4 final (distances) · 5 finished, waiting
const NB = 2 * L
const NE = 3 * L
const LAST = NB + NE + 1
function stage(kind: Kind, s: number) {
  if (s >= LAST) return { j: L, p: 4 }
  if (kind === 'binomial') {
    if (s === 0) return { j: 0, p: 3 }
    if (s > NB) return { j: L, p: 5 }
    const j = Math.ceil(s / 2)
    return { j, p: s % 2 ? 1 : 3 }
  }
  const t = s - NB
  if (t <= 0) return { j: 0, p: 3 }
  const j = Math.ceil(t / 3)
  return { j, p: t - 3 * (j - 1) }
}

interface Pose { x: number; y: number; o: number; lab: number; copy: number }
interface Layout { nodes: Pose[]; edges: number[]; axis: number }

function layout(kind: Kind, s: number): Layout {
  const { x, iv } = trees[kind]
  const { j, p } = stage(kind, s)
  const nodes = ids.map((i): Pose => {
    const lv = level(i)
    if (lv < j || (lv === j && p >= 3))
      return { x: x[i], y: depth(i), o: 1, lab: mod(x[i]), copy: lv === j && p === 3 ? 1 : 0 }
    if (lv > j) {
      // not yet created: sit on top of the node it will be copied from
      let r = i
      while (level(r) > j) r = src(r)
      return { x: x[r], y: depth(r), o: 0, lab: mod(x[r]), copy: 0 }
    }
    const [a, b] = iv[j - 1]
    const sx = x[src(i)]
    const fx = p === 2 && kind === 'bine' ? a + b - sx : sx
    // still a copy: it carries the rank of the node it was copied from
    return { x: fx, y: depth(src(i)) + j, o: 1, lab: mod(sx), copy: 1 }
  })
  const edges = ids.map((i) => {
    if (i === 0) return 0
    const isLink = (i & (i - 1)) === 0
    if (isLink && level(i) === j && p < 3) return 0
    return Math.min(nodes[i].o, nodes[parent(i)].o)
  })
  const axis = kind === 'bine' && p === 2 && j > 0 ? 1 : 0
  return { nodes, edges, axis }
}

// ---------- tweening ----------
const DUR = 600 // one sub-step (duplicate, mirror, attach)
const DUR_L1 = 300 // the first level (0 → 0-1) is trivial: play it quickly
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
function mix(A: Layout, B: Layout, t: number): Layout {
  return {
    nodes: A.nodes.map((n, i) => {
      const m = B.nodes[i]
      return { x: lerp(n.x, m.x, t), y: lerp(n.y, m.y, t), o: lerp(n.o, m.o, t),
        lab: t < 0.6 ? n.lab : m.lab, copy: lerp(n.copy, m.copy, t) }
    }),
    edges: A.edges.map((e, i) => lerp(e, B.edges[i], t)),
    axis: lerp(A.axis, B.axis, t),
  }
}

// click → sub-step index (the old one-sub-step-per-click timeline); a click plays the sub-steps in between
// level-1 sub-steps (binomial 1–2, Bine NB+1..NB+3) are short
const durFor = (s: number) => (s <= 2 || (s > NB && s <= NB + 3) ? DUR_L1 : DUR)
const target = (c: number) => (c <= 0 ? 0 : c <= L ? 2 * c : c <= 2 * L ? NB + 3 * (c - L) : LAST)
const at = ref(target(props.step))
let seq: ReturnType<typeof setTimeout> | undefined
watch(() => props.step, (c) => {
  clearTimeout(seq)
  const t = target(c)
  if (t <= at.value) { at.value = t; return }
  const go = () => {
    at.value++
    if (at.value === NB + 2) at.value++ // Bine level 1: mirroring a single node does nothing, skip it
    if (at.value < t) seq = setTimeout(go, durFor(at.value) + 60)
  }
  go()
})

const both = (s: number) => ({ binomial: layout('binomial', s), bine: layout('bine', s) })
const cur = ref(both(at.value))
let raf = 0
watch(
  at,
  (s) => {
    cancelAnimationFrame(raf)
    const from = cur.value
    const to = both(s)
    const t0 = performance.now()
    const d = durFor(s)
    const tick = (now: number) => {
      const t = ease(Math.min(1, (now - t0) / d))
      cur.value = { binomial: mix(from.binomial, to.binomial, t), bine: mix(from.bine, to.bine, t) }
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
  },
)
onBeforeUnmount(() => { cancelAnimationFrame(raf); clearTimeout(seq) })

// ---------- drawing ----------
const CW = 48 // column width
const RH = 42 // row height
const HEAD = 44 // y of the rank header
const TOP = 92 // y of tree row 0
const W = N * CW + 16
const H = TOP + (2 * L - 1) * RH + 22


function panel(kind: Kind) {
  const { x, iv } = trees[kind]
  const { j, p } = stage(kind, at.value)
  const minX = Math.min(...x)
  const px = (v: number) => 8 + CW / 2 + (v - minX) * CW
  const py = (v: number) => TOP + v * RH
  // columns occupied by the tree as it stands after this click
  const done = (i: number) => level(i) < j || (level(i) === j && p >= 3)
  const occ = new Set(ids.filter(done).map((i) => x[i]))
  const cols = Array.from({ length: N }, (_, k) => {
    const pos = minX + k
    return { pos, c: px(pos), r: mod(pos), on: occ.has(pos) }
  })
  const dists = ids.slice(1).map((i) => Math.abs(x[i] - x[parent(i)]))
  const axisX = j > 0 ? (iv[j - 1][0] + iv[j - 1][1]) / 2 : 0
  return {
    kind, px, py, cols, j,
    dim: kind === 'bine' && at.value >= 1 && at.value <= NB,
    isLink: (i: number) => i > 0 && (i & (i - 1)) === 0 && level(i) === j && p === 3,
    lay: cur.value[kind],
    wraps: cols.some((c) => c.on && c.pos < 0),
    axisX: px(axisX),
    total: dists.reduce((a, b) => a + b, 0),
    max: Math.max(...dists),
    dist: (i: number) => Math.abs(x[i] - x[parent(i)]),
    // binomial: distances as soon as its last level is attached; Bine: at the end
    showDist: kind === 'binomial' ? at.value >= NB : at.value >= LAST,
  }
}
const panels = computed(() => [panel('binomial'), panel('bine')])

function newRanks(kind: Kind, k: number) {
  const { x } = trees[kind]
  return ids.filter((i) => level(i) === k).map((i) => x[i]).sort((a, b) => a - b)
}
const caption = computed(() => {
  const s = at.value
  if (s === 0) return 'Start: a tree with a single node T₀ (rank 0)'
  if (s >= LAST) return 'Same shape & depth, but Bine edges connect closer ranks on the ring'
  const kind: Kind = s <= NB ? 'binomial' : 'bine'
  const { j: k, p } = stage(kind, s)
  const sz = 1 << (k - 1)
  const name = kind === 'binomial' ? 'Binomial' : 'Bine'
  if (p === 1) return `${name}, step ${k}: duplicate T${sub(k - 1)} (the copy still carries the old rank ids)`
  if (p === 2) return k === 1 ? 'Mirror the copy (a single node: nothing changes)' : 'Mirror the copy'
  if (kind === 'binomial') return `Shift the copy by +${sz} → ranks ${newRanks('binomial', k).join(', ')}, attach its root under the root`
  const bp = newRanks('bine', k)
  return bp[0] < 0
    ? `Place it left of 0 at ${bp.map(fmt).join(', ')} ≡ ranks ${bp.map(mod).join(', ')} (mod ${N}), attach under the root`
    : `Place it right of 0 → ranks ${bp.join(', ')}, attach under the root`
})
function fmt(v: number) { return v < 0 ? `−${-v}` : String(v) }
function sub(n: number) { return '₀₁₂₃₄₅₆₇₈₉'[n] ?? String(n) }
</script>

<template>
  <div class="tb bine-tb">
    <div class="caption">{{ caption }}</div>
    <div class="row">
      <div v-for="P in panels" :key="P.kind" class="panel" :style="{ opacity: P.dim ? 0.35 : 1 }">
        <div class="title" :class="P.kind">
          {{ P.kind === 'binomial' ? 'Binomial tree' : 'Bine tree' }}
          <span class="sub">{{ P.kind === 'binomial' ? 'copy → translate by +2ᵏ' : 'copy → mirror → place left/right (mod p)' }}</span>
        </div>
        <svg :viewBox="`0 0 ${W} ${H}`" :width="W" :height="H">
          <!-- ring wrap-around arc: the right end continues at the left end -->
          <g v-if="P.kind === 'bine'" class="wrap" :style="{ opacity: P.wraps ? 1 : 0 }">
            <path :d="`M ${P.cols[N - 1].c + 18} ${HEAD - 6} C ${P.cols[N - 1].c + 30} 2, ${P.cols[0].c - 30} 2, ${P.cols[0].c - 18} ${HEAD - 6}`"
                  marker-end="url(#arr)" />
            <text :x="(P.cols[0].c + P.cols[N - 1].c) / 2" y="10">ring wraps: … {{ N - 2 }}, {{ N - 1 }}, 0, 1 …</text>
          </g>
          <defs>
            <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" style="fill: var(--tb-accent)" />
            </marker>
          </defs>
          <!-- rank header (one coloured column per rank) -->
          <g v-for="c in P.cols" :key="c.pos" class="hcol" :style="{ opacity: c.on ? 1 : 0.22 }">
            <line :x1="c.c" :x2="c.c" :y1="HEAD + 16" :y2="H - 6" class="col" />
            <circle :cx="c.c" :cy="HEAD" r="14" :fill="color(c.r)" />
            <text :x="c.c" :y="HEAD" dy="0.35em" class="hlabel">{{ c.r }}</text>
            <text v-if="c.pos < 0" :x="c.c" :y="HEAD + 26" class="neg">{{ fmt(c.pos) }}≡{{ c.r }}</text>
          </g>
          <!-- mirror axis -->
          <line :x1="P.axisX" :x2="P.axisX" :y1="P.py(P.j) - 22" :y2="P.py(P.j + P.j - 1) + 22"
                class="axis" :style="{ opacity: P.lay.axis }" />
          <!-- edges -->
          <g v-for="i in ids.slice(1)" :key="'e' + i" :style="{ opacity: P.lay.edges[i] }">
            <line :x1="P.px(P.lay.nodes[parent(i)].x)" :y1="P.py(P.lay.nodes[parent(i)].y)"
                  :x2="P.px(P.lay.nodes[i].x)" :y2="P.py(P.lay.nodes[i].y)"
                  class="edge" :class="{ link: P.isLink(i) }" />
            <text v-if="P.showDist"
                  :x="(P.px(P.lay.nodes[parent(i)].x) + P.px(P.lay.nodes[i].x)) / 2"
                  :y="(P.py(P.lay.nodes[parent(i)].y) + P.py(P.lay.nodes[i].y)) / 2 - 4"
                  class="dist" :class="{ far: P.dist(i) > 1 }">{{ P.dist(i) }}</text>
          </g>
          <!-- nodes: colour = rank they currently carry -->
          <g v-for="i in ids" :key="'n' + i"
             :transform="`translate(${P.px(P.lay.nodes[i].x)},${P.py(P.lay.nodes[i].y)})`"
             :style="{ opacity: P.lay.nodes[i].o }">
            <circle r="15" class="node" :class="{ root: i === 0 }"
                    :style="{ fill: color(P.lay.nodes[i].lab), strokeDasharray: P.lay.nodes[i].copy > 0.5 ? '4 3' : 'none',
                              stroke: P.lay.nodes[i].copy > 0.5 ? 'var(--tb-accent)' : undefined }" />
            <text class="label" dy="0.35em">{{ P.lay.nodes[i].lab }}</text>
          </g>
        </svg>
        <div class="stats" :style="{ opacity: P.showDist ? 1 : 0 }">
          Σ distance <b>{{ P.total }}</b> · max hop <b>{{ P.max }}</b>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.tb { display: flex; flex-direction: column; align-items: center; gap: 0.3rem; }
.caption { font-size: 0.95rem; min-height: 1.5rem; opacity: 0.9; text-align: center; }
.row { display: flex; gap: 2.5rem; justify-content: center; }
.panel { display: flex; flex-direction: column; align-items: center; transition: opacity .5s; }
.title { font-weight: 700; font-size: 1.1rem; display: flex; flex-direction: column; align-items: center; line-height: 1.2; }
.title.binomial { color: var(--tb-binomial); }
.title.bine { color: var(--tb-bine); }
.title .sub { font-weight: 400; font-size: 0.75rem; opacity: 0.7; color: currentColor; }
svg { overflow: visible; }
.hcol { transition: opacity .5s; }
.col { stroke: currentColor; opacity: 0.12; stroke-dasharray: 2 4; }
.hlabel { fill: #fff; font-size: 13px; font-weight: 700; text-anchor: middle; font-family: ui-monospace, monospace; }
.neg { fill: var(--tb-accent); font-size: 10px; text-anchor: middle; font-family: ui-monospace, monospace; }
.wrap { transition: opacity .6s; }
.wrap path { fill: none; stroke: var(--tb-accent); stroke-width: 1.5; stroke-dasharray: 5 4; }
.wrap text { fill: var(--tb-accent); font-size: 11px; text-anchor: middle; }
.axis { stroke: var(--tb-accent); stroke-width: 2; stroke-dasharray: 5 4; }
.edge { stroke: currentColor; stroke-opacity: 0.55; stroke-width: 2; }
.edge.link { stroke: var(--tb-accent); stroke-opacity: 1; stroke-width: 3; }
.node { stroke: var(--tb-node-stroke); stroke-width: 2; transition: fill .35s; }
.node.root { stroke: var(--tb-root-stroke); stroke-width: 3; }
.label { fill: #fff; font-size: 13px; text-anchor: middle; font-family: ui-monospace, monospace; font-weight: 700; }
.dist { fill: var(--tb-muted); font-size: 11px; text-anchor: middle; font-weight: 700; }
.dist.far { fill: #ef4444; }
.stats { font-size: 0.9rem; transition: opacity .4s; }
</style>

<style>
/* theme tokens: light by default, dark when Slidev's dark mode is on */
.bine-tb {
  --tb-binomial: #2563eb; --tb-bine: #059669; --tb-accent: #d97706;
  --tb-node-stroke: #ffffff; --tb-root-stroke: #0f172a; --tb-muted: #64748b;
}
html.dark .bine-tb {
  --tb-binomial: #60a5fa; --tb-bine: #34d399; --tb-accent: #f59e0b;
  --tb-node-stroke: #0f172a; --tb-root-stroke: #f8fafc; --tb-muted: #94a3b8;
}
</style>
