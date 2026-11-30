<script setup lang="ts">
/**
 * NCCL's double binary tree (thesis §2.2.4, Fig. 2.6, Eq. 2.7–2.8), p = 8, broadcast of n bytes.
 * Tree 2 is tree 1 with the ranks mirrored (r → p−1−r): the internal ranks of one tree are the leaves of the other.
 * step = $clicks:
 *  0 one pipelined binary tree (chunks stream down the edges)
 *  1 bytes sent per rank with one tree: leaves send nothing, internal ranks send every byte twice → 2 nβ
 *  2 the mirrored second tree, half the vector each → every rank sends ≈ n → (1 + log₂p/k) nβ
 *  3 contrast with a Bine tree: binomial, the root sends each chunk log₂p times (log₂p nβ)
 */
import { computed } from 'vue'

const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })
const COLORS = ['#2563eb', '#16a34a', '#ea580c', '#dc2626', '#9333ea', '#0891b2', '#ca8a04', '#db2777']

// positions in the tree drawing (same shape for both trees)
const XY: [number, number][] = [[120, 18], [120, 62], [62, 106], [178, 106], [32, 150], [92, 150], [148, 150], [208, 150]]
// slot → rank; tree 2 = tree 1 mirrored: rank p−1−r in the mirrored slot
const T1 = [0, 4, 2, 6, 1, 3, 5, 7]
const T2 = [7, 3, 1, 5, 0, 2, 4, 6]
const E: [number, number][] = [[0, 1], [1, 2], [1, 3], [2, 4], [2, 5], [3, 6], [3, 7]] // slot edges
const INTERNAL = new Set([0, 1, 2, 3]) // slots

function seg(a: number, b: number) {
  const [x1, y1] = XY[a], [x2, y2] = XY[b]
  const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy), k = 15 / l
  return { x1: x1 + dx * k, y1: y1 + dy * k, x2: x2 - dx * k, y2: y2 - dy * k }
}

// bytes sent per rank (in units of n): children × share of the vector carried by that tree
const sent = (tree: number[], share: number) => {
  const out = Array(8).fill(0)
  E.forEach(([a]) => { out[tree[a]] += share })
  return out
}
const bars = computed(() => {
  const one = props.step >= 2 ? sent(T1, 0.5) : sent(T1, 1)
  const two = props.step >= 2 ? sent(T2, 0.5) : Array(8).fill(0)
  return Array.from({ length: 8 }, (_, r) => ({ r, a: one[r], b: two[r] }))
})
const BH = 62 // px per n
</script>

<template>
  <div class="dt">
    <div class="trees">
      <div v-for="(T, t) in [T1, T2]" :key="t" class="tree" :class="{ dim: t === 1 && step < 2 }">
        <div class="name" :class="t === 0 ? 'c1' : 'c2'">{{ t === 0 ? 'Tree 1' : 'Tree 2 = tree 1 mirrored' }}
          <span class="sub">{{ step >= 2 ? 'half of the vector' : (t === 0 ? 'the whole vector' : '') }}</span></div>
        <svg viewBox="0 0 240 170" width="240" height="170">
          <line v-for="([a, b]) in E" :key="`${a}-${b}`" v-bind="seg(a, b)" class="edge" :class="t === 0 ? 'f1' : 'f2'" />
          <g v-for="(r, s) in T" :key="r" :transform="`translate(${XY[s][0]},${XY[s][1]})`">
            <circle r="13" class="node" :style="INTERNAL.has(s) ? { fill: COLORS[r] } : { stroke: COLORS[r] }" :class="{ leaf: !INTERNAL.has(s) }" />
            <text dy="0.35em" class="nlbl" :style="INTERNAL.has(s) ? {} : { fill: COLORS[r] }">{{ r }}</text>
          </g>
        </svg>
        <div class="cap">internal: <b>{{ t === 0 ? '0 4 2 6' : '7 3 1 5' }}</b> · leaves: <b>{{ t === 0 ? '1 3 5 7' : '0 2 4 6' }}</b></div>
      </div>
    </div>

    <div class="chart" :class="{ dim: step < 1 }">
      <div class="name">Bytes sent per rank <span class="sub">broadcast of n</span></div>
      <svg viewBox="0 0 300 170" width="300" height="170">
        <line x1="34" x2="296" :y1="140 - BH" :y2="140 - BH" class="ref" />
        <text x="28" :y="140 - BH + 4" class="ax end">n</text>
        <line x1="34" x2="296" :y1="140 - 2 * BH" :y2="140 - 2 * BH" class="ref faint" />
        <text x="28" :y="140 - 2 * BH + 4" class="ax end">2n</text>
        <line x1="34" x2="296" y1="140" y2="140" class="base" />
        <g v-for="B in bars" :key="B.r" :transform="`translate(${44 + B.r * 32},0)`">
          <rect x="0" :y="140 - B.a * BH" width="22" :height="B.a * BH" class="bar b1" />
          <rect x="0" :y="140 - (B.a + B.b) * BH" width="22" :height="B.b * BH" class="bar b2" />
          <text x="11" y="156" class="ax mid" :style="{ fill: COLORS[B.r] }">{{ B.r }}</text>
        </g>
      </svg>
    </div>

    <div class="notes">
      <div class="ln bad" :style="{ opacity: step >= 1 ? 1 : 0 }">
        ✗ one binary tree: leaves never send, internal ranks send every byte twice · T ≈ 2(k + log₂p)(α + nβ/k) → 2nβ
      </div>
      <div class="ln ok" :style="{ opacity: step >= 2 ? 1 : 0 }">
        ✓ mirrored trees, half the vector each: every rank sends ≈ n · T ≈ 2(k + log₂p) α + (1 + log₂p/k) nβ
      </div>
      <div class="ln key" :style="{ opacity: step >= 3 ? 1 : 0 }">
        allreduce = reduce + broadcast: 4(k + log₂p) α + 2(1 + log₂p/k) nβ · a Bine tree is binomial: the root sends every chunk log₂p times → log₂p nβ
      </div>
    </div>
  </div>
</template>

<style scoped>
.dt { display: grid; grid-template-columns: auto auto; grid-template-rows: auto auto; gap: .4rem 2rem; justify-content: center; margin-top: .6rem; }
.trees { display: flex; gap: 1.2rem; }
.tree, .chart { display: flex; flex-direction: column; align-items: center; transition: opacity .4s; }
.dim { opacity: .1; }
.name { font-weight: 700; font-size: .95rem; }
.name.c1 { color: var(--dt-1); } .name.c2 { color: var(--dt-2); }
.sub { font-weight: 400; font-size: .72rem; opacity: .7; margin-left: .3rem; color: var(--dt-ink); }
svg { overflow: visible; }
.edge { stroke-width: 3; stroke-dasharray: 5 5; animation: flow .9s linear infinite; }
.edge.f1 { stroke: var(--dt-1); } .edge.f2 { stroke: var(--dt-2); }
@keyframes flow { to { stroke-dashoffset: -20; } }
.dim .edge { animation: none; }
.node { stroke: none; }
.node.leaf { fill: var(--dt-bg); stroke-width: 2.5; }
.nlbl { font-size: 12px; font-weight: 700; text-anchor: middle; fill: #fff; font-family: ui-monospace, monospace; }
.cap { font-size: .7rem; opacity: .75; }
.ref { stroke: currentColor; stroke-opacity: .5; stroke-dasharray: 4 3; }
.ref.faint { stroke-opacity: .2; }
.base { stroke: currentColor; stroke-opacity: .4; }
.ax { font-size: 11px; fill: currentColor; opacity: .75; font-weight: 700; }
.ax.end { text-anchor: end; } .ax.mid { text-anchor: middle; font-family: ui-monospace, monospace; opacity: 1; }
.bar { transition: y .5s, height .5s; }
.b1 { fill: var(--dt-1); } .b2 { fill: var(--dt-2); }
.notes { grid-column: 1 / 3; display: flex; flex-direction: column; align-items: center; gap: .25rem; margin-top: .3rem; }
.ln { font-size: .82rem; font-weight: 600; transition: opacity .4s; text-align: center; }
.ln.bad { color: var(--dt-bad); } .ln.ok { color: var(--dt-ok); }
.ln.key { font-weight: 400; opacity: .9; }
</style>

<style>
.dt { --dt-1: #2563eb; --dt-2: #ea580c; --dt-ok: #059669; --dt-bad: #dc2626; --dt-bg: #ffffff; --dt-ink: #123447; }
html.dark .dt { --dt-1: #60a5fa; --dt-2: #fb923c; --dt-ok: #34d399; --dt-bad: #f87171; --dt-bg: #121212; --dt-ink: #e8f1f7; }
</style>
