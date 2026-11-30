<script setup lang="ts">
/**
 * Bine broadcast and reduce in NCCL (thesis §4.2, Eq. 2.5, Table 2.3), p = 8, root 0.
 * Every edge carries the whole buffer; the reduce uses the same edges reversed.
 * step = $clicks:
 *  0 the tree (root-0 tables, rotated for any root)
 *  1 broadcast running (loops): log₂p steps, the root sends n at every one of them
 *  2 α–β cost next to the pipelined ring
 *  3 the two regimes in the model (Table 2.3): small n tree wins (p−1)/log₂p, large n ring wins log₂p
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })

const COLORS = ['#2563eb', '#16a34a', '#ea580c', '#dc2626', '#9333ea', '#0891b2', '#ca8a04', '#db2777']
const POS: Record<number, [number, number]> = {
  0: [170, 24], 3: [65, 92], 7: [170, 92], 1: [275, 92], 4: [30, 160], 2: [105, 160], 6: [170, 160], 5: [30, 228],
}
// [parent, child, step]
const EDGES: [number, number, number][] = [[0, 3, 0], [0, 7, 1], [3, 4, 1], [0, 1, 2], [3, 2, 2], [7, 6, 2], [4, 5, 2]]
const S = 3

const tick = ref(0)
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => tick.value++, 800) })
onUnmounted(() => clearInterval(timer))
watch(() => props.step, () => { tick.value = 0 })

// broadcast step 0..S-1 active, then 2 idle ticks with everyone holding the data
const cur = computed(() => (props.step >= 1 ? tick.value % (S + 2) : -1))
const active = (i: number) => cur.value === i
const has = (r: number) => r === 0 || (cur.value >= 0 && EDGES.some(([, b, i]) => b === r && i <= cur.value))

function seg(a: number, b: number) {
  const [x1, y1] = POS[a], [x2, y2] = POS[b]
  const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy), k = 15 / l
  return { x1: x1 + dx * k, y1: y1 + dy * k, x2: x2 - dx * k, y2: y2 - dy * k }
}
const mid = (a: number, b: number) => [(POS[a][0] + POS[b][0]) / 2, (POS[a][1] + POS[b][1]) / 2]

// Table 2.3 of the thesis (model, ring with the optimal number of chunks)
const REG = [
  { p: 8, small: '2.3×', large: '3×' },
  { p: 32, small: '6.2×', large: '5×' },
  { p: 128, small: '18.1×', large: '7×' },
]
</script>

<template>
  <div class="btr">
    <div class="panel">
      <div class="name">Broadcast <span class="sub">reduce = same edges, reversed</span></div>
      <svg viewBox="0 0 320 250" width="320" height="250">
        <defs>
          <marker id="btr-a" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto">
            <path d="M0,0 L10,5 L0,10 z" class="ah" />
          </marker>
        </defs>
        <g v-for="([a, b, i]) in EDGES" :key="`${a}-${b}`">
          <line v-bind="seg(a, b)" class="edge" :class="{ act: active(i) }" :marker-end="active(i) ? 'url(#btr-a)' : undefined" />
          <text :x="mid(a, b)[0] + (POS[b][0] < POS[a][0] ? -9 : 9)" :y="mid(a, b)[1] - 3" class="elbl" :class="{ act: active(i) }">{{ active(i) ? 'n' : i }}</text>
        </g>
        <g v-for="(p, r) in POS" :key="r" :transform="`translate(${p[0]},${p[1]})`">
          <circle r="13" class="node" :class="{ root: +r === 0 }"
                  :style="has(+r) ? { fill: COLORS[+r], stroke: COLORS[+r] } : { stroke: COLORS[+r] }" />
          <text dy="0.35em" class="nlbl" :style="has(+r) ? {} : { fill: COLORS[+r] }">{{ r }}</text>
        </g>
      </svg>
      <div class="tl">
        <span class="tlbl">root sends</span>
        <span v-for="k in S" :key="k" class="cell" :class="{ on: cur === k - 1, done: cur >= k - 1 }">n</span>
        <span class="tlbl r">log₂p times</span>
      </div>
    </div>

    <div class="side">
      <table class="cost" :class="{ hide: step < 2 }">
        <thead><tr><th /><th>latency</th><th>bandwidth</th></tr></thead>
        <tbody>
          <tr class="rg"><td>NCCL ring</td><td>(p + k − 2) α</td><td>≈ nβ</td></tr>
          <tr class="bine"><td>Bine tree</td><td>log₂p α</td><td>log₂p nβ</td></tr>
        </tbody>
      </table>
      <div class="eq" :class="{ hide: step < 2 }">
        T<sub>bcast</sub> = T<sub>reduce</sub> = log₂p (α + nβ)
      </div>

      <div class="reg" :class="{ hide: step < 3 }">
        <div class="rh">In the model (optimal k for the ring)</div>
        <table>
          <thead><tr><th>p</th><th v-for="R in REG" :key="R.p">{{ R.p }}</th></tr></thead>
          <tbody>
            <tr class="bine"><td>small n: tree faster by (p−1)/log₂p</td><td v-for="R in REG" :key="R.p">{{ R.small }}</td></tr>
            <tr class="rg"><td>large n: ring faster by log₂p</td><td v-for="R in REG" :key="R.p">{{ R.large }}</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<style scoped>
.btr { display: flex; justify-content: center; align-items: center; gap: 2.5rem; }
.panel { display: flex; flex-direction: column; align-items: center; }
.name { font-weight: 700; font-size: 1.05rem; }
.sub { font-weight: 400; font-size: .8rem; opacity: .65; margin-left: .3rem; }
svg { overflow: visible; }
.edge { stroke: currentColor; stroke-opacity: .25; stroke-width: 2; transition: stroke-width .2s; }
.edge.act { stroke: var(--btr-flow); stroke-opacity: 1; stroke-width: 5; }
.ah { fill: var(--btr-flow); }
.elbl { font-size: 10px; fill: currentColor; opacity: .55; text-anchor: middle; font-family: ui-monospace, monospace; }
.elbl.act { opacity: 1; font-weight: 700; font-size: 12px; fill: var(--btr-flow); }
.node { stroke-width: 2.5; fill: var(--btr-bg); transition: fill .3s; }
.node.root { stroke: currentColor !important; stroke-width: 3; }
.nlbl { font-size: 12px; font-weight: 700; text-anchor: middle; fill: #fff; font-family: ui-monospace, monospace; }
.tl { display: flex; align-items: center; gap: 4px; margin-top: .2rem; }
.tlbl { font-size: .75rem; opacity: .7; margin-right: .4rem; }
.tlbl.r { margin: 0 0 0 .4rem; }
.cell { width: 34px; height: 18px; border-radius: 3px; background: var(--btr-idle); font-size: .7rem; text-align: center; line-height: 18px; font-family: ui-monospace, monospace; transition: background .2s; }
.cell.done { background: var(--btr-flow); color: #fff; }
.cell.on { outline: 2px solid currentColor; }
.side { display: flex; flex-direction: column; gap: 1rem; min-width: 430px; }
.hide { opacity: 0; }
.cost, .reg, .eq { transition: opacity .4s; }
table { border-collapse: collapse; font-size: .9rem; }
th { font-weight: 600; opacity: .65; font-size: .78rem; text-align: left; padding: .15rem .7rem; }
td { padding: .25rem .7rem; font-family: 'KaTeX_Main', 'Times New Roman', serif; font-size: 1.05rem; }
td:first-child { font-family: inherit; font-weight: 700; font-size: .88rem; }
tr.rg td:first-child { color: var(--btr-ring); } tr.bine td:first-child { color: var(--btr-bine); }
.cost tbody tr { border-top: 1px solid var(--btr-line); }
.eq { font-family: 'KaTeX_Main', 'Times New Roman', serif; font-size: 1.02rem; padding-left: .7rem; }
.rh { font-size: .8rem; font-weight: 600; opacity: .7; margin-bottom: .2rem; }
.reg td { text-align: center; } .reg td:first-child { text-align: left; font-weight: 600; font-size: .8rem; }
.reg th { text-align: center; }
</style>

<style>
.btr { --btr-idle: #e2e8f0; --btr-flow: #059669; --btr-bg: #ffffff; --btr-ring: #c2410c; --btr-bine: #059669; --btr-line: #e2e8f0; }
html.dark .btr { --btr-idle: #1e293b; --btr-flow: #10b981; --btr-bg: #121212; --btr-ring: #fb923c; --btr-bine: #34d399; --btr-line: #334155; }
</style>
