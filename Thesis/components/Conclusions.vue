<script setup lang="ts">
/**
 * Conclusions (thesis Ch. 9): the four components, where each wins and where it does not.
 * step = $clicks reveals the cards one by one; the allreduce card is the highlight.
 */
withDefaults(defineProps<{ step?: number }>(), { step: 0 })

const CARDS = [
  {
    coll: 'Broadcast · Reduce', how: 'Bine tree',
    hero: 'up to 4.9×', heroSub: 'vs ring, best protocol, 16 kB, 128 ranks',
    win: 'beats the ring from 1 kB once there are enough ranks',
    lose: 'ring wins at 64 MB (bandwidth-bound) and inside one node',
  },
  {
    coll: 'Allgather · Reduce-scatter', how: 'Bine butterfly',
    hero: 'up to +90%', heroSub: 'vs ring, best protocol, 1 kB, 64 ranks',
    win: 'pays off in pos mode: small blocks, whole windows per channel',
    lose: 'slice mode: every strategy falls back to block-by-block',
  },
  {
    coll: 'Allgather on PAT', how: 'Bine schedule, PAT machinery',
    hero: 'up to +51%', heroSub: 'vs ring, best protocol, 16 kB, 1 GPU/node',
    win: 'layout no longer matters; 5–10 % faster than native PAT ≥ 1 MB',
    lose: 'native PAT faster on small blocks; not faster with 4 GPUs/node',
  },
  {
    coll: 'Allreduce', how: 'multi-root pipelined Bine tree',
    hero: 'up to +39%', heroSub: 'vs best NCCL, best protocol, 1 MB, 16 ranks',
    win: 'fastest at 1 MB on every scale, at 4 MB from 32 ranks; matches the NCCL tree up to 1 MB',
    lose: 'single tree per channel: 2.3× behind at 64 MB',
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
      <div class="ln bad"><span>✗</span>{{ c.lose }}</div>
    </div>
  </div>
</template>

<style scoped>
.cc { display: grid; grid-template-columns: 1fr 1fr; gap: .8rem 1rem; margin-top: .8rem; }
.card2 { background: var(--c-card); border-radius: 10px; padding: .7rem .95rem; border: 2px solid transparent;
         transition: opacity .4s, transform .4s; display: flex; flex-direction: column; gap: .3rem; }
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
.ln.ok span { color: var(--cc-ok); } .ln.bad span { color: var(--cc-bad); }
</style>

<style>
.cc { --cc-main: #059669; --cc-ok: #059669; --cc-bad: #dc2626; }
html.dark .cc { --cc-main: #34d399; --cc-ok: #34d399; --cc-bad: #f87171; }
</style>
