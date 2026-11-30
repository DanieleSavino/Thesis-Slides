<script setup lang="ts">
/**
 * Ring allreduce = reduce-scatter + allgather (thesis §2.2.1, Eqs. 2.1–2.3, Table 2.5), p = 8.
 * Rows = ranks, columns = blocks of n/p. Cell shade = how many ranks' contributions it already sums.
 * step = $clicks:
 *  1 reduce-scatter (loops): step t, rank r sends block r − t to r + 1, which adds it → r ends with block r + 1 fully reduced
 *  2 allgather (loops, from the reduce-scatter result): the reduced blocks travel the same ring
 *  3 costs: ring vs butterfly (same bandwidth term, log₂p instead of p − 1 steps)
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })
const P = 8
const COLORS = ['#2563eb', '#16a34a', '#ea580c', '#dc2626', '#9333ea', '#0891b2', '#ca8a04', '#db2777']
const mod = (x: number) => ((x % P) + P) % P

// precompute states: rs[t] / ag[t] = counts after t steps; changed cells per step
type State = { c: number[][]; hot: Set<string> }
function run() {
  let c = Array.from({ length: P }, () => Array(P).fill(1))
  const rs: State[] = [{ c, hot: new Set() }]
  for (let t = 0; t < P - 1; t++) {
    const n = c.map((row) => [...row]); const hot = new Set<string>()
    for (let r = 0; r < P; r++) { const b = mod(r - t), to = mod(r + 1); n[to][b] = c[to][b] + c[r][b]; hot.add(`${to},${b}`) }
    c = n; rs.push({ c, hot })
  }
  const ag: State[] = [rs[P - 1]]
  for (let t = 0; t < P - 1; t++) {
    const n = c.map((row) => [...row]); const hot = new Set<string>()
    for (let r = 0; r < P; r++) { const b = mod(r + 1 - t), to = mod(r + 1); n[to][b] = P; hot.add(`${to},${b}`) }
    c = n; ag.push({ c, hot })
  }
  return { rs, ag }
}
const { rs, ag } = run()

const tick = ref(0)
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => tick.value++, 750) })
onUnmounted(() => clearInterval(timer))
watch(() => props.step, () => { tick.value = 0 })

const PERIOD = P + 1 // 7 steps + 2 pause frames (frames 0..8)
const phase = computed(() => (props.step === 1 ? 'rs' : props.step === 2 ? 'ag' : props.step >= 3 ? 'done' : 'start'))
const t = computed(() => Math.min(tick.value % (PERIOD + 1), P - 1))
const state = computed<State>(() => {
  if (phase.value === 'start') return rs[0]
  if (phase.value === 'rs') return rs[t.value]
  if (phase.value === 'ag') return ag[t.value]
  return ag[P - 1]
})
const fill = (r: number, b: number) => {
  const k = state.value.c[r][b]
  return { background: COLORS[b], opacity: 0.12 + 0.88 * ((k - 1) / (P - 1)) }
}
const full = (r: number, b: number) => state.value.c[r][b] === P
</script>

<template>
  <div class="ra">
    <div class="gridwrap">
      <div class="phase">
        <span :class="{ on: phase === 'rs' }">reduce-scatter</span> →
        <span :class="{ on: phase === 'ag' }">allgather</span>
        <span class="stepc" :style="{ opacity: phase === 'rs' || phase === 'ag' ? 1 : 0 }">step {{ t }}/{{ P - 1 }}</span>
      </div>
      <div class="grid">
        <div class="hdr" />
        <div v-for="b in P" :key="'h' + b" class="hdr">{{ b - 1 }}</div>
        <template v-for="r in P" :key="r">
          <div class="rk" :style="{ background: COLORS[r - 1] }">{{ r - 1 }}</div>
          <div v-for="b in P" :key="b" class="cell" :class="{ full: full(r - 1, b - 1), hot: state.hot.has(`${r - 1},${b - 1}`) && phase !== 'done' }">
            <i :style="fill(r - 1, b - 1)" />
          </div>
        </template>
      </div>
      <div class="cap">rows = ranks · columns = blocks of n/p · shade = contributions summed</div>
    </div>

    <div class="side">
      <div class="ph" :class="{ hide: step < 1 }">
        <b>Reduce-scatter</b>: p − 1 steps, send n/p, add it → rank r owns block r + 1
        <div class="f">(p − 1) α + <sup>p−1</sup>⁄<sub>p</sub> nβ</div>
      </div>
      <div class="ph" :class="{ hide: step < 2 }">
        <b>Allgather</b>: the reduced blocks travel the same ring
        <div class="f">(p − 1) α + <sup>p−1</sup>⁄<sub>p</sub> nβ</div>
      </div>
      <table :class="{ hide: step < 3 }">
        <thead><tr><th>allreduce</th><th>latency</th><th>bandwidth</th></tr></thead>
        <tbody>
          <tr class="rg"><td>Ring</td><td>2(p − 1) α</td><td>2 <sup>p−1</sup>⁄<sub>p</sub> nβ</td></tr>
          <tr class="bf"><td>Butterfly</td><td>2 log₂p α</td><td>2 <sup>p−1</sup>⁄<sub>p</sub> nβ</td></tr>
        </tbody>
      </table>
      <div class="key" :class="{ hide: step < 3 }">both bandwidth-optimal; the butterfly only cuts the steps</div>
    </div>
  </div>
</template>

<style scoped>
.ra { display: flex; justify-content: center; align-items: center; gap: 2.5rem; }
.gridwrap { display: flex; flex-direction: column; align-items: center; }
.phase { font-size: .9rem; margin-bottom: .3rem; }
.phase span { opacity: .45; transition: opacity .3s; font-weight: 700; }
.phase span.on { opacity: 1; color: var(--ra-acc); }
.phase .stepc { opacity: 1; font-weight: 400; margin-left: .6rem; font-family: ui-monospace, monospace; font-size: .8rem; }
.grid { display: grid; grid-template-columns: 26px repeat(8, 26px); gap: 3px; }
.hdr { font-size: .65rem; text-align: center; opacity: .6; font-family: ui-monospace, monospace; }
.rk { width: 22px; height: 22px; border-radius: 50%; color: #fff; font-size: .7rem; font-weight: 700; display: flex; align-items: center; justify-content: center; font-family: ui-monospace, monospace; align-self: center; }
.cell { width: 26px; height: 22px; border-radius: 3px; border: 1px solid var(--ra-line); position: relative; overflow: hidden; }
.cell i { position: absolute; inset: 0; transition: opacity .3s; }
.cell.full { border: 2px solid currentColor; }
.cell.hot { outline: 2px solid var(--ra-acc); outline-offset: 1px; }
.cap { font-size: .68rem; opacity: .65; margin-top: .3rem; }
.side { display: flex; flex-direction: column; gap: .8rem; max-width: 470px; }
.hide { opacity: 0; }
.ph, table, .key { transition: opacity .4s; }
.ph { font-size: .85rem; }
.f { font-family: 'KaTeX_Main', 'Times New Roman', serif; font-size: 1.1rem; margin-top: .15rem; }
table { border-collapse: collapse; }
th { font-size: .72rem; font-weight: 600; opacity: .65; text-align: left; padding: .1rem .5rem; }
td { font-family: 'KaTeX_Main', 'Times New Roman', serif; font-size: 1rem; padding: .25rem .5rem; border-top: 1px solid var(--ra-line); }
td:first-child { font-family: inherit; font-weight: 700; font-size: .85rem; }
tr.rg td:first-child { color: var(--ra-ring); } tr.bf td:first-child { color: var(--ra-bf); }
.key { font-size: .82rem; font-weight: 600; }
</style>

<style>
.ra { --ra-acc: #d97706; --ra-line: #e2e8f0; --ra-ring: #c2410c; --ra-bf: #2563eb; }
html.dark .ra { --ra-acc: #f59e0b; --ra-line: #334155; --ra-ring: #fb923c; --ra-bf: #60a5fa; }
</style>
