<script setup lang="ts">
/**
 * NCCL ring broadcast, pipelined (thesis §2.2.1, Eq. 2.4; §2.2.3, Eq. 2.6), p = 8, root 0, k = 4 chunks.
 * The ring of a broadcast is a chain from the root: chunk c is on link i → i+1 at slot c + i.
 * step = $clicks:
 *  0 the chain, vector split into k chunks at the root
 *  1 pipeline running (loops): p + k − 2 slots of n/k bytes
 *  2 latency term: the first chunk needs p − 1 slots → (p + k − 2)α grows with p
 *  3 bandwidth term: every link busy at every slot → ≈ nβ, independent of p
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })

const P = 8, K = 4, SLOTS = P + K - 2
const COLORS = ['#2563eb', '#16a34a', '#ea580c', '#dc2626', '#9333ea', '#0891b2', '#ca8a04', '#db2777']
const CHUNK = ['#2563eb', '#9333ea', '#db2777', '#ca8a04']

const tick = ref(0)
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => tick.value++, 750) })
onUnmounted(() => clearInterval(timer))
watch(() => props.step, () => { tick.value = 0 })

// slot 1..SLOTS, then 2 idle ticks; before click 1 nothing moves
const slot = computed(() => (props.step >= 1 ? (tick.value % (SLOTS + 2)) + 1 : 0))
// chunk on link i (i → i+1) at the current slot
function onLink(i: number) {
  const c = slot.value - 1 - i
  return slot.value >= 1 && slot.value <= SLOTS && c >= 0 && c < K ? c : -1
}
// chunks a rank holds after the current slot
function held(r: number) {
  if (r === 0) return K
  if (slot.value < 1) return 0
  const s = Math.min(slot.value, SLOTS)
  return Math.max(0, Math.min(K, s - (r - 1)))
}

const X0 = 40, DX = 108, Y = 58
const px = (r: number) => X0 + r * DX
</script>

<template>
  <div class="rp">
    <svg viewBox="0 0 840 120" width="840" height="120">
      <defs>
        <marker v-for="(c, k) in CHUNK" :id="`rp-a${k}`" :key="k" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" :fill="c" />
        </marker>
      </defs>
      <g v-for="i in P - 1" :key="'l' + i">
        <line :x1="px(i - 1) + 17" :x2="px(i) - 17" :y1="Y" :y2="Y" class="link" :class="{ act: onLink(i - 1) >= 0 }"
              :style="onLink(i - 1) >= 0 ? { stroke: CHUNK[onLink(i - 1)] } : {}"
              :marker-end="onLink(i - 1) >= 0 ? `url(#rp-a${onLink(i - 1)})` : undefined" />
      </g>
      <g v-for="r in P" :key="r" :transform="`translate(${px(r - 1)},${Y})`">
        <circle r="15" :style="{ fill: COLORS[r - 1] }" :class="{ root: r === 1 }" class="node" />
        <text dy="0.35em" class="nlbl">{{ r - 1 }}</text>
        <rect v-for="c in K" :key="c" :x="-19 + (c - 1) * 10" y="22" width="8" height="12" rx="1.5" class="blk"
              :style="held(r - 1) >= c ? { fill: CHUNK[c - 1], stroke: 'none' } : {}" />
      </g>
      <text :x="px(0)" y="18" class="ax mid">root</text>
    </svg>

    <div class="clock" :style="{ opacity: step >= 1 ? 1 : 0 }">
      slot <b>{{ Math.min(slot, SLOTS) }}</b> / p + k − 2 = {{ SLOTS }} · each slot moves n/k = n/{{ K }} on every busy link
    </div>

    <div class="formula">
      <span class="t">T</span> =
      <span class="term lat" :class="{ hi: step === 2, on: step >= 2 }">(p + k − 2) α</span> +
      <span class="term bw" :class="{ hi: step === 3, on: step >= 3 }">nβ + (p − 2) <span class="frac">n/k</span> β</span>
    </div>
    <div class="why">
      <div :style="{ opacity: step >= 2 ? 1 : 0 }" class="lat-c">latency: the first chunk needs p − 1 slots → linear in p</div>
      <div :style="{ opacity: step >= 3 ? 1 : 0 }" class="bw-c">bandwidth: all links busy at once → ≈ nβ for large k, independent of p</div>
      <div :style="{ opacity: step >= 3 ? 1 : 0 }" class="red">reduce: the same chain reversed, same cost</div>
    </div>
  </div>
</template>

<style scoped>
.rp { display: flex; flex-direction: column; align-items: center; }
svg { overflow: visible; }
.link { stroke: currentColor; stroke-opacity: .25; stroke-width: 2; }
.link.act { stroke-opacity: 1; stroke-width: 4; }
.node.root { stroke: currentColor; stroke-width: 3; }
.nlbl { font-size: 13px; font-weight: 700; text-anchor: middle; fill: #fff; font-family: ui-monospace, monospace; }
.blk { fill: none; stroke: currentColor; stroke-opacity: .3; stroke-width: .8; transition: fill .25s; }
.ax { font-size: 11px; fill: currentColor; opacity: .65; }
.ax.mid { text-anchor: middle; }
.clock { font-size: .85rem; opacity: .85; margin-top: .2rem; transition: opacity .4s; }
.clock b { display: inline-block; min-width: 1.3em; text-align: right; }
.formula { margin-top: 1.1rem; font-size: 1.45rem; font-family: 'KaTeX_Main', 'Times New Roman', serif; }
.t { font-style: italic; }
.term { padding: .1rem .35rem; border-radius: 6px; transition: background .4s, color .4s; }
.term.lat.on { color: var(--rp-lat); } .term.bw.on { color: var(--rp-bw); }
.term.lat.hi { background: var(--rp-lat-bg); } .term.bw.hi { background: var(--rp-bw-bg); }
.frac { font-size: .9em; }
.why { margin-top: .6rem; display: flex; flex-direction: column; align-items: center; gap: .2rem; font-size: .9rem; font-weight: 600; }
.why > div { transition: opacity .4s; }
.lat-c { color: var(--rp-lat); } .red { font-weight: 400; opacity: .8; margin-top: .4rem; } .bw-c { color: var(--rp-bw); }
</style>

<style>
.rp { --rp-lat: #c2410c; --rp-bw: #2563eb; --rp-lat-bg: #ffedd5; --rp-bw-bg: #dbeafe; }
html.dark .rp { --rp-lat: #fb923c; --rp-bw: #60a5fa; --rp-lat-bg: #431407; --rp-bw-bg: #1e3a5f; }
</style>
