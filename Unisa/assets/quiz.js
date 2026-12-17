/* Studium (Appunti Unisa) · motore comune dei quiz.
   Ogni pagina "Quiz XX.html" contiene solo i dati (CHAPTERS, Q e, se ci sono, TRACCE ed ESERCIZI) e chiama
   UaQuiz.avvia({ ... }) con le sue impostazioni: chiavi di salvataggio, testi della pagina iniziale e simulazioni.
   Qui c'è tutto il resto, uguale per tutti i corsi:
   - giri di un capitolo, simulazioni e ripasso degli errori, con l'estrazione pesata delle domande;
   - domande a risposta multipla (q.o con 4 risposte, la prima giusta) e aperte (q.o con una sola soluzione,
     ci si autovaluta);
   - prove "come all'esame" (si naviga tra le domande, correzioni alla fine, a tempo se c'è exam.minutes);
   - simulazione dello scritto (TRACCE) ed esercizi guidati (ESERCIZI);
   - risultato, ripresa dopo un ricaricamento, tasti, tasto indietro, link diretti (#tr-, #trp-, #es-).

   I dati salvati non cambiano rispetto a prima: localStorage[store] (migliori risultati, scritto, esercizi,
   scelta della guida) e localStorage[stats] (statistiche di ogni domanda, che usano anche Sessione e programmi
   d'esame). Per aggiungere un quiz nuovo: copia una pagina esistente, cambia i dati e le impostazioni. */
(function () {
  "use strict";

  /* ---------------- utilità ---------------- */
  const esc = s =>
    String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const shuffle = a => {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const readJson = (area, k) => {
    try {
      return JSON.parse(area.getItem(k)) || {};
    } catch (e) {
      return {};
    }
  };
  const writeJson = (area, k, v) => {
    try {
      area.setItem(k, JSON.stringify(v));
    } catch (e) {}
  };
  // id stabile di una domanda: dipende da capitolo e testo (le statistiche salvate lo usano)
  const qid = q => {
    let h = 5381;
    const t = q.c + "|" + q.q;
    for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  };
  const fmtPt = x => x.toLocaleString("it-IT", { maximumFractionDigits: 2 });
  const fmtT = ms => {
    const t = Math.max(0, Math.ceil(ms / 1000));
    return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
  };
  const isOpen = q => q.o.length === 1; // domanda aperta: una sola soluzione

  // voti dello scritto e degli esercizi (punteggio indicativo: giusto = tutto, parzialmente = metà)
  const VOTI = [
    { k: "ok", t: "Giusto", f: 1 },
    { k: "mid", t: "Parzialmente giusto", f: 0.5 },
    { k: "ko", t: "Sbagliato", f: 0 }
  ];
  const voto = k => VOTI.find(v => v.k === k);

  function avvia(cfg) {
    const { CHAPTERS, Q } = cfg;
    const TRACCE = cfg.TRACCE || [];
    const ESERCIZI = cfg.ESERCIZI || [];
    const STORE = cfg.store;
    const STATS = cfg.stats;
    const PER_GIRO = cfg.perGiro || 10;
    const SAPUTA = cfg.saputa || 2; // giuste di fila per considerarla saputa
    const ERR_MAX = 20; // domande al massimo in un giro di ripasso degli errori
    const SIMS = cfg.sims || {};
    const SC = cfg.scritto || {};
    const app = document.getElementById("app");
    const chap = id => CHAPTERS.find(c => c.id === id);
    /* Capitoli divisi in parti, come nel quaderno e nella Sessione (IS 09, BD 03, 04, 07, 08, 10).
       In CHAPTERS: parts = ["titolo della parte 1", …]; ogni domanda del capitolo ha pt = numero della parte.
       Le domande restano del loro capitolo (c), quindi id e progressi non cambiano.
       Nell'elenco il capitolo ha una sola scheda; toccandola si sceglie la parte (partsView) o tutto il capitolo.
       Ogni parte ha id "<capitolo>-<k>" (es. "sd-2"): con quell'id si salvano il migliore risultato e l'ultimo
       giro. L'id del capitolo vale per tutto il capitolo. */
    const UNITS = CHAPTERS.flatMap(c =>
      c.parts
        ? c.parts.map((t, i) => ({ id: `${c.id}-${i + 1}`, c, k: i + 1, of: c.parts.length, pt: t }))
        : [{ id: c.id, c }]
    );
    const unit = id => UNITS.find(u => u.id === id) || (chap(id) && { id, c: chap(id) });
    const unitQs = u => Q.filter(q => q.c === u.c.id && (!u.k || (q.pt || 1) === u.k));
    const partTxt = u => (u.k ? `parte ${u.k} di ${u.of}` : "");
    const unitTitle = u => `${u.c.n} · ${u.c.t}${u.k ? ` · ${partTxt(u)}` : ""}`;
    // la parte di una domanda (per le etichette), oppure il capitolo intero
    const unitOfQ = q => {
      const c = chap(q.c);
      return c.parts ? unit(`${c.id}-${q.pt || 1}`) : unit(c.id);
    };
    const load = () => readJson(localStorage, STORE);
    const store = d => writeJson(localStorage, STORE, d);
    const loadStats = () => readJson(localStorage, STATS);
    /* insieme alle statistiche si salva un riepilogo (_riepilogo: s = domande sapute, n = domande del quiz), che la
       Home legge per la barra "Quiz" de I tuoi progressi senza dover scaricare le domande */
    const riepilogo = st => ({
      s: Q.filter(q => vale(q) && known(st, q.id)).length,
      n: Q.filter(vale).length
    });
    const saveStats = d => {
      d._riepilogo = riepilogo(d);
      writeJson(localStorage, STATS, d);
    };
    /* Domande a 0 punti (cfg.zero, es. il deposito di IS, materiale ufficioso): escono nei giri e tornano se le
       sbagli, ma non contano nel risultato dei giri dei capitoli né in "ne sai"; nelle simulazioni contano. */
    const vale = q => !(cfg.zero && cfg.zero(q));
    const known = (st, id) => {
      const x = st[id];
      return !!x && x.s >= SAPUTA;
    };
    const toRecover = (st, q) => {
      const x = st[q.id];
      return !!x && x.w > 0 && x.s < SAPUTA;
    };
    Q.forEach(q => {
      q.id = qid(q);
    });
    // soluzione di una domanda aperta: con cfg.solPre, se ha più righe (codice, alberi) va in un <pre>
    const solHtml = t =>
      cfg.solPre && String(t).includes("\n") ? `<pre>${esc(t)}</pre>` : `<p>${esc(t)}</p>`;
    /* Link al punto del quaderno: si apre nella stessa pagina, il quaderno cerca il paragrafo che parla della
       domanda, lo evidenzia e mostra "Torna al quiz". Tornando, il quiz riprende dalla domanda o dal risultato. */
    const qlink = (q, label) =>
      `<a class="qlink" data-cap="${esc(chap(q.c).n + " · " + chap(q.c).t)}" href="${cfg.quaderno}?trova=${encodeURIComponent(q.q)}&risp=${encodeURIComponent(String(q.o[0]).slice(0, 300))}&perche=${encodeURIComponent(String(q.e || "").slice(0, 300))}&da=quiz#${q.c}">${label}</a>`;
    const quadLink = q => qlink(q, `Rivedi questo punto nel quaderno (cap. ${chap(q.c).n}) →`);

    /* ---------------- estrazione delle domande ----------------
       Per ogni domanda si ricorda: v = volte vista, w = volte sbagliata, s = risposte giuste di fila.
       Escono prima quelle sbagliate e non ancora recuperate, poi quelle mai viste; quelle già sapute escono di rado.
       Le domande dell'ultimo giro dello stesso tipo vengono evitate, così i giri si somigliano poco. */
    function weight(x) {
      if (!x) return 3; // mai vista
      if (x.w > 0 && x.s < SAPUTA) return 6; // sbagliata, da recuperare
      if (x.s >= SAPUTA + 1) return 0.35; // la sai bene
      if (x.s >= SAPUTA) return 0.7; // la sai
      return 1.5;
    }
    // estrazione pesata senza ripetizioni (chiave = random^(1/peso)); boostDep: peso in più alle domande con q.d
    function pick(pool, n, avoid, boostDep) {
      const st = loadStats(),
        skip = new Set(avoid || []);
      const scored = pool.map(q => {
        let w = weight(st[q.id]);
        if (skip.has(q.id) && w < 6) w *= 0.15;
        if (boostDep && q.d) w *= boostDep;
        return { q, k: Math.pow(Math.random(), 1 / w) };
      });
      return scored
        .sort((a, b) => b.k - a.k)
        .slice(0, Math.max(0, n))
        .map(x => x.q);
    }
    const lastOf = key => (loadStats()._ultimo || {})[key] || [];
    // un giro di un capitolo o di una sua parte (uid = id della riga nell'elenco)
    function chapterRun(uid) {
      return shuffle(pick(unitQs(unit(uid)), PER_GIRO, lastOf(uid)));
    }
    function rememberRun(key, items) {
      const st = loadStats();
      st._ultimo = st._ultimo || {};
      st._ultimo[key] = items.map(it => it.q.id);
      saveStats(st);
    }
    function record(q, ok) {
      const st = loadStats(),
        x = st[q.id] || { v: 0, w: 0, s: 0 };
      x.v++;
      if (ok) x.s++;
      else {
        x.w++;
        x.s = 0;
      }
      st[q.id] = x;
      saveStats(st);
    }
    // quello che le impostazioni dei quiz possono usare per costruire le simulazioni
    const api = { Q, CHAPTERS, pick, shuffle, lastOf, loadStats, esc, isOpen };
    const simRun = key => SIMS[key].make(api);
    const examOf = r => r && r.key && SIMS[r.key] && SIMS[r.key].exam; // prova come all'esame
    // la simulazione da cui viene il giro (anche "Rifai solo gli errori" di una simulazione), altrimenti null
    const simOf = r =>
      (r && r.key && !r.chapterId && SIMS[r.key]) || (r && r.from && !r.from.cid && SIMS[r.from.key]) || null;

    let run = null; // giro in corso: { title, chapterId, key, from, i, answers, items: [{ q, opts }] }

    /* ---------------- pagina iniziale ---------------- */
    /* Scheda di un capitolo o di una parte. Nell'elenco un capitolo diviso in parti ha una sola scheda
       ("3 parti", ne sai su tutto il capitolo): toccandola si sceglie la parte (partsView).
       all = true: la scheda "Tutto il capitolo" nella scelta della parte. */
    function chipHtml(u, saved, st, all) {
      const c = u.c,
        list = unitQs(u),
        n = list.length,
        s = saved[u.id];
      const conta = list.filter(vale),
        nv = conta.length,
        k = conta.filter(q => known(st, q.id)).length,
        rip = list.filter(q => toRecover(st, q)).length;
      const pct = s ? Math.round((100 * s.best) / s.total) : null;
      const best = s
        ? `migliore <b class="${pct >= 80 ? "" : "mid"}">${s.best}/${s.total}</b>`
        : "non ancora fatto";
      const pick = c.parts && !u.k && !all; // scheda del capitolo nell'elenco: apre la scelta della parte
      // nella scelta della parte il titolo è il nome della parte (il capitolo è già scritto sopra)
      const title = u.k ? u.pt : all ? "Tutto il capitolo" : c.t;
      const part = u.k
        ? `<span class="s parte">Parte ${u.k} di ${u.of}</span>`
        : all
          ? `<span class="s parte">Tutte le ${c.parts.length} parti insieme</span>`
          : pick
            ? `<span class="s parte">${c.parts.length} parti · scegli su quale esercitarti</span>`
            : "";
      const line = pick ? `${n} domande` : `${Math.min(PER_GIRO, n)} a giro su ${n} · ${best}`;
      return `<button class="chap" type="button" data-c="${u.id}"${pick ? ` aria-haspopup="true"` : ""}><span class="n">${c.n}</span><span class="t">${esc(title)}</span>${part}${cfg.chipExtra ? cfg.chipExtra(c) : ""}<span class="s">${line}</span><span class="s">ne sai <b class="${k === nv ? "" : "mid"}">${k}/${nv}</b>${rip ? ` · ${rip} da recuperare` : ""}</span><span class="m"><i style="width:${nv ? (100 * k) / nv : 0}%"></i></span></button>`;
    }
    /* Scelta della parte di un capitolo diviso in parti: una scheda per parte più "Tutto il capitolo".
       "← Tutti i quiz" e il tasto indietro riportano all'elenco. */
    let picking = false;
    function partsView(cid) {
      const c = chap(cid),
        saved = load(),
        st = loadStats();
      picking = true;
      pushQuizState();
      app.innerHTML = `
        ${backLink}
        <p class="label">${c.n} · ${esc(c.t)}</p>
        <h2 class="q">Su quale parte vuoi esercitarti?</h2>
        <div class="chaps">${UNITS.filter(u => u.c === c)
          .map(u => chipHtml(u, saved, st))
          .join("")}${chipHtml(unit(c.id), saved, st, true)}</div>`;
      bindQuit();
      app.querySelectorAll(".chap").forEach(b => (b.onclick = () => chapterStart(b.dataset.c)));
      window.scrollTo({ top: 0 });
    }
    // tracce dello scritto, con il migliore punteggio (e quello della sola parte pratica, se c'è)
    function tracesHtml(saved) {
      const done = saved.scritto || {},
        doneP = saved.scrittoP || {};
      return TRACCE.map(t => {
        const d = done[t.id],
          dp = doneP[t.id];
        return `<button class="tr" type="button" data-t="${t.id}"><b>${esc(t.titolo)}</b><span>${d ? `migliore ${fmtPt(d.best)}/30` : "non ancora fatta"}${dp ? ` · pratica ${fmtPt(dp.best)}/${dp.tot}` : ""}</span></button>`;
      }).join("");
    }
    function home() {
      stopTimer();
      run = null;
      document.body.classList.remove("running");
      picking = false;
      const saved = load(),
        st = loadStats();
      // riepilogo per la Home: aggiornato anche aprendo il quiz (domande aggiunte o tolte, risultati di prima)
      const r = riepilogo(st),
        old = st._riepilogo;
      if (Object.keys(st).length && (!old || old.s !== r.s || old.n !== r.n)) saveStats(st);
      const ctx = {
        totKnown: r.s,
        total: r.n,
        traces: tracesHtml(saved),
        exercises: ESERCIZI.length ? exList(saved) : "",
        perGiro: PER_GIRO,
        saputa: SAPUTA
      };
      const parts = cfg.home(ctx);
      app.innerHTML = `
        ${parts.top}
        <p class="label">Un capitolo alla volta</p>
        <div class="chaps">${CHAPTERS.map(c => chipHtml(unit(c.id), saved, st)).join("")}</div>
        ${parts.bottom}`;
      app.querySelectorAll("[data-run]").forEach(b => {
        const key = b.dataset.run;
        b.onclick = () => start(SIMS[key].title, simRun(key), null, key);
      });
      app.querySelectorAll(".tr").forEach(b => (b.onclick = () => scrittoStart(b.dataset.t)));
      app.querySelectorAll(".ex").forEach(b => (b.onclick = () => esStart(b.dataset.e)));
      app.querySelectorAll(".chap").forEach(
        b => (b.onclick = () => (chap(b.dataset.c).parts ? partsView(b.dataset.c) : chapterStart(b.dataset.c)))
      );
      addErrori(st);
      window.scrollTo({ top: 0 });
    }
    /* Ripasso degli errori: un giro con le domande sbagliate e non ancora recuperate di tutti i capitoli
       (al massimo ERR_MAX, prima quelle sbagliate più volte). Contano come recuperate quando le azzecchi
       SAPUTA volte di fila, come nei giri dei capitoli. */
    function addErrori(st) {
      const errs = Q.filter(q => toRecover(st, q));
      if (!errs.length) return;
      const box = document.createElement("div");
      box.className = "errbox";
      box.innerHTML = `<p><b>Ripassa gli errori</b> · ${errs.length === 1 ? "1 domanda sbagliata" : errs.length + " domande sbagliate"} da tutti i capitoli${errs.length > ERR_MAX ? `, ${ERR_MAX} a giro` : ""}. Escono finché non le azzecchi ${SAPUTA} volte di fila.</p><button class="btn" type="button" id="go-err">Ripassa →</button>`;
      const label = [...app.querySelectorAll("p.label")].find(p =>
        p.textContent.includes("Un capitolo alla volta")
      );
      if (label) label.before(box);
      else app.append(box);
      box.querySelector("#go-err").onclick = () => {
        const list = errs
          .slice()
          .sort((a, b) => st[b.id].w - st[a.id].w)
          .slice(0, ERR_MAX);
        start("Ripasso degli errori", shuffle(list), null, null);
      };
    }

    /* ---------------- un giro di domande ---------------- */
    function pushQuizState() {
      try {
        if (history.state && history.state.quiz) history.replaceState({ quiz: 1 }, "");
        else history.pushState({ quiz: 1 }, "");
      } catch (e) {}
    }
    function makeItems(questions) {
      return questions.map(q => ({
        q,
        opts: isOpen(q) ? undefined : shuffle(q.o.map((t, k) => ({ t, ok: k === 0 })))
      }));
    }
    // avvia il giro di una riga dell'elenco (capitolo o parte)
    function chapterStart(uid) {
      const u = unit(uid);
      start(unitTitle(u), chapterRun(u.id), u.id, u.id);
    }
    function start(title, questions, chapterId, key, from) {
      stopTimer();
      run = { title, chapterId, key, from, i: 0, answers: [], items: makeItems(questions), t0: Date.now() };
      const ex = examOf(run);
      if (ex && ex.minutes) run.deadline = run.t0 + ex.minutes * 60000;
      if (key) rememberRun(key, run.items);
      pushQuizState();
      ask();
      if (run.deadline) startTimer();
    }
    const backLink = `<a href="#" class="backq" id="quit">← Tutti i quiz</a>`;
    const bindQuit = () => {
      app.querySelector("#quit").onclick = e => {
        e.preventDefault();
        backToList();
      };
    };
    const timerHtml = () => {
      if (!run.deadline) return "";
      const left = run.deadline - Date.now();
      return `<b id="timer" class="timer${left < 300000 ? " low" : ""}">⏱ ${fmtT(left)}</b> · `;
    };
    function tagsHtml(q, c) {
      let kind = "";
      if (cfg.kindTag === "multipla" && !isOpen(q)) kind = `<span class="tag kind">risposta multipla</span>`;
      if (cfg.kindTag === "aperta" && isOpen(q)) kind = `<span class="tag dep">risposta aperta</span>`;
      const u = unitOfQ(q);
      // ctx.zero: in questo giro la domanda vale 0 punti (giri dei capitoli e ripasso degli errori, non le simulazioni)
      const ctx = { zero: !vale(q) && !simOf(run) };
      return `<span class="tag">${c.n} · ${esc(c.t)}${u.k ? ` · ${partTxt(u)}` : ""}</span>${cfg.tags ? cfg.tags(q, ctx) : ""}${kind}`;
    }
    function ask() {
      if (examOf(run)) return askExam();
      document.body.classList.add("running");
      const it = run.items[run.i],
        c = chap(it.q.c),
        n = run.items.length,
        open = isOpen(it.q);
      app.innerHTML = `
        ${backLink}
        <div class="qhead"><span>${esc(run.title)}</span><span>${timerHtml()}Domanda ${run.i + 1} di ${n}</span></div>
        <div class="bar"><i style="width:${(100 * run.i) / n}%"></i></div>
        ${tagsHtml(it.q, c)}
        <h2 class="q">${esc(it.q.q)}</h2>
        ${
          open
            ? `<div class="answerbox"><label class="label" for="response">La tua risposta</label><textarea id="response" rows="6" placeholder="Scrivi con parole tue…"></textarea><div class="next"><button class="btn solid" type="button" id="reveal">Mostra la soluzione</button></div></div>`
            : `<div class="opts" role="group" aria-label="Risposte">${it.opts.map((o, k) => `<button class="opt" type="button" data-k="${k}"><span class="k">${"ABCD"[k]}</span><span>${esc(o.t)}</span></button>`).join("")}</div>`
        }
        <div id="after"></div>
        <p class="hint">${open ? "Scrivi la tua risposta, poi confrontala con la soluzione e valutati." : "Tasti: 1–4 o A–D per rispondere · Invio per andare avanti"}</p>`;
      bindQuit();
      if (open) askOpen(it);
      else {
        app.querySelectorAll(".opt").forEach(b => (b.onclick = () => answerChoice(+b.dataset.k)));
        const first = app.querySelector(".opt");
        if (first) first.focus({ preventScroll: true });
      }
      window.scrollTo({ top: 0 });
    }
    function nextButton(last) {
      return `<div class="next"><button class="btn solid" type="button" id="next">${last ? "Vedi il risultato" : "Avanti →"}</button></div>`;
    }
    function bindNext(last) {
      const nx = app.querySelector("#next");
      nx.onclick = () => {
        if (last) result();
        else {
          run.i++;
          ask();
        }
      };
      nx.focus({ preventScroll: true });
    }
    function answerChoice(k) {
      const it = run.items[run.i];
      if (run.answers[run.i] !== undefined || !it.opts || !it.opts[k]) return;
      const ok = it.opts[k].ok;
      run.answers[run.i] = { k, ok, response: it.opts[k].t };
      record(it.q, ok);
      app.querySelectorAll(".opt").forEach((b, j) => {
        b.disabled = true;
        if (it.opts[j].ok) b.classList.add("right");
        else if (j === k) b.classList.add("wrong");
        else b.classList.add("dim");
      });
      const last = run.i === run.items.length - 1;
      app.querySelector("#after").innerHTML = `
        <div class="fb"><b class="${ok ? "ok" : "ko"}">${ok ? "Giusto." : "Non è questa."}</b><p>${esc(it.q.e)}</p>
          <p>${quadLink(it.q)}</p></div>
        ${nextButton(last)}`;
      bindNext(last);
    }
    /* Domande aperte: si scrive la risposta, si mostra la soluzione modello e ci si autovaluta. */
    function askOpen(it) {
      const response = app.querySelector("#response");
      response.focus({ preventScroll: true });
      app.querySelector("#reveal").onclick = () => {
        const typed = response.value.trim();
        response.disabled = true;
        app.querySelector("#reveal").closest(".next").remove();
        app.querySelector("#after").innerHTML = `
          <div class="fb"><b>Soluzione</b>${solHtml(it.q.o[0])}<p>${esc(it.q.e)}</p>
            <p>${quadLink(it.q)}</p>
            <p>La tua risposta: ${typed ? esc(typed) : "(nessuna risposta inserita)"}</p></div>
          <div class="next"><button class="btn" type="button" id="mark-wrong">Da ripassare</button><button class="btn solid" type="button" id="mark-right">Risposta centrata</button></div>`;
        app.querySelector("#mark-wrong").onclick = () => answerOpen(false, typed);
        app.querySelector("#mark-right").onclick = () => answerOpen(true, typed);
        app.querySelector("#mark-right").focus({ preventScroll: true });
      };
    }
    function answerOpen(ok, response) {
      const it = run.items[run.i];
      if (run.answers[run.i] !== undefined) return;
      run.answers[run.i] = { ok, response };
      record(it.q, ok);
      const last = run.i === run.items.length - 1;
      app.querySelectorAll("#mark-wrong, #mark-right").forEach(b => b.closest(".next").remove());
      app
        .querySelector("#after")
        .insertAdjacentHTML(
          "beforeend",
          `<div class="fb"><b class="${ok ? "ok" : "ko"}">${ok ? "Segnata come centrata." : "Segnata da ripassare."}</b></div>${nextButton(last)}`
        );
      bindNext(last);
    }

    /* ---------------- prove come all'esame ----------------
       Simulazioni con exam: ci si muove tra le domande, si può cambiare risposta (di nuovo sulla stessa la toglie)
       e le correzioni si vedono solo dopo la consegna. Con exam.minutes c'è il tempo; punteggio d'esame:
       +1 giusta, −0,25 sbagliata, 0 non risposta. */
    let timerId = null;
    function stopTimer() {
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
    }
    function tick() {
      if (!run || !run.deadline) {
        stopTimer();
        return;
      }
      const left = run.deadline - Date.now(),
        el = document.getElementById("timer");
      if (el) {
        el.textContent = "⏱ " + fmtT(left);
        el.classList.toggle("low", left < 5 * 60000);
      }
      if (left <= 0) timeUp();
    }
    function startTimer() {
      stopTimer();
      timerId = setInterval(tick, 1000);
    }
    function timeUp() {
      stopTimer();
      if (!run) return;
      run.timeUp = true;
      finish();
    }
    function goto(j) {
      run.i = j;
      askExam();
      window.scrollTo({ top: 0 });
    }
    function examSelect(k) {
      const a = run.answers[run.i];
      if (a && a.k === k) delete run.answers[run.i];
      else run.answers[run.i] = { k, ok: run.items[run.i].opts[k].ok };
      askExam();
    }
    function finish() {
      stopTimer();
      run.items.forEach((it, i) => {
        const a = run.answers[i];
        if (a) record(it.q, a.ok);
        else run.answers[i] = { ok: false, skipped: true };
      });
      result();
    }
    function deliverAsk() {
      const blank = run.items.filter((_, i) => !run.answers[i]).length;
      if (!blank) return finish();
      app.querySelector("#deliver").closest(".next").outerHTML =
        `<div class="fb"><b class="ko">Hai ${blank} ${blank === 1 ? "domanda" : "domande"} senza risposta.</b><p>Valgono 0 punti. Vuoi consegnare lo stesso?</p></div>
        <div class="next"><button class="btn" type="button" id="no-deliver">Torna alla prova</button><button class="btn solid" type="button" id="yes-deliver">Sì, consegna</button></div>`;
      app.querySelector("#no-deliver").onclick = () => askExam();
      app.querySelector("#yes-deliver").onclick = finish;
    }
    function askExam() {
      document.body.classList.add("running");
      const it = run.items[run.i],
        c = chap(it.q.c),
        n = run.items.length,
        a = run.answers[run.i];
      app.innerHTML = `
        ${backLink}
        <div class="qhead"><span>${esc(run.title)}</span><span>${timerHtml()}Domanda ${run.i + 1} di ${n}</span></div>
        <div class="bar"><i style="width:${(100 * run.items.filter((_, i) => run.answers[i]).length) / n}%"></i></div>
        ${tagsHtml(it.q, c)}
        <h2 class="q">${esc(it.q.q)}</h2>
        <div class="opts" role="group" aria-label="Risposte">${it.opts.map((o, k) => `<button class="opt${a && a.k === k ? " sel" : ""}" type="button" data-k="${k}"><span class="k">${"ABCD"[k]}</span><span>${esc(o.t)}</span></button>`).join("")}</div>
        <div class="nav"><button class="btn" type="button" id="prevq"${run.i === 0 ? " disabled" : ""}>← Precedente</button><button class="btn solid" type="button" id="nextq"${run.i === n - 1 ? " disabled" : ""}>Successiva →</button></div>
        <p class="label">Domande</p>
        <div class="pal">${run.items.map((_, j) => `<button type="button" data-j="${j}" class="${j === run.i ? "cur" : run.answers[j] ? "done" : ""}" aria-label="Domanda ${j + 1}${run.answers[j] ? ", risposta data" : ""}">${j + 1}</button>`).join("")}</div>
        <div class="next"><button class="btn solid" type="button" id="deliver">Consegna la prova</button></div>
        <p class="hint">Tasti: 1–4 o A–D per rispondere (di nuovo per togliere la risposta) · frecce ← → per cambiare domanda · le correzioni le vedi alla fine</p>`;
      bindQuit();
      app.querySelectorAll(".opt").forEach(b => (b.onclick = () => examSelect(+b.dataset.k)));
      app.querySelector("#prevq").onclick = () => goto(run.i - 1);
      app.querySelector("#nextq").onclick = () => goto(run.i + 1);
      app.querySelectorAll(".pal button").forEach(b => (b.onclick = () => goto(+b.dataset.j)));
      app.querySelector("#deliver").onclick = deliverAsk;
    }

    /* ---------------- risultato ---------------- */
    function result(restored) {
      stopTimer();
      run.done = true;
      if (run.deadline && run.used === undefined) run.used = Math.min(Date.now(), run.deadline) - run.t0;
      // fuori dalle simulazioni le domande a 0 punti (cfg.zero) non contano nel risultato
      const S = simOf(run),
        conta = run.items.map((it, i) => ({ it, a: run.answers[i] })).filter(x => S || vale(x.it.q)),
        zeri = run.items.length - conta.length;
      const n = conta.length,
        good = conta.filter(x => x.a && x.a.ok).length,
        pct = n ? Math.round((100 * good) / n) : 0;
      if (run.chapterId && !restored && n) {
        const saved = load(),
          prev = saved[run.chapterId];
        saved[run.chapterId] = { best: Math.max(good, prev ? prev.best : 0), last: good, total: n };
        store(saved);
      }
      const by = {};
      conta.forEach(({ it, a }) => {
        const c = it.q.c;
        by[c] = by[c] || { ok: 0, n: 0 };
        by[c].n++;
        if (a && a.ok) by[c].ok++;
      });
      const rows = CHAPTERS.filter(c => by[c.id])
        .map(
          c =>
            `<li><span>${c.n} · ${esc(c.t)}</span><span class="m"><i style="width:${(100 * by[c.id].ok) / by[c.id].n}%"></i></span><span class="v">${by[c.id].ok}/${by[c.id].n}</span></li>`
        )
        .join("");
      const wrong = run.items.map((it, i) => ({ it, a: run.answers[i] })).filter(x => !x.a.ok);
      const yours = (it, a) => {
        if (a.skipped) return "(non risposta)";
        if (isOpen(it.q)) return a.response || "(nessuna risposta scritta)";
        return a.response || (it.opts && a.k !== undefined ? it.opts[a.k].t : "");
      };
      const errs = wrong
        .map(
          ({ it, a }) => `<div class="err"><p class="eq">${esc(it.q.q)}</p>
          <p class="yours">La tua risposta: ${esc(yours(it, a))}</p>
          ${
            cfg.solPre
              ? `<div><p><b>${isOpen(it.q) ? "Soluzione" : "Giusta"}:</b></p>${solHtml(it.q.o[0])}</div>`
              : `<p><b>${isOpen(it.q) ? "Soluzione" : "Giusta"}:</b> ${esc(it.q.o[0])}</p>`
          }<p>${esc(it.q.e)}</p>
          <p>${quadLink(it.q)}</p></div>`
        )
        .join("");
      const from = run.key ? { title: run.title, cid: run.chapterId, key: run.key } : run.from;
      const sim = from && !from.cid && SIMS[from.key];
      const verdict =
        pct >= 90
          ? "Ottimo, questa parte la sai."
          : pct >= 70
            ? "Buono. Ripassa gli errori qui sotto e rifallo."
            : pct >= 50
              ? "Ci sei quasi: rileggi i capitoli segnati e riprova domani."
              : "Da ripassare: riprendi il quaderno e poi rifai il quiz.";
      const zeroTxt = zeri
        ? ` · ${zeri === 1 ? "1 domanda del deposito" : zeri + " domande del deposito"} a 0 punti`
        : "";
      let score = n
        ? `<div class="score"><b>${good}/${n}</b><span>${pct}% di risposte giuste${zeroTxt}</span></div>`
        : `<div class="score"><b>0 punti</b><span>In questo giro c'erano solo domande del deposito, che valgono 0 punti</span></div>`;
      const ex = examOf(run);
      if (ex) {
        const nw = run.answers.filter((a, i) => a && !a.ok && !a.skipped && !isOpen(run.items[i].q)).length,
          ns = run.answers.filter(a => a && a.skipped).length;
        score = `<div class="score"><b>${fmtPt(good - 0.25 * nw)}/${n}</b><span>punti · ${good} giuste, ${nw} sbagliate, ${ns} non risposte${run.deadline ? ` · tempo ${fmtT(run.used)} su ${ex.minutes}:00${run.timeUp ? " (tempo scaduto)" : ""}` : ""}</span></div>`;
      }
      // ripasso senza voto (IS: Ripasso del deposito): niente punteggio né giudizio, solo quante ne hai azzeccate
      const senzaVoto = !!(S && S.senzaVoto);
      if (senzaVoto)
        score = `<div class="score"><b>Ripasso finito</b><span>${good} giuste su ${n} · materiale ufficioso, senza voto</span></div>`;
      const showTime = run.key && SIMS[run.key] && SIMS[run.key].showTime && run.t0 && !restored;
      const minutes = m => (m === 1 ? "1 minuto" : `${m} minuti`);
      const chapBar = () => {
        const st = loadStats(),
          u = unit(from.cid),
          all = unitQs(u),
          vl = all.filter(vale),
          k = vl.filter(q => known(st, q.id)).length;
        return `<p class="label">Capitolo ${u.c.n}${u.k ? `, ${partTxt(u)}` : ""}: ne sai ${k} su ${vl.length}</p><div class="bar"><i style="width:${vl.length ? (100 * k) / vl.length : 0}%"></i></div>`;
      };
      app.innerHTML = `
        ${backLink}
        <p class="label">${esc(run.title)}</p>
        ${score}
        ${showTime ? `<p class="label">Tempo: ${minutes(Math.max(1, Math.round((Date.now() - run.t0) / 60000)))}</p>` : ""}
        ${n && !senzaVoto ? `<p class="verdict">${verdict}</p>` : ""}
        ${from && from.cid ? chapBar() : ""}
        ${Object.keys(by).length > 1 ? `<p class="label">Per capitolo</p><ul class="byc">${rows}</ul>` : ""}
        ${wrong.length ? `<p class="label">Da rivedere (${wrong.length})</p><div class="errs">${errs}</div>` : ""}
        <div class="actions">
          ${wrong.length ? `<button class="btn solid" type="button" id="redo">Rifai solo gli errori</button>` : ""}
          ${from && (from.cid || sim) ? `<button class="btn" type="button" id="again">${from.cid ? `Altre ${Math.min(PER_GIRO, unitQs(unit(from.cid)).length)} domande` : sim.again || "Nuova simulazione"}</button>` : ""}
          <button class="btn" type="button" id="back">Torna a tutti i quiz</button>
        </div>`;
      const redo = app.querySelector("#redo");
      if (redo)
        redo.onclick = () =>
          start(
            (from ? from.title : run.title) + " · errori",
            shuffle(wrong.map(w => w.it.q)),
            null,
            null,
            from
          );
      const again = app.querySelector("#again");
      if (again)
        again.onclick = () =>
          start(from.title, from.cid ? chapterRun(from.cid) : simRun(from.key), from.cid, from.key);
      app.querySelector("#back").onclick = backToList;
      bindQuit();
      if (!restored) window.scrollTo({ top: 0 });
      saveResult();
    }

    /* L'ultimo risultato resta in questa scheda: se ricarichi la pagina o ci torni con "indietro",
       ritrovi punteggio ed errori da rivedere invece dell'elenco dei quiz. */
    const LAST_RES = STORE + "-ultimo-risultato";
    const LAST_RUN = STORE + "-giro-in-corso";
    const snapshot = () => ({
      title: run.title,
      chapterId: run.chapterId,
      key: run.key,
      from: run.from,
      i: run.i,
      t0: run.t0,
      deadline: run.deadline,
      used: run.used,
      timeUp: run.timeUp,
      answers: run.answers,
      items: run.items.map(it => ({ id: it.q.id, opts: it.opts }))
    });
    function fromSnapshot(s) {
      const byId = new Map(Q.map(q => [q.id, q]));
      const items = s.items.map(x => ({ q: byId.get(x.id), opts: x.opts || undefined }));
      if (!items.length || items.some(x => !x.q)) return null;
      items.forEach(it => {
        if (!isOpen(it.q) && !it.opts) it.opts = makeItems([it.q])[0].opts;
      });
      return {
        title: s.title,
        chapterId: s.chapterId,
        key: s.key,
        from: s.from,
        items,
        t0: s.t0,
        deadline: s.deadline,
        used: s.used,
        timeUp: s.timeUp,
        answers: (s.answers || []).map(a => (a === null ? undefined : a)) // JSON trasforma i buchi in null
      };
    }
    function saveResult() {
      try {
        sessionStorage.setItem(LAST_RES, JSON.stringify(snapshot()));
        history.replaceState({ quiz: 1, res: 1 }, "");
      } catch (e) {}
    }
    function restoreResult() {
      try {
        const s = JSON.parse(sessionStorage.getItem(LAST_RES));
        const r = s && fromSnapshot(s);
        if (!r) return false;
        run = Object.assign(r, { i: r.items.length - 1 });
        result(true);
        return true;
      } catch (e) {
        return false;
      }
    }
    /* Giro in corso: se esci (es. per il link al quaderno) e torni con "indietro", riprende dalla stessa domanda.
       Di solito il browser tiene la pagina in memoria; questo serve quando la ricarica da capo. */
    window.addEventListener("pagehide", () => {
      try {
        if (!run || run.mode || (history.state && history.state.res)) {
          sessionStorage.removeItem(LAST_RUN);
          return;
        }
        sessionStorage.setItem(LAST_RUN, JSON.stringify(snapshot()));
      } catch (e) {}
    });
    function restoreRun() {
      try {
        const s = JSON.parse(sessionStorage.getItem(LAST_RUN));
        sessionStorage.removeItem(LAST_RUN);
        const r = s && fromSnapshot(s);
        if (!r) return false;
        run = Object.assign(r, { i: s.i });
        if (run.deadline && Date.now() >= run.deadline) {
          timeUp();
          return true;
        }
        // domanda già risposta: si riparte dalla successiva (o dal risultato se era l'ultima)
        if (!examOf(run) && run.answers[run.i] !== undefined) {
          if (run.i >= run.items.length - 1) {
            result();
            return true;
          }
          run.i++;
        }
        ask();
        if (run.deadline) startTimer();
        return true;
      } catch (e) {
        return false;
      }
    }

    /* ---------------- simulazione dello scritto (TRACCE) ----------------
       Una traccia e i suoi esercizi, uno alla volta. Si scrive la risposta, si apre la soluzione e ci si valuta:
       giusto, parzialmente giusto, sbagliato. Il punteggio è solo indicativo.
       Il migliore e l'ultimo punteggio restano in load().scritto[id] (solo parte pratica: load().scrittoP[id]).
       Con cfg.scritto.pratica si può fare solo la parte pratica (le parti senza teoria: true). */
    const traccia = id => TRACCE.find(t => t.id === id);
    // disegni più larghi dello schermo: si scorrono di lato, con un avviso sotto
    function markScroll() {
      app
        .querySelectorAll(".dia")
        .forEach(d => d.classList.toggle("wide", d.scrollWidth > d.clientWidth + 2));
    }
    function scrittoStart(id, pratica) {
      const t = traccia(id),
        idx = t.es.map((e, k) => k).filter(k => !pratica || !t.es[k].teoria);
      run = {
        mode: "scritto",
        title: t.titolo,
        t,
        pratica: !!pratica,
        idx,
        tot: idx.reduce((n, k) => n + t.es[k].punti, 0),
        i: -1,
        answers: idx.map(() => ({ text: "", voto: null, pts: null, open: false, photo: null }))
      };
      pushQuizState();
      scrittoCover();
    }
    function scrittoCover() {
      document.body.classList.add("running");
      const t = run.t;
      app.innerHTML = `
        ${backLink}
        <div class="qhead"><span>Simulazione dello scritto</span><span>Traccia</span></div>
        <div class="bar"><i style="width:0"></i></div>
        <h2 class="q">${esc(t.titolo)}</h2>
        ${SC.pratica ? `<div class="gseg" role="group" aria-label="Cosa fare"><button type="button" data-p="0" aria-pressed="${!run.pratica}">Prova completa</button><button type="button" data-p="1" aria-pressed="${run.pratica}">Solo parte pratica</button></div>` : ""}
        ${SC.traceBox(t)}
        <p class="note">${SC.coverNote(run)}</p>
        <div class="next"><button class="btn solid" type="button" id="go">Inizia l’esercizio 1 →</button></div>`;
      bindQuit();
      app
        .querySelectorAll(".gseg button")
        .forEach(b => (b.onclick = () => scrittoStart(t.id, b.dataset.p === "1")));
      app.querySelector("#go").onclick = () => {
        run.i = 0;
        scrittoAsk();
      };
      markScroll();
      window.scrollTo({ top: 0 });
    }
    /* Foto dello svolgimento su carta: resta solo in questa pagina, non viene caricata da nessuna parte.
       Serve a confrontarla con la soluzione prima di darsi i punti. */
    function photoBox(a) {
      const el = app.querySelector("#photo");
      if (!el) return;
      el.innerHTML = a.photo
        ? `<figure><img src="${a.photo}" alt="La tua foto dello svolgimento" id="ph-img"><figcaption>La tua foto · tocca per ingrandire</figcaption></figure>
           <div class="ph-act"><label class="btn"><input type="file" accept="image/*" id="ph-in" hidden>Cambia foto</label><button class="btn" type="button" id="ph-del">Togli</button></div>`
        : `<label class="btn ph-add"><input type="file" accept="image/*" id="ph-in" hidden>Carica la foto del tuo svolgimento</label>
           <p class="ph-note">${SC.photoNote || "Per lo svolgimento su carta."} La foto resta sul tuo dispositivo: serve solo a confrontarla con la soluzione.</p>`;
      el.querySelector("#ph-in").onchange = e => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        if (a.photo) URL.revokeObjectURL(a.photo);
        a.photo = URL.createObjectURL(f);
        photoBox(a);
        const sol = app.querySelector(".fb.sol");
        if (sol && !(sol.previousElementSibling && sol.previousElementSibling.classList.contains("label")))
          sol.insertAdjacentHTML(
            "beforebegin",
            `<p class="label" style="margin-top:18px">Confronta la tua foto con la soluzione</p>`
          );
      };
      const del = el.querySelector("#ph-del");
      if (del)
        del.onclick = () => {
          URL.revokeObjectURL(a.photo);
          a.photo = null;
          photoBox(a);
        };
      const img = el.querySelector("#ph-img");
      if (img) img.onclick = () => img.closest("figure").classList.toggle("big");
    }
    const votiHtml = cur =>
      VOTI.map(
        v =>
          `<button class="vt ${v.k}${cur === v.k ? " on" : ""}" type="button" data-v="${v.k}" aria-pressed="${cur === v.k}">${v.t}</button>`
      ).join("");
    function scrittoAsk() {
      const t = run.t,
        ex = t.es[run.idx[run.i]],
        a = run.answers[run.i],
        n = run.idx.length,
        last = run.i === n - 1;
      app.innerHTML = `
        ${backLink}
        <div class="qhead"><span>${esc(t.titolo)}</span><span>Esercizio ${run.i + 1} di ${n}</span></div>
        <div class="bar"><i style="width:${(100 * run.i) / n}%"></i></div>
        <span class="tag">Esercizio ${run.i + 1} · punti ${ex.punti} su ${run.tot}</span>
        <details class="retrace"><summary>Rileggi la traccia</summary>${SC.traceBox(t)}</details>
        <div class="extext">${ex.testo}</div>
        <div class="answerbox"><label class="label" for="response">La tua risposta</label>
          <textarea id="response" placeholder="${esc(SC.placeholder || "Scrivi qui la risposta…")}"></textarea></div>
        <div class="photo" id="photo"></div>
        <div id="after"></div>`;
      bindQuit();
      const box = app.querySelector("#response");
      box.value = a.text;
      box.oninput = () => {
        a.text = box.value;
      };
      photoBox(a);
      const after = app.querySelector("#after");
      const prevBtn =
        run.i > 0 ? `<button class="btn" type="button" id="prev">← Esercizio ${run.i}</button>` : "";
      const bindPrev = () => {
        const prev = after.querySelector("#prev");
        if (prev)
          prev.onclick = () => {
            run.i--;
            scrittoAsk();
          };
      };
      const showSol = () => {
        a.open = true;
        after.innerHTML = `
          ${a.photo ? `<p class="label" style="margin-top:18px">Confronta la tua foto con la soluzione</p>` : ""}
          <div class="fb sol"><b>Soluzione</b>${ex.sol}<p class="crit"><b>Cosa deve esserci</b> (${ex.punti} punti all’esame): ${esc(ex.criteri)}.</p></div>
          <p class="label" style="margin-top:18px">Com’è andata la tua risposta?</p>
          <div class="vts" role="group" aria-label="Valutazione">${votiHtml(a.voto)}</div>
          <div class="next">
            ${prevBtn}
            <button class="btn solid" type="button" id="next" ${a.pts === null ? "disabled" : ""}>${last ? "Vedi il risultato" : `Esercizio ${run.i + 2} →`}</button></div>`;
        after.querySelectorAll(".vt").forEach(
          b =>
            (b.onclick = () => {
              a.voto = b.dataset.v;
              a.pts = ex.punti * voto(a.voto).f;
              after.querySelectorAll(".vt").forEach(x => {
                x.classList.toggle("on", x === b);
                x.setAttribute("aria-pressed", x === b);
              });
              after.querySelector("#next").disabled = false;
            })
        );
        bindPrev();
        after.querySelector("#next").onclick = () => {
          if (a.pts === null) return;
          if (last) scrittoResult();
          else {
            run.i++;
            scrittoAsk();
          }
        };
        markScroll();
      };
      if (a.open) showSol();
      else {
        after.innerHTML = `<div class="next">${prevBtn}<button class="btn solid" type="button" id="reveal">Mostra la soluzione</button></div>`;
        bindPrev();
        after.querySelector("#reveal").onclick = showSol;
      }
      markScroll();
      window.scrollTo({ top: 0 });
    }
    function scrittoResult() {
      const t = run.t,
        tot = run.answers.reduce((s, a) => s + (a.pts || 0), 0),
        max = run.tot;
      const saved = load(),
        key = run.pratica ? "scrittoP" : "scritto";
      saved[key] = saved[key] || {};
      const prev = saved[key][t.id];
      saved[key][t.id] = { best: Math.max(tot, prev ? prev.best : 0), last: tot, tot: max };
      store(saved);
      const rows = run.idx
        .map((k, i) => {
          const v = voto(run.answers[i].voto);
          return `<li><span>Esercizio ${i + 1} <small>(${t.es[k].punti} punti)</small></span><span class="vlab ${v.k}">${v.t}</span></li>`;
        })
        .join("");
      const count = k => run.answers.filter(a => a.voto === k).length;
      const plural = (x, one, many) => (x === 1 ? one : many);
      const r = (30 * tot) / max; // il giudizio come se fosse su 30
      const verdict =
        r >= 27
          ? "Ottimo: sei pronto per lo scritto."
          : r >= 18
            ? "Sufficiente. Rivedi le parti dove hai perso punti e prova un’altra traccia."
            : r >= 14
              ? "Ci sei quasi: ripassa i capitoli degli esercizi più deboli e rifalla tra qualche giorno."
              : "Da ripassare: riprendi il quaderno, poi riprova la traccia.";
      const ok = count("ok"),
        mid = count("mid"),
        ko = count("ko");
      app.innerHTML = `
        ${backLink}
        <p class="label">Simulazione dello scritto${run.pratica ? " · solo parte pratica" : ""} · ${esc(t.titolo)}</p>
        <div class="score"><b>${ok}/${run.idx.length}</b><span>${plural(ok, "giusto", "giusti")}${mid ? ` · ${mid} ${plural(mid, "parzialmente giusto", "parzialmente giusti")}` : ""}${ko ? ` · ${ko} ${plural(ko, "sbagliato", "sbagliati")}` : ""}</span></div>
        <p class="verdict">${verdict}</p>
        <p class="label">Per esercizio</p><ul class="byc votes">${rows}</ul>
        <p class="note">Punteggio indicativo: <b>${fmtPt(tot)}/${max}</b> (giusto = tutti i punti dell’esercizio, parzialmente giusto = metà, sbagliato = 0).</p>
        <div class="actions">
          <button class="btn solid" type="button" id="again">Rifai questa traccia</button>
          <button class="btn" type="button" id="back">Torna a tutti i quiz</button>
        </div>`;
      app.querySelector("#again").onclick = () => scrittoStart(t.id, run.pratica);
      app.querySelector("#back").onclick = backToList;
      bindQuit();
      window.scrollTo({ top: 0 });
    }

    /* ---------------- esercizi guidati (ESERCIZI) ----------------
       Uno alla volta, con la guida passo passo (o senza, scelta ricordata in load().guida), la risposta,
       la foto facoltativa, la soluzione e il voto (ultimo voto in load().esercizi[id]). */
    const esercizio = id => ESERCIZI.find(x => x.id === id);
    const ES_ORD = CHAPTERS.flatMap(c => ESERCIZI.filter(x => x.c === c.id)); // in ordine di capitolo
    // tutti gli esercizi in una griglia sola, in ordine di capitolo; il capitolo è scritto in cima a ogni scheda
    // (prima c'era un gruppo per capitolo, ma quasi tutti hanno un esercizio solo: veniva una colonna lunga e vuota)
    function exList(saved) {
      const done = saved.esercizi || {};
      return `<div class="exs-list">${ES_ORD.map(x => {
        const c = chap(x.c),
          v = done[x.id] && voto(done[x.id].v);
        return `<button class="ex" type="button" data-e="${x.id}"><span class="c" title="${esc(c.n + " · " + c.t)}">${c.n} · ${esc(c.t)}</span>${x.teoria ? `<span class="k">Teoria</span>` : ""}<b>${esc(x.t)}</b><span class="s">${x.min}′ · ${v ? `ultimo: <span class="vlab ${v.k}">${v.t}</span>` : "non ancora fatto"}</span></button>`;
      }).join("")}</div>`;
    }
    function esStart(id) {
      const x = esercizio(id);
      if (!x) return home();
      run = { mode: "esercizio", title: x.t, x, text: "", voto: null, open: false, photo: null };
      pushQuizState();
      esAsk();
    }
    /* Guida con il codice (x.guida): un passo è { t, p, nb, file, code, out, dopo }.
       t = titolo; p e dopo = HTML (cosa si fa e perché / cosa fa il codice e cosa controllare);
       nb = clic da fare in NetBeans (array di HTML: menu in <b>, tasti in <kbd>), prima del codice;
       code = testo semplice del codice da copiare (si mostra con esc); file = dove va (es. "Conto.java");
       out: true = è quello che si vede in uscita, non codice da copiare (niente pulsante Copia). */
    function guidaHtml(steps) {
      const mac = steps.some(s => s.nb)
        ? `<p class="gmac">Sul Mac il <b>tasto destro</b> è il clic con due dita sul trackpad, oppure <kbd>Ctrl</kbd>+clic.</p>`
        : "";
      return `${mac}<ol class="guida">${steps
        .map(
          s => `
        <li class="gstep">
          <h3>${esc(s.t)}</h3>
          ${s.p || ""}
          ${s.nb ? `<div class="gnb"><span class="gnb-h">In NetBeans</span><ol>${s.nb.map(n => `<li>${n}</li>`).join("")}</ol></div>` : ""}
          ${s.code ? `<div class="gcode${s.out ? " out" : ""}"><div class="gcode-h"><span>${esc(s.file || (s.out ? "Cosa vedi" : "Codice"))}</span>${s.out ? "" : `<button class="gcopy" type="button">Copia</button>`}</div><pre>${esc(s.code)}</pre></div>` : ""}
          ${s.dopo ? `<div class="dopo">${s.dopo}</div>` : ""}
        </li>`
        )
        .join("")}</ol>`;
    }
    function copyButtons(root) {
      root.querySelectorAll(".gcopy").forEach(
        b =>
          (b.onclick = () => {
            const text = b.closest(".gcode").querySelector("pre").textContent;
            const done = () => {
              b.textContent = "Copiato ✓";
              b.classList.add("ok");
              setTimeout(() => {
                b.textContent = "Copia";
                b.classList.remove("ok");
              }, 1600);
            };
            // per i browser senza clipboard API (o pagina non sicura)
            const old = () => {
              const t = document.createElement("textarea");
              t.value = text;
              t.setAttribute("readonly", "");
              t.style.position = "fixed";
              t.style.opacity = "0";
              document.body.appendChild(t);
              t.select();
              try {
                document.execCommand("copy");
                done();
              } catch (e) {}
              t.remove();
            };
            if (navigator.clipboard && window.isSecureContext)
              navigator.clipboard.writeText(text).then(done, old);
            else old();
          })
      );
    }
    function esAsk() {
      document.body.classList.add("running");
      const a = run,
        x = a.x,
        c = chap(x.c),
        i = ES_ORD.indexOf(x),
        next = ES_ORD[i + 1];
      app.innerHTML = `
        ${backLink}
        <div class="qhead"><span>Esercizi · ${c.n} ${esc(c.t)}</span><span>${i + 1} di ${ES_ORD.length}</span></div>
        <span class="tag">Esercizio guidato${x.teoria ? " · teoria" : ""} · circa ${x.min} minuti</span>
        <h2 class="q">${esc(x.t)}</h2>
        <div class="extext">${x.testo}</div>
        <div class="gseg" role="group" aria-label="Guida"><button type="button" data-g="1">Con la guida</button><button type="button" data-g="0">Senza guida</button></div>
        <div id="passi"></div>
        <div id="mine">
          <div class="answerbox"><label class="label" for="response">La tua risposta</label>
            <textarea id="response" placeholder="${esc(SC.placeholder || "Scrivi qui la risposta…")}"></textarea></div>
          <div class="photo" id="photo"></div>
        </div>
        <div id="after"></div>`;
      bindQuit();
      const box = app.querySelector("#response");
      box.value = a.text;
      box.oninput = () => {
        a.text = box.value;
      };
      photoBox(a);
      // con la guida i passi sono aperti; senza guida restano chiusi e si aprono solo se servono.
      // Se l'esercizio ha la guida con il codice (x.guida) si mostra quella, altrimenti i passi a parole (x.passi).
      // La casella della risposta e la foto ci sono solo senza guida: con la guida si segue e si copia il codice.
      const guided = () => load().guida !== false;
      const passi = () => {
        const on = guided();
        app.querySelector("#mine").hidden = on;
        app
          .querySelectorAll(".gseg button")
          .forEach(b => b.setAttribute("aria-pressed", String((b.dataset.g === "1") === on)));
        const body = x.guida ? guidaHtml(x.guida) : `<div class="passi">${x.passi}</div>`;
        const pbox = app.querySelector("#passi");
        pbox.innerHTML = on
          ? `<p class="label">${x.guida ? (x.teoria ? "Passo passo, con la risposta" : "Passo passo, con il codice") : "I passi"}</p>${body}`
          : `<details class="retrace"><summary>Mostra i passi</summary>${body}</details>`;
        copyButtons(pbox);
      };
      app.querySelectorAll(".gseg button").forEach(
        b =>
          (b.onclick = () => {
            const saved = load();
            saved.guida = b.dataset.g === "1";
            store(saved);
            passi();
          })
      );
      passi();
      const after = app.querySelector("#after");
      const showSol = () => {
        a.open = true;
        after.innerHTML = `
          ${a.photo && !guided() ? `<p class="label" style="margin-top:18px">Confronta la tua foto con la soluzione</p>` : ""}
          <div class="fb sol"><b>Soluzione</b>${x.sol}${x.uscita ? `<h4>Cosa deve uscire</h4><pre>${esc(x.uscita)}</pre>` : ""}<p class="crit"><b>Cosa deve esserci</b>: ${esc(x.criteri)}.</p></div>
          <p class="label" style="margin-top:18px">${guided() ? "Com’è andato l’esercizio?" : "Com’è andata la tua risposta?"}</p>
          <div class="vts" role="group" aria-label="Valutazione">${votiHtml(a.voto)}</div>
          <div class="next">
            <button class="btn" type="button" id="list">Tutti gli esercizi</button>
            ${next ? `<button class="btn solid" type="button" id="next">Esercizio successivo →</button>` : ""}</div>`;
        after.querySelectorAll(".vt").forEach(
          b =>
            (b.onclick = () => {
              a.voto = b.dataset.v;
              const saved = load();
              saved.esercizi = saved.esercizi || {};
              saved.esercizi[x.id] = { v: a.voto };
              store(saved);
              after.querySelectorAll(".vt").forEach(y => {
                y.classList.toggle("on", y === b);
                y.setAttribute("aria-pressed", y === b);
              });
            })
        );
        after.querySelector("#list").onclick = backToList;
        const nb = after.querySelector("#next");
        if (nb)
          nb.onclick = () => {
            run = {
              mode: "esercizio",
              title: next.t,
              x: next,
              text: "",
              voto: null,
              open: false,
              photo: null
            };
            esAsk();
          };
        markScroll();
      };
      if (a.open) showSol();
      else {
        after.innerHTML = `<div class="next"><button class="btn solid" type="button" id="reveal">Mostra la soluzione</button></div>`;
        after.querySelector("#reveal").onclick = showSol;
      }
      markScroll();
      window.scrollTo({ top: 0 });
    }

    /* ---------------- tasti ---------------- */
    const keyIndex = key => ("1234".indexOf(key) !== -1 ? "1234".indexOf(key) : "abcd".indexOf(key));
    document.addEventListener("keydown", e => {
      if (!run || run.mode || run.done || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector(".ua-pal:not([hidden])")) return; // ricerca del sito aperta
      if (document.activeElement && document.activeElement.tagName === "TEXTAREA") return; // si sta scrivendo
      const it = run.items[run.i];
      if (!it) return;
      const key = e.key.toLowerCase();
      if (examOf(run)) {
        const ix = keyIndex(key);
        if (ix !== -1 && e.key.length === 1 && ix < it.opts.length) {
          e.preventDefault();
          examSelect(ix);
        } else if (e.key === "ArrowRight" && run.i < run.items.length - 1) {
          e.preventDefault();
          goto(run.i + 1);
        } else if (e.key === "ArrowLeft" && run.i > 0) {
          e.preventDefault();
          goto(run.i - 1);
        }
        return;
      }
      const idx = keyIndex(key);
      if (
        idx !== -1 &&
        e.key.length === 1 &&
        !isOpen(it.q) &&
        run.answers[run.i] === undefined &&
        idx < it.opts.length
      ) {
        e.preventDefault();
        answerChoice(idx);
      } else if (e.key === "Enter" && run.answers[run.i] !== undefined) {
        const nx = document.getElementById("next");
        if (nx && document.activeElement !== nx) {
          e.preventDefault();
          nx.click();
        }
      }
    });

    /* ---------------- indietro e link diretti ----------------
       Avviando un quiz si aggiunge una voce alla cronologia: il tasto indietro del browser (o il gesto sul
       telefono) riporta all'elenco dei quiz, non alla home; il pulsante "Tutti i quiz" fa la stessa cosa. */
    function backToList() {
      if (history.state && history.state.quiz) history.back();
      else home();
    }
    window.addEventListener("popstate", () => {
      if ((run || picking) && !(history.state && history.state.quiz)) home();
    });
    // #es-<id> (un esercizio), #tr-<id> (una traccia), #trp-<id> (una traccia, solo parte pratica),
    // #cap-<id> (un giro del capitolo o della parte: l'id è il cid del programma d'esame, es. "sd", "sd-2"),
    // per esempio dalla Sessione; "indietro" porta all'elenco
    // cid del programma → riga dell'elenco: "sd-2" è la parte 2; "sd" è la parte 1 se il capitolo ha le parti
    const linkUnit = id => {
      const c = chap(id);
      return c && c.parts ? unit(`${id}-1`) : UNITS.find(u => u.id === id);
    };
    function openLink() {
      const m = location.hash.match(/^#(es|tr|trp|cap)-([\w-]+)$/);
      if (!m) return false;
      const ok = m[1] === "cap" ? linkUnit(m[2]) : m[1] === "es" ? esercizio(m[2]) : traccia(m[2]);
      if (!ok) return false;
      try {
        history.replaceState(null, "", location.pathname + location.search);
      } catch (e) {}
      if (m[1] === "cap") chapterStart(linkUnit(m[2]).id);
      else if (m[1] === "es") esStart(m[2]);
      else scrittoStart(m[2], m[1] === "trp" && !!SC.pratica);
      return true;
    }
    window.addEventListener("hashchange", openLink);

    /* ---------------- avvio ---------------- */
    const st0 = history.state || {};
    if (/^#(es|tr|trp|cap)-/.test(location.hash)) {
      home();
      if (!openLink()) home();
    } else if (!(st0.res && restoreResult()) && !(st0.quiz && !st0.res && restoreRun())) {
      if (st0.quiz) {
        try {
          history.replaceState(null, "", "");
        } catch (e) {}
      }
      home();
    }
  }

  window.UaQuiz = { avvia };
})();
