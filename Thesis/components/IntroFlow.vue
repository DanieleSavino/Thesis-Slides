<script setup lang="ts">
/**
 * Intro: workloads → NCCL → GPUs, left to right.
 *  left  : LLM training and scientific computing (the two big users of multi-GPU communication)
 *  centre: NCCL, developed by NVIDIA, with its algorithms (Bine appears on step 1)
 *  right : the GPU cluster it drives: NVLink inside a node, InfiniBand between nodes
 * step = $clicks: 1 shows Bine inside NCCL.
 */
withDefaults(defineProps<{ step?: number }>(), { step: 0 })

const GX = [14, 72, 130, 188] // GPU x positions inside a node
</script>

<template>
  <div class="if">
    <!-- workloads -->
    <div class="col work">
      <div class="wcard">
        <svg viewBox="0 0 64 48" width="64" height="48" class="ico">
          <g class="nnl">
            <line v-for="(a, i) in [[8,10,32,8],[8,10,32,24],[8,10,32,40],[8,24,32,8],[8,24,32,24],[8,24,32,40],[8,38,32,8],[8,38,32,24],[8,38,32,40],[32,8,56,17],[32,24,56,17],[32,40,56,17],[32,8,56,31],[32,24,56,31],[32,40,56,31]]" :key="i"
                  :x1="a[0]" :y1="a[1]" :x2="a[2]" :y2="a[3]" />
          </g>
          <circle v-for="(c, i) in [[8,10],[8,24],[8,38],[32,8],[32,24],[32,40],[56,17],[56,31]]" :key="'n' + i" :cx="c[0]" :cy="c[1]" r="4.2" class="nn" />
        </svg>
        <div>
          <div class="wt">LLM training</div>
          <div class="ws">PyTorch · JAX · Megatron-LM</div>
        </div>
      </div>
      <div class="wcard">
        <svg viewBox="0 0 64 48" width="64" height="48" class="ico">
          <ellipse cx="32" cy="24" rx="26" ry="9" class="orb" />
          <ellipse cx="32" cy="24" rx="26" ry="9" class="orb" transform="rotate(60 32 24)" />
          <ellipse cx="32" cy="24" rx="26" ry="9" class="orb" transform="rotate(-60 32 24)" />
          <circle cx="32" cy="24" r="4.5" class="nuc" />
        </svg>
        <div>
          <div class="wt">Scientific computing</div>
          <div class="ws">HPC simulations on GPU clusters</div>
        </div>
      </div>
    </div>

    <!-- arrow -->
    <div class="arrow">
      <svg viewBox="0 0 80 20" width="72" height="18"><line x1="2" y1="10" x2="70" y2="10" class="flow" /><path d="M68,4 L78,10 L68,16 z" class="ah" /></svg>
      <div class="al">allreduce, broadcast…</div>
    </div>

    <!-- NCCL -->
    <div class="col nccl">
      <div class="badge">by NVIDIA</div>
      <div class="nt">NCCL</div>
      <div class="ns">NVIDIA Collective<br>Communications Library</div>
      <div class="std">the standard for multi-GPU communication</div>
      <div class="algos">
        <span class="algo">Ring</span><span class="algo">Tree</span><span class="algo">PAT</span>
        <span class="algo new" :class="{ hide: step < 1 }">Bine</span>
      </div>
    </div>

    <!-- arrow -->
    <div class="arrow">
      <svg viewBox="0 0 80 20" width="72" height="18"><line x1="2" y1="10" x2="70" y2="10" class="flow" /><path d="M68,4 L78,10 L68,16 z" class="ah" /></svg>
      <div class="al">moves the bytes</div>
    </div>

    <!-- GPU cluster -->
    <div class="col cluster">
      <svg viewBox="0 0 250 236" width="250" height="236">
        <g v-for="(ny, n) in [8, 140]" :key="n" :transform="`translate(0,${ny})`">
          <rect x="2" y="0" width="246" height="84" rx="10" class="node" />
          <text x="12" y="16" class="nl">server {{ n + 1 }}</text>
          <line v-for="k in 3" :key="k" :x1="GX[k - 1] + 44" :x2="GX[k]" y1="50" y2="50" class="nvl" />
          <g v-for="(x, g) in GX" :key="g" :transform="`translate(${x},28)`">
            <rect width="44" height="44" rx="5" class="gpu" />
            <rect x="8" y="8" width="28" height="28" rx="3" class="die" />
            <text x="22" y="26" class="gl">GPU</text>
          </g>
        </g>
        <line x1="125" y1="92" x2="125" y2="140" class="ib" />
        <text x="133" y="113" class="ibl">InfiniBand / Ethernet</text>
        <text x="133" y="126" class="ibs">between servers · slower</text>
      </svg>
      <div class="ckey"><span class="k nv" />NVLink, inside a server · fast</div>
    </div>
  </div>
</template>

<style scoped>
.if { display: flex; align-items: center; justify-content: center; gap: .3rem; }
.col { display: flex; flex-direction: column; }
.work { gap: .9rem; width: 225px; }
.wcard { display: flex; align-items: center; gap: .7rem; background: var(--c-card); border-radius: 10px; padding: .65rem .8rem; }
.wt { font-weight: 700; font-size: 1rem; }
.ws { font-size: .7rem; opacity: .7; }
.ico { flex: none; }
.nnl line { stroke: var(--if-acc); stroke-opacity: .45; stroke-width: 1; }
.nn { fill: var(--if-acc); }
.orb { fill: none; stroke: var(--if-acc2); stroke-width: 1.6; stroke-opacity: .8; }
.nuc { fill: var(--if-acc2); }

.arrow { display: flex; flex-direction: column; align-items: center; width: 80px; }
.flow { stroke: currentColor; stroke-opacity: .55; stroke-width: 2.5; stroke-dasharray: 6 5; animation: flow 1s linear infinite; }
.ah { fill: currentColor; fill-opacity: .55; }
.al { font-size: .62rem; opacity: .65; text-align: center; line-height: 1.1; }
@keyframes flow { to { stroke-dashoffset: -11; } }

.nccl { position: relative; align-items: center; width: 220px; background: var(--c-dark); color: var(--c-dark-fg); border-radius: 14px; padding: 1.3rem .9rem .9rem; box-shadow: 0 6px 24px rgba(15, 42, 68, .25); }
.badge { position: absolute; top: -.7rem; background: var(--if-nv); color: #fff; font-weight: 700; font-size: .72rem; letter-spacing: .03em; border-radius: 999px; padding: .12rem .7rem; }
.nt { font-size: 2.1rem; font-weight: 800; line-height: 1; letter-spacing: .04em; }
.ns { font-size: .7rem; opacity: .75; text-align: center; margin-top: .25rem; line-height: 1.15; }
.std { font-size: .78rem; font-weight: 600; text-align: center; margin: .55rem 0 .5rem; color: var(--c-accent); }
.algos { display: flex; flex-wrap: wrap; justify-content: center; }
.algo.hide { opacity: 0; }
.algo { transition: opacity .4s; }

.cluster { align-items: center; }
.node { fill: var(--c-card); stroke: var(--if-line); }
.nl { font-size: 10px; font-weight: 700; fill: currentColor; opacity: .55; }
.gpu { fill: var(--if-gpu); }
.die { fill: none; stroke: #fff; stroke-opacity: .35; }
.gl { font-size: 9.5px; font-weight: 700; fill: #fff; text-anchor: middle; }
.nvl { stroke: var(--if-nv); stroke-width: 4; stroke-linecap: round; }
.ib { stroke: var(--if-ib); stroke-width: 3; stroke-dasharray: 6 4; animation: flow 1s linear infinite; }
.ibl { font-size: 10.5px; font-weight: 700; fill: var(--if-ib); }
.ibs { font-size: 9px; fill: currentColor; opacity: .6; }
.ckey { font-size: .7rem; opacity: .75; display: flex; align-items: center; gap: .35rem; }
.k { display: inline-block; width: 16px; height: 4px; border-radius: 2px; }
.k.nv { background: var(--if-nv); }
</style>

<style>
.if { --if-acc: #2563eb; --if-acc2: #9333ea; --if-nv: #16a34a; --if-ib: #dc2626; --if-gpu: #334155; --if-line: #cbd5e1; }
html.dark .if { --if-acc: #60a5fa; --if-acc2: #c084fc; --if-nv: #22c55e; --if-ib: #f87171; --if-gpu: #475569; --if-line: #334155; }
</style>
