<script setup lang="ts">
/**
 * Bine butterfly allgather / reduce-scatter in NCCL (thesis §5.2, Figs. 5.1–5.2), p = 8.
 * Rows = ranks ordered by position pos(r); columns = blocks. Cell (row, col) filled = the rank holds that block.
 * step = $clicks:
 *  0 the positions: rank r sits at pos(r)
 *  1 allgather, columns in position order: a recursive doubling, windows are aligned ranges
 *  2 same allgather, columns in rank order (the user buffer): the windows are scattered
 *  3 reduce-scatter input, in the user buffer (rank order) → shuffled into position order (the redistribution)
 *  4 reduce-scatter (time reverse) in position order: windows halve, partial sums merge
 * Clicks 1 and 4 loop; clicks 2 and 3 are static frames where only the columns move.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })

const P = 8, S = 3
const COLORS = ['#2563eb', '#16a34a', '#ea580c', '#dc2626', '#9333ea', '#0891b2', '#ca8a04', '#db2777']
// distance-doubling Bine butterfly: rho_i = 1, -1, 3 ; Pi(r,i) = r + m (even) / r - m (odd)
const RHO = [1, -1, 3]
const PI = (r: number, i: number) => { const m = ((RHO[i] % P) + P) % P; return r % 2 === 0 ? (r + m) % P : (r - m + P) % P }
// positions (thesis Fig. 5.2): position y holds rank POSR[y]; pos = bit-reversed nu
const POSR = [0, 3, 7, 4, 1, 6, 2, 5]
const pos = (b: number) => POSR.indexOf(b)

const CS = 30, GX = 130, GY = 20
const rowY = (y: number) => GY + y * CS
// rank order only on click 2; click 3 animates rank order → position order
const rankOrder = computed(() => props.step === 2)
const colX = (b: number) => GX + (rankOrder.value ? b : pos(b)) * CS

const tick = ref(0)
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => tick.value++, 1100) })
onUnmounted(() => clearInterval(timer))

const rs = computed(() => props.step >= 3)
const running = computed(() => props.step === 1 || props.step >= 4)
// phase 0..3 = steps completed; phase 4 = pause on the result
// click 2: the completed allgather, columns reordered; click 3: the reduce-scatter input, columns reordered back
const frozen = computed(() => props.step === 2 || props.step === 3)
// clicks 1 and 3 loop (3 steps, then a 2-tick pause on the result); click 2 holds the finished allgather
const t5 = computed(() => tick.value % 5)
const phase = computed(() => (props.step === 2 ? 3 : props.step === 3 ? 0 : running.value ? Math.min(t5.value, 3) : 0))
const exch = computed(() => (!frozen.value && running.value && t5.value < 3 ? t5.value : -1))
// restart the loop from step 0 whenever the click changes
watch(() => props.step, () => { tick.value = 0 })

function held(y: number, b: number) {
  const t = phase.value, x = pos(b)
  const g = rs.value ? S - t : t
  return x >> g === y >> g
}
function fresh(y: number, b: number) {
  if (frozen.value || rs.value || phase.value === 0) return false
  const x = pos(b), t = phase.value
  return x >> (t - 1) === ((y >> (t - 1)) ^ 1)
}
const cellOpacity = (y: number, b: number) => {
  if (!held(y, b)) return 0
  if (!rs.value) return 1
  return 0.22 + 0.78 * (2 ** phase.value) / P // contributions merged: 1, 2, 4, 8
}

// table step used by exchange k: allgather reads the table backwards
const pairs = computed(() => {
  if (exch.value < 0) return []
  const i = rs.value ? exch.value : S - 1 - exch.value
  return POSR.filter((r) => r < PI(r, i)).map((r) => {
    const a = Math.min(pos(r), pos(PI(r, i))), b = Math.max(pos(r), pos(PI(r, i)))
    return { a, b, d: b - a }
  })
})
const arc = (a: number, b: number, d: number) => {
  const y1 = rowY(a) + CS / 2, y2 = rowY(b) + CS / 2, w = 12 + d * 8
  return `M${GX - 6},${y1} C${GX - 6 - w},${y1} ${GX - 6 - w},${y2} ${GX - 6},${y2}`
}
const partners0 = [0, 1, 2].map((k) => PI(0, S - 1 - k))
// sanity: partners always sit in the sibling range
if (POSR.some((r) => [0, 1, 2].some((k) => (pos(r) >> (k + 1)) !== (pos(PI(r, S - 1 - k)) >> (k + 1)) || ((pos(r) >> k) & 1) === ((pos(PI(r, S - 1 - k)) >> k) & 1)))) console.warn('BineButterfly: position table inconsistent')

const caption = computed(() => [
  'Each rank r sits at a position pos(r): rows are ranks in position order',
  'Allgather: at step k each rank swaps its 2ᵏ blocks with its partner, a recursive doubling in position space',
  'In the user buffer (rank order) the blocks shuffle: the windows rank 0 held, {0, 3} then {0, 3, 7, 4}, are not contiguous',
  'Reduce-scatter starts from the user buffer: the input is redistributed into position order first',
  'Then the time reverse runs: the window halves at each step and partial sums merge into one block',
][Math.min(props.step, 4)])
</script>

<template>
  <div class="bb">
    <div class="top">{{ step === 2 ? 'blocks in rank order (user buffer)' : 'blocks in position order' }}</div>
    <div class="wrap">
    <svg viewBox="0 0 400 290" width="400" height="290">
      <!-- column headers: whose block -->
      <g v-for="b in P" :key="'h' + b" class="col" :style="{ transform: `translateX(${colX(b - 1)}px)` }">
        <rect x="3" :y="GY - 15" :width="CS - 6" height="11" rx="2" :style="{ fill: COLORS[b - 1] }" />
        <text :x="CS / 2" :y="GY - 6" class="chd">{{ b - 1 }}</text>
      </g>
      <!-- rows -->
      <g v-for="y in P" :key="'r' + y">
        <text x="44" :y="rowY(y - 1) + CS / 2 + 4" class="rlbl end">r = {{ POSR[y - 1] }}</text>
        <rect :x="GX" :y="rowY(y - 1)" :width="P * CS" :height="CS" class="rowbg" :class="{ me: POSR[y - 1] === 0 }" />
        <g v-for="b in P" :key="b" class="col" :style="{ transform: `translateX(${colX(b - 1)}px)` }">
          <rect x="2" :y="rowY(y - 1) + 2" :width="CS - 4" :height="CS - 4" rx="3" class="cell"
                :class="{ fresh: fresh(y - 1, b - 1) }"
                :style="{ fill: COLORS[b - 1], opacity: cellOpacity(y - 1, b - 1) }" />
        </g>
      </g>
      <!-- exchanges of the current step -->
      <path v-for="(q, k) in pairs" :key="k + '-' + q.a" :d="arc(q.a, q.b, q.d)" class="arc" />
      <text v-if="running" :x="GX + 4 * CS" :y="GY + P * CS + 20" class="hdr mid">
        {{ rs ? 'reduce-scatter' : 'allgather' }} ·
        {{ exch >= 0 ? `step ${exch}: ${rs ? 2 ** (S - 1 - exch) : 2 ** exch} block${(rs ? 2 ** (S - 1 - exch) : 2 ** exch) > 1 ? 's' : ''} each way` : rs ? 'done: every rank has its reduced block' : 'done: every rank has the whole vector' }}
      </text>
    </svg>
    <div class="side">
      <div class="hdr">rank 0 talks to</div>
      <div v-for="(q, k) in partners0" :key="k" class="pl" :class="{ on: running && !rs && exch === k }">step {{ k }}: rank {{ q }}</div>
      <div class="tiny">rank distance 3, 1, 1<br>(binomial: 4, 2, 1)</div>
    </div>
    </div>
    <div class="caption">{{ caption }}</div>
    <div class="strat" :style="{ opacity: step >= 2 ? 1 : 0 }">
      4 strategies to place the blocks: <b>send</b> · <b>permute</b> · <b>block-by-block</b> · <b>double send</b>
    </div>
  </div>
</template>

<style scoped>
.bb { display: flex; flex-direction: column; align-items: center; }
svg { overflow: visible; }
.hdr { font-size: 12px; fill: currentColor; opacity: .7; }
.hdr.mid { text-anchor: middle; }
.top { font-size: .78rem; opacity: .7; margin-left: -150px; text-align: center; }
.wrap { display: flex; align-items: flex-start; gap: 1.2rem; }
.side { margin-top: 1.4rem; display: flex; flex-direction: column; gap: .25rem; width: 150px; }
.side .hdr { font-size: .78rem; }
.chd { font-size: 9px; font-weight: 700; fill: #fff; text-anchor: middle; font-family: ui-monospace, monospace; }
.col { transition: transform .8s ease-in-out; }
.rlbl { font-size: 12px; fill: currentColor; font-family: ui-monospace, monospace; }
.rlbl.end { text-anchor: end; }
.rowbg { fill: none; stroke: var(--bb-line); }
.rowbg.me { stroke: currentColor; stroke-opacity: .55; stroke-width: 1.5; }
.cell { transition: opacity .45s; }
.cell.fresh { stroke: currentColor; stroke-width: 1.5; }
.arc { fill: none; stroke: var(--bb-arc); stroke-width: 2; }
.pl { font-size: .85rem; opacity: .7; font-family: ui-monospace, monospace; transition: opacity .3s; }
.pl.on { opacity: 1; font-weight: 700; }
.tiny { font-size: .72rem; opacity: .6; margin-top: .4rem; }
.caption { font-size: .95rem; text-align: center; min-height: 1.5rem; margin-top: .2rem; }
.strat { font-size: .8rem; opacity: .85; transition: opacity .4s; margin-top: .3rem; }
</style>

<style>
.bb { --bb-line: #e2e8f0; --bb-arc: #0f172a; }
html.dark .bb { --bb-line: #334155; --bb-arc: #e2e8f0; }
</style>
