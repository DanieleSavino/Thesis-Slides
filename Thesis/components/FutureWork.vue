<script setup lang="ts">
/**
 * Future work (thesis §9.1): each item paired with the limit it addresses.
 * step = $clicks reveals the rows; the double Bine tree is the highlight.
 */
withDefaults(defineProps<{ step?: number }>(), { step: 0 })

const ITEMS = [
  { tag: 'Allreduce', what: 'Double Bine tree', why: 'two complementary trees remove the root bottleneck at large vectors', hurdle: 'hurdle: a load-balancing rule for trees without fixed arity', main: true },
  { tag: 'Allreduce', what: 'Smarter roots and graph', why: 'balance fan-out and link load, build the graph on Bine’s edges', hurdle: 'today: bit reversal + NCCL ring graph' },
  { tag: 'Allgather · RS', what: 'Channel repartitioner', why: 'reassign work between channels as the window grows or shrinks', hurdle: 'pos-mode transfers past a few hundred kB; needs changes to NCCL’s channel model' },
  { tag: 'PAT', what: 'Parallel factor + fused forward', why: 'more worker groups, forward a piece straight from its slot', hurdle: 'the gap to native PAT on small blocks' },
  { tag: 'Bcast · Reduce', what: 'Wide-fan primitives, full sweep', why: 'pipeline to the first child, as in the allreduce; prototyped', hurdle: 'evaluate over channels, root, size, ranks, op' },
  { tag: 'Baseline', what: 'Plain binomial tree in NCCL', why: 'same kernels, same system', hurdle: 'separates the gain of Bine distances from that of a pipelined tree' },
]
</script>

<template>
  <div class="fw">
    <div v-for="(it, i) in ITEMS" :key="it.what" class="row" :class="{ main: it.main, hide: step < i + 1 }">
      <span class="tag">{{ it.tag }}</span>
      <div class="body">
        <div class="what">{{ it.what }} <span class="why">— {{ it.why }}</span></div>
        <div class="hurdle">{{ it.hurdle }}</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.fw { display: flex; flex-direction: column; gap: .4rem; margin-top: .7rem; }
.row { display: flex; align-items: center; gap: .9rem; background: var(--c-card); border-radius: 8px; padding: .35rem .9rem;
       border-left: 4px solid var(--fw-line); transition: opacity .4s, transform .4s; }
.row.hide { opacity: 0; transform: translateX(-8px); }
.row.main { border-left-color: var(--fw-main); }
.tag { flex: 0 0 7.5rem; font-size: .7rem; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; opacity: .6; }
.row.main .tag { color: var(--fw-main); opacity: 1; }
.what { font-weight: 700; font-size: .95rem; }
.why { font-weight: 400; font-size: .82rem; opacity: .8; }
.hurdle { font-size: .72rem; opacity: .6; }
</style>

<style>
.fw { --fw-main: #059669; --fw-line: #94a3b8; }
html.dark .fw { --fw-main: #34d399; --fw-line: #475569; }
</style>
