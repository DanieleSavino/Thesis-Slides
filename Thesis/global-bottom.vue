<!-- logos use :src="./…" (page-relative, not rewritten by Vite) so they also load from the double-clickable build.
     HLC Lab footer, only for decks that set `hlcFooter: <text>` in the headmatter; hidden on cover/section slides -->
<template>
  <footer
    v-if="$slidev.configs.hlcFooter && !['cover', 'section', 'end'].includes($nav.currentLayout)"
    class="hlc-footer"
  >
    <img :src="'./hlc-logo.png'" alt="HLC Lab" class="f-hlc">
    <span class="sep" />
    <img :src="'./sapienza-logo.png'" alt="Sapienza Università di Roma" class="f-sap">
    <span class="f-txt">{{ $slidev.configs.hlcFooter }}</span>
    <span class="f-num">{{ $nav.currentPage }}</span>
  </footer>
</template>

<style>
/* geometry from the HLC template (pt × 1.0208): bar 40.4 px, hlc logo at x 44.1 (h 17.7), Sapienza at x 134.7 (h 22),
   text at x 254.7, 11 pt, #bcd8e8; page number ends at x 869 */
.hlc-footer {
  position: absolute; left: 0; right: 0; bottom: 0; height: 40.4px;
  background: #1d4763; color: #bcd8e8; font-size: 11.2px;
}
.hlc-footer > * { position: absolute; top: 50%; transform: translateY(-50%); }
.hlc-footer .f-hlc { left: 44.1px; height: 17.7px; }
.hlc-footer .sep { left: 120px; width: 1px; height: 17px; background: #bcd8e8; opacity: .45; }
.hlc-footer .f-sap { left: 134.7px; height: 22px; }
.hlc-footer .f-txt { left: 254.7px; }
.hlc-footer .f-num { right: 111px; }
</style>
