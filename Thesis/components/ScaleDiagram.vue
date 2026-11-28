<script setup lang="ts">
/** Two scale-up domains (fat NVLink) joined by a thin, shared scale-out network. step = $clicks. */
withDefaults(defineProps<{ step?: number }>(), { step: 0 })

const DOM = [{ x: 30, label: 'Group A' }, { x: 500, label: 'Group B' }]
const DW = 290
const gpus = [0, 1, 2, 3]
const gx = (d: number, i: number) => DOM[d].x + 45 + i * 67
</script>

<template>
  <svg class="sd" viewBox="0 0 820 330" width="820" height="330">
    <!-- scale-up domains -->
    <g v-for="(d, k) in DOM" :key="k">
      <rect :x="d.x" y="10" :width="DW" height="190" rx="10" class="dom" />
      <text :x="d.x + DW / 2" y="34" class="title">Scale-up domain · {{ d.label }}</text>
      <rect :x="d.x + 30" y="50" :width="DW - 60" height="26" rx="4" class="switch" />
      <text :x="d.x + DW / 2" y="67" class="swlabel">NVSwitch</text>
      <g v-for="i in gpus" :key="i">
        <line :x1="gx(k, i)" :x2="gx(k, i)" y1="76" y2="122" class="nvlink" />
        <rect :x="gx(k, i) - 16" y="122" width="32" height="32" rx="4" class="gpu" />
        <text :x="gx(k, i)" y="142" class="gpulabel">GPU</text>
      </g>
      <text :x="d.x + DW / 2" y="182" class="bw up">~900 GB/s per GPU</text>
    </g>

    <!-- scale-out -->
    <g class="fade" :style="{ opacity: step >= 1 ? 1 : 0 }">
      <line v-for="(d, k) in DOM" :key="k" :x1="d.x + DW / 2" :x2="d.x + DW / 2" y1="200" y2="252" class="out" />
      <rect x="120" y="252" width="580" height="40" rx="8" class="net" />
      <text x="410" y="277" class="netlabel">Scale-out network · InfiniBand / Ethernet</text>
      <text x="410" y="316" class="bw down">50–100 GB/s per GPU · shared · often oversubscribed</text>
    </g>

    <!-- gap badge -->
    <g class="fade" :style="{ opacity: step >= 2 ? 1 : 0 }">
      <text x="410" y="105" class="gap">9–18×</text>
      <text x="410" y="128" class="gapsub">less bandwidth</text>
      <text x="410" y="144" class="gapsub">per GPU</text>
    </g>
  </svg>
</template>

<style scoped>
.sd { overflow: visible; max-width: 100%; }
.dom { fill: var(--sd-dom); stroke: currentColor; stroke-opacity: .12; }
.title { font-size: 15px; font-weight: 700; text-anchor: middle; fill: currentColor; }
.switch { fill: var(--sd-navy); }
.swlabel { fill: #fff; font-size: 12px; font-weight: 700; text-anchor: middle; }
.nvlink { stroke: var(--sd-up); stroke-width: 7; }
.gpu { fill: var(--sd-navy); }
.gpulabel { fill: #fff; font-size: 10px; text-anchor: middle; font-weight: 700; }
.bw { font-size: 15px; font-weight: 700; text-anchor: middle; }
.bw.up { fill: var(--sd-up); }
.bw.down { fill: var(--sd-x); }
.out { stroke: var(--sd-x); stroke-width: 2; stroke-dasharray: 5 4; }
.net { fill: none; stroke: var(--sd-x); stroke-width: 2; }
.netlabel { font-size: 14px; font-weight: 700; text-anchor: middle; fill: currentColor; }
.gap { font-size: 40px; font-weight: 800; text-anchor: middle; fill: var(--sd-x); }
.gapsub { font-size: 13px; text-anchor: middle; fill: currentColor; opacity: .75; }
.fade { transition: opacity .6s; }
</style>

<style>
.sd { --sd-dom: #f1f5f9; --sd-navy: #1f4560; --sd-up: #0ea5e9; --sd-x: #dc2626; }
html.dark .sd { --sd-dom: #1e293b; --sd-navy: #0b1d31; --sd-up: #38bdf8; --sd-x: #f87171; }
</style>
