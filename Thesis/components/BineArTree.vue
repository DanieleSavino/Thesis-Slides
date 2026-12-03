<script setup lang="ts">
/**
 * Bine tree allreduce (thesis Ch. 7): reduce + broadcast on the same Bine tree, one fused kernel,
 * chunks pipelined through the levels (Fig. 7.4), one root per channel (Fig. 7.2).
 * step = $clicks:
 *  1 pipeline: chunk c goes up from depth d at slot c + (3 − d), the root reduces and turns it around,
 *    and it goes down to depth d at slot c + 2 + d; reduce and broadcast run at the same time on different chunks
 *  2 one root per channel: root of channel c = bit reversal of c (0, 4, 2, 6), tree rotated by the root
 *  3 fan-out: the log₂p children of the root move from rank to rank
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })

const P = 8, D = 3
const COLORS = ['#2563eb', '#16a34a', '#ea580c', '#dc2626', '#9333ea', '#0891b2', '#ca8a04', '#db2777']
const POS: Record<number, [number, number]> = {
  0: [190, 24], 3: [80, 92], 7: [190, 92], 1: [300, 92], 4: [40, 160], 2: [120, 160], 6: [190, 160], 5: [40, 228],
}
const EDGES: [number, number][] = [[0, 3], [0, 7], [0, 1], [3, 4], [3, 2], [7, 6], [4, 5]]
const DEPTH: Record<number, number> = { 0: 0, 3: 1, 7: 1, 1: 1, 4: 2, 2: 2, 6: 2, 5: 3 }
const CHILDREN: Record<number, number> = { 0: 3, 3: 2, 7: 1, 4: 1, 1: 0, 2: 0, 6: 0, 5: 0 }
const CHUNKS = ['a', 'b', 'c']

const tick = ref(0)
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => tick.value++, 750) })
// restart the loop on every click, so the pipeline always starts from slot 0 instead of mid-cycle
watch(() => props.step, () => { clearInterval(timer); tick.value = 0; timer = setInterval(() => tick.value++, 750) })
onUnmounted(() => clearInterval(timer))
const T = computed(() => (props.step >= 1 ? tick.value % 11 : -1)) // 8 slots + pause

// chunk on the edge parent→child at slot T, going up (reduce) or down (broadcast)
function upChunk(child: number) {
  const c = T.value - (D - DEPTH[child]); return c >= 0 && c < 3 ? c : -1
}
function downChunk(child: number) {
  const c = T.value - 2 - DEPTH[child]; return c >= 0 && c < 3 ? c : -1
}
const rootBusy = computed(() => { const c = T.value - 3; return c >= 0 && c < 3 ? c : -1 })

function seg(a: number, b: number, off: number) {
  const [x1, y1] = POS[a], [x2, y2] = POS[b]
  const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy), k = 15 / l
  const nx = -dy / l * off, ny = dx / l * off
  return { x1: x1 + dx * k + nx, y1: y1 + dy * k + ny, x2: x2 - dx * k + nx, y2: y2 - dy * k + ny }
}
const mid = (a: number, b: number, off: number) => {
  const s = seg(a, b, off); return [(s.x1 + s.x2) / 2, (s.y1 + s.y2) / 2]
}

// one root per channel: bit reversal of the channel id on s bits
const ROOTS = [0, 4, 2, 6]
const lab = (r: number, t: number) => (r + t) % P
const fanOut = (roots: number[]) => Array.from({ length: P }, (_, q) =>
  roots.reduce((acc, t) => acc + CHILDREN[(q - t + P) % P], 0))
const FAN_ONE = fanOut([0, 0, 0, 0])
const FAN_MULTI = fanOut(ROOTS)
const SC = 0.36
</script>

<template>
  <div class="bat">
    <!-- ============ pipelined reduce + broadcast ============ -->
    <div class="panel" :class="{ dim: step < 1 }">
      <div class="name">One kernel, chunks pipelined <span class="sub">reduce ↑ and broadcast ↓ at once</span></div>
      <svg viewBox="0 0 380 250" width="380" height="250">
        <defs>
          <marker id="bat-up" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="m-up" /></marker>
          <marker id="bat-dn" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="m-dn" /></marker>
        </defs>
        <g v-for="([a, b]) in EDGES" :key="`${a}-${b}`">
          <line v-bind="seg(a, b, 0)" class="edge" />
          <template v-if="upChunk(b) >= 0">
            <line v-bind="seg(b, a, 5)" class="flow up" marker-end="url(#bat-up)" />
            <text :x="mid(b, a, 13)[0]" :y="mid(b, a, 13)[1] + 4" class="ck up">{{ CHUNKS[upChunk(b)] }}</text>
          </template>
          <template v-if="downChunk(b) >= 0">
            <line v-bind="seg(a, b, 5)" class="flow dn" marker-end="url(#bat-dn)" />
            <text :x="mid(a, b, 13)[0]" :y="mid(a, b, 13)[1] + 4" class="ck dn">{{ CHUNKS[downChunk(b)] }}</text>
          </template>
        </g>
        <g v-for="(p, r) in POS" :key="r" :transform="`translate(${p[0]},${p[1]})`">
          <circle r="13" :style="{ fill: COLORS[+r] }" class="node" :class="{ root: +r === 0, busy: +r === 0 && rootBusy >= 0 }" />
          <text dy="0.35em" class="nlbl">{{ r }}</text>
        </g>
        <text x="215" y="28" class="rootnote" :style="{ opacity: rootBusy >= 0 ? 1 : 0 }">
          root: reduce + turn around chunk {{ CHUNKS[Math.max(rootBusy, 0)] }}
        </text>
      </svg>
      <div class="legend"><span class="sw up" />reduce (to the root) <span class="sw dn" />broadcast (from the root)</div>
    </div>

    <!-- ============ one root per channel ============ -->
    <div class="panel" :class="{ dim: step < 2 }">
      <div class="name">One root per channel <span class="sub">root = bit-reverse(channel)</span></div>
      <div class="trees">
        <div v-for="(t, c) in ROOTS" :key="c" class="mini">
          <svg :viewBox="`0 0 ${340 * SC + 20} ${250 * SC + 4}`" :width="340 * SC + 20" :height="250 * SC + 4">
            <g :transform="`translate(4,2) scale(${SC})`">
              <line v-for="([a, b]) in EDGES" :key="`${a}-${b}`" v-bind="seg(a, b, 0)" class="edge strong" />
              <g v-for="(p, r) in POS" :key="r" :transform="`translate(${p[0]},${p[1]})`">
                <circle r="15" :style="{ fill: COLORS[lab(+r, t)] }" class="node" :class="{ root: +r === 0 }" />
                <text dy="0.38em" class="nlbl big">{{ lab(+r, t) }}</text>
              </g>
            </g>
          </svg>
          <div class="cap">channel {{ c }} · root {{ t }}</div>
        </div>
      </div>
      <div class="fan" :style="{ opacity: step >= 3 ? 1 : 0 }">
        <div class="fhdr">children per rank, summed over the 4 channels</div>
        <div v-for="row in [{ n: 'one root', v: FAN_ONE }, { n: 'one per channel', v: FAN_MULTI }]" :key="row.n" class="frow">
          <span class="fn">{{ row.n }}</span>
          <span v-for="(v, q) in row.v" :key="q" class="fb">
            <i :style="{ height: `${v * 2.2}px`, background: COLORS[q] }" /><em>{{ v }}</em>
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.bat { display: flex; justify-content: center; gap: 2.2rem; }
.panel { display: flex; flex-direction: column; align-items: center; transition: opacity .4s; }
.panel.dim { opacity: .12; }
.name { font-weight: 700; font-size: 1.02rem; }
.sub { font-weight: 400; font-size: .78rem; opacity: .65; margin-left: .3rem; }
svg { overflow: visible; }
.edge { stroke: currentColor; stroke-opacity: .22; stroke-width: 2; }
.edge.strong { stroke-opacity: .45; stroke-width: 3; }
.flow { stroke-width: 3.5; }
.flow.up { stroke: var(--bat-up); } .flow.dn { stroke: var(--bat-dn); }
.m-up { fill: var(--bat-up); } .m-dn { fill: var(--bat-dn); }
.ck { font-size: 12px; font-weight: 800; text-anchor: middle; font-family: ui-monospace, monospace; }
.ck.up { fill: var(--bat-up); } .ck.dn { fill: var(--bat-dn); }
.node { stroke: none; }
.node.root { stroke: currentColor; stroke-width: 3; }
.node.busy { stroke: var(--bat-dn); stroke-width: 4; }
.nlbl { font-size: 12px; font-weight: 700; text-anchor: middle; fill: #fff; font-family: ui-monospace, monospace; }
.nlbl.big { font-size: 17px; }
.rootnote { font-size: 11.5px; fill: currentColor; opacity: .8; transition: opacity .2s; }
.legend { font-size: .78rem; display: flex; align-items: center; gap: .35rem; }
.sw { display: inline-block; width: 16px; height: 4px; border-radius: 2px; margin-left: .5rem; }
.sw.up { background: var(--bat-up); } .sw.dn { background: var(--bat-dn); }
.trees { display: grid; grid-template-columns: 1fr 1fr; gap: .2rem 1rem; margin-top: .3rem; }
.mini { display: flex; flex-direction: column; align-items: center; }
.cap { font-size: .72rem; opacity: .75; }
.fan { margin-top: .4rem; transition: opacity .4s; display: flex; flex-direction: column; gap: .15rem; }
.fhdr { font-size: .72rem; opacity: .7; text-align: center; }
.frow { display: flex; align-items: flex-end; gap: 4px; height: 38px; }
.fn { font-size: .72rem; width: 6.5rem; text-align: right; margin-right: .4rem; opacity: .8; align-self: center; }
.fb { display: flex; flex-direction: column-reverse; align-items: center; width: 18px; }
.fb i { display: block; width: 14px; border-radius: 2px 2px 0 0; }
.fb em { font-style: normal; font-size: 9.5px; opacity: .8; }
</style>

<style>
.bat { --bat-up: #2563eb; --bat-dn: #ea580c; }
html.dark .bat { --bat-up: #60a5fa; --bat-dn: #fb923c; }
</style>
