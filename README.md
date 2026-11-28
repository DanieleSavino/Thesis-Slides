# Implementation of Bine Tree Algorithms in NCCL for Multi-GPU Systems

Slides for the bachelor thesis defence of **Daniele Savino**, Sapienza University of Rome.
Advisor: **Prof. Daniele De Sensi** (HLC Lab).

The talk is about 10 minutes. It is built with [Slidev](https://sli.dev): every figure is an animated Vue component, and
clicks move the explanation forward. The theme reproduces the HLC Lab PowerPoint template.

## Run it

Requires Node.js ≥ 22.

```bash
cd Thesis
npm install
npm run dev          # opens http://localhost:3030
```

| Key | Action |
|---|---|
| `→` / `space` | next click / slide |
| `d` | toggle light / dark |
| `o` | slide overview |
| `p` (or `/presenter`) | presenter view with speaker notes and timer |

## Build and export

Run these from `Thesis/`:

```bash
npm run build        # static site in dist/ (relative paths, hash routing)
npm run export       # PDF (needs: npm i -D playwright-chromium)
npx slidev export bine.md --with-clicks   # PDF with one page per click
```

`dist/index.html` opens directly by double-click, with no server needed. `Thesis/vite.config.ts` builds the deck as one classic
script instead of ES modules, because browsers refuse to load modules from `file://`. Serving `dist/` from any static
server works too.

Deep links look like `…/#/16?clicks=3`.

## Release

`.github/workflows/release.yml` runs when you push a `v*` tag. It builds the site and the PDF, and attaches both
to a GitHub release:

```bash
git tag v1.0 && git push origin v1.0
```

The release then has `bine-slides-html.zip` (unzip, open `index.html`) and `bine-slides.pdf`.
The workflow can also be started by hand from the Actions tab; the files are then on the run page.

## Structure

```
.github/workflows/   release workflow
Thesis/
  bine.md              the deck: slides, click counts, speaker notes (in <!-- --> blocks)
  components/          one Vue component per figure, driven by :step="$clicks"
    *.json             benchmark data behind the results charts
  vite.config.ts       single classic-script build, so dist/ opens from disk
  style.css            HLC theme: font, title/kicker sizes, cover layout, colour tokens
  global-bottom.vue    HLC / Sapienza footer (enabled by `hlcFooter:` in the headmatter)
  public/              logos, cover stripes, fonts (URW Gothic, the Century Gothic stand-in)
```

### Slides

| # | Slide | Component |
|---|---|---|
| 1 | Cover | — |
| 2 | Each level out: more hops, less bandwidth | `ScaleDiagram` |
| 3 | Ring or binomial? Broadcast on 8 ranks | `PartnerSteps` |
| 4 | Binomial vs Bine tree construction | `TreeBuild` |
| 5 | Why port Bine to NCCL? | — |
| 6 | Channels: parallel, but wired at init | `ChannelModel` |
| 7 | Protocols: Simple, LL, LL128 | `ProtoCompare` |
| 8 | Bine tree in NCCL: one table, every root | `BineTreeRun` |
| 9 | Results: broadcast & reduce | `BineResults` |
| 10 | Bine butterfly: a recursive doubling on positions | `BineButterfly` |
| 11 | Splitting a window over channels: slice or pos | `ChannelSplit` |
| 12 | Results: allgather & reduce-scatter | `BineResults set="ar"` |
| 13 | Why PAT: pack the pieces, post once | `PatPack` |
| 14 | Results: Bine-PAT vs butterfly, ring and native PAT | `PatResults` |
| 15 | NCCL's double binary tree | `DoubleTree` |
| 16 | Allreduce: butterfly or tree? | `ArCompare` |
| 17 | Multi-root pipelined Bine tree | `BineArTree` |
| 18 | Results: allreduce | `ArResults` |
| 19 | Conclusions | `Conclusions` |
| 20 | Future work | `FutureWork` |

`AllgatherSim`, `TreeNet` and `Counter` are not used by the deck.

Components and data files are in `Thesis/components/`.

### Data

All numbers match the tables in the thesis. Each value is the median of 40 runs.

| File | Collectives | System |
|---|---|---|
| `bineBcastReduce.json` | broadcast, reduce | MeluXina, 4× A100 per node, 4–128 GPUs |
| `bineAgRs.json` | allgather, reduce-scatter | Leonardo, 4× A100 per node, 4–64 GPUs |
| `binePat.json` | allgather on PAT | Leonardo (4 GPUs/node) and MeluXina (1 GPU/node) |
| `bineAllreduce.json` | allreduce | MeluXina, 4× A100 per node, 4–128 GPUs |

## Editing notes

- After changing a slide's `clicks:` or adding a slide, restart the dev server. Edits to components hot-reload.
- Figures take `step` (the current click) as a prop instead of using `v-click`, so their animations stay in sync
  with the clicks. Colours are CSS variables, with a dark variant under `html.dark`.
- The theme is matched to the HLC template: the cover, footer and title sizes come from the template's PDF.
  If you change them, compare against the template.

## License

MIT, see [LICENSE](LICENSE). The HLC Lab and Sapienza logos belong to their owners.
