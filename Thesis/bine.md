---
theme: default
title: Implementation of Bine Tree Algorithms in NCCL for Multi-GPU Systems
colorSchema: auto   # light/dark switch: press "d" (or bottom-left nav); use "light"/"dark" to lock one
transition: fade
routerMode: hash   # URLs like /#/16: deep links work on any static server
hlcFooter: Bine Tree Algorithms in NCCL · Bachelor thesis
layout: cover
class: hlc-cover text-left
---

<img :src="'./hlc-logo-full.png'" class="c-hlc" alt="HLC Lab">
<img :src="'./sapienza-logo.png'" class="c-sap" alt="Sapienza Università di Roma">
<img :src="'./hlc-stripes.png'" class="c-stripes" alt="">

<div class="c-text">
  <div class="c-kick">Bachelor thesis · HLC Lab</div>
  <h1>Implementation of Bine Tree Algorithms in NCCL for Multi-GPU Systems</h1>
</div>
<div class="c-place">Sapienza University of Rome · 2026</div>
<div class="c-author">Daniele Savino</div>
<div class="c-contrib">Advisor: Prof. Daniele De Sensi</div>

---
clicks: 3
---

<div class="kicker">Introduction</div>

# NCCL: how GPUs talk to each other

<div class="grid grid-cols-[3fr_2fr] gap-8 mt-4 items-center">
<div>
  <div class="stack app">Training code<div class="text-xs font-normal opacity-70">PyTorch · JAX · Megatron-LM</div></div>
  <div class="arrow-down">↓ “sum these gradients across all GPUs”</div>
  <div class="stack nccl">
    <div class="mb-1">NCCL <span class="text-xs font-normal opacity-70">NVIDIA Collective Communications Library</span></div>
    <span class="algo">Ring</span><span class="algo">Tree</span><span class="algo">PAT</span>
    <span v-click="3" class="algo new">Bine</span>
  </div>
  <div class="arrow-down">↓ moves the bytes over</div>
  <div class="grid grid-cols-2 gap-2">
    <div class="stack app">NVLink<div class="text-xs font-normal opacity-70">GPUs in the same server · fast</div></div>
    <div class="stack app" style="color: #dc2626">InfiniBand / Ethernet<div class="text-xs font-normal opacity-70">between servers · slower, shared</div></div>
  </div>
</div>

<div class="flex flex-col gap-3 text-sm">
  <div class="card"><b>Many GPUs, one model.</b> Each GPU works on its share of the data; at every step they must combine their results.</div>
  <div v-click="1" class="card"><b>MPI</b> is the standard communication library of supercomputers. <b>NCCL</b> is NVIDIA’s counterpart for GPUs: the one PyTorch and JAX call.</div>
  <div v-click="2" class="card"><b>NCCL leans on rings:</b> the number of steps grows with the number of GPUs.</div>
  <div v-click="3" class="card dark-card"><b>This thesis:</b> bring Bine (SC’25, up to 5× faster in MPI) into NCCL: few steps <i>and</i> close partners.</div>
</div>
</div>

<!--
Large models are trained on hundreds or thousands of GPUs. Each GPU computes on its part of the data, and after every step the GPUs must combine what they computed: typically summing the gradients. That communication is done by a library.
[click] On supercomputers the standard is MPI. For GPUs, the library everyone uses is NVIDIA's NCCL: PyTorch, JAX and Megatron call it, never MPI. NCCL picks an algorithm (ring, tree, PAT) and moves the bytes over NVLink inside a server and InfiniBand between servers — the latter slower and shared.
[click] NCCL relies mostly on rings, whose number of steps grows linearly with the number of GPUs.
[click] Bine is a family of algorithms (SC'25) with a logarithmic number of steps and close partners, up to 5× faster in MPI, but it does not exist in NCCL. This thesis implements it there.
-->

---
clicks: 6
---

<div class="kicker">Introduction · Collectives</div>

# Collectives: how GPUs combine their data

<CollectivesIntro :step="$clicks" class="mt-2" />

<!--
A collective is a communication pattern in which all GPUs take part. These five are the ones of this thesis.
[click] Broadcast: one GPU (the root) sends its data to all the others.
[click] Reduce: the data of all GPUs is summed, the result lands on the root.
[click] Allgather: each GPU has one piece, at the end everyone has all the pieces.
[click] Reduce-scatter: the data is summed, and each GPU keeps one piece of the result.
[click] Allreduce: everyone gets the full sum — the one that dominates training (gradient sum). It is a reduce-scatter followed by an allgather, or a reduce followed by a broadcast: we will see both.
[click] To compare algorithms we use the classic latency–bandwidth model: sending m bytes costs α + mβ. α is a fixed cost per message (latency), β the time per byte. Algorithms differ in how many messages (α terms) and how many bytes (β terms) they need.
-->

---
clicks: 13
---

<div class="kicker">Partner selection</div>

# Ring or binomial? Broadcast on 8 ranks

<PartnerSteps :algos="['ring', 'binomial']" sequential :step="$clicks" class="mt-4" />

<div class="banner text-center mt-4">Ring: close partners, p + k − 2 slots · Binomial: log₂p steps, far partners</div>

<!--
Same broadcast, two ways of choosing who sends to whom.
[click ×10] Ring (NCCL's): a chain from the root, and the vector is split in k = 4 chunks that follow each other down it, so several links are busy at once. Once the first chunk has reached the last rank, a new one lands every slot: p + k − 2 = 10 slots of n/k bytes. Latency (p + k − 2)α, linear in p — that is what hurts at scale; bandwidth ≈ nβ for large k, every link busy at every slot, independent of p. Optimal k* = √((p−2)nβ/α) → T* = (√((p−2)α) + √(nβ))². Reduce is the same chain reversed, same cost.
[click ×3] Binomial: done in log₂p = 3 steps, the whole vector on every edge → log₂p (α + nβ): no pipeline, but three messages instead of ten slots. The price is the distance, the first send crosses the whole ring (0→4).
Same model cost for any binomial tree: the model ignores distance. Can we keep log p steps with closer partners? → Bine.
-->

---
clicks: 7
zoom: 0.92
---

<div class="kicker">Partner selection</div>

<h1 class="!mb-0">Binomial vs Bine tree construction</h1>

<TreeBuild :step="$clicks" :levels="3" class="-mt-2" />

<div class="cite">Node labels = ranks, columns = the ring of 8 unrolled · D. De Sensi et al., <i>“Bine Trees: Enhancing Collective Operations by Optimizing Communication Locality”</i>, SC'25</div>

<!--
[click] Binomial, step 1: duplicate T0, shift by +1, attach → ranks 0-1.
[click] Step 2: duplicate, shift by +2 → ranks 2,3 under 0.
[click] Step 3: duplicate, shift by +4 → ranks 4-7: edge 0→4 spans half the ranks.
[click] Bine, step 1: duplicate, mirror (trivial), place right → rank 1, distance 1.
[click] Step 2: duplicate, mirror, place LEFT of 0 → positions -1,-2 = ranks 7,6 on the ring: root at distance 1.
[click] Step 3: duplicate, mirror, place right → ranks 2-5, root at distance 3 (Jacobsthal 1,1,3,5,11…).
[click] Same shape and depth, shorter edges: total 12 vs 9, max hop 4 vs 3.
-->

---
clicks: 4
---

<div class="kicker">The NCCL model · Protocols</div>

# Protocols: Simple, LL, LL128

<ProtoCompare :step="$clicks" class="mt-1" />

<!--
A protocol = how data and synchronisation are encoded in a slot.
[click] Simple: raw data, then a memory fence, then the head/tail counter. Full bandwidth, but the fence + separate flag cost latency → large messages.
[click] LL: every 8-byte store carries 4 B data + 4 B flag; the receiver polls the flag, no fence, consumes word by word → low latency, but half the bandwidth → small messages.
[click] LL128: same idea on 128-byte lines (120 B data + 8 B flag), relies on NVLink delivering 128 B stores atomically and in order → near-Simple bandwidth with LL-like latency, only where the hardware guarantees it.
[click] Payload per store: Simple 100%, LL 50%, LL128 93.75%.
The algorithm/protocol pair is picked by NCCL's tuning model per message size; every pair is a separate compiled kernel.
(Click the diagram to replay the animation.)
-->

---
clicks: 2
---

<div class="kicker">Results · Broadcast & Reduce</div>

# Bine vs NCCL ring, 4 → 128 GPUs

<div class="costs -mt-5">

<span class="rg"><span class="k">NCCL ring</span>$(p+k-2)\,(\alpha + \tfrac{n}{k}\beta)$</span>

<span class="bine"><span class="k">Bine tree</span>$\log_2 p\,(\alpha + n\beta)$</span>

</div>

<BineResults :step="$clicks" />

<div class="cite">MeluXina, 4× A100 per node, root 0, median of 40 runs · NCCL protocols: SIMPLE = full bandwidth, LL = lower latency at half the bandwidth</div>

<!--
NCCL protocols, one line: SIMPLE moves raw data then a flag (full bandwidth, higher latency); LL attaches a flag to every 8 bytes (low latency, half the bandwidth). NCCL picks per size. "SIMPLE + LL" = each algorithm at its best protocol.
Log-log, latency vs ranks. p=4 is a single node (NVLink only).
Solid SIMPLE, dashed LL. Two gains, each at the scale where Bine does best (p = 4 is a single node, so it does not count): SIMPLE only, and each algorithm with its best protocol.
16 kB, latency-bound: ring (p+k−2)α vs Bine log₂p α → 6.7× / 5.7× with SIMPLE; LL helps both, still 4.9× / 4.9× — all four at 128 ranks, the gain grows with p here.
[click] 1 MB: 4.9× / 3.5× with SIMPLE at 128, but the ring keeps LL up to 4 MB while Bine collapses with LL after 16 kB (store-and-forward, no fused recv+send) → with the best protocol only +35% in broadcast at 128, and +36% in reduce only at 16 ranks.
[click] 64 MB: bandwidth-bound, log₂p nβ vs ≈ nβ, SIMPLE best for both: Bine +3% in broadcast, ring +86% in reduce.
LL128: NCCL doesn't enable it beyond one node on MeluXina, so no comparison across scales.
-->


---
clicks: 10
---

<div class="kicker">Background · Allgather & Reduce-scatter</div>

# Ring vs butterfly: same bytes, p − 1 vs log₂p steps

<div class="costs -mt-2 mb-2">

<span class="rg"><span class="k">ring</span>$(p-1)\,\alpha + n\beta$</span>

<span class="ntree"><span class="k">butterfly</span>$\log_2 p\;\alpha + n\beta$</span>

</div>

<AllgatherSim :algos="['ring', 'halving']" sequential :step="$clicks" class="mt-4" />

<div class="cite">allgather shown · reduce-scatter = the same steps reversed, adding instead of copying, same cost · groups of 4 ranks joined by one global link</div>

<!--
Allgather: every rank starts with its block of n/p and ends with all of them. Both algorithms move the same bytes, (p−1)/p·n ≈ n per rank: that's optimal, and from here on we write the bandwidth term as nβ.
Ring (NCCL's): forward the block received at the previous step to r+1; p−1 steps → latency linear in p. Only 2 messages per step cross the group boundary: great locality.
Butterfly (distance halving): exchange everything you hold with a partner at distance 4, 2, 1 → 1, 2, 4 blocks, log₂p steps. Biggest messages to the closest partner.
[click ×7] Ring: 7 steps, one block per step to the neighbour; only 2 messages per step on the global link.
[click] Butterfly step 0: distance 4, 1 block. Note the held blocks are strided ({0, 4}): not contiguous in the buffer.
[click] Step 1: distance 2, 2 blocks. [click] Step 2: distance 1, 4 blocks: done in 3 steps instead of 7.
Reduce-scatter: same patterns reversed, adding the received data instead of copying it.
Bine butterfly: the same pattern with partners at distance 3, 1, 1 instead of 4, 2, 1. The price is the layout: the blocks a rank sends are not contiguous in the user buffer, so they have to be redistributed — four strategies (send, permute, block-by-block, double send), just cite them.
-->

---
clicks: 1
---

<div class="kicker">The NCCL model · Channels</div>

# Channels: fixed slices, fixed connections

<ChannelModel :step="$clicks" class="mt-4" />

<!--
A channel is NCCL's unit of parallelism: one thread block, its own slice of the buffer, its own connections.
[click] Two things are locked before the kernel starts. The partition: computed by the host (continuous byte distribution) and never changed, while a butterfly window halves or doubles at every step. The connections: created once at communicator init, and the kernel cannot open new ones, so every peer an algorithm will ever need must be connected up front.
-->

---
clicks: 4
---

<div class="kicker">Implementation · Channels</div>

# Splitting a window over channels: slice or pos

<ChannelSplit :step="$clicks" class="mt-1" />

<!--
A call always burns one full FIFO step (one chunk), whatever it moves.
[click] Slice mode (NCCL default): every channel has a slice of every block, so a window of g blocks is g strided pieces → g calls. Small blocks: 4 steps, 90% empty.
[click] Pos mode: a channel owns whole blocks, the window is one contiguous run → 1 step. Big win for small blocks (allgather 1 kB, 64 ranks: 191 µs vs 609 µs block-by-block).
[click] Large blocks: slice is fine (full chunks, all channels). Pos: a window of 2^k positions touches only ⌈2^k nc/p⌉ channels, the others idle → twice the steps here.
[click] So we switch at nc·S per block, S = 16 KiB found by sweeping. But each mode is only the lesser evil: slice wastes FIFO steps, pos wastes channels. The ideal would be full chunks on every channel.
Permute can't use pos mode (its final permutation crosses channels, no inter-channel barrier).
-->

---
clicks: 2
---

<div class="kicker">Results · Allgather & Reduce-scatter</div>

# Bine vs NCCL ring, 4 → 64 GPUs

<div class="costs -mt-5">

<span class="rg"><span class="k">NCCL ring</span>$(p-1)\,\alpha + n\beta$</span>

<span class="bine"><span class="k">Bine butterfly</span>$\log_2 p\;\alpha + n\beta$</span>

</div>

<BineResults set="ar" :step="$clicks" />

<div class="cite">Leonardo, 4× A100 per node, best Bine strategy per point, median of 40 runs · SIMPLE + LL = each at its best protocol · size = block per rank</div>

<!--
Bine with its best strategy at each point vs the ring; the chips report the scale where Bine does best, p = 4 excluded (single node). 16 B–512 B: separate run, up to 32 ranks; latency is flat over the whole range (pure α). Buttons: 4 MB / 64 MB dropped (bandwidth regime, same story as 1 MB).
16 B: (p−1)α vs log₂p α — ring doubles with p, Bine adds a constant: +80% / +95% with SIMPLE at 32 ranks; with LL for both +10% / +4%.
Up to 512 B the picture is flat (pure α); with LL Bine's lead shrinks to +2% / +3% at 512 B (best +7% / +16% at 128 B).
[click] 1 kB: crossover — at 32 ranks the ring with LL now wins (+11% / +2%); Bine needs 64 ranks to come out ahead: +17% / +90% (SIMPLE only 2.9× / 3.1×). From 16 kB the ring with LL wins at every scale (+57–68% at 64).
[click] 1 MB and up: ring +30–80% at every p, the gap doesn't depend on p.
Same bandwidth term nβ: the difference is how data is moved — strided calls that burn whole FIFO steps (slice mode), plus a barrier per step; the ring streams full chunks through the fused recvCopySend.
LL hurts Bine more again: smaller chunk → more calls, each a full step.
-->

---
clicks: 3
---

<div class="kicker">Implementation · Allgather on PAT</div>

# Bine on PAT: pack the pieces, post once

<PatPack :step="$clicks" class="mt-3" />

<div class="cite">PAT: S. Jeaugey, “PAT: a new algorithm for all-gather and reduce-scatter operations at scale”, arXiv:2506.20252, 2025 · NCCL ≥ 2.23, 1 GPU per node only</div>

<!--
Same schedule, same strategies: only the execution changes.
[click] Butterfly kernels: the window is scattered in the output buffer, so it goes out as one call per piece, and every call burns a whole FIFO step even if tiny.
[click] PAT machinery (NCCL's own, used by its PAT allgather): one schedule thread writes a descriptor per piece into a ring in shared memory; workers copy each piece to its offset in the slot; the slot is posted once. The network sees one message per slot, whatever the strategy or partition.
Butterfly steps become PAT "dimensions"; no one-GPU-per-node restriction (native PAT has it). SIMPLE only, slice mode only.
[click] Gain: layout doesn't matter anymore, all 4 strategies issue the same messages → block-by-block is best.
Cost: each piece is still a send + recv operation, executed in order by a single worker group (native PAT uses several and forwards straight from the slot), plus one extra local copy.
-->

---
clicks: 2
---

<div class="kicker">Results · Allgather on PAT</div>

# Bine-PAT vs native PAT and ring, 1 GPU per node

<PatResults only="one" :step="$clicks" class="mt-2" />

<div class="cite">MeluXina, 1 A100 per node (native PAT runs only here), SIMPLE, best Bine strategy per point, median of 40 runs · hover for values</div>

<!--
Every transfer crosses the network; same PAT machinery for both, different schedule. The last point is 32 nodes, one A100 each.
16 kB: Bine-PAT +92% vs ring at 32 ranks, with native PAT still 10% ahead of it. Native PAT is +10–51% faster than Bine-PAT up to 16 kB (1 kB too, via its button): Bine-PAT lacks the parallel factor and the receive-and-forward from the slot → the gap is execution, not schedule. Both well ahead of the ring with SIMPLE (18 µs per added rank).
[click] 1 MB: bandwidth-bound (nβ for all), the three within 13%; Bine-PAT is best at 16 ranks — +4% vs the ring, +9% vs native PAT — while at 32 the ring takes back 6%.
[click] 64 MB: Bine-PAT 8% ahead of native PAT at 16 and at 32 ranks, and ahead of the ring by 4% on 4 nodes, 2% at 16, 0.2% at 32 — the shorter Bine distances matter when every transfer crosses the network.
(With 4 GPUs per node, in the thesis: Bine-PAT is not faster than the butterfly kernels.)
-->

---
clicks: 3
---

<div class="kicker">Baseline · Allreduce</div>

# Ring allreduce = reduce-scatter + allgather

<RingAllreduce :step="$clicks" class="mt-4" />

<!--
NCCL's default for large allreduces.
[click] Reduce-scatter: p − 1 steps, at step t rank r sends block r − t to r + 1, which adds it; at the end rank r owns block r + 1 fully reduced.
[click] Allgather: the reduced blocks go around the same ring.
[click] Total 2(p−1)α + 2nβ: bandwidth-optimal, latency linear in p. The butterfly version (Bine's large-vector allreduce) has the same bandwidth term with 2 log₂p α, but its windows change size at every step, which fights NCCL's fixed channel slices (we saw it in the allgather). Next: NCCL's other allreduce, a tree.
-->

---
clicks: 3
---

<div class="kicker">Allreduce · NCCL's tree</div>

# NCCL's double binary tree

<DoubleTree :step="$clicks" />

<div class="cite">P. Sanders et al., “Two-tree algorithms for full bandwidth broadcast, reduction and scan”, 2009 · NCCL builds the trees across nodes, a chain inside each node</div>

<!--
NCCL's algorithm for small and medium allreduces (the ring takes over for large ones): a reduce + broadcast on binary trees. One binary tree, pipelined: the vector streams down in chunks, at most 2 children per rank.
[click] But in a broadcast the leaves never send: half the ranks leave their outgoing link idle, the internal ones send every byte twice → bandwidth term 2nβ, twice the ring.
[click] Second tree = the first with ranks mirrored (r → p−1−r): internal ranks of one are the leaves of the other. Each tree carries half the vector, so every rank receives n and sends n → (1 + log₂p/k) nβ, close to the ring, with tree latency.
[click] A Bine tree is binomial: the root has log₂p children and sends each chunk log₂p times → log₂p nβ. Keep this in mind for large vectors. Next: the Bine tree allreduce, one root per channel.
-->

---
clicks: 3
zoom: 0.93
---

<div class="kicker">Implementation · Allreduce</div>

# Multi-root pipelined Bine tree

<div class="costs -mt-3 mb-1">

<span class="bine"><span class="k">Bine tree</span>$2(k+\log_2 p)\,\alpha + \log_2 p\,(1+\tfrac{\log_2 p}{k})\,n\beta$</span>

<span class="ntree"><span class="k">NCCL tree</span>$4(k+\log_2 p)\,\alpha + 2(1+\tfrac{\log_2 p}{k})\,n\beta$</span>

</div>

<BineArTree :step="$clicks" class="mt-0" />

<!--
Cost of the fused tree, with the vector split in k chunks: 2(k + log₂p) α — the pipeline is k slots long plus the depth it takes to fill it, up and down — and log₂p (1 + log₂p/k) nβ, because the root sends every chunk to its log₂p children. With k >> log₂p the fill vanishes and the two terms are k α and log₂p nβ: few steps, but every byte crosses the root's links log₂p times.
[click] One fused kernel: two thread groups per rank, reduce group (children → parent, recvReduceSend) and broadcast group (parent → children, recvCopySend); the root does recvReduceCopySend with all threads. Unlike the stand-alone reduce (step-outer), a rank receives from all its children at once, so chunk a is already coming down while b and c are still going up: levels and both directions overlap, primitives built once.
[click] One root per channel: root of channel c = bit reversal of c (0, 4, 2, 6, …), the tree is the root-0 table rotated. Roots far apart even with few channels, so channels load different links.
[click] Why: the root has log₂p children and sends every chunk log₂p times. With one root, rank 0 has the biggest fan-out in every channel; with one root per channel the fan-out is spread over the ranks.
-->

---
clicks: 3
---

<div class="kicker">Results · Allreduce</div>

# Bine tree vs NCCL tree, ring and Bine butterfly

<div class="costs -mt-5">

<span class="rg"><span class="k">NCCL ring</span>$2(p-1)\,\alpha + 2n\beta$</span>

<span class="ntree"><span class="k">NCCL tree</span>$4(k+\log_2 p)\,\alpha + 2(1+\tfrac{\log_2 p}{k})\,n\beta$</span>

<span class="bine"><span class="k">Bine tree</span>$2(k+\log_2 p)\,\alpha + \log_2 p\,(1+\tfrac{\log_2 p}{k})\,n\beta$</span>

</div>

<ArResults :step="$clicks" />

<div class="cite">MeluXina, 4× A100 per node, median of 40 runs · right: each algorithm with its faster protocol (○ = LL) · hover for values</div>

<!--
Clicks step through 1 kB, 1 MB, 4 MB, 64 MB (16 kB via its button); chips = Bine tree vs best NCCL (tree or ring) at the scale where the Bine tree does best, p = 4 excluded (single node), SIMPLE / best protocol, gains below 2× as +x%.
1 kB: SIMPLE +16% vs NCCL tree at 32 ranks (+13% at 128), 8.4× vs ring; with LL the NCCL tree wins (+27% at 128).
16 kB (button only): +8% vs the NCCL tree with SIMPLE at 32 ranks (+3% at 128); with LL the NCCL tree wins, from +33% at 8 ranks to +89% at 128.
[click] 1 MB: fastest algorithm overall from 16 ranks on, up to +39% vs best NCCL with SIMPLE (16 ranks); +20% at 128, +10% even with LL allowed.
[click] 4 MB: Bine tree +26% at 64 ranks with either protocol (+17% at 128), fastest from 32 ranks on; the ring still ahead on 4–16 ranks by 16–28 %.
[click] 64 MB: bandwidth-bound, the root sends each chunk log₂p times (log₂p nβ vs 2nβ, 3.5× at p = 128) → ring and double binary tree 2.3× faster at 128; the chip picks the kindest scale, 8 ranks, and even there the NCCL tree is +43%. Next step: two complementary Bine trees, like NCCL's double binary tree.
Overall with SIMPLE: Bine tree fastest in 26 of 36 points. Butterfly: from +20% up to 6.1× slower than best NCCL — windows that change size every step, on channel slices fixed before the kernel.
-->

---
clicks: 4
---

<div class="kicker">Conclusions</div>

# What Bine brings to NCCL

<Conclusions :step="$clicks" />

<!--
Four components, one consistent picture of where the Bine structure pays for itself inside NCCL.
[click] Broadcast/reduce: at 128 ranks the tree beats the ring from 1 kB to 4 MB even when the ring may use LL, up to 4.9× (reduce, 16 kB; 6.7× SIMPLE-only); the ring wins back only at 64 MB, bandwidth-bound. Fewer ranks → the win narrows to the middle sizes; on one node the ring always wins.
[click] Allgather/reduce-scatter: up to +90% vs the ring at its best protocol (reduce-scatter, 1 kB, 64 ranks; 3.1× SIMPLE-only). The butterfly only pays off in pos mode, below nc·S. There Bine grows with p by a constant instead of doubling like the ring. In slice mode every strategy degrades to block-by-block.
[click] PAT: removes the dependence on the layout, block-by-block becomes the best strategy. Not faster with 4 GPUs per node; with 1 GPU per node up to +51% vs the ring at its best protocol (16 kB, 16 ranks; SIMPLE-only +55–92% from 16 to 32 ranks), and 5–10 % faster than native PAT for blocks ≥ 1 MB at 16 and 32 ranks (shorter Bine distances). Native PAT still faster for small blocks (parallel factor, fused forward).
[click] Allreduce, the main contribution: not one of the paper's allreduces (both butterfly-based), but reduce + broadcast on the Bine tree, rooted per channel. Fastest at 1 MB on every scale, at 4 MB from 32 ranks; the butterfly allreduce is +30% to 3.4× slower at 1 MB. Matches or beats the NCCL tree up to 1 MB.
-->

---
clicks: 3
---

<div class="kicker">Future work</div>

# What's next

<FutureWork :step="$clicks" />

<!--
[click] Double Bine tree: the single tree's root has log₂p children, so a bandwidth term growing with p — that's the 64 MB gap. The second tree exists for any root; the hard part is the balancing that makes NCCL's double binary tree work (every rank a leaf in one tree, internal in the other), which Bine trees, without fixed arity, don't give for free.
[click] The pos/slice split exists because windows halve and double while NCCL's partition is fixed before the kernel. A run-time channel repartitioner would let full-chunk transfers apply at every size, at the cost of changes to NCCL's channel model.
[click] All comparisons are against NCCL's ring and double binary tree: a plain binomial tree under the same kernels would isolate Bine's shorter distances from the gain of a pipelined tree.
-->

---
layout: cover
class: hlc-cover hlc-end text-left
---

<img :src="'./hlc-logo-full.png'" class="c-hlc" alt="HLC Lab">
<img :src="'./sapienza-logo.png'" class="c-sap" alt="Sapienza Università di Roma">
<img :src="'./hlc-stripes.png'" class="c-stripes" alt="">

<div class="c-text">
  <div class="c-kick">Thank you</div>
  <h1>Questions?</h1>
</div>

<div class="c-qrs">
  <figure><img :src="'./thesis_qr.png'" alt="QR code: thesis"><figcaption>Thesis</figcaption></figure>
  <figure><img :src="'./slides_qr.png'" alt="QR code: slides"><figcaption>Slides</figcaption></figure>
</div>

<div class="c-author">Daniele Savino</div>
<div class="c-contrib">Advisor: Prof. Daniele De Sensi</div>
