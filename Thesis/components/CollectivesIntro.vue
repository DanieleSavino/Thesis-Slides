<script setup lang="ts">
/**
 * The five collectives of the thesis, before → after, on 4 GPUs (thesis §2.1). For a non-expert audience.
 * A coloured cell is a piece of data owned by that GPU; a striped cell is the sum of everyone's pieces.
 * step = $clicks:
 *  1 broadcast · 2 reduce · 3 allgather · 4 reduce-scatter · 5 allreduce
 *  6 the cost model: a message of m bytes costs α + mβ
 */
withDefaults(defineProps<{ step?: number }>(), { step: 0 })

const P = 4
const COLORS = ['#2563eb', '#16a34a', '#ea580c', '#9333ea']
const SUM = `repeating-linear-gradient(90deg, ${COLORS.map((c, i) => `${c} ${i * 25}% ${(i + 1) * 25}%`).join(', ')})`

// cell: number = that rank's colour, 'S' = sum of all, null = empty. Each row = one GPU, up to 4 cells.
type Cell = number | 'S' | null
type Grid = Cell[][]
const own = (r: number): Cell[] => [r, r, r, r]
const COLLS: { name: string; what: string; before: Grid; after: Grid }[] = [
  {
    name: 'Broadcast', what: 'one GPU sends its data to all',
    before: [own(0), [null, null, null, null], [null, null, null, null], [null, null, null, null]],
    after: [own(0), own(0), own(0), own(0)],
  },
  {
    name: 'Reduce', what: 'everyone’s data summed on one GPU',
    before: [own(0), own(1), own(2), own(3)],
    after: [['S', 'S', 'S', 'S'], [null, null, null, null], [null, null, null, null], [null, null, null, null]],
  },
  {
    name: 'Allgather', what: 'each GPU’s piece copied to all',
    before: [[0, null, null, null], [null, 1, null, null], [null, null, 2, null], [null, null, null, 3]],
    after: Array.from({ length: P }, () => [0, 1, 2, 3]),
  },
  {
    name: 'Reduce-scatter', what: 'sum, then each GPU keeps one piece',
    before: [own(0), own(1), own(2), own(3)],
    after: [['S', null, null, null], [null, 'S', null, null], [null, null, 'S', null], [null, null, null, 'S']],
  },
  {
    name: 'Allreduce', what: 'everyone gets the sum of all',
    before: [own(0), own(1), own(2), own(3)],
    after: Array.from({ length: P }, () => ['S', 'S', 'S', 'S'] as Cell[]),
  },
]
const style = (c: Cell) => (c === null ? {} : c === 'S' ? { background: SUM } : { background: COLORS[c] })
</script>

<template>
  <div class="ci">
    <div class="row">
      <div v-for="(C, i) in COLLS" :key="C.name" class="coll" :class="{ dim: step < i + 1, main: i === 4 }">
        <div class="name">{{ C.name }}</div>
        <div class="what">{{ C.what }}</div>
        <div class="pair">
          <div class="grid">
            <div v-for="(row, r) in C.before" :key="r" class="gpu">
              <span class="g">GPU {{ r }}</span>
              <i v-for="(c, k) in row" :key="k" :class="{ e: c === null }" :style="style(c)" />
            </div>
          </div>
          <div class="arr">↓</div>
          <div class="grid">
            <div v-for="(row, r) in C.after" :key="r" class="gpu">
              <span class="g">GPU {{ r }}</span>
              <i v-for="(c, k) in row" :key="k" :class="{ e: c === null, pop: step === i + 1 }" :style="style(c)" />
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="legend">
      <span><i :style="{ background: COLORS[0] }" /><i :style="{ background: COLORS[1] }" /> data of one GPU</span>
      <span><i :style="{ background: SUM }" /> sum of everyone’s data</span>
      <span class="muted">p = number of GPUs (ranks) · n = size of the data</span>
    </div>

    <div class="model" :class="{ hide: step < 6 }">
      <span class="lbl">Sending m bytes costs</span>
      <span class="f">α + mβ</span>
      <span class="terms"><b>α</b> latency, paid per message · <b>β</b> time per byte (1 / bandwidth)</span>
    </div>
  </div>
</template>

<style scoped>
.ci { display: flex; flex-direction: column; align-items: center; gap: .7rem; }
.row { display: flex; gap: 1.1rem; }
.coll { display: flex; flex-direction: column; align-items: center; width: 160px; padding: .45rem .3rem .55rem; border-radius: 10px; background: var(--c-card); transition: opacity .4s; }
.coll.main { outline: 2px solid var(--ci-acc); }
.coll.dim { opacity: .12; }
.name { font-weight: 700; font-size: .98rem; }
.what { font-size: .68rem; opacity: .75; text-align: center; min-height: 2.1em; line-height: 1.05rem; }
.pair { display: flex; flex-direction: column; align-items: center; gap: .1rem; margin-top: .2rem; }
.grid { display: flex; flex-direction: column; gap: 3px; }
.gpu { display: flex; align-items: center; gap: 2px; }
.g { font-size: .6rem; opacity: .6; width: 2.6rem; font-family: ui-monospace, monospace; }
.gpu i { width: 18px; height: 13px; border-radius: 2px; display: inline-block; }
.gpu i.e { background: transparent; border: 1px dashed var(--ci-line); box-sizing: border-box; }
.gpu i.pop { animation: pop .5s ease-out both; }
.coll.dim i.pop { animation: none; }
@keyframes pop { from { transform: scale(.3); opacity: 0; } to { transform: scale(1); opacity: 1; } }
.arr { font-size: .9rem; opacity: .5; line-height: 1.1; }
.legend { display: flex; gap: 1.6rem; font-size: .75rem; align-items: center; }
.legend i { display: inline-block; width: 16px; height: 11px; border-radius: 2px; margin-right: 2px; vertical-align: -1px; }
.muted { opacity: .65; }
.model { display: flex; align-items: center; gap: 1rem; background: var(--c-dark); color: var(--c-dark-fg); border-radius: 8px; padding: .45rem 1.2rem; transition: opacity .4s; }
.model.hide { opacity: 0; }
.model .lbl { font-weight: 600; font-size: .9rem; white-space: nowrap; }
.model .f { font-family: 'KaTeX_Main', 'Times New Roman', serif; font-style: italic; font-size: 1.45rem; white-space: nowrap; }
.model .terms { font-size: .8rem; opacity: .9; }
</style>

<style>
.ci { --ci-acc: #059669; --ci-line: #94a3b8; }
html.dark .ci { --ci-acc: #34d399; --ci-line: #64748b; }
</style>
