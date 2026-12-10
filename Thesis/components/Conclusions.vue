<script setup lang="ts">
/**
 * Conclusions (thesis Ch. 9): one card per collective, where Bine wins and which workloads use it.
 * step = $clicks reveals the cards one by one; the allreduce card (full width) is the highlight.
 */
withDefaults(defineProps<{ step?: number }>(), { step: 0 })

const CARDS = [
  {
    coll: 'Broadcast', how: 'Bine tree',
    hero: 'up to +4.9×', heroSub: 'vs ring, 16 kB, 128 ranks',
    win: 'at 128 ranks faster than the ring at every size, 1 kB → 64 MB',
    use: 'distributed GEMM (SUMMA row/column broadcasts), sending the model to every GPU',
  },
  {
    coll: 'Reduce', how: 'Bine tree',
    hero: 'up to +4.9×', heroSub: 'vs ring, 16 kB, 128 ranks',
    win: 'at 128 ranks faster than the ring from 1 kB to 4 MB',
    use: '2.5D / 3D matrix multiply (summing partial products), a global result on one GPU',
  },
  {
    coll: 'Allgather', how: 'Bine butterfly',
    hero: 'up to +2.2×', heroSub: 'vs ring, 16 B, 128 ranks',
    win: 'small blocks from 32 ranks; at 128 ranks up to 4 MB',
    use: 'matrix-vector products (every GPU needs the whole vector), N-body, sharded AI models',
  },
  {
    coll: 'Reduce-scatter', how: 'Bine butterfly',
    hero: 'up to +2.5×', heroSub: 'vs ring, 16 B, 128 ranks',
    win: 'small blocks from 32 ranks; most sizes ≤ 1 MB at 128 ranks',
    use: 'Mixture-of-Experts layers (combining expert outputs), sharded AI training',
  },
  {
    coll: 'Allreduce', how: 'multi-root pipelined Bine tree · Bine butterfly',
    hero: 'up to +2.4×', heroSub: 'vs best NCCL, 4 MB, 128 ranks',
    win: 'fastest algorithm from 256 kB to 4 MB from 16 ranks up',
    use: 'AI training (summing the gradients at every step), scientific simulations and solvers',
    main: true,
  },
]
</script>

<template>
  <div class="cc">
    <div v-for="(c, i) in CARDS" :key="c.coll" class="card2" :class="{ main: c.main, hide: step < i + 1 }">
      <div class="top">
        <div>
          <div class="coll">{{ c.coll }}</div>
          <div class="how">{{ c.how }}</div>
        </div>
        <div class="hero">
          <div class="num">{{ c.hero }}</div>
          <div class="nsub">{{ c.heroSub }}</div>
        </div>
      </div>
      <div class="ln ok"><span>✓</span>{{ c.win }}</div>
      <div class="ln use"><span>↳</span>{{ c.use }}</div>
    </div>
  </div>
</template>

<style scoped>
.cc { display: grid; grid-template-columns: 1fr 1fr; gap: .55rem 1rem; margin-top: .5rem; }
.card2.main { grid-column: 1 / -1; }
.card2 { background: var(--c-card); border-radius: 10px; padding: .5rem .95rem; border: 2px solid transparent;
         transition: opacity .4s, transform .4s; display: flex; flex-direction: column; gap: .15rem; }
.card2.hide { opacity: 0; transform: translateY(8px); }
.card2.main { border-color: var(--cc-main); }
.top { display: flex; justify-content: space-between; align-items: flex-start; gap: .8rem; margin-bottom: .15rem; }
.coll { font-weight: 700; font-size: 1.02rem; }
.how { font-size: .75rem; opacity: .65; }
.hero { text-align: right; }
.num { font-size: 1.3rem; font-weight: 800; color: var(--cc-main); line-height: 1.1; }
.nsub { font-size: .66rem; opacity: .65; }
.ln { font-size: .8rem; line-height: 1.35; display: flex; gap: .4rem; }
.ln span { font-weight: 800; }
.ln.ok span { color: var(--cc-ok); } .ln.use { opacity: .8; } .ln.use span { color: var(--cc-main); }
</style>

<style>
.cc { --cc-main: #059669; --cc-ok: #059669; --cc-bad: #dc2626; }
html.dark .cc { --cc-main: #34d399; --cc-ok: #34d399; --cc-bad: #f87171; }
</style>
