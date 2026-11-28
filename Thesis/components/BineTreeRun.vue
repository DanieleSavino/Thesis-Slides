<script setup lang="ts">
/**
 * Bine broadcast and reduce as implemented in NCCL (thesis §4.2, Fig. 4.1), p = 8, root 0.
 * step = $clicks:
 *  0 the tree (root-0 tables, rotated for any root)
 *  1 broadcast, chunk-outer: chunks pipelined across levels (time slots of n/3 bytes)
 *  2 reduce, step-outer: the whole slice per level, levels in series (one tick per step, like the broadcast)
 */
import { computed, onMounted, onUnmounted, ref } from 'vue'

const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })

const COLORS = ['#2563eb', '#16a34a', '#ea580c', '#dc2626', '#9333ea', '#0891b2', '#ca8a04', '#db2777']
const CHUNK = ['#2563eb', '#9333ea', '#db2777']
const POS: Record<number, [number, number]> = {
  0: [190, 24], 3: [80, 92], 7: [190, 92], 1: [300, 92], 4: [40, 160], 2: [120, 160], 6: [190, 160], 5: [40, 228],
}
// [parent, child, step]
const EDGES: [number, number, number][] = [[0, 3, 0], [0, 7, 1], [3, 4, 1], [0, 1, 2], [3, 2, 2], [7, 6, 2], [4, 5, 2]]

const tick = ref(0)
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => tick.value++, 650) })
onUnmounted(() => clearInterval(timer))

// broadcast: slot 1..9 (then 2 idle ticks); chunk c on an edge of step i at slot 3c + i + 1
const bSlot = computed(() => (props.step >= 1 ? (tick.value % 11) + 1 : 0))
function bChunk(i: number) {
  const s = bSlot.value
  if (s < 1 || s > 9) return -1
  const c = Math.floor((s - 1 - i) / 3)
  return c >= 0 && c <= 2 && 3 * c + i + 1 === s ? c : -1
}
// reduce: slot 1..3 (then 2 idle ticks), same time per step as the broadcast; slot t carries step 3 - t
const rSlot = computed(() => (props.step >= 2 ? (tick.value % 5) + 1 : 0))
const rActive = (i: number) => rSlot.value >= 1 && rSlot.value <= 3 && i === 3 - rSlot.value

function seg(a: number, b: number, off = 0) {
  const [x1, y1] = POS[a], [x2, y2] = POS[b]
  const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy), k = 15 / l
  const nx = -dy / l * off, ny = dx / l * off
  return { x1: x1 + dx * k + nx, y1: y1 + dy * k + ny, x2: x2 - dx * k + nx, y2: y2 - dy * k + ny }
}
const mid = (a: number, b: number) => [(POS[a][0] + POS[b][0]) / 2, (POS[a][1] + POS[b][1]) / 2]

// root timeline
const bRoot = computed(() => Array.from({ length: 9 }, (_, k) => ({ c: Math.floor(k / 3), on: bSlot.value === k + 1, done: bSlot.value > k + 1 })))
const rRoot = computed(() => [0, 1, 2].map((k) => ({ on: rSlot.value === k + 1, done: rSlot.value > k + 1 })))
</script>

<template>
  <div class="btr">
    <!-- ================= Broadcast ================= -->
    <div class="panel" :class="{ dim: step < 1 }">
      <div class="name">Broadcast <span class="sub">chunk-outer</span></div>
      <svg viewBox="0 0 380 250" width="380" height="250">
        <defs>
          <marker v-for="(c, k) in CHUNK" :id="`btr-b${k}`" :key="k" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto">
            <path d="M0,0 L10,5 L0,10 z" :fill="c" />
          </marker>
        </defs>
        <g v-for="([a, b, i]) in EDGES" :key="`${a}-${b}`">
          <line v-bind="seg(a, b)" class="edge" :class="{ act: bChunk(i) >= 0 }"
                :style="bChunk(i) >= 0 ? { stroke: CHUNK[bChunk(i)] } : {}" :marker-end="bChunk(i) >= 0 ? `url(#btr-b${bChunk(i)})` : undefined" />
          <text :x="mid(a, b)[0] + (POS[b][0] < POS[a][0] ? -8 : 8)" :y="mid(a, b)[1] - 2" class="elbl">{{ i }}</text>
        </g>
        <g v-for="(p, r) in POS" :key="r" :transform="`translate(${p[0]},${p[1]})`">
          <circle r="13" :style="{ fill: COLORS[+r], stroke: COLORS[+r] }" class="node" :class="{ root: +r === 0 }" />
          <text dy="0.35em" class="nlbl">{{ r }}</text>
        </g>
      </svg>
      <div class="tl">
        <span class="tlbl">root, 9 slots of n/3</span>
        <span v-for="(s, k) in bRoot" :key="k" class="cell" :class="{ on: s.on }"
              :style="(s.on || s.done) ? { background: CHUNK[s.c] } : {}" />
      </div>
      <div class="note">chunks overlap across levels, but the root sends each one s = 3 times</div>
    </div>

    <!-- ================= Reduce ================= -->
    <div class="panel" :class="{ dim: step < 2 }">
      <div class="name">Reduce <span class="sub">step-outer</span></div>
      <svg viewBox="0 0 380 250" width="380" height="250">
        <defs>
          <marker v-for="(c, k) in CHUNK" :id="`btr-r${k}`" :key="k" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto">
            <path d="M0,0 L10,5 L0,10 z" :fill="c" />
          </marker>
        </defs>
        <g v-for="([a, b, i]) in EDGES" :key="`${a}-${b}`">
          <line v-if="!rActive(i)" v-bind="seg(b, a)" class="edge" />
          <template v-else>
            <line v-for="k in 3" :key="k" v-bind="seg(b, a, (k - 2) * 4)" class="edge act thin"
                  :style="{ stroke: CHUNK[k - 1] }" :marker-end="`url(#btr-r${k - 1})`" />
          </template>
          <text :x="mid(a, b)[0] + (POS[b][0] < POS[a][0] ? -8 : 8)" :y="mid(a, b)[1] - 2" class="elbl">{{ i }}</text>
        </g>
        <g v-for="(p, r) in POS" :key="r" :transform="`translate(${p[0]},${p[1]})`">
          <circle r="13" :style="{ fill: COLORS[+r], stroke: COLORS[+r] }" class="node" :class="{ root: +r === 0 }" />
          <text dy="0.35em" class="nlbl">{{ r }}</text>
        </g>
      </svg>
      <div class="tl">
        <span class="tlbl">root, 3 slots of n</span>
        <span v-for="(s, k) in rRoot" :key="k" class="cell wide" :class="{ on: s.on }">
          <i v-for="c in 3" :key="c" :style="(s.on || s.done) ? { background: CHUNK[c - 1] } : {}" />
        </span>
      </div>
      <div class="note">the whole slice crosses a level before the next one starts</div>
    </div>
  </div>
</template>

<style scoped>
.btr { display: flex; justify-content: center; gap: 3rem; }
.panel { display: flex; flex-direction: column; align-items: center; transition: opacity .4s; }
.panel.dim { opacity: .35; }
.name { font-weight: 700; font-size: 1.05rem; }
.sub { font-weight: 400; font-size: .8rem; opacity: .65; margin-left: .3rem; }
svg { overflow: visible; }
.edge { stroke: currentColor; stroke-opacity: .25; stroke-width: 2; }
.edge.act { stroke-opacity: 1; stroke-width: 4; }
.edge.thin { stroke-width: 2.5; }
.elbl { font-size: 10px; fill: currentColor; opacity: .55; text-anchor: middle; font-family: ui-monospace, monospace; }
.node { stroke-width: 2.5; }
.node.root { stroke: currentColor !important; stroke-width: 3; }
.nlbl { font-size: 12px; font-weight: 700; text-anchor: middle; fill: #fff; font-family: ui-monospace, monospace; }
.tl { display: flex; align-items: center; gap: 3px; margin-top: .2rem; }
.tlbl { font-size: .72rem; opacity: .7; margin-right: .5rem; width: 8.5rem; text-align: right; }
.cell { width: 18px; height: 14px; border-radius: 3px; background: var(--btr-idle); transition: background .2s; display: inline-flex; flex-direction: column; overflow: hidden; }
.cell.wide { width: 60px; gap: 1px; }
.cell.wide i { flex: 1; background: transparent; }
.cell.on { outline: 2px solid currentColor; }
.note { font-size: .78rem; opacity: .75; margin-top: .3rem; }
</style>

<style>
.btr { --btr-idle: #e2e8f0; }
html.dark .btr { --btr-idle: #1e293b; }
</style>
