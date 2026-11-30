<script setup lang="ts">
/**
 * NCCL channels, reduced to the two properties that matter here (thesis §3.3, §3.8, §7.1):
 * each channel = one thread block working on its own slice, with its own connections.
 * step = $clicks:
 *  0 channels at work
 *  1 the slice is fixed by the host before the kernel (CBD): no repartition between steps
 *  2 the connections are created once, at communicator init
 */
withDefaults(defineProps<{ step?: number }>(), { step: 0 })

const NC = 4
const CH = ['#2563eb', '#059669', '#d97706', '#9333ea']
const X0 = 40, X1 = 860, VY = 30, VH = 26
const LY = (c: number) => 100 + c * 46
const SW = (X1 - X0 - 3 * 8) / NC
const WX0 = 250, WX1 = 640
</script>

<template>
  <div class="cm">
    <svg viewBox="0 0 900 270" width="900" height="270">
      <text :x="X0" :y="VY - 10" class="lbl">data vector: one slice per channel</text>
      <text :x="X1" :y="VY - 10" class="lbl lock end" :style="{ opacity: step >= 1 ? 1 : 0 }">split once by the host, before the kernel 🔒</text>
      <g v-for="c in NC" :key="'s' + c">
        <rect :x="X0 + (c - 1) * (SW + 8)" :y="VY" :width="SW" :height="VH" rx="4" :style="{ fill: CH[c - 1] }"
              class="slice" :class="{ conn: step >= 1 }" />
        <text :x="X0 + (c - 1) * (SW + 8) + SW / 2" :y="VY + VH / 2 + 4" class="slbl">slice {{ c - 1 }}</text>
      </g>

      <g v-for="c in NC" :key="c">
        <rect :x="X0" :y="LY(c - 1) - 15" width="200" height="30" rx="6" class="block"
              :style="{ stroke: CH[c - 1], fill: `color-mix(in srgb, ${CH[c - 1]} 14%, var(--cm-bg))` }" />
        <text :x="X0 + 100" :y="LY(c - 1) + 4" class="btxt">channel {{ c - 1 }} · block {{ c - 1 }}</text>
        <line :x1="WX0" :y1="LY(c - 1)" :x2="WX1" :y2="LY(c - 1)" class="wire" :class="{ conn: step >= 2 }" />
        <rect v-for="k in 3" :key="k" :x="WX0" :y="LY(c - 1) - 6" width="22" height="12" rx="2" class="chunk"
              :style="{ fill: CH[c - 1], animationDelay: `${(k - 1) * 0.6 + (c - 1) * 0.15}s` }" />
        <rect :x="WX1" :y="LY(c - 1) - 13" width="90" height="26" rx="5" class="peer" :class="{ conn: step >= 2 }" />
        <text :x="WX1 + 45" :y="LY(c - 1) + 4" class="ptxt">peer(s)</text>
      </g>
      <text :x="(WX0 + WX1) / 2" :y="LY(0) - 22" class="lbl mid">connections</text>
      <text :x="WX1 + 45" :y="LY(0) - 22" class="lbl mid lock" :style="{ opacity: step >= 2 ? 1 : 0 }">fixed at init 🔒</text>
    </svg>
    <div class="caption">
      {{ step >= 2
        ? 'Connections are created once, at init: every partner of every step must be connected up front'
        : step >= 1
          ? 'The slice of a channel never changes during the collective, even if the window of a step does'
          : 'A channel = one thread block, its own slice, its own connections: channels run in parallel' }}
    </div>
  </div>
</template>

<style scoped>
.cm { display: flex; flex-direction: column; align-items: center; }
svg { overflow: visible; }
.lbl { font-size: 13px; fill: currentColor; opacity: .65; }
.lbl.mid { text-anchor: middle; transition: opacity .4s; }
.lbl.lock { opacity: 1; fill: var(--cm-lock); font-weight: 700; transition: opacity .4s; }
.lbl.end { text-anchor: end; }
.slice { stroke: transparent; stroke-width: 2.5; transition: stroke .4s; }
.slice.conn { stroke: var(--cm-lock); }
.slbl { font-size: 12px; fill: #fff; font-weight: 700; text-anchor: middle; font-family: ui-monospace, monospace; }
.block { stroke-width: 2.5; }
.btxt { font-size: 13px; font-weight: 600; text-anchor: middle; fill: currentColor; }
.chunk { transform-box: fill-box; animation: flow 1.8s linear infinite; opacity: 0; }
@keyframes flow {
  0% { transform: translateX(0); opacity: 0; }
  10% { opacity: 1; }
  85% { opacity: 1; }
  100% { transform: translateX(360px); opacity: 0; }
}
.wire { stroke: currentColor; stroke-opacity: .3; stroke-width: 2; transition: stroke .4s; }
.wire.conn { stroke: var(--cm-lock); stroke-opacity: 1; stroke-width: 3; }
.peer { fill: var(--cm-bg); stroke: currentColor; stroke-opacity: .4; stroke-width: 1.5; transition: stroke .4s; }
.peer.conn { stroke: var(--cm-lock); stroke-opacity: 1; stroke-width: 2.5; }
.ptxt { font-size: 12px; text-anchor: middle; fill: currentColor; }
.caption { font-size: .95rem; min-height: 1.5rem; opacity: .9; text-align: center; }
</style>

<style>
.cm { --cm-bg: #ffffff; --cm-lock: #dc2626; }
html.dark .cm { --cm-bg: #121212; --cm-lock: #f87171; }
</style>
