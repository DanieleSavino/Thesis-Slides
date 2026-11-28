<script setup lang="ts">
/**
 * Work partition of the Bine butterfly over channels (thesis §5.2.3, §5.5.2, Figs. 5.3, 5.8, 5.9).
 * p = 8 blocks, 4 channels, the window of step k = 2 seen from position 0 (positions 0–3).
 * A call always consumes a whole FIFO step (one chunk), whatever it moves.
 * step = $clicks:
 *  1 slice mode, small blocks: every channel sends 4 strided pieces → 4 nearly empty steps
 *  2 pos mode, small blocks: channels own whole blocks → 1 contiguous run, 1 step
 *  3 large blocks: slice mode uses every channel; pos mode leaves 2 of 4 idle → twice the steps
 *  4 the verdict
 */
import { computed } from 'vue'

const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })

const NC = 4, P = 8
const CH = ['#2563eb', '#059669', '#d97706', '#9333ea']
const BX = 96, BW = 40, BH = 56, LX = 556, SW = 19
const WIN = [0, 1, 2, 3]
const ROWS = [{ mode: 'slice', y: 34, name: 'slice mode', sub: 'each channel: a slice of every block' },
  { mode: 'pos', y: 172, name: 'pos mode', sub: 'each channel: whole blocks' }] as const

const large = computed(() => props.step >= 3)
const B = computed(() => (large.value ? 8 : 0.4)) // block size in chunks

// FIFO steps of each channel for the window, as fill fractions
function lanes(mode: 'slice' | 'pos'): number[][] {
  const b = B.value
  return Array.from({ length: NC }, (_, c) => {
    const out: number[] = []
    if (mode === 'slice') {
      // one call per piece (block / NC), a call never spans two pieces
      for (const _y of WIN) { let rem = b / NC; while (rem > 1e-9) { out.push(Math.min(1, rem)); rem -= 1 } }
    } else {
      const own = WIN.filter((y) => Math.floor(y / (P / NC)) === c)
      let rem = own.length * b // one contiguous run
      while (rem > 1e-9) { out.push(Math.min(1, rem)); rem -= 1 }
    }
    return out
  })
}
const L = computed(() => ({ slice: lanes('slice'), pos: lanes('pos') }))
const steps = (m: 'slice' | 'pos') => Math.max(...L.value[m].map((l) => l.length))
const verdict = (m: 'slice' | 'pos') => {
  const n = steps(m)
  if (m === 'slice') return large.value ? { t: `${n} full steps, all channels`, ok: true } : { t: `${n} steps, 90% empty`, ok: false }
  return large.value ? { t: `${n} steps, 2 of 4 channels idle`, ok: false } : { t: `${n} step, full run`, ok: true }
}
const visible = (m: string) => (m === 'slice' ? props.step >= 1 : props.step >= 2)
</script>

<template>
  <div class="cs">
    <div class="size">
      <span :class="{ on: !large }">small blocks <span class="dimtxt">(0.4 chunk)</span></span>
      <span class="arrow">→</span>
      <span :class="{ on: large }">large blocks <span class="dimtxt">(8 chunks)</span></span>
    </div>
    <svg viewBox="0 0 900 290" width="900" height="290" :key="large ? 'L' : 'S'">
      <g v-for="R in ROWS" :key="R.mode" class="row" :style="{ opacity: visible(R.mode) ? 1 : 0.1 }">
        <text x="0" :y="R.y + 20" class="mname">{{ R.name }}</text>
        <text x="0" :y="R.y + 38" class="msub">{{ R.sub.split(': ')[0] }}:</text>
        <text x="0" :y="R.y + 52" class="msub">{{ R.sub.split(': ')[1] }}</text>
        <!-- blocks -->
        <g v-for="y in P" :key="y">
          <template v-if="R.mode === 'slice'">
            <rect v-for="c in NC" :key="c" :x="BX + 70 + (y - 1) * (BW + 3)" :y="R.y + (c - 1) * BH / NC" :width="BW" :height="BH / NC - 1"
                  :style="{ fill: CH[c - 1], opacity: WIN.includes(y - 1) ? 1 : 0.22 }" />
          </template>
          <rect v-else :x="BX + 70 + (y - 1) * (BW + 3)" :y="R.y" :width="BW" :height="BH"
                :style="{ fill: CH[Math.floor((y - 1) / 2)], opacity: WIN.includes(y - 1) ? 1 : 0.22 }" />
          <text :x="BX + 70 + (y - 1) * (BW + 3) + BW / 2" :y="R.y + BH + 14" class="blbl">{{ y - 1 }}</text>
        </g>
        <rect :x="BX + 66" :y="R.y - 4" :width="4 * (BW + 3) + 5" :height="BH + 8" rx="5" class="win" />
        <text :x="BX + 70 + 2 * (BW + 3)" :y="R.y + BH + 30" class="wlbl">window of step k = 2 (4 positions)</text>
        <!-- FIFO lanes -->
        <g v-for="(lane, c) in L[R.mode]" :key="c" :transform="`translate(${LX}, ${R.y + c * 24 - 6})`">
          <text x="0" y="14" class="clbl" :style="{ fill: CH[c] }">ch {{ c }}</text>
          <text v-if="!lane.length" x="36" y="14" class="idle">idle</text>
          <g v-for="(f, k) in lane" :key="k" :transform="`translate(${36 + k * SW}, 2)`">
            <rect :width="SW - 3" height="16" rx="2" class="slot" />
            <rect :width="(SW - 3) * f" height="16" rx="2" class="pop" :style="{ fill: CH[c], animationDelay: `${0.15 + k * 0.06}s` }" />
          </g>
        </g>
        <text v-if="visible(R.mode)" :x="LX + 36" :y="R.y + 4 * 24 + 8" class="verdict" :class="verdict(R.mode).ok ? 'ok' : 'bad'">
          {{ verdict(R.mode).ok ? '✓' : '✗' }} {{ verdict(R.mode).t }}
        </text>
      </g>
      <text :x="LX + 36" y="20" class="hdr">FIFO steps per channel (1 call = 1 full step)</text>
    </svg>
    <div class="banner" :style="{ opacity: step >= 4 ? 1 : 0 }">
      Pos mode below <b>n<sub>c</sub> · S</b> per block (S = 16 KiB, measured), slice mode above:
      slice wastes FIFO steps, pos wastes channels → <b>neither moves a window as full chunks on every channel</b>
    </div>
  </div>
</template>

<style scoped>
.cs { display: flex; flex-direction: column; align-items: center; }
svg { overflow: visible; }
.size { display: flex; gap: .6rem; font-size: .85rem; margin-bottom: .3rem; }
.size > span { opacity: .4; transition: opacity .4s; }
.size > span.on { opacity: 1; font-weight: 700; }
.size .arrow { opacity: .4; }
.dimtxt { font-weight: 400; opacity: .7; }
.row { transition: opacity .4s; }
.mname { font-size: 17px; font-weight: 700; fill: currentColor; }
.msub { font-size: 11.5px; fill: currentColor; opacity: .65; }
.blbl { font-size: 10px; fill: currentColor; opacity: .6; text-anchor: middle; font-family: ui-monospace, monospace; }
.win { fill: none; stroke: currentColor; stroke-width: 2; stroke-dasharray: 5 3; }
.wlbl { font-size: 11px; fill: currentColor; opacity: .7; text-anchor: middle; }
.hdr { font-size: 12px; fill: currentColor; opacity: .7; }
.clbl { font-size: 12px; font-weight: 700; font-family: ui-monospace, monospace; }
.idle { font-size: 12px; fill: currentColor; opacity: .5; font-style: italic; }
.slot { fill: none; stroke: currentColor; stroke-opacity: .35; }
.pop { opacity: 0; animation: pop .25s ease-out forwards; }
@keyframes pop { to { opacity: 1; } }
.verdict { font-size: 13.5px; font-weight: 700; }
.verdict.ok { fill: var(--cs-ok); } .verdict.bad { fill: var(--cs-bad); }
.banner { font-size: .9rem; text-align: center; transition: opacity .4s; margin-top: .2rem; }
</style>

<style>
.cs { --cs-ok: #059669; --cs-bad: #dc2626; }
html.dark .cs { --cs-ok: #34d399; --cs-bad: #f87171; }
</style>
