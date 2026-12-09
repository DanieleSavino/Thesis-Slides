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
clicks: 1
---

<div class="kicker">Introduction</div>

# NCCL: how GPUs talk to each other

<IntroFlow :step="$clicks" class="mt-6" />

<div v-click="1" class="banner text-center mt-6">This thesis: bring Bine (SC’25, up to 5× faster in MPI) into NCCL</div>

<!--
Addestrare un LLM, o eseguire una grande simulazione scientifica, richiede da centinaia a migliaia di GPU, e a ogni passo devono combinare i loro risultati — nel training, sommando i gradienti.
Questa comunicazione la fa NCCL. Non è un prototipo di ricerca: NVIDIA lo sviluppa insieme alle sue GPU, a NVLink e a InfiniBand, e PyTorch, JAX e Megatron-LM lo usano tutti. È per il multi-GPU quello che MPI è per i cluster di CPU. Batterlo significa battere una libreria ottimizzata dallo stesso produttore dell'hardware.
NCCL si basa soprattutto su ring, il cui numero di passi cresce con il numero di GPU.
[click] Bine è una famiglia di algoritmi (SC'25) con pochi passi e partner vicini, fino a 5× più veloce in MPI, ma in NCCL non esiste. Questa tesi lo porta lì.
-->

---
clicks: 5
---

<div class="kicker">Introduction · Collectives</div>

# Collectives: how GPUs combine their data

<CollectivesIntro :step="$clicks" class="mt-2" />

<!--
Una collettiva è uno schema di comunicazione a cui partecipano tutte le GPU. Queste cinque sono quelle di questa tesi.
[click] Broadcast: una GPU (la root) invia i suoi dati a tutte le altre.
[click] Reduce: i dati di tutte le GPU vengono sommati, il risultato arriva sulla root.
[click] Allgather: ogni GPU ha un pezzo, alla fine tutte hanno tutti i pezzi.
[click] Reduce-scatter: i dati vengono sommati, e ogni GPU tiene un pezzo del risultato.
[click] Allreduce: tutte ottengono la somma completa — è quella che domina il training (somma dei gradienti). È una reduce-scatter seguita da un'allgather, oppure una reduce seguita da un broadcast: le vedremo entrambe.
-->

---
clicks: 13
---

<div class="kicker">Partner selection</div>

# Ring or binomial? Broadcast on 8 ranks

<PartnerSteps :algos="['ring', 'binomial']" sequential :step="$clicks" />

<div class="banner text-center mt-8 !py-1.5 text-sm">Ring: steps grow with p, every link busy → large messages · Binomial: log₂p steps → small messages, but far partners</div>

<!--
Stesso broadcast, due modi di scegliere chi invia a chi.
[click ×10] Ring (quello di NCCL): una catena che parte dalla root, e il vettore è diviso in k = 4 chunk che la percorrono uno dietro l'altro, così più link sono occupati contemporaneamente: qui 10 slot. Il numero di slot cresce con il numero di GPU, e ogni slot paga un costo fisso di avvio → male per i messaggi piccoli su larga scala. Però ogni link è occupato in ogni slot, quindi per i messaggi grandi va a piena banda. La reduce è la stessa catena al contrario.
[click ×3] Binomiale: finisce in log₂p = 3 passi, con il vettore intero su ogni arco: niente pipeline, ma tre messaggi invece di dieci slot → molto meglio per i messaggi piccoli; per quelli grandi la root invia l'intero vettore log₂p volte. Il prezzo è la distanza: il primo invio attraversa tutto il ring (0→4).
Quindi: ring per i messaggi grandi, binomiale per quelli piccoli. Possiamo mantenere log p passi con partner più vicini? → Bine.
-->

---
clicks: 7
zoom: 0.92
---

<div class="kicker">Partner selection</div>

<h1 class="!mb-0">Binomial vs Bine tree construction</h1>

<div class="text-sm opacity-80 -mt-1"><b>Distance</b> = how many positions apart two ranks are on the ring. Neighbouring ranks share a node or a switch; far ones cross more of the network.</div>

<TreeBuild :step="$clicks" :levels="3" class="-mt-2" />

<div class="cite">Node labels = ranks, columns = the ring of 8 unrolled · D. De Sensi et al., <i>“Bine Trees: Enhancing Collective Operations by Optimizing Communication Locality”</i>, SC'25</div>

<!--
Distanza tra due rank = di quante posizioni sono separati sul ring (il minimo tra le due direzioni). I rank sono numerati in modo che rank vicini condividano un nodo o uno switch: un arco corto resta locale, uno lungo attraversa più rete e compete con più traffico.
[click] Binomiale, passo 1: duplico T0, sposto di +1, collego → rank 0-1.
[click] Passo 2: duplico, sposto di +2 → rank 2,3 sotto lo 0.
[click] Passo 3: duplico, sposto di +4 → rank 4-7: l'arco 0→4 copre metà dei rank.
[click] Bine, passo 1: duplico, specchio (banale), metto a destra → rank 1, distanza 1.
[click] Passo 2: duplico, specchio, metto a SINISTRA dello 0 → posizioni -1,-2 = rank 7,6 sul ring: root a distanza 1.
[click] Passo 3: duplico, specchio, metto a destra → rank 2-5, root a distanza 3 (Jacobsthal 1,1,3,5,11…).
[click] Stessa forma e profondità, archi più corti: totale 12 contro 9, salto massimo 4 contro 3.
-->

---
clicks: 2
---

<div class="kicker">Results · Broadcast & Reduce</div>

# Bine vs NCCL ring, 4 → 128 GPUs

<div class="howto -mt-4">Lower is better · chip: Bine vs ring, <span class="win">+ faster</span> / <span class="lose">− slower</span></div>

<BineResults :step="$clicks" />

<div class="cite">MeluXina, 4× A100 per node, root 0, median of 40 runs</div>

<!--
Log-log, latenza in funzione dei rank. p=4 è un singolo nodo (solo NVLink).
Chip = speedup di Bine rispetto al ring (+ Bine più veloce, − Bine più lento; % sotto 2×, × sopra) alla scala in cui Bine va meglio (p = 4 è un singolo nodo, quindi non conta).
16 kB, limitato dalla latenza: il ring ha bisogno di più passi al crescere di p, Bine solo log₂p → Bine +4.9× / +4.9× a 128 rank, qui il guadagno cresce con p.
[click] 1 MB: Bine +35% nel broadcast a 128 rank, +36% nella reduce a 16 rank; meno regolare che a 16 kB (il ring fa pipeline, Bine è store-and-forward senza recv+send fuse).
[click] 64 MB: limitato dalla banda, la root di Bine invia l'intero vettore log₂p volte mentre il ring lo fa scorrere una volta sola: Bine +3% nel broadcast a 128, ma −86% nella reduce anche alla sua scala migliore.
-->


---
clicks: 10
---

<div class="kicker">Background · Allgather & Reduce-scatter</div>

# Ring vs butterfly: same bytes, p − 1 vs log₂p steps

<AllgatherSim :algos="['ring', 'halving']" sequential :step="$clicks" class="mt-4" />

<div class="cite">allgather shown · reduce-scatter = the same steps reversed, adding instead of copying, same cost · groups of 4 ranks joined by one global link</div>

<!--
Allgather: ogni rank parte con il suo blocco di n/p e finisce con tutti. Entrambi gli algoritmi spostano gli stessi byte, (p−1)/p·n ≈ n per rank: è l'ottimo; differiscono solo nel numero di passi.
Ring (quello di NCCL): inoltro a r+1 il blocco ricevuto al passo precedente; p−1 passi → cresce linearmente con p. Solo 2 messaggi per passo attraversano il confine del gruppo: ottima località.
Butterfly (distance halving): scambio tutto ciò che ho con un partner a distanza 4, 2, 1 → 1, 2, 4 blocchi, log₂p passi. I messaggi più grandi vanno al partner più vicino.
[click ×7] Ring: 7 passi, un blocco per passo al vicino; solo 2 messaggi per passo sul link globale.
[click] Butterfly passo 0: distanza 4, 1 blocco. Notare che i blocchi posseduti sono a stride ({0, 4}): non contigui nel buffer.
[click] Passo 1: distanza 2, 2 blocchi. [click] Passo 2: distanza 1, 4 blocchi: finito in 3 passi invece di 7.
Reduce-scatter: stessi schemi al contrario, sommando i dati ricevuti invece di copiarli.
Prossima: come si ottiene il butterfly Bine.
-->

---
clicks: 11
---

<div class="kicker">Background · Allgather & Reduce-scatter</div>

# Bine butterfly: the same trees, relabeled

<ButterflyRemap :step="$clicks" class="mt-2" />

<!--
Il butterfly dell'allgather srotolato nel tempo: colonne = rank, righe = passi. A ogni passo ogni rank scambia tutto quello che ha con il partner a distanza 4, 2, 1.
[click] Seguiamo solo il blocco 0: i link che lo trasportano formano un albero — al passo 1 va a 4, al passo 2 a 2 e 6, al passo 3 al resto. Il butterfly è 8 alberi così, uno per blocco, che girano insieme.
[click ×7] Gli altri sette blocchi, uno per click, ciascuno da solo: l'albero del blocco b è quello del blocco 0 traslato di b (XOR con b), con la stessa forma. Sono gli 8 alberi che girano insieme nel butterfly.
[click] Torno all'albero del blocco 0 e lo stacco dal butterfly: è l'albero binomiale della slide della costruzione, somma delle distanze 12, partner di 0 a 4, 2, 1.
[click] Rinomino i rank con il remapping di Bine: lo stesso albero diventa l'albero Bine. Stessa forma, stessi passi, archi più corti: partner di 0 a 3, 1, 1, somma 9.
[click] Lo rimetto dentro: 8 alberi Bine insieme sono il butterfly Bine, partner a distanza 3, 1, 1, stessi 3 passi, stessi byte. Colonne srotolate come nella costruzione (… 6, 7, 0, 1 …): i due link tratteggiati fanno il giro del ring. Il prezzo è il layout: i blocchi che un rank invia non sono contigui nel buffer utente, quindi vanno ridistribuiti — quattro strategie (send, permute, block-by-block, double send), basta citarle.
-->

---
clicks: 4
---

<div class="kicker">Implementation · Channels</div>

# Splitting a window over channels: slice or pos

<ChannelSplit :step="$clicks" class="mt-1" />

<!--
Vincolati dal modello di NCCL: un channel = un thread block con la sua fetta del buffer e le sue connessioni, entrambe fissate prima che parta il kernel (l'host calcola la partizione, le connessioni vengono aperte all'init). Una finestra del butterfly si dimezza o raddoppia a ogni passo, le fette no.
Una chiamata consuma sempre un intero step della FIFO (un chunk), qualunque cosa sposti.
[click] Slice mode (default di NCCL): ogni channel ha una fetta di ogni blocco, quindi una finestra di g blocchi sono g pezzi a stride → g chiamate. Blocchi piccoli: 4 step, vuoti al 90%.
[click] Pos mode: un channel possiede blocchi interi, la finestra è un'unica sequenza contigua → 1 step. Grande vantaggio per i blocchi piccoli (allgather 1 kB, 64 rank: 191 µs contro 609 µs del block-by-block).
[click] Blocchi grandi: lo slice va bene (chunk pieni, tutti i channel). Pos: una finestra di 2^k posizioni tocca solo ⌈2^k nc/p⌉ channel, gli altri restano inattivi → qui il doppio degli step.
[click] Quindi si cambia modalità a nc·S per blocco, con S = 16 KiB trovato con uno sweep. Ma ogni modalità è solo il male minore: lo slice spreca step della FIFO, il pos spreca channel. L'ideale sarebbero chunk pieni su ogni channel.
Permute non può usare la pos mode (la sua permutazione finale attraversa i channel, e non c'è una barriera tra channel).
-->

---
clicks: 3
---

<div class="kicker">Results · Allgather & Reduce-scatter</div>

# Bine vs NCCL ring, 4 → 128 GPUs

<div class="howto -mt-4">Lower is better · chip: Bine vs ring, <span class="win">+ faster</span> / <span class="lose">− slower</span></div>

<BineResults set="ar" :step="$clicks" />

<div class="cite">Leonardo, 4× A100 per node, best Bine strategy per point, median of {{ $clicks === 0 ? 200 : 40 }} runs · size = block per rank</div>

<!--
Bine con la sua migliore strategia butterfly in ogni punto contro il ring; i chip riportano la scala in cui Bine va meglio, escluso p = 4 (singolo nodo). 16 B–512 B: run separata, mediana di 200 iterazioni invece di 40; in quell'intervallo la latenza è piatta (solo costo di avvio).
Chip = speedup di Bine rispetto al ring (+ Bine più veloce, − Bine più lento).
16 B: p−1 contro log₂p passi — il ring raddoppia con p, Bine aggiunge una costante. Bine davanti da 32 rank in su: allgather +5% / +43% / +2.2× a 32 / 64 / 128, reduce-scatter +14% / +55% / +2.5×.
Fino a 512 B il quadro è lo stesso: a 128 rank da +50% a +2.2× (allgather), da +2.0× a +2.5× (reduce-scatter).
[click] 1 kB: allgather +60% a 64 e +97% a 128 rank; reduce-scatter −14% a 64, +66% a 128 (il punto a 32 rank è escluso: outlier del ring, più lento che a 64). 16 kB (pulsante): ring davanti fino a 64 rank, Bine +2.5× nell'allgather a 128; reduce-scatter ancora −33% a 128 (escluso anche qui il punto a 32 rank).
[click] 1 MB: ring davanti fino a 16 rank (da −37% a −80%), Bine davanti a 64 e 128 (allgather +29% / +2.1×, reduce-scatter +42% / +50%).
[click] 4 MB: regime di banda, il ring vince quasi a ogni scala (da −3% a −91%); eccezione l'allgather a 32 rank (+19%) e a 128 (+11%). 64 MB (pulsante): il ring vince ovunque, da −28% a −2.4×.
Stessi byte spostati: la differenza è come vengono spostati i dati — chiamate a stride che consumano interi step della FIFO (slice mode), più una barriera per passo; il ring fa scorrere chunk pieni attraverso la recvCopySend fusa.
-->

---
clicks: 3
---

<div class="kicker">Baseline · Allreduce</div>

# Ring allreduce = reduce-scatter + allgather

<RingAllreduce :step="$clicks" class="mt-4" />

<!--
Il default di NCCL per le allreduce grandi.
[click] Reduce-scatter: p − 1 passi, al passo t il rank r invia il blocco r − t − 1 a r + 1, che lo somma; alla fine il rank r possiede il blocco r completamente ridotto (la diagonale).
[click] Allgather: i blocchi ridotti girano sullo stesso ring.
[click] Totale 2(p−1) passi: ogni byte inviato il numero minimo di volte, ma passi lineari in p. La versione butterfly (l'allreduce di Bine per vettori grandi) sposta gli stessi byte in 2 log₂p passi, ma le sue finestre cambiano dimensione a ogni passo, e questo si scontra con le fette fisse dei channel di NCCL (l'abbiamo visto nell'allgather). Prossima: l'altra allreduce di NCCL, un albero.
-->

---
clicks: 3
---

<div class="kicker">Allreduce · NCCL's tree</div>

# NCCL's double binary tree

<DoubleTree :step="$clicks" />

<div class="cite">P. Sanders et al., “Two-tree algorithms for full bandwidth broadcast, reduction and scan”, 2009 · NCCL builds the trees across nodes, a chain inside each node</div>

<!--
L'algoritmo di NCCL per le allreduce piccole e medie (per quelle grandi subentra il ring): una reduce + broadcast su alberi binari. Un albero binario, in pipeline a chunk: i chunk a, b, c salgono verso la root sommandosi (reduce, in blu), la root li gira e scendono con il risultato (broadcast, in arancione): le due fasi sovrapposte su chunk diversi, come vedremo per l'albero Bine. Con il secondo albero, i chunk d, e, f sono l'altra metà del vettore. Al massimo 2 figli per rank.
[click] Ma nel broadcast le foglie non inviano mai: metà dei rank lascia inattivo il proprio link in uscita, quelli interni inviano ogni byte due volte → il doppio del traffico del ring. Nella reduce è lo specchio: gli interni ricevono due volte.
[click] Secondo albero = il primo con i rank specchiati (r → p−1−r): i rank interni dell'uno sono le foglie dell'altro. Ogni albero trasporta metà del vettore, quindi ogni rank riceve n e invia n, come nel ring, con i pochi passi di un albero.
[click] Un albero Bine è binomiale: la root ha log₂p figli e invia ogni chunk log₂p volte. Teniamolo a mente per i vettori grandi. Prossima: l'allreduce su albero Bine, una root per channel.
-->

---
clicks: 3
zoom: 0.93
---

<div class="kicker">Implementation · Allreduce</div>

# Multi-root pipelined Bine tree

<BineArTree :step="$clicks" class="mt-0" />

<!--
Reduce salendo l'albero, poi broadcast scendendo, con il vettore diviso in chunk: la pipeline è lunga quanto il numero di chunk più la profondità per riempirla — metà dei passi dell'albero di NCCL, che passa per due alberi binari. Il prezzo: la root invia ogni chunk ai suoi log₂p figli, quindi ogni byte attraversa i link della root log₂p volte.
[click] Un unico kernel fuso: due gruppi di thread per rank, il gruppo di reduce (figli → padre, recvReduceSend) e il gruppo di broadcast (padre → figli, recvCopySend); la root fa recvReduceCopySend con tutti i thread. A differenza della reduce standalone (step-outer), un rank riceve da tutti i suoi figli insieme, quindi il chunk a sta già scendendo mentre b e c stanno ancora salendo: livelli ed entrambe le direzioni si sovrappongono, le primitive vengono costruite una volta sola.
[click] Una root per channel: la root del channel c = bit reversal di c (0, 4, 2, 6, …), l'albero è la tabella della root 0 ruotata. Root lontane tra loro anche con pochi channel, così i channel caricano link diversi.
[click] Perché: la root ha log₂p figli e invia ogni chunk log₂p volte. Con una sola root, il rank 0 ha il fan-out più grande in ogni channel; con una root per channel il fan-out è distribuito sui rank.
-->

---
clicks: 3
---

<div class="kicker">Results · Allreduce</div>

# Bine tree vs NCCL tree, ring and Bine butterfly

<div class="howto -mt-4">Lower is better · chip: Bine tree vs best NCCL, <span class="win">+ faster</span> / <span class="lose">− slower</span></div>

<ArResults :step="$clicks" />

<div class="cite">MeluXina, 4× A100 per node, median of 40 runs · hover for values</div>

<!--
I click scorrono 1 kB, 1 MB, 4 MB, 64 MB (16 kB con il suo pulsante). Chip = speedup dell'albero Bine rispetto all'algoritmo NCCL più veloce (tree o ring), + più veloce / − più lento, alla scala in cui l'albero Bine va meglio, escluso p = 4 (singolo nodo).
1 kB: l'albero NCCL è davanti a ogni scala, albero Bine −27% a 128 rank.
16 kB (solo pulsante): albero NCCL davanti, da −33% a 8 rank fino a −88% a 128.
[click] 1 MB: l'algoritmo più veloce in assoluto da 16 rank in su, +39% rispetto al miglior NCCL a 16 rank, +13% a 128.
[click] 4 MB: albero Bine +26% a 64 rank (+17% a 128), il più veloce da 32 rank in su; il ring è ancora davanti su 4–16 rank (da −16% a −30%).
[click] 64 MB: limitato dalla banda, la root invia ogni chunk log₂p volte (log₂p volte contro due, 3.5× in più a p = 128) → albero Bine −2.3× a 128; il chip prende la scala più favorevole, 8 rank, e anche lì è −43% rispetto all'albero NCCL. Prossimo passo: due alberi Bine complementari, come il double binary tree di NCCL.
Butterfly: da −28% fino a −8.3× rispetto al miglior NCCL — finestre che cambiano dimensione a ogni passo, su fette dei channel fissate prima del kernel.
-->

---
clicks: 5
---

<div class="kicker">Conclusions</div>

# What Bine brings to NCCL

<Conclusions :step="$clicks" />

<!--
Una card per collettiva: dove la struttura di Bine si ripaga dentro NCCL.
[click] Broadcast: a 128 rank l'albero Bine batte il ring a ogni dimensione, fino a +4.9× a 16 kB; con meno rank il vantaggio si restringe alle dimensioni intermedie, su un nodo vince sempre il ring.
[click] Reduce: stesso quadro, +4.9× a 16 kB e 128 rank, ma il ring si riprende i 64 MB a ogni scala (limitato dalla banda).
[click] Allgather: fino a +2.2× rispetto al ring (16 B, 128 rank); Bine davanti da 32 rank sui blocchi piccoli, e a 128 rank fino a 4 MB. Il butterfly conviene solo in pos mode; in slice mode ogni strategia degrada a block-by-block.
[click] Reduce-scatter: fino a +2.5× (16 B, 128 rank); a 128 rank Bine vince fino a 1 MB tranne a 16 kB (−33%), il ring si prende 4 MB e 64 MB.
[click] Allreduce, il contributo principale: non una delle allreduce del paper (entrambe basate sul butterfly), ma reduce + broadcast sull'albero Bine, con una root per channel. La più veloce a 1 MB da 16 rank in su, a 4 MB da 32 rank; sotto 1 MB l'albero NCCL resta davanti, da −19% a −1.9×. L'allreduce butterfly è da −28% a −3.0× a 1 MB.
(Se chiedono: nella tesi Bine è stato portato anche sul meccanismo PAT di NCCL — alla pari con il PAT nativo per i blocchi grandi, più lento per quelli piccoli.)
-->

---
clicks: 4
---

<div class="kicker">Future work</div>

# What's next

<FutureWork :step="$clicks" />

<!--
[click] Doppio albero Bine: la root dell'albero singolo ha log₂p figli, quindi un termine di banda che cresce con p — è quello il divario a 64 MB. Il secondo albero esiste per qualsiasi root; la parte difficile è il bilanciamento che fa funzionare il double binary tree di NCCL (ogni rank foglia in un albero, interno nell'altro), che gli alberi Bine, senza arità fissa, non danno gratis.
[click] Bine gerarchico (ci sto lavorando): varianti che tengono conto della topologia, dentro e tra i nodi. Ad esempio nell'allreduce una reduce-scatter dentro il nodo, poi ogni GPU usa la propria scheda di rete per inviare un pezzo indipendente: su Leonardo 4 GPU e 4 NIC per nodo, tutte usate in parallelo.
[click] La divisione pos/slice esiste perché le finestre si dimezzano e raddoppiano mentre la partizione di NCCL è fissata prima del kernel. Un ripartizionatore dei channel a run-time permetterebbe trasferimenti a chunk pieni a ogni dimensione, al costo di modifiche al modello dei channel di NCCL.
[click] Tutti i confronti sono contro il ring e il double binary tree di NCCL: un semplice albero binomiale sugli stessi kernel isolerebbe le distanze più corte di Bine dal guadagno dovuto a un albero in pipeline.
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
