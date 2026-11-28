<script setup lang="ts">
/**
 * Simple vs LL (vs LL128): how data and synchronisation share a slot (thesis §3.6).
 * step = $clicks:
 *  1 Simple: data fills the slot, then fence, then the counter → receiver reads the whole slot
 *  2 LL: 4 B data + 4 B flag in every 8-byte store → receiver reads each word as it lands
 *  3 LL128: 128-byte lines = 120 B data + 8 B flag, stored atomically (NVLink) → receiver reads line by line
 *  4 payload efficiency: Simple 100%, LL 50%, LL128 120/128
 * Click the diagram to replay.
 */
import { ref } from 'vue'

withDefaults(defineProps<{ step?: number }>(), { step: 0 })
const replay = ref(0)

const N = 16, CW = 25, SX = 250
const cx = (i: number) => SX + i * CW
const YS = 40, YL = 132, Y8 = 228
const d = (t: number) => ({ animationDelay: `${t}s` })

const BARS = [
  { name: 'Simple', pct: 100, note: 'separate flag + fence' },
  { name: 'LL', pct: 50, note: '4 B data + 4 B flag' },
  { name: 'LL128', pct: 93.75, note: '120 B data + 8 B flag per 128 B line' },
]
</script>

<template>
  <div class="pc" @click="replay++">
    <svg viewBox="0 0 900 285" width="900" height="285" :key="replay">
      <!-- ===== Simple ===== -->
      <g :style="{ opacity: step >= 1 ? 1 : 0.15 }" class="row">
        <text x="40" :y="YS + 5" class="name simple">Simple</text>
        <rect x="140" :y="YS - 16" width="80" height="32" rx="6" class="box" />
        <text x="180" :y="YS + 5" class="btxt">sender</text>
        <rect v-for="i in N" :key="'s' + i" :x="cx(i - 1)" :y="YS - 13" :width="CW - 3" height="26" rx="2" class="cell" />
        <template v-if="step >= 1">
          <rect v-for="i in N" :key="'sd' + i" :x="cx(i - 1)" :y="YS - 13" :width="CW - 3" height="26" rx="2"
                class="pop data" :style="d(0.2 + (i - 1) * 0.05)" />
          <!-- fence -->
          <line :x1="SX + N * CW + 6" :y1="YS - 22" :x2="SX + N * CW + 6" :y2="YS + 22" class="pop fence" :style="d(1.15)" />
          <text :x="SX + N * CW + 6" :y="YS - 28" class="pop tiny fencet" :style="d(1.15)">fence</text>
          <!-- counter -->
          <rect :x="SX + N * CW + 20" :y="YS - 13" width="44" height="26" rx="3" class="pop flag" :style="d(1.4)" />
          <text :x="SX + N * CW + 42" :y="YS + 4" class="pop tiny ftxt" :style="d(1.4)">head++</text>
          <rect x="730" :y="YS - 16" width="90" height="32" rx="6" class="pop recv" :style="d(1.65)" />
        </template>
        <rect x="730" :y="YS - 16" width="90" height="32" rx="6" class="box hollow" />
        <text x="775" :y="YS + 5" class="btxt">receiver</text>
        <text :x="SX" :y="YS + 36" class="note" :style="{ opacity: step >= 1 ? 1 : 0 }">
          data → fence → flag: the receiver waits for the flag, then reads the whole slot
        </text>
      </g>

      <!-- ===== LL ===== -->
      <g :style="{ opacity: step >= 2 ? 1 : 0.15 }" class="row">
        <text x="40" :y="YL + 5" class="name ll">LL</text>
        <rect x="140" :y="YL - 16" width="80" height="32" rx="6" class="box" />
        <text x="180" :y="YL + 5" class="btxt">sender</text>
        <rect v-for="i in N" :key="'l' + i" :x="cx(i - 1)" :y="YL - 13" :width="CW - 3" height="26" rx="2" class="cell" />
        <template v-if="step >= 2">
          <template v-for="k in N / 2" :key="'p' + k">
            <rect :x="cx(2 * (k - 1))" :y="YL - 13" :width="CW - 3" height="26" rx="2" class="pop data" :style="d(0.2 + (k - 1) * 0.12)" />
            <rect :x="cx(2 * k - 1)" :y="YL - 13" :width="CW - 3" height="26" rx="2" class="pop flag" :style="d(0.2 + (k - 1) * 0.12)" />
            <text :x="cx(2 * (k - 1)) + CW - 1" :y="YL + 28" class="pop tick" :style="d(0.3 + (k - 1) * 0.12)">✓</text>
          </template>
          <rect x="730" :y="YL - 16" width="90" height="32" rx="6" class="pop recv" :style="d(0.3)" />
        </template>
        <rect x="730" :y="YL - 16" width="90" height="32" rx="6" class="box hollow" />
        <text x="775" :y="YL + 5" class="btxt">receiver</text>
        <text :x="SX" :y="YL + 46" class="note" :style="{ opacity: step >= 2 ? 1 : 0 }">
          every 8-byte store = 4 B data + 4 B flag: the receiver polls the flags, no fence
        </text>
      </g>

      <!-- ===== LL128 ===== -->
      <g :style="{ opacity: step >= 3 ? 1 : 0.15 }" class="row">
        <text x="40" :y="Y8 + 5" class="name ll128">LL128</text>
        <rect x="140" :y="Y8 - 16" width="80" height="32" rx="6" class="box" />
        <text x="180" :y="Y8 + 5" class="btxt">sender</text>
        <rect v-for="i in N" :key="'h' + i" :x="cx(i - 1)" :y="Y8 - 13" :width="CW - 3" height="26" rx="2" class="cell" />
        <template v-if="step >= 3">
          <rect v-for="i in N - 1" :key="'hd' + i" :x="cx(i - 1)" :y="Y8 - 13" :width="CW - 3" height="26" rx="2"
                class="pop data" :style="d(0.25)" />
          <rect :x="cx(N - 1)" :y="Y8 - 13" :width="CW - 3" height="26" rx="2" class="pop flag" :style="d(0.25)" />
          <path :d="`M${cx(0)},${Y8 + 18} v5 H${cx(N - 1) + CW - 3} v-5`" class="pop brace" :style="d(0.35)" />
          <text :x="cx(N - 1) + CW / 2" :y="Y8 + 36" class="pop tick" :style="d(0.4)">✓</text>
          <rect x="730" :y="Y8 - 16" width="90" height="32" rx="6" class="pop recv" :style="d(0.45)" />
        </template>
        <rect x="730" :y="Y8 - 16" width="90" height="32" rx="6" class="box hollow" />
        <text x="775" :y="Y8 + 5" class="btxt">receiver</text>
        <text :x="SX" :y="Y8 + 52" class="note" :style="{ opacity: step >= 3 ? 1 : 0 }">
          one 128-byte line = 120 B data + 8 B flag, written atomically (NVLink): no fence, few flags
        </text>
      </g>

      <!-- legend -->
      <g class="legend">
        <rect x="600" y="-18" width="12" height="12" rx="2" class="data" /><text x="617" y="-8" class="tiny">data</text>
        <rect x="660" y="-18" width="12" height="12" rx="2" class="flag" /><text x="677" y="-8" class="tiny">flag / counter</text>
      </g>
    </svg>

    <div class="bars" :style="{ opacity: step >= 4 ? 1 : 0 }">
      <div v-for="b in BARS" :key="b.name" class="bar">
        <div class="bname">{{ b.name }}</div>
        <div class="track"><div class="fill" :class="b.name.toLowerCase()" :style="{ width: step >= 4 ? b.pct + '%' : '0%' }" /></div>
        <div class="bpct"><b>{{ b.pct }}%</b> payload · <span class="opacity-70">{{ b.note }}</span></div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pc { display: flex; flex-direction: column; align-items: center; cursor: pointer; }
svg { overflow: visible; }
.row { transition: opacity .4s; }
.name { font-size: 18px; font-weight: 700; }
.name.simple { fill: var(--pc-simple); }
.name.ll { fill: var(--pc-ll); }
.name.ll128 { fill: var(--pc-ll128); }
.brace { fill: none; stroke: var(--pc-recvt); stroke-width: 1.5; }
.box { fill: var(--pc-bg); stroke: currentColor; stroke-opacity: .45; stroke-width: 1.5; }
.box.hollow { fill: none; }
.btxt { font-size: 13px; text-anchor: middle; fill: currentColor; }
.cell { fill: none; stroke: currentColor; stroke-opacity: .25; stroke-width: 1.2; }
.data { fill: var(--pc-data); }
.flag { fill: var(--pc-flag); }
.recv { fill: var(--pc-recv); }
.fence { stroke: var(--pc-fence); stroke-width: 4; }
.fencet { fill: var(--pc-fence); text-anchor: middle; font-weight: 700; }
.ftxt { fill: #fff; text-anchor: middle; font-weight: 700; font-size: 10px; }
.tiny { font-size: 11px; fill: currentColor; }
.tick { font-size: 13px; fill: var(--pc-recvt); text-anchor: middle; font-weight: 700; }
.note { font-size: 13px; fill: currentColor; opacity: .7; transition: opacity .4s; }
.pop { opacity: 0; animation: pop .25s ease-out forwards; }
@keyframes pop { to { opacity: 1; } }
.bars { width: 820px; display: flex; flex-direction: column; gap: .35rem; transition: opacity .4s; margin-top: .9rem; }
.bar { display: grid; grid-template-columns: 70px 260px 1fr; align-items: center; gap: .8rem; font-size: .85rem; }
.bname { font-weight: 700; }
.track { height: 14px; border-radius: 7px; background: var(--pc-track); overflow: hidden; }
.fill { height: 100%; border-radius: 7px; transition: width .9s ease-out; background: var(--pc-data); }
.fill.ll { background: var(--pc-ll); }
.fill.ll128 { background: var(--pc-ll128); }
</style>

<style>
.pc { --pc-simple: #2563eb; --pc-ll: #d97706; --pc-ll128: #059669; --pc-data: #2563eb; --pc-flag: #d97706;
      --pc-fence: #dc2626; --pc-recv: #bbf7d0; --pc-recvt: #059669; --pc-bg: #ffffff; --pc-track: #e2e8f0; }
html.dark .pc { --pc-simple: #60a5fa; --pc-ll: #f59e0b; --pc-ll128: #34d399; --pc-data: #3b82f6; --pc-flag: #f59e0b;
      --pc-fence: #f87171; --pc-recv: #065f46; --pc-recvt: #34d399; --pc-bg: #121212; --pc-track: #1e293b; }
</style>
