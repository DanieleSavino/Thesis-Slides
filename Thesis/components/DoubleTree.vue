<script setup lang="ts">
/**
 * NCCL's double binary tree (thesis §2.2.4, Fig. 2.6, Eq. 2.7–2.8), p = 8, allreduce of n bytes
 * = reduce up the tree + broadcast down it, pipelined in chunks, animated as on the Bine tree slide (BineArTree):
 * chunk c goes up from depth d at slot c + (3 − d), the root turns it around, and it goes down to depth d at slot c + 2 + d.
 * The byte chart counts the broadcast's sends; the reduce is its mirror (the same counts, as receives).
 * Tree 2 is tree 1 with the ranks mirrored (r → p−1−r): the internal ranks of one tree are the leaves of the other.
 * step = $clicks:
 *  0 one pipelined binary tree: partial sums stream up, the result streams down
 *  1 bytes sent per rank with one tree: leaves send nothing, internal ranks send every byte twice
 *  2 the mirrored second tree, half the vector each → every rank sends ≈ n
 *  3 contrast with a Bine tree: binomial, the root sends each chunk log₂p times
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })
const COLORS = ['#2563eb', '#16a34a', '#ea580c', '#dc2626', '#9333ea', '#0891b2', '#ca8a04', '#db2777']

// positions in the tree drawing (same shape for both trees)
const XY: [number, number][] = [[120, 18], [120, 62], [62, 106], [178, 106], [32, 150], [92, 150], [148, 150], [208, 150]]
// slot → rank; tree 2 = tree 1 mirrored: rank p−1−r in the mirrored slot
const T1 = [0, 4, 2, 6, 1, 3, 5, 7]
const T2 = [7, 3, 1, 5, 0, 2, 4, 6]
const E: [number, number][] = [[0, 1], [1, 2], [1, 3], [2, 4], [2, 5], [3, 6], [3, 7]] // slot edges
const INTERNAL = new Set([0, 1, 2, 3]) // slots

const DEPTH = [0, 1, 2, 2, 3, 3, 3, 3], D = 3 // per slot
const CHUNKS = [['a', 'b', 'c'], ['d', 'e', 'f']] // tree 2 carries the other half of the vector

// the pipeline clock, as on the Bine tree slide: 8 slots + a pause, restarted on every click
const tick = ref(0)
let timer: ReturnType<typeof setInterval> | undefined
const start = () => { clearInterval(timer); tick.value = 0; timer = setInterval(() => tick.value++, 750) }
onMounted(start)
watch(() => props.step, start)
onUnmounted(() => clearInterval(timer))
const T = computed(() => tick.value % 11)
const upChunk = (child: number) => { const c = T.value - (D - DEPTH[child]); return c >= 0 && c < 3 ? c : -1 }
const downChunk = (child: number) => { const c = T.value - 2 - DEPTH[child]; return c >= 0 && c < 3 ? c : -1 }
const rootBusy = computed(() => { const c = T.value - 3; return c >= 0 && c < 3 ? c : -1 })
const mid = (a: number, b: number, o: number) => { const q = seg(a, b, o); return [(q.x1 + q.x2) / 2, (q.y1 + q.y2) / 2] }
// chunk badge: on its arrow, except on the short root edge (no siblings there) where both arrows can be busy at once: beside it
const bpos = (a: number, b: number, child: number) => mid(a, b, DEPTH[child] === 1 ? 15 : 5)

/** an edge from slot a to slot b, shifted sideways by o px */
function seg(a: number, b: number, o = 0) {
  const [x1, y1] = XY[a], [x2, y2] = XY[b]
  const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy), k = 15 / l
  const nx = (-dy / l) * o, ny = (dx / l) * o
  return { x1: x1 + dx * k + nx, y1: y1 + dy * k + ny, x2: x2 - dx * k + nx, y2: y2 - dy * k + ny }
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
        <div class="name" :class="t === 0 ? 'c1' : 'c2'">{{ t === 0 ? 'Tree 1' : 'Tree 2 = tree 1 mirrored' }}</div>
        <div class="sub">{{ step >= 2 ? 'half of the vector' : (t === 0 ? 'the whole vector' : '') }}</div>
        <svg viewBox="0 0 240 170" width="240" height="170">
          <defs>
            <marker :id="`dt-up-${t}`" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="m-up" /></marker>
            <marker :id="`dt-dn-${t}`" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="m-dn" /></marker>
          </defs>
          <g v-for="([a, b]) in E" :key="`${a}-${b}`">
            <line v-bind="seg(a, b)" class="edge" />
            <template v-if="!(t === 1 && step < 2)">
              <template v-if="upChunk(b) >= 0">
                <line v-bind="seg(b, a, 5)" class="flow up" :marker-end="`url(#dt-up-${t})`" />
                <g :transform="`translate(${bpos(b, a, b)[0]},${bpos(b, a, b)[1]})`">
                  <circle r="7.5" class="badge up" /><text dy="0.35em" class="ck up">{{ CHUNKS[t][upChunk(b)] }}</text>
                </g>
              </template>
              <template v-if="downChunk(b) >= 0">
                <line v-bind="seg(a, b, 5)" class="flow dn" :marker-end="`url(#dt-dn-${t})`" />
                <g :transform="`translate(${bpos(a, b, b)[0]},${bpos(a, b, b)[1]})`">
                  <circle r="7.5" class="badge dn" /><text dy="0.35em" class="ck dn">{{ CHUNKS[t][downChunk(b)] }}</text>
                </g>
              </template>
            </template>
          </g>
          <g v-for="(r, s) in T" :key="r" :transform="`translate(${XY[s][0]},${XY[s][1]})`">
            <circle r="13" class="node" :class="{ busy: s === 0 && rootBusy >= 0, leaf: !INTERNAL.has(s) }" :style="INTERNAL.has(s) ? { fill: COLORS[r] } : { stroke: COLORS[r] }" />
            <text dy="0.35em" class="nlbl" :style="INTERNAL.has(s) ? {} : { fill: COLORS[r] }">{{ r }}</text>
          </g>
        </svg>
        <div class="cap">internal: <b>{{ t === 0 ? '0 4 2 6' : '7 3 1 5' }}</b> · leaves: <b>{{ t === 0 ? '1 3 5 7' : '0 2 4 6' }}</b></div>
      </div>
    </div>

    <div class="legend"><span class="sw up" />reduce (to the root) <span class="sw dn" />broadcast (from the root)</div>

    <div class="chart" :class="{ dim: step < 1 }">
      <div class="name">Bytes sent per rank</div>
      <div class="sub">broadcast phase · the reduce mirrors it (receives)</div>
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
        ✗ one binary tree: in the broadcast leaves never send, internal ranks send every byte twice (the reduce mirrors it) → twice the ring’s traffic
      </div>
      <div class="ln ok" :style="{ opacity: step >= 2 ? 1 : 0 }">
        ✓ mirrored trees, half the vector each: every rank sends ≈ n, like the ring, with the few steps of a tree
      </div>
      <div class="ln key" :style="{ opacity: step >= 3 ? 1 : 0 }">
        a Bine tree is binomial: the root sends every chunk log₂p times → costly for large vectors
      </div>
    </div>
  </div>
</template>

<style scoped>
.dt { display: grid; grid-template-columns: auto auto; grid-template-rows: auto auto; gap: .4rem 2rem; justify-content: center; margin-top: .6rem; }
.trees { display: flex; gap: 1.2rem; }
.tree, .chart { display: flex; flex-direction: column; align-items: center; transition: opacity .4s; }
.tree { width: 250px; }
.dim { opacity: .1; }
.name { font-weight: 700; font-size: .95rem; }
.name.c1 { color: var(--dt-1); } .name.c2 { color: var(--dt-2); }
.sub { font-weight: 400; font-size: .72rem; opacity: .7; color: var(--dt-ink); height: 1.05rem; white-space: nowrap; }
.legend { grid-column: 1; grid-row: 2; font-size: .78rem; display: flex; align-items: center; justify-content: center; gap: .35rem; }
.sw { display: inline-block; width: 16px; height: 4px; border-radius: 2px; margin-left: .5rem; }
.sw.up { background: var(--dt-up); } .sw.dn { background: var(--dt-dn); }
.flow { stroke-width: 3.5; }
.flow.up { stroke: var(--dt-up); } .flow.dn { stroke: var(--dt-dn); }
.m-up { fill: var(--dt-up); } .m-dn { fill: var(--dt-dn); }
.badge { fill: var(--dt-bg); stroke-width: 1.8; }
.badge.up { stroke: var(--dt-up); } .badge.dn { stroke: var(--dt-dn); }
.ck { font-size: 10.5px; font-weight: 800; text-anchor: middle; font-family: ui-monospace, monospace; }
.ck.up { fill: var(--dt-up); } .ck.dn { fill: var(--dt-dn); }
.node.busy { stroke: var(--dt-dn); stroke-width: 4; }
svg { overflow: visible; }
.edge { stroke: currentColor; stroke-opacity: .25; stroke-width: 2; }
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
.dt { --dt-up: #2563eb; --dt-dn: #ea580c; --dt-1: #0891b2; --dt-2: #9333ea; --dt-ok: #059669; --dt-bad: #dc2626; --dt-bg: #ffffff; --dt-ink: #123447; }
html.dark .dt { --dt-up: #60a5fa; --dt-dn: #fb923c; --dt-1: #22d3ee; --dt-2: #c084fc; --dt-ok: #34d399; --dt-bad: #f87171; --dt-bg: #121212; --dt-ink: #e8f1f7; }
</style>
