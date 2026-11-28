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
clicks: 2
---

<div class="kicker">Motivation</div>

# Each level out: more hops, less bandwidth

<ScaleDiagram :step="$clicks" class="mx-auto block mt-3" />


<div class="cite">D. De Sensi, “Every Hop Counts”, SC26</div>

---
clicks: 7
---

<div class="kicker">Partner selection</div>

# Ring or binomial? Broadcast on 8 ranks

<PartnerSteps :algos="['ring', 'binomial']" :step="$clicks" class="mt-4" />

<div class="banner text-center mt-5">Ring: close partners, p−1 steps · Binomial: log₂p steps, far partners</div>

<!--
Ring: always the neighbour, but 7 steps (linear in p).
Binomial: done in 3 steps, but the first send crosses the whole ring (0→4).
Can we keep log p steps with closer partners? → Bine.
-->

---
clicks: 16
zoom: 0.92
---

<div class="kicker">Partner selection</div>

<h1 class="!mb-0">Binomial vs Bine tree construction</h1>

<TreeBuild :step="$clicks" :levels="3" class="-mt-2" />

<div class="cite">Node labels = ranks, columns = the ring of 8 unrolled · D. De Sensi et al., <i>“Bine Trees: Enhancing Collective Operations by Optimizing Communication Locality”</i>, SC'25</div>

<!--
[click] Binomial, step 1: duplicate T0.
[click] Shift by +1, attach: ranks 0-1.
[click] Step 2: duplicate T1.
[click] Shift by +2 (ranks 2,3), attach under 0.
[click] Step 3: duplicate T2.
[click] Shift by +4 (ranks 4-7), attach: edge 0→4 spans half the ranks.
[click] Bine, step 1: duplicate T0.
[click] Mirror (trivial for 1 node).
[click] Place right: rank 1, distance 1.
[click] Step 2: duplicate T1.
[click] Mirror the copy around its centre.
[click] Place it LEFT of 0: positions -1,-2, which on a ring of 8 are ranks 7,6 — root at distance 1.
[click] Step 3: duplicate T2.
[click] Mirror again.
[click] Place right: ranks 2-5, root at distance 3 (Jacobsthal 1,1,3,5,11…).
[click] Same shape/depth, shorter edges: total 12 vs 9, max hop 4 vs 3.
-->

---

<div class="kicker">This thesis</div>

# Why port Bine to NCCL?

<div class="grid grid-cols-[3fr_2fr] gap-8 mt-6 items-center">
<div>
  <div class="stack app">PyTorch · JAX · Megatron-LM</div>
  <div class="arrow-down">↓ AllReduce · AllGather · Broadcast · …</div>
  <div class="stack nccl">
    <div class="mb-1">NCCL</div>
    <span class="algo">Ring</span><span class="algo">Tree</span><span class="algo">…</span>
    <span v-click="2" class="algo new">Bine</span>
  </div>
  <div class="arrow-down">↓</div>
  <div class="grid grid-cols-2 gap-2">
    <div class="stack app">NVLink<div class="text-xs font-normal opacity-70">scale-up</div></div>
    <div class="stack app" style="color: #dc2626">InfiniBand / Ethernet<div class="text-xs font-normal opacity-70">scale-out, oversubscribed</div></div>
  </div>
</div>

<div class="flex flex-col gap-3 text-sm">
  <div class="card"><b>GPU training talks to NCCL, not MPI.</b> Bine exists for MPI (up to 5× faster, SC'25) but not here.</div>
  <div v-click="1" class="card"><b>NCCL leans on rings</b>, whose step count grows linearly with the number of GPUs.</div>
  <div v-click="2" class="card dark-card"><b>Goal:</b> log₂p steps <i>and</i> close partners, inside NCCL.</div>
</div>
</div>

---
clicks: 1
---

<div class="kicker">The NCCL model</div>

# Channels: parallel, but wired at init

<ChannelModel :step="$clicks" class="mt-4" />

<!--
A channel is NCCL's unit of parallelism: one thread block, its own slice of the buffer, its own connections.
[click] Key constraint: the connections of a channel are created once, at communicator init. The kernel cannot open new ones, so every peer an algorithm needs must be connected up front.
-->

---
clicks: 4
---

<div class="kicker">The NCCL model</div>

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

<div class="kicker">Implementation · Broadcast & Reduce</div>

# Bine tree in NCCL: one table, every root

<div class="text-sm opacity-70 -mt-2">Schedule built once for root 0 · any root t: peer = T[(r − t) mod p] + t · every edge carries the whole buffer</div>

<BineTreeRun :step="$clicks" class="mt-3" />

<!--
New algorithm NCCL_ALGO_BINE: root-0 send/recv tables (p × log p) stored in the channel, rotated for any root in O(1). Kernel runBine: one block per channel, walks the steps, calls Primitives with fan <1,0> or <0,1>. Edge labels = step.
[click] Broadcast, chunk-outer: for each chunk walk steps 0..s−1; no sync between chunks, so chunk B leaves the root while A is still going down. Root busy every slot: sends each chunk 3 times.
[click] Reduce, step-outer: for each step (s−1 → 0) the whole slice from one child before the next; parent can't start before the child is done → levels in series.
Each rank sends or receives per step → store-and-forward; the root moves the buffer s = log₂p times. Bandwidth term stays s·n·β (no ring-like amortisation) → expect Bine to win small/medium, lose at large sizes.
-->

---
clicks: 2
---

<div class="kicker">Results · Broadcast & Reduce</div>

# Bine vs NCCL ring, 4 → 128 GPUs

<BineResults :step="$clicks" class="mt-1" />

<div class="cite">MeluXina, 4× A100 per node, root 0, median of 40 runs · SIMPLE + LL = each at its best protocol · LL128 not enabled beyond one node</div>

<!--
Log-log, latency vs ranks. p=4 is a single node (NVLink only).
Solid SIMPLE, dashed LL. Two speedups at p=128: SIMPLE only, and each algorithm with its best protocol.
16 kB: ring O(p), Bine O(log p): 6.7× / 5.7× with SIMPLE; LL helps both, still 4.9× / 4.9×.
[click] 1 MB: 4.9× / 3.5× with SIMPLE, but the ring keeps LL up to 4 MB while Bine collapses with LL after 16 kB (store-and-forward, no fused recv+send) → 1.4× / 1.1×.
[click] 64 MB: bandwidth-bound, SIMPLE best for both: par in broadcast, ring 1.8× faster in reduce.
LL128: NCCL doesn't enable it beyond one node on MeluXina, so no comparison across scales.
-->


---
clicks: 4
---

<div class="kicker">Implementation · Allgather & Reduce-scatter</div>

# Bine butterfly: a recursive doubling on positions

<BineButterfly :step="$clicks" class="mt-2" />

<!--
Same Bine schedule idea, now a butterfly: every rank sends and receives at every step, with the same partner.
Rows are the 8 ranks in position order; a filled cell is a block the rank holds.
[click] Allgather: step k, 2^k blocks each way; rank 0 talks to 3, 7, 1 (rank distance 3, 1, 1 vs 4, 2, 1).
In position space the held blocks are always an aligned range.
[click] But the user buffer is in rank order: the same windows are scattered ({0,3} then {0,3,7,4}).
That is what the four strategies solve: send (exchange before), permute (reorder at the end), block-by-block (one call per block), double send (distance-halving schedule, circular windows).
[click] Reduce-scatter starts from the user buffer, in rank order: the input is redistributed into position order first (permute does it as a pre-step; send instead exchanges blocks at the end).
[click] Then the time reverse runs: the window halves and partial sums merge.
NCCL kernel: separate send and receive thread groups (fans ⟨0,1⟩ and ⟨1,0⟩), a barrier between steps.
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

<BineResults set="ar" :step="$clicks" class="mt-1" />

<div class="cite">Leonardo, 4× A100 per node, best Bine strategy per point, median of 40 runs · SIMPLE + LL = each at its best protocol · size = block per rank</div>

<!--
Bine with its best strategy at each point vs the ring.
1 kB: ring doubles with p, Bine adds a constant: 2.9× / 3.1× with SIMPLE at 64 ranks; with LL for both still 1.2× / 1.9×.
[click] 16 kB: SIMPLE 2.1× for Bine, but the ring with LL wins by 1.6–1.7×.
[click] 1 MB and up: ring 1.3–1.8× faster at every p, the gap doesn't depend on p.
Same bandwidth term (p−1)/p·n·β: the difference is how data is moved — strided calls that burn whole FIFO steps (slice mode), plus a barrier per step; the ring streams full chunks through the fused recvCopySend.
LL hurts Bine more again: smaller chunk → more calls, each a full step.
-->

---
clicks: 3
---

<div class="kicker">Implementation · Allgather on PAT</div>

# Why PAT: pack the pieces, post once

<PatPack :step="$clicks" class="mt-3" />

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

# Bine-PAT vs butterfly, ring and native PAT

<PatResults :step="$clicks" class="mt-1" />

<div class="cite">Allgather, SIMPLE (PAT exists only for SIMPLE), best strategy per point, median of 40 runs · hover for values</div>

<!--
Left, 4 GPUs per node: Bine-PAT is linear in p for small blocks (6–8 µs per added rank, like the ring): at 1 kB on 64 ranks the butterfly is 2.2× faster; still 1.3× faster than the ring.
[click] 16 kB: butterfly 1.8× faster, ring 1.2× slower than Bine-PAT.
[click] 1 MB+: full chunks in both, nothing to aggregate: within 3–14 % of the butterfly, ring 1.6× faster.
Right, 1 GPU per node (only config where native PAT runs): same machinery, native PAT 1.5× faster at 1 kB → the gap is execution (parallel workers, receive-and-forward from the slot), not the schedule.
Large blocks: all three within 8 %, Bine-PAT 5–8 % ahead of native PAT on 16 ranks — shorter Bine distances.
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
[click] Second tree = the first with ranks mirrored (r → p−1−r): internal ranks of one are the leaves of the other. Each tree carries half the vector, so every rank receives n and sends n → (1 + d/k) nβ, close to the ring, with tree latency.
[click] A Bine tree is binomial: the root has s children and sends each chunk s times → s nβ. Keep this in mind for large vectors. Now: how to build the allreduce on Bine — butterfly or tree?
-->

---
clicks: 3
---

<div class="kicker">Implementation · Allreduce</div>

# Allreduce: butterfly or tree?

<ArCompare :step="$clicks" class="mt-2" />

<!--
How do we build the allreduce? Recall NCCL: the vector is split among the channels once, by the host, before the kernel; every channel runs the whole collective on its own slice. Zoom on channel 0: the butterfly cuts it into 2 loops × 8 blocks (one block per position).
[click] Butterfly = reduce-scatter + allgather (Bine's large-vector allreduce). What rank 0 sends: reduce-scatter blocks 4–7, then 2–3, then 1; allgather 0, then 0–1, then 0–3. The window halves then doubles, so each step sends a different set of pieces, spread over the slice, one call per piece: 8, 4, 2, then 2, 4, 8. Exactly the slice/pos problem of the allgather, now in both halves.
[click] Tree = reduce + broadcast on the Bine tree. At every level a rank sends or receives the whole slice of its channel, in the same chunks. Fixed amount per edge → the NCCL partition fits without changes, and chunks pipeline through the levels.
[click] So the butterfly needs extra machinery for non-contiguous data (second partition, permutation, or PAT's staging and schedule thread); the tree needs none. That's why the allreduce goes on the tree.
-->

---
clicks: 3
---

<div class="kicker">Implementation · Allreduce</div>

# Multi-root pipelined Bine tree

<BineArTree :step="$clicks" class="mt-3" />

<!--
[click] One fused kernel: two thread groups per rank, reduce group (children → parent, recvReduceSend) and broadcast group (parent → children, recvCopySend); the root does recvReduceCopySend with all threads. Unlike the stand-alone reduce (step-outer), a rank receives from all its children at once, so chunk a is already coming down while b and c are still going up: levels and both directions overlap, primitives built once.
[click] One root per channel: root of channel c = bit reversal of c (0, 4, 2, 6, …), the tree is the root-0 table rotated. Roots far apart even with few channels, so channels load different links.
[click] Why: the root has s children and sends every chunk s times. With one root, rank 0 has the biggest fan-out in every channel; with one root per channel the fan-out is spread over the ranks.
-->

---
clicks: 4
---

<div class="kicker">Results · Allreduce</div>

# Bine tree vs NCCL tree, ring and Bine butterfly

<ArResults :step="$clicks" class="mt-1" />

<div class="cite">MeluXina, 4× A100 per node, median of 40 runs · right: each algorithm with its faster protocol (○ = LL) · hover for values</div>

<!--
Clicks step through 1 kB, 16 kB, 1 MB, 4 MB, 64 MB; chips at p=128 = Bine tree vs best NCCL (tree or ring), SIMPLE / best protocol.
1 kB: SIMPLE 1.1× vs NCCL tree, 8.4× vs ring; with LL the NCCL tree wins (1.3×).
[click] 16 kB: on par with the NCCL tree with SIMPLE; with LL NCCL tree 1.9× faster.
[click] 1 MB: fastest algorithm overall from 16 ranks on, up to 1.39× vs best NCCL with SIMPLE (16 ranks); 1.2× at 128, 1.1× even with LL allowed.
[click] 4 MB: Bine tree 1.2× at 128 with either protocol, fastest from 32 ranks on; the ring still ahead on 4–16 ranks by 14–22 %.
[click] 64 MB: bandwidth-bound, root sends each chunk s times → ring and double binary tree 2.3× faster. Next step: two complementary Bine trees, like NCCL's double binary tree.
Overall with SIMPLE: Bine tree fastest in 26 of 36 points. Butterfly: 1.2–6.1× slower than best NCCL — the fixed-partition cost of the previous slide.
-->

---
clicks: 4
---

<div class="kicker">Conclusions</div>

# What Bine brings to NCCL

<Conclusions :step="$clicks" />

<!--
Four components, one consistent picture of where the Bine structure pays for itself inside NCCL.
[click] Broadcast/reduce: at 128 ranks the tree already beats the ring at 1 kB, 3.4–6.5× up to 4 MB; the ring wins back only at 64 MB, bandwidth-bound. Fewer ranks → the win narrows to the middle sizes; on one node the ring always wins.
[click] Allgather/reduce-scatter: the butterfly only pays off in pos mode, below nc·S. There Bine grows with p by a constant instead of doubling like the ring. In slice mode every strategy degrades to block-by-block.
[click] PAT: removes the dependence on the layout, block-by-block becomes the best strategy. Not faster with 4 GPUs per node; with 1 GPU per node 1.55–1.74× vs ring, and 5–8 % faster than native PAT for blocks ≥ 1 MB at 16 ranks (shorter Bine distances). Native PAT still faster for small blocks (parallel factor, fused forward).
[click] Allreduce, the main contribution: not one of the paper's allreduces (both butterfly-based), but reduce + broadcast on the Bine tree, rooted per channel. Fastest at 1 MB on every scale, at 4 MB from 32 ranks; the butterfly allreduce is 1.3–3.4× slower at 1 MB. Matches or beats the NCCL tree up to 1 MB.
-->

---
clicks: 6
---

<div class="kicker">Future work</div>

# What's next

<FutureWork :step="$clicks" />

<!--
[click] Double Bine tree: the single tree's root has log2 p children, so a bandwidth term growing with p — that's the 64 MB gap. The second tree exists for any root; the hard part is the balancing that makes NCCL's double binary tree work (every rank a leaf in one tree, internal in the other), which Bine trees, without fixed arity, don't give for free.
[click] Roots are chosen once by bit reversal, which only spreads them apart; balancing fan-out and link load could close part of the gap where the NCCL tree still wins. The ring graph only approximates Bine's modular distance: search on the pairs Bine actually connects.
[click] The pos/slice split exists because windows halve and double while NCCL's partition is fixed before the kernel. PAT tried the kernel-side answer; the partition itself is the lever left — a run-time channel repartitioner, at the cost of changes to NCCL's channel model.
[click] Bine-PAT runs with parallel factor 1 and without the fused receive-and-forward: both already in native PAT, natural next steps, not a redesign.
[click] Standalone reduce/broadcast: one wide-fan Primitives object per kernel, pipelining to the first child, prototyped; early runs helped only past the ring crossover. The full sweep is the work left.
[click] All comparisons are against NCCL's ring and double binary tree: a plain binomial tree under the same kernels would isolate Bine's shorter distances from the gain of a pipelined tree.
-->
