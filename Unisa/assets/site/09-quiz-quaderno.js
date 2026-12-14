  /* site.js · parte 09: dal quiz al punto giusto del quaderno e pannello "Rivedi". */
  /* ---------------- dal quiz al punto giusto del quaderno ----------------
     I link "nel quaderno" dei quiz hanno la forma
       Quaderno.html?trova=<domanda>&risp=<risposta giusta>&perche=<spiegazione>&da=quiz#<capitolo>
     Dentro il capitolo si cerca il blocco (paragrafo, voce di elenco, riga di tabella, riquadro…) che ha più parole
     in comune con domanda, risposta e spiegazione (le parole rare nel capitolo contano di più), lo si porta al centro
     dello schermo e lo si evidenzia. Se la domanda chiede un elenco o un confronto e la risposta è sparsa tra le
     righe di un elenco, di una tabella o di schede affiancate, si evidenzia tutto il gruppo.
     Se qualcosa non torna resta il salto al capitolo, come prima. */
  const STOPWORDS = new Set(
    (
      "il lo la i gli le un una uno del dello della dei degli delle al allo alla ai agli alle dal dallo dalla dai dagli dalle " +
      "nel nello nella nei negli nelle sul sullo sulla sui sugli sulle di da in con su per tra fra a e o ed od ma se non che chi cui come cosa quale quali " +
      "quanto quanti quando dove perche è sono essere ha hanno ho fa fanno puo possono deve devono viene vengono si ne ci vi mi ti sempre solo anche piu meno " +
      "molto tutto tutti tutte ogni questo questa questi queste quello quella quelli quelle suo sua suoi sue loro altro altra altri altre stesso stessa " +
      "cioe ossia oppure invece mentre prima dopo poi gia ancora niente nessuno qualcosa indica significa serve servono vero falso giusta giusto " +
      "the and for with"
    ).split(" ")
  );
  const stem = t => (t.length > 5 ? t.slice(0, 5) : t);
  const words = s =>
    (norm(s).match(/[a-z0-9]+/g) || [])
      .filter(t => (t.length > 2 || /\d/.test(t)) && !STOPWORDS.has(t))
      .map(stem);

  // gruppi che si evidenziano tutti insieme quando la risposta è sparsa tra le loro righe
  const GROUPS = "ul, ol, dl, table, .levels, .vs, .flow";

  function findPassage(sec, query) {
    const SEL =
      "p, li, tr, dt, dd, pre, figcaption, blockquote, summary, h3, h4, .def, .note, .exam, .levels > div, .vs > div, .flow > *, " +
      "div:not(:has(div, p, ul, ol, table, pre, h3, h4))"; // più le "schede" fatte solo di testo (es. la linea del tempo delle versioni)
    let blocks = [...sec.querySelectorAll(SEL)].filter(b => !b.closest(".ch-head"));
    // le "Domande lampo" a fine capitolo ripetono domande e risposte: il punto da ripassare è la spiegazione,
    // quindi si usano solo se nel capitolo non c'è altro (dal 14 dicembre 2026, per quiz e flashcard)
    const spiegazione = blocks.filter(b => !b.closest(".quiz"));
    if (spiegazione.length) blocks = spiegazione;
    blocks = blocks.filter(
      b => !blocks.some(o => o !== b && b.contains(o) && o.textContent.trim().length > 20)
    ); // solo i più interni
    if (!blocks.length) return null;
    // titolo (h3/h4) più vicino sopra ogni blocco: dà un po' di contesto
    const heads = [...sec.querySelectorAll("h3, h4")];
    const headOf = b => {
      let h = null;
      for (const x of heads) {
        if (x === b) break;
        if (x.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) h = x;
      }
      return h;
    };
    const describe = (b, kids) => ({
      b,
      kids, // solo per i gruppi: i blocchi che contiene
      set: new Set(words(b.textContent)),
      text: norm(b.textContent).replace(/\s+/g, " ")
    });
    const info = blocks.map(b => describe(b, null));
    // gruppi: elenco, tabella o schede affiancate che contengono almeno due blocchi, se non sono troppo lunghi
    const byGroup = new Map();
    blocks.forEach(b => {
      const g = b.parentElement && b.parentElement.closest(GROUPS);
      if (!g || !sec.contains(g) || g.closest(".quiz")) return;
      if (!byGroup.has(g)) byGroup.set(g, []);
      byGroup.get(g).push(b);
    });
    const groups = [];
    byGroup.forEach((kids, g) => {
      if (kids.length > 1 && g.textContent.length < 1600) groups.push(describe(g, kids));
    });
    const df = new Map();
    info.forEach(x => x.set.forEach(t => df.set(t, (df.get(t) || 0) + 1)));
    const N = info.length,
      idf = t => Math.log(1 + N / (df.get(t) || 0.5));
    const want = new Map();
    query.forEach(([s, w]) => words(s).forEach(t => want.set(t, Math.max(want.get(t) || 0, w))));
    const score = set => {
      let v = 0;
      want.forEach((w, t) => {
        if (set.has(t)) v += w * idf(t);
      });
      return v;
    };
    const phrase = norm(query[1][0]).replace(/\s+/g, " ").trim();
    const rate = x => {
      let v = score(x.set);
      if (!v) return 0;
      const h = headOf(x.kids ? x.kids[0] : x.b);
      if (h && h !== x.b) v += 0.3 * score(new Set(words(h.textContent)));
      if (phrase.length > 3 && phrase.length < 60 && x.text.includes(phrase)) v += 4;
      v /= 1 + 0.12 * Math.log(1 + x.set.size / 10); // i blocchi lunghi non vincono solo perché lunghi
      if (x.b.closest(".quiz")) v *= 0.45; // meglio la spiegazione che le "domande lampo"
      return v;
    };
    let best = null;
    info.forEach(x => {
      const v = rate(x);
      if (v && (!best || v > best.v)) best = { b: x.b, v };
    });
    if (!best || best.v <= 1.5) return null;
    /* Risposta a elenco ("i tre passi", "le 6 fasi", "quali sono…") o confronto ("differenza tra A e B"): spesso
       è sparsa tra le righe di un elenco, di una tabella o di schede affiancate, e una riga sola ne mostra un
       pezzo. Allora si evidenzia tutto il gruppo, ma solo se almeno due righe si aprono con un pezzo della risposta
       e insieme ne coprono più della riga migliore (dal 14 dicembre 2026). */
    const q = norm(query[0][0]).replace("trova le differenze tra", ""); // "lo unit testing trova le differenze tra…"
    const numero = "(due|tre|quattro|cinque|sei|sette|otto|nove|dieci|[2-9]|1[0-2])\\b(?![.,]\\d)"; // non "4.1"
    const asksList =
      /\b(quali sono|elenca|differenz\w*|confront\w*|contro|vs)\b/.test(q) ||
      new RegExp("\\b(i|le|gli|dei|delle|degli)\\s+" + numero).test(q);
    if (!asksList) return best.b;
    const inQuestion = new Set(words(query[0][0])),
      answer = [...new Set(words(query[1][0]))].filter(t => !inQuestion.has(t));
    const cover = set => answer.filter(t => set.has(t)).length;
    const single = cover(new Set(words(best.b.textContent)));
    // righe che "aprono" con un pezzo della risposta (nome della voce, prima cella della tabella)
    const opens = k => cover(new Set(words(k.textContent.trim().slice(0, 60)))) > 0;
    let group = null;
    groups.forEach(x => {
      if (x.text.length > 750 || cover(x.set) <= single) return;
      if (x.kids.filter(opens).length < 2) return;
      const v = rate(x);
      // il gruppo della riga migliore basta che faccia meglio; un altro gruppo deve fare molto meglio
      if ((x.kids.includes(best.b) ? v > best.v : v > best.v * 1.2) && (!group || v > group.v))
        group = { b: x.b, v };
    });
    return group ? group.b : best.b;
  }

  /* pagina di un quiz aperta dalla ricerca (Quiz.html#capitolo): evidenzia il capitolo da fare nell'elenco */
  function quizChapter() {
    if (!IS_QUIZ) return;
    const show = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      const b = id && [...document.querySelectorAll(".chap[data-c]")].find(x => x.dataset.c === id);
      if (!b) return;
      b.scrollIntoView({ block: "center", behavior: "smooth" });
      b.classList.add("ua-chap-spot");
      setTimeout(() => b.classList.remove("ua-chap-spot"), 2600);
    };
    show();
    window.addEventListener("hashchange", show);
  }

  function quizTarget() {
    const qs = new URLSearchParams(location.search);
    const q = qs.get("trova");
    if (q === null || !location.hash) return;
    const sec = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (!sec) return;
    let hit = null;
    try {
      hit = findPassage(sec, [
        [q, 1],
        [qs.get("risp") || "", 1.6],
        [qs.get("perche") || "", 0.8]
      ]);
    } catch (e) {}
    const target = hit || sec;
    const hits = [];
    if (hit) {
      const d = hit.closest("details");
      if (d) d.open = true;
      if (hit.tagName === "TABLE") hits.push(...hit.querySelectorAll("tr"));
      else hits.push(hit.tagName === "TR" ? hit : hit.closest(".levels > div, .vs > div") || hit);
      // "…tre proprietà:" seguito dall'elenco: evidenzia anche l'elenco
      const next = hit.nextElementSibling;
      if (
        /^(P|H3|H4)$/.test(hit.tagName) &&
        next &&
        /:\s*$/.test(hit.textContent) &&
        /^(UL|OL|DIV|TABLE|DL)$/.test(next.tagName)
      )
        hits.push(next);
      hits.forEach(h => h.classList.add("ua-spot"));
    }
    let userMoved = false;
    // scorre solo questa pagina (scrollIntoView, dentro il pannello del quiz, sposterebbe anche il quiz sotto);
    // dà quanto si è spostata la pagina
    const place = () => {
      if (userMoved) return 0;
      const r = (hits[0] || target).getBoundingClientRect(),
        last = hits.length ? hits[hits.length - 1].getBoundingClientRect() : r;
      const h = last.bottom - r.top,
        gap = hit && h < innerHeight - 140 ? (innerHeight - h) / 2 : 80;
      const y = Math.max(0, Math.round(r.top + scrollY - gap)),
        d = Math.abs(y - scrollY);
      // "instant": con lo scorrimento animato del sito la meta si calcolerebbe una volta sola, all'inizio
      window.scrollTo({ top: y, behavior: "instant" });
      return d;
    };
    /* I capitoli fuori schermo hanno un'altezza stimata (content-visibility in quaderno.css): dopo il salto
       quelli vicini alla meta si disegnano, cambiano altezza e il punto scivola via, anche di migliaia di pixel.
       Come jumpTo (06-riprendi.js): si corregge a ogni fotogramma finché la posizione resta ferma
       per qualche fotogramma di fila (al massimo 2 secondi circa). */
    const settle = () => {
      let calm = 0,
        left = 120;
      const step = () => {
        if (userMoved) return;
        calm = place() < 2 ? calm + 1 : 0;
        if (calm < 5 && --left > 0) requestAnimationFrame(step);
      };
      step();
    };
    settle();
    ["wheel", "touchstart", "keydown"].forEach(ev =>
      addEventListener(
        ev,
        () => {
          userMoved = true;
        },
        { once: true, passive: true }
      )
    );
    // le immagini caricano dopo e spostano la pagina: si riposiziona finché l'utente non scorre da solo
    addEventListener("load", settle, { once: true });
    setTimeout(settle, 400);
    setTimeout(settle, 1200);
    setTimeout(() => hits.forEach(h => h.classList.add("ua-spot-fade")), 6000);
    const fromQuiz = qs.get("da") === "quiz";
    if (EMBED) return; // nel pannello del quiz basta l'evidenziazione: per tornare c'è la × del pannello
    const msg = hit
      ? "Ecco il punto da ripassare."
      : "Non ho trovato il punto preciso: ecco l'inizio del capitolo.";
    // il quaderno si apre nella stessa scheda (anche nella web app): "Torna al quiz" torna indietro,
    // e il quiz si ritrova com'era (domanda o risultato con gli errori)
    if (fromQuiz)
      toast(msg, "Torna al quiz", () => {
        if (history.length > 1) history.back();
        else if (document.referrer) location.href = document.referrer;
      });
    else toast(msg);
  }

  /* ---------------- pannello "Rivedi questo punto nel quaderno" (pagine dei quiz) ----------------
     Il link si apre in un pannello sopra il quiz, nella stessa pagina: funziona uguale nel browser e nella
     web app installata (Mac, iPhone, Android), dove una nuova scheda farebbe uscire dall'app.
     Chiudendo il pannello (×, Esc, clic fuori, tasto indietro) il quiz è esattamente come prima.
     Cmd/Ctrl+clic apre comunque il quaderno in una scheda a parte. */
  let qs = null;
  function closeQuizSheet(fromHistory) {
    if (!qs || qs.hidden) return;
    qs.hidden = true;
    const f = qs.querySelector("iframe");
    if (f) f.remove(); // tolto l'iframe, la cronologia torna quella del quiz
    document.documentElement.classList.remove("ua-qs-open");
    if (!fromHistory && history.state && history.state.uaSheet) history.back();
    if (qs._from)
      try {
        qs._from.focus({ preventScroll: true });
      } catch (e) {}
  }
  function openQuizSheet(a) {
    if (!qs) {
      qs = el("div", { class: "ua-qs", role: "dialog", "aria-modal": "true", "aria-label": "Quaderno" });
      qs.innerHTML = `<div class="ua-qs-box"><div class="ua-qs-head"><span class="ua-qs-t"></span>
        <a class="ua-qs-ext" target="_blank" rel="noopener">Apri il quaderno</a>
        <button type="button" class="ua-qs-x" aria-label="Chiudi e torna al quiz">×</button></div>
        <div class="ua-qs-body"><p class="ua-qs-load">Cerco il punto nel quaderno…</p></div></div>`;
      document.body.append(qs);
      qs.addEventListener("click", e => {
        if (e.target === qs) closeQuizSheet();
      });
      qs.querySelector(".ua-qs-x").addEventListener("click", () => closeQuizSheet());
      // a pannello aperto i tasti del quiz (1–4, A–D, Invio) non devono rispondere o andare avanti di nascosto
      document.addEventListener(
        "keydown",
        e => {
          if (qs.hidden) return;
          e.stopPropagation();
          if (e.key === "Escape") {
            e.preventDefault();
            closeQuizSheet();
          }
        },
        true
      );
      window.addEventListener("popstate", () => {
        if (!qs.hidden && !(history.state && history.state.uaSheet)) closeQuizSheet(true);
      });
    }
    const href = a.href,
      plain = href.split("?")[0] + "#" + (href.split("#")[1] || "");
    qs._from = a;
    qs.classList.remove("is-ready");
    qs.querySelector(".ua-qs-t").textContent = a.dataset.cap
      ? "Quaderno · cap. " + a.dataset.cap
      : "Quaderno";
    qs.querySelector(".ua-qs-ext").href = plain;
    qs.hidden = false;
    document.documentElement.classList.add("ua-qs-open");
    // ogni volta un iframe nuovo: riusarne uno aggiungerebbe passi alla cronologia del quiz
    const f = el("iframe", { title: "Quaderno" });
    f.addEventListener("load", () => {
      if (f.src) qs.classList.add("is-ready");
    });
    f.src = href;
    qs.querySelector(".ua-qs-body").append(f);
    try {
      history.pushState(Object.assign({}, history.state || {}, { uaSheet: 1 }), "");
    } catch (e) {}
    qs.querySelector(".ua-qs-x").focus({ preventScroll: true });
  }
  function quizSheetLinks() {
    document.addEventListener("click", e => {
      const a = e.target.closest && e.target.closest("a.qlink");
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
      e.preventDefault();
      openQuizSheet(a);
    });
  }

