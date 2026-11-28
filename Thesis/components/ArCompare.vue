<script setup lang="ts">
/**
 * Allreduce: butterfly (reduce-scatter + allgather) or tree (reduce + broadcast)? Thesis §7.1, kernel §5.2.6.
 * NCCL splits the vector among the channels once, before the kernel; each channel runs the collective on its own
 * fixed slice. Zoom on channel 0, rank 0, p = 8: the butterfly cuts the slice into L = 2 loops × 8 blocks
 * (block b of loop l at offset l·p·c + b·c), so a window of g blocks is g·L pieces spread over the slice.
 * step = $clicks:
 *  0 the fixed channel slices, zoom on channel 0
 *  1 butterfly: what rank 0 sends at each step; the window halves (RS: blocks 4–7, 2–3, 1) then doubles
 *    (AG: 0, 0–1, 0–3) → a different set of pieces at every step, in both halves
 *  2 tree: every level sends the whole slice, in the same chunks
 *  3 takeaway
 * A highlight walks through the six steps of both rows together.
 */
import { computed, onMounted, onUnmounted, ref } from 'vue'

const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })
const tick = ref(0)
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => tick.value++, 900) })
onUnmounted(() => clearInterval(timer))
const cur = computed(() => tick.value % 7) // 6 steps + a pause

const P = 8, L = 2
const CH = ['#2563eb', '#059669', '#d97706', '#9333ea'] // same channel colours as the slice/pos slide
// blocks [a, b) sent by rank 0 (position 0) at each step, from Algorithm 7
const BF = [[4, 8], [2, 4], [1, 2], [0, 1], [0, 2], [0, 4]].map(([a, b]) => ({ a, b, g: b - a }))
const FRAC: Record<number, string> = { 4: '½', 2: '¼', 1: '⅛' }
const on = (k: number, b: number) => b >= BF[k].a && b < BF[k].b
const active = (row: number, k: number) => props.step >= row && cur.value === k
</script>

<template>
  <div class="ac">
    <!-- ===== NCCL: fixed channel slices, zoom on channel 0 ===== -->
    <div class="top">
      <div class="blk">
        <div class="cap">NCCL splits the vector among the channels <b>once</b>, before the kernel</div>
        <div class="vec">
          <div v-for="c in 4" :key="c" class="seg" :class="{ ch0: c === 1 }" :style="{ background: CH[c - 1] }">ch {{ c - 1 }}</div>
        </div>
      </div>
      <div class="zoom">→</div>
      <div class="blk">
        <div class="cap">channel 0 works on its own slice for the whole collective</div>
        <div class="big">
          <div v-for="l in L" :key="l" class="loop">
            <div class="cells">
              <div v-for="b in P" :key="b" class="cell full"><span>{{ b - 1 }}</span></div>
            </div>
            <div class="brace">loop {{ l - 1 }}</div>
          </div>
        </div>
      </div>
    </div>

    <!-- ===== butterfly ===== -->
    <div class="row" :class="{ dim: step < 1 }">
      <div class="head">
        <div class="name">Butterfly</div>
        <div class="sub">reduce-scatter + allgather</div>
      </div>
      <div class="phases">
        <div v-for="ph in [0, 1]" :key="ph" class="phase">
          <div class="plbl">{{ ph === 0 ? 'reduce-scatter: window halves' : 'allgather: window doubles' }}</div>
          <div class="minis">
            <div v-for="k in [3 * ph, 3 * ph + 1, 3 * ph + 2]" :key="k" class="mini" :class="{ on: active(1, k) }">
              <div class="mcells">
                <div v-for="l in L" :key="l" class="mloop">
                  <i v-for="b in P" :key="b" :class="{ s: on(k, b - 1) }" />
                </div>
              </div>
              <div class="v1">{{ FRAC[BF[k].g] }} slice</div>
              <div class="v2">{{ BF[k].g * L }} pieces</div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div class="verdict bad" :style="{ opacity: step >= 1 ? 1 : 0 }">
      ✗ a different window at every step: pieces spread over the slice, more or fewer of them each step
    </div>

    <!-- ===== tree ===== -->
    <div class="row" :class="{ dim: step < 2 }">
      <div class="head">
        <div class="name">Bine tree</div>
        <div class="sub">reduce + broadcast</div>
      </div>
      <div class="phases">
        <div v-for="ph in [0, 1]" :key="ph" class="phase">
          <div class="plbl">{{ ph === 0 ? 'reduce: up the tree' : 'broadcast: down the tree' }}</div>
          <div class="minis">
            <div v-for="k in [3 * ph, 3 * ph + 1, 3 * ph + 2]" :key="k" class="mini" :class="{ on: active(2, k) }">
              <div class="mcells chunks">
                <i v-for="c in 4" :key="c" class="s" />
              </div>
              <div class="v1">whole slice</div>
              <div class="v2">4 chunks</div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div class="verdict ok" :style="{ opacity: step >= 2 ? 1 : 0 }">
      ✓ the same slice at every level, in the same chunks: NCCL's partition fits as is, and the chunks pipeline
    </div>

    <div class="banner take" :style="{ opacity: step >= 3 ? 1 : 0 }">
      The butterfly allreduce inherits the allgather / reduce-scatter problem, in both halves ·
      the tree needs no second partition, no permutation, no staging buffer, no schedule thread
    </div>
  </div>
</template>

<style scoped>
.ac { display: flex; flex-direction: column; align-items: center; gap: .35rem; margin-top: .3rem; }

/* top: vector → channel 0 slice */
.top { display: flex; align-items: flex-end; gap: 1.1rem; margin-bottom: .5rem; }
.blk { display: flex; flex-direction: column; gap: .3rem; }
.cap { font-size: .72rem; opacity: .75; }
.vec { display: flex; gap: 2px; }
.seg { width: 64px; height: 26px; border-radius: 3px; color: #fff; font-size: .7rem; font-weight: 700;
       display: flex; align-items: center; justify-content: center; opacity: .35; }
.seg.ch0 { opacity: 1; box-shadow: 0 0 0 2px var(--ac-ink); }
.zoom { font-size: 1.2rem; opacity: .5; padding-bottom: .1rem; }
.big { display: flex; gap: 12px; }
.loop { display: flex; flex-direction: column; align-items: center; gap: 2px; }
.cells { display: flex; gap: 2px; }
.cell { width: 21px; height: 26px; border-radius: 3px; display: flex; align-items: center; justify-content: center; }
.cell.full { background: var(--ac-ch0); }
.cell span { font-size: .62rem; font-weight: 700; color: #fff; font-family: ui-monospace, monospace; }
.brace { font-size: .62rem; opacity: .6; border-top: 1.5px solid currentColor; width: 100%; text-align: center; padding-top: 1px; }

/* rows */
.row { display: flex; align-items: center; gap: 1rem; transition: opacity .4s; }
.row.dim { opacity: .08; }
.head { width: 9.2rem; text-align: right; }
.name { font-size: 1.1rem; font-weight: 700; }
.sub { font-size: .72rem; opacity: .65; }
.phases { display: flex; gap: 1.6rem; }
.phase { display: flex; flex-direction: column; gap: .3rem; }
.plbl { font-size: .74rem; opacity: .8; }
.minis { display: flex; gap: .8rem; }
.mini { display: flex; flex-direction: column; align-items: center; gap: .1rem; opacity: .55; transition: opacity .25s; }
.mini.on { opacity: 1; }
.mcells { display: flex; gap: 5px; height: 26px; width: 99px; }
.mloop { display: flex; gap: 1px; flex: 1; }
.mcells i { flex: 1; border-radius: 1.5px; background: var(--ac-faint); }
.mcells i.s { background: var(--ac-ch0); }
.mcells.chunks { gap: 2px; }
.mcells.chunks i { border-radius: 3px; }
.v1 { font-size: .74rem; font-weight: 700; margin-top: .15rem; }
.v2 { font-size: .66rem; opacity: .7; }

.verdict { font-size: .82rem; font-weight: 600; transition: opacity .4s; margin-bottom: .35rem; }
.verdict.ok { color: var(--ac-ok); } .verdict.bad { color: var(--ac-bad); }
.take { font-size: .85rem; text-align: center; transition: opacity .4s; max-width: 54rem; padding: .45rem 1.1rem; }
</style>

<style>
.ac { --ac-ch0: #2563eb; --ac-faint: #dbe4f5; --ac-ink: #123447; --ac-ok: #059669; --ac-bad: #dc2626; }
html.dark .ac { --ac-ch0: #3b82f6; --ac-faint: #2b3b5e; --ac-ink: #e8f1f7; --ac-ok: #34d399; --ac-bad: #f87171; }
</style>
