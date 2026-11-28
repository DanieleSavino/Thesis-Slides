<script setup lang="ts">
/**
 * Why and how the Bine allgather runs on the PAT machinery (thesis §6.1–6.3).
 * The window of a step is scattered in the output buffer (rank 0, step 2: blocks 0, 3, 7, 4).
 * step = $clicks:
 *  1 butterfly kernels: one call per piece, each burns a whole FIFO step → 4 mostly empty messages
 *  2 PAT machinery: a schedule thread writes one descriptor per piece, the workers copy the pieces
 *    side by side into one slot, the slot is posted once → 1 message
 *  3 what it buys and what it costs
 */
withDefaults(defineProps<{ step?: number }>(), { step: 0 })

const COLORS = ['#2563eb', '#16a34a', '#ea580c', '#dc2626', '#9333ea', '#0891b2', '#ca8a04', '#db2777']
const WIN = [0, 3, 7, 4]
const BW = 34, BX = 20, BY = 54
const bx = (b: number) => BX + b * (BW + 3)
const d = (t: number) => ({ animationDelay: `${t}s` })
</script>

<template>
  <div class="pp">
    <div class="panels">
      <!-- ============ butterfly kernels ============ -->
      <div class="panel" :class="{ dim: step < 1 }">
        <div class="name">Butterfly kernels <span class="sub">one call per piece</span></div>
        <svg viewBox="0 0 400 250" width="400" height="250" :key="'a' + (step >= 1)">
          <text :x="BX" y="44" class="lbl">output buffer · window of step 2 (rank 0)</text>
          <rect v-for="b in 8" :key="b" :x="bx(b - 1)" :y="BY" :width="BW" height="26" rx="3"
                :style="{ fill: COLORS[b - 1], opacity: WIN.includes(b - 1) ? 1 : 0.15 }" />
          <text v-for="b in 8" :key="'t' + b" :x="bx(b - 1) + BW / 2" :y="BY + 17" class="blbl">{{ b - 1 }}</text>
          <!-- calls -->
          <g v-for="(b, k) in WIN" :key="'c' + b">
            <path :d="`M${bx(b) + BW / 2},${BY + 28} L${40 + k * 80 + 30},150`" class="call pop" :style="d(0.3 + k * 0.35)" />
            <rect :x="40 + k * 80" y="152" width="60" height="30" rx="4" class="slot" />
            <rect :x="40 + k * 80" y="152" width="12" height="30" rx="3" class="pop" :style="{ ...d(0.3 + k * 0.35), fill: COLORS[b] }" />
            <text :x="40 + k * 80 + 30" y="200" class="tiny mid pop" :style="d(0.3 + k * 0.35)">call {{ k + 1 }}</text>
          </g>
          <text x="346" y="172" class="tiny end2">FIFO steps</text>
          <text x="200" y="232" class="res bad pop" :style="d(1.8)">4 messages, each a full step, mostly empty</text>
        </svg>
      </div>

      <!-- ============ PAT machinery ============ -->
      <div class="panel" :class="{ dim: step < 2 }">
        <div class="name">PAT machinery <span class="sub">pack, then post once</span></div>
        <svg viewBox="0 0 440 250" width="440" height="250" :key="'b' + (step >= 2)">
          <!-- schedule thread → descriptor ring → workers -->
          <rect x="10" y="20" width="96" height="34" rx="6" class="box" />
          <text x="58" y="35" class="btxt">schedule</text><text x="58" y="48" class="btxt">thread</text>
          <g v-for="(b, k) in WIN" :key="'e' + b">
            <rect :x="124 + k * 46" y="24" width="40" height="26" rx="3" class="desc pop" :style="d(0.2 + k * 0.25)" />
            <rect :x="124 + k * 46" y="24" width="6" height="26" rx="2" class="pop" :style="{ ...d(0.2 + k * 0.25), fill: COLORS[b] }" />
            <text :x="148 + k * 46" y="41" class="dtxt pop" :style="d(0.2 + k * 0.25)">blk {{ b }}</text>
          </g>
          <text x="216" y="14" class="tiny mid">ring of descriptors (shared memory)</text>
          <rect x="324" y="20" width="96" height="34" rx="6" class="box" />
          <text x="372" y="41" class="btxt">workers</text>
          <!-- packing into one slot -->
          <rect x="124" y="120" width="226" height="34" rx="5" class="slot" />
          <text x="110" y="141" class="tiny end">slot</text>
          <rect v-for="(b, k) in WIN" :key="'p' + b" :x="128 + k * 54" y="124" width="50" height="26" rx="3"
                class="fly" :style="{ ...d(1.3 + k * 0.25), fill: COLORS[b] }" />
          <path d="M372,56 C372,90 300,96 260,116" class="call pop" :style="d(1.2)" />
          <text x="236" y="176" class="tiny mid pop" :style="d(2.4)">one copy per piece, at its offset in the slot</text>
          <!-- one message -->
          <path d="M352,137 L410,137" class="msg pop" :style="d(2.6)" marker-end="url(#pp-arr)" />
          <defs><marker id="pp-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="arrh" /></marker></defs>
          <text x="416" y="141" class="tiny pop" :style="d(2.6)">peer</text>
          <text x="220" y="232" class="res ok pop" :style="d(2.8)">1 message, full slot, whatever the layout</text>
        </svg>
      </div>
    </div>

    <div class="verdict" :style="{ opacity: step >= 3 ? 1 : 0 }">
      <span class="ok">✓ layout no longer matters: every strategy sends the same messages, block-by-block is best</span>
      <span class="bad">✗ but every piece is still a send + a receive on the device, run in order by one worker group, plus an extra copy</span>
    </div>
  </div>
</template>

<style scoped>
.pp { display: flex; flex-direction: column; align-items: center; }
.panels { display: flex; gap: 2.2rem; }
.panel { display: flex; flex-direction: column; align-items: center; transition: opacity .4s; }
.panel.dim { opacity: .12; }
/* nothing animates while a panel is still greyed out: the animation starts on its click */
.panel.dim .pop, .panel.dim .fly { animation: none; opacity: 0; }
.name { font-weight: 700; font-size: 1.05rem; }
.sub { font-weight: 400; font-size: .8rem; opacity: .65; margin-left: .3rem; }
svg { overflow: visible; }
.lbl { font-size: 12px; fill: currentColor; opacity: .7; }
.blbl { font-size: 11px; font-weight: 700; fill: #fff; text-anchor: middle; font-family: ui-monospace, monospace; }
.tiny { font-size: 11px; fill: currentColor; opacity: .7; }
.tiny.mid { text-anchor: middle; } .tiny.end { text-anchor: end; } .tiny.end2 { text-anchor: start; }
.slot { fill: none; stroke: currentColor; stroke-opacity: .45; stroke-width: 1.5; }
.call { fill: none; stroke: currentColor; stroke-opacity: .5; stroke-width: 1.5; stroke-dasharray: 4 3; }
.box { fill: var(--pp-box); stroke: currentColor; stroke-opacity: .4; }
.btxt { font-size: 12px; text-anchor: middle; fill: currentColor; font-weight: 600; }
.desc { fill: var(--pp-box); stroke: currentColor; stroke-opacity: .35; }
.dtxt { font-size: 10.5px; text-anchor: middle; fill: currentColor; font-family: ui-monospace, monospace; }
.msg { stroke: currentColor; stroke-width: 2.5; }
.arrh { fill: currentColor; }
.res { font-size: 13px; font-weight: 700; text-anchor: middle; }
.res.ok { fill: var(--pp-ok); } .res.bad { fill: var(--pp-bad); }
.pop { opacity: 0; animation: pop .3s ease-out forwards; }
@keyframes pop { to { opacity: 1; } }
.fly { opacity: 0; animation: fly .45s ease-out forwards; }
@keyframes fly { from { opacity: 0; transform: translateY(-70px); } to { opacity: 1; transform: translateY(0); } }
.verdict { display: flex; flex-direction: column; gap: .3rem; align-items: center; font-size: .9rem; transition: opacity .4s; margin-top: .4rem; }
.verdict .ok { color: var(--pp-ok); font-weight: 600; } .verdict .bad { color: var(--pp-bad); font-weight: 600; }
</style>

<style>
.pp { --pp-box: #f1f5f9; --pp-ok: #059669; --pp-bad: #dc2626; }
html.dark .pp { --pp-box: #1e293b; --pp-ok: #34d399; --pp-bad: #f87171; }
</style>
