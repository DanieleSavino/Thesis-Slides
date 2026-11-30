<script setup lang="ts">
/**
 * How native PAT works (thesis §3.11; S. Jeaugey, arXiv:2506.20252), allgather on p = 8.
 * PAT is a Bruck-style (binomial) butterfly, farthest dimension first: at step k rank r sends
 * everything it holds to r − 2^(s−1−k). The data per step doubles (allgather) / halves (reduce-scatter),
 * while a slot of the NCCL FIFO has a fixed size → leads to the packing of the next slide.
 * step = $clicks:
 *  1–3 the three steps; the bar of step k appears with it (1, 2, 4 blocks)
 *  4   the fixed-size slot overlaid on the bars: too big for step 0, too small for step 2
 */
import AllgatherSim from './AllgatherSim.vue'

withDefaults(defineProps<{ step?: number }>(), { step: 0 })

const STEPS = [
  { k: 0, dist: 4, blocks: 1 },
  { k: 1, dist: 2, blocks: 2 },
  { k: 2, dist: 1, blocks: 4 },
]
const BW = 46 // px per block
const SLOT = 2 // blocks per slot (illustrative)
</script>

<template>
  <div class="ph">
    <AllgatherSim :algos="['bruck']" :step="Math.min(step, 3)" />

    <div class="bars">
      <div class="h">Data sent per step <span class="sub">allgather: doubles · reduce-scatter: the same steps reversed, halves</span></div>
      <div v-for="S in STEPS" :key="S.k" class="row" :class="{ hide: step < S.k + 1 }">
        <span class="lbl">step {{ S.k }} · distance {{ S.dist }}</span>
        <span class="track">
          <i v-for="b in S.blocks" :key="b" class="blk" :style="{ width: BW - 3 + 'px' }" />
          <span class="slot" :class="{ hide: step < 4 }" :style="{ width: SLOT * BW + 'px' }" />
          <span v-if="S.blocks > SLOT" class="slot second" :class="{ hide: step < 4 }" :style="{ left: SLOT * BW + 'px', width: SLOT * BW + 'px' }" />
        </span>
        <span class="n">{{ S.blocks }} block{{ S.blocks > 1 ? 's' : '' }}</span>
      </div>
      <div class="verdict" :class="{ hide: step < 4 }">
        NCCL moves data through <b>fixed-size slots</b>: early steps leave them almost empty, later ones need several
      </div>
    </div>
  </div>
</template>

<style scoped>
.ph { display: flex; flex-direction: column; align-items: center; gap: .8rem; }
.hide { opacity: 0; }
.bars { display: flex; flex-direction: column; gap: .3rem; }
.h { font-weight: 700; font-size: .9rem; margin-bottom: .15rem; }
.sub { font-weight: 400; font-size: .75rem; opacity: .7; margin-left: .4rem; }
.row { display: grid; grid-template-columns: 9.5rem 200px 4.5rem; align-items: center; gap: .6rem; font-size: .8rem; transition: opacity .4s; }
.lbl { font-family: ui-monospace, monospace; font-size: .75rem; }
.track { position: relative; display: flex; gap: 3px; height: 18px; }
.blk { height: 18px; border-radius: 3px; background: var(--ph-data); display: inline-block; animation: grow .45s ease-out both; transform-origin: left; }
.row.hide .blk { animation: none; }
@keyframes grow { from { transform: scaleX(0); } to { transform: scaleX(1); } }
.slot { position: absolute; left: 0; top: -4px; height: 26px; border: 2px dashed var(--ph-slot); border-radius: 4px; box-sizing: border-box; transition: opacity .4s; }
.n { opacity: .75; }
.verdict { margin-top: .4rem; font-size: .88rem; color: var(--ph-slot); font-weight: 600; transition: opacity .4s; }
</style>

<style>
.ph { --ph-data: #475569; --ph-slot: #c2410c; }
html.dark .ph { --ph-data: #cbd5e1; --ph-slot: #fb923c; }
</style>
