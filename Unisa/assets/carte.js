/* Studium · flashcard con ripasso a intervalli.
   I dati di ogni corso stanno in assets/carte/<corso>.js e si registrano con UaCarte.mazzo({ ... }).
   Qui c'è tutto il resto, uguale per tutti i corsi:
   - il calendario dei ripassi (una versione semplice di SM-2): dopo ogni carta si dice com'è andata
     (Non la sapevo / Così così / La sapevo) e la carta torna oggi, domani o tra qualche giorno, sempre più avanti
     quando la sai;
   - la scheda "Flashcard" nella pagina Quiz del corso (UaCarte.inQuiz), con le carte divise per capitolo e parte;
   - il riquadro "Ripasso di oggi" in Home e nella Sessione (UaCarte.riquadro), con le carte da ripassare di tutti
     i corsi, che si ripassano in un pannello sopra la pagina.
   I ripassi si salvano in localStorage[store] (es. "quiz-bd-carte"): le chiavi "quiz-..." si sincronizzano già
   tra i dispositivi quando si è fatto l'accesso (vedi assets/site/05-account.js). */
(function () {
  "use strict";

  /* mazzi del sito: un file assets/carte/<nome>.js per corso, con la sua chiave dei ripassi (uguale a "store"
     nel file). Il riquadro di Home e Sessione scarica solo i mazzi già iniziati su questo dispositivo (o arrivati
     dall'account): chi non usa le flashcard non scarica niente in più. */
  const MAZZI_SITO = {
    bd: "quiz-bd-carte",
    is: "quiz-ingsw-carte",
    pd: "quiz-pd-carte",
    so: "quiz-so-carte"
  };
  const GIRO = 15; // carte in un giro di un capitolo
  const OGGI_MAX = 60; // carte al massimo in un giro del ripasso di oggi
  const SAI = 3; // una carta la "sai" quando torna tra almeno 3 giorni
  const RIPETI = 2; // in un giro una carta non saputa torna al massimo 2 volte

  const SCRIPT = document.currentScript;
  /* l'indirizzo con cui è stata aperta la pagina, letto subito: quiz.js toglie #cap-… / #es-… dopo averlo usato,
     e inQuiz (chiamato dopo) deve sapere che si voleva il quiz e non le flashcard */
  const HASH0 = location.hash;
  // lo stesso quando l'indirizzo cambia con la pagina già aperta (questo ascoltatore parte prima di quello di quiz.js)
  let hashNow = HASH0;
  window.addEventListener("hashchange", () => (hashNow = location.hash));
  const ASSETS = SCRIPT && SCRIPT.src ? SCRIPT.src.replace(/carte\.js(\?.*)?$/, "") : "assets/";
  const ROOT = ASSETS.replace(/assets\/$/, "");

  /* ---------------- utilità ---------------- */
  const esc = s =>
    String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  // testo della carta: `codice` e a capo con \n
  const fmt = s =>
    esc(s)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\n/g, "<br>");
  const plain = s => String(s).replace(/`/g, "");
  const shuffle = a => {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  // id stabile di una carta: dipende da capitolo e fronte (come le domande dei quiz)
  const cid = k => {
    let h = 5381;
    const t = k.c + "|" + k.f;
    for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  };
  const pad = n => String(n).padStart(2, "0");
  const dayStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => dayStr(new Date());
  const addDays = (s, n) => {
    const [y, m, d] = s.split("-").map(Number);
    return dayStr(new Date(y, m - 1, d + n));
  };
  const quando = i => (i <= 0 ? "ancora oggi" : i === 1 ? "domani" : `tra ${i} giorni`);
  const carte = n => (n === 1 ? "1 carta" : `${n} carte`);

  const ICON = {
    carte:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6.5" width="13" height="15" rx="2.5"/><path d="M7.5 3.5h9a3 3 0 0 1 3 3v11"/></svg>',
    gira: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5"/></svg>',
    no: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>',
    mid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M5 13c2.3-3 4.7-3 7 0s4.7 3 7 0"/></svg>',
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14.5 6-6 6 6 6"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9.5 6 6 6-6 6"/></svg>',
    domande:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.6"/><path d="M12 17h.01"/></svg>'
  };

  /* ---------------- mazzi e ripassi salvati ---------------- */
  const MAZZI = {}; // corso → mazzo
  function mazzo(m) {
    m.carte.forEach(k => {
      k.id = cid(k);
      k.m = m;
    });
    m.cap = id => m.capitoli.find(c => c.id === id);
    MAZZI[m.corso] = m;
  }
  function load(m) {
    try {
      const x = JSON.parse(localStorage.getItem(m.store));
      return x && x.c ? x : { c: {} };
    } catch (e) {
      return { c: {} };
    }
  }
  /* insieme ai ripassi si salva un riepilogo (r: s = carte che sai, n = carte del mazzo), che la Home legge per la
     barra "Flashcard" de I tuoi progressi senza dover scaricare il mazzo */
  const riepilogo = (m, st) => ({ s: m.carte.filter(k => st.c[k.id] && st.c[k.id].i >= SAI).length, n: m.carte.length });
  function save(m, st) {
    st.r = riepilogo(m, st);
    try {
      localStorage.setItem(m.store, JSON.stringify(st));
    } catch (e) {}
  }
  // riepilogo aggiornato anche senza ripassare (carte aggiunte o tolte, ripassi fatti prima del riepilogo)
  function aggiorna(m) {
    const st = load(m),
      r = riepilogo(m, st);
    if (!Object.keys(st.c).length || (st.r && st.r.s === r.s && st.r.n === r.n)) return false;
    save(m, st);
    return true;
  }

  /* Calendario dei ripassi. Stato di una carta: i = intervallo in giorni, e = facilità, d = giorno in cui torna,
     n = volte ripassata, l = volte dimenticata. Una carta senza stato è nuova.
     - Non la sapevo: torna ancora oggi (nello stesso giro) e la facilità scende;
     - Così così: torna presto (intervallo × 1,2, almeno domani);
     - La sapevo: l'intervallo si moltiplica per la facilità (nuova: tra 2 giorni).
     Ripassata prima del giorno previsto (giro in più) cambia solo se non la sapevi.
     Con l'esame del corso nella Sessione (dal 14 dicembre 2026, scelta dell'utente): nessuna carta torna dopo il
     giorno prima dell'esame (la "vigilia"), e alla vigilia tornano tutte le carte già viste per il ripasso finale
     (vf = giorno in cui è stata ripassata alla vigilia). */
  function next(s, g, t, m) {
    const v = m ? vigilia(m) : null;
    if (s && !isDue(s, t, m)) {
      if (g > 0) return s;
      return { i: 1, e: Math.max(1.3, s.e - 0.2), d: addDays(t, 1), n: s.n + 1, l: s.l + 1 };
    }
    let i,
      e = s ? s.e : 2.5;
    if (g === 0) {
      i = 0;
      if (s) e -= 0.2;
    } else if (!s) i = g === 1 ? 1 : 2;
    else if (s.i === 0) i = 1;
    else if (g === 1) {
      i = Math.max(1, Math.round(s.i * 1.2));
      e -= 0.15;
    } else i = Math.max(s.i + 1, Math.round(s.i * e));
    e = Math.round(Math.max(1.3, e) * 100) / 100;
    i = Math.min(i, 180);
    // esame vicino: al massimo fino alla vigilia
    if (v && v > t) i = Math.min(i, dayDiff(t, v));
    const out = { i, e, d: addDays(t, i), n: (s ? s.n : 0) + 1, l: (s ? s.l : 0) + (g === 0 ? 1 : 0) };
    if (v === t) out.vf = t;
    return out;
  }
  // da ripassare il giorno t: arrivata la sua data, oppure è la vigilia dell'esame e non l'hai ancora ripassata
  const isDue = (s, t, m) => !!s && (s.d <= t || (!!m && vigilia(m) === t && s.vf !== t));

  /* Esame del corso: il primo dopo oggi tra quelli della Sessione ("ua-sessione", cfg.exams: code e date).
     La Sessione si legge al massimo una volta ogni 2 secondi (le funzioni qui sopra la chiedono per ogni carta). */
  let examCache = { at: 0, map: {} };
  function exam(m) {
    if (Date.now() - examCache.at > 2000) {
      const map = {},
        t = today();
      try {
        const st = JSON.parse(localStorage.getItem("ua-sessione"));
        ((st && st.cfg && st.cfg.exams) || []).forEach(x => {
          if (x && x.code && x.date && x.date > t && (!map[x.code] || x.date < map[x.code]))
            map[x.code] = x.date;
        });
      } catch (e) {}
      examCache = { at: Date.now(), map };
    }
    return examCache.map[m.corso] || null;
  }
  const vigilia = m => {
    const x = exam(m);
    return x ? addDays(x, -1) : null;
  };
  const dayDiff = (a, b) => {
    const p = s => {
      const [y, mo, d] = s.split("-").map(Number);
      return Date.UTC(y, mo - 1, d);
    };
    return Math.round((p(b) - p(a)) / 864e5);
  };
  const MESI = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
  const giorno = s => {
    const [, mo, d] = s.split("-").map(Number);
    return `${d} ${MESI[mo - 1]}`;
  };
  const known = s => !!s && s.i >= SAI;

  // unità: un capitolo intero ("er") o una sua parte ("er-2")
  function unitCards(m, uid) {
    const [c, p] = uid.split("-");
    return m.carte.filter(k => k.c === c && (!p || k.pt === Number(p)));
  }
  function stats(list, st, t) {
    let due = 0,
      nuove = 0,
      sai = 0;
    list.forEach(k => {
      const s = st.c[k.id];
      if (!s) nuove++;
      else if (isDue(s, t, k.m)) due++;
      if (known(s)) sai++;
    });
    return { n: list.length, due, nuove, sai };
  }
  // giro di un'unità: prima le carte da ripassare, poi le nuove (in ordine di quaderno); se non ce ne sono,
  // un giro in più con quelle che tornano prima
  function makeGiro(m, uid) {
    const st = load(m),
      t = today(),
      list = unitCards(m, uid);
    const due = shuffle(list.filter(k => isDue(st.c[k.id], t, m)));
    const nuove = list.filter(k => !st.c[k.id]);
    let out = due.slice(0, GIRO * 2);
    if (out.length < GIRO) out = out.concat(nuove.slice(0, GIRO - out.length));
    if (out.length) return { items: out, extra: false };
    const rest = list.slice().sort((a, b) => (st.c[a.id].d < st.c[b.id].d ? -1 : 1));
    return { items: shuffle(rest.slice(0, GIRO)), extra: true };
  }
  /* giro di una prova (m.prove, es. "Seconda prova" e "Prova completa" di IS; dal 16 dicembre 2026): tutte le carte
     dei suoi capitoli (cap = elenco di id; senza cap tutto il mazzo). Prima quelle da ripassare (mescolate), poi le
     nuove in ordine di quaderno, poi tutte le altre, da quella che tornerebbe prima. extra = niente da ripassare né
     di nuovo: è un giro in più */
  const proveCards = (m, p) => (p.cap ? m.carte.filter(k => p.cap.includes(k.c)) : m.carte.slice());
  function makeProva(m, p) {
    const st = load(m),
      t = today(),
      list = proveCards(m, p);
    const due = shuffle(list.filter(k => isDue(st.c[k.id], t, m)));
    const nuove = list.filter(k => !st.c[k.id]);
    const rest = list
      .filter(k => st.c[k.id] && !isDue(st.c[k.id], t, m))
      .sort((a, b) => (st.c[a.id].d < st.c[b.id].d ? -1 : 1));
    return { items: due.concat(nuove, rest), extra: !due.length && !nuove.length, prova: true };
  }
  // carte da ripassare oggi in tutti i mazzi caricati, mescolate tra i corsi
  function dueOn(m, day) {
    const st = load(m);
    return m.carte.filter(k => isDue(st.c[k.id], day, m)).length;
  }

  /* ---------------- un giro di carte ----------------
     Si vede il fronte. Un tocco sulla carta (o Spazio) la gira; un altro tocco la rigira
     e nasconde di nuovo la risposta. Dopo averla girata la prima volta si sceglie com'è andata (anche con i
     tasti 1, 2, 3). Scorrendo col dito (o trascinando, o con le frecce ← →) si passa alla carta dopo o si torna
     a quella prima senza votarla. Una carta già votata si può rivotare: il voto di prima viene annullato.
     Le carte non sapute tornano più avanti nello stesso giro. */
  const VOTI = ["Non la sapevo", "Così così", "La sapevo"];
  function giro(box, opt) {
    // queue: posizioni del giro (una carta non saputa può comparire più volte); res: voto dato in ogni posizione,
    // con lo stato della carta prima del voto (per poterlo annullare) e la copia rimessa più avanti
    const queue = opt.items.map(k => ({ k })),
      res = queue.map(() => null),
      again = {};
    let pos = 0,
      open = false,
      seen = false,
      cur = null;
    document.body.classList.add("fc-running");

    function head() {
      const voted = res.filter(Boolean).length;
      return `<div class="fc-top">
          <button type="button" class="fc-back">${opt.backLabel}</button>
          <span class="fc-count">${pos + 1} / ${queue.length}</span>
        </div>
        <div class="fc-bar" aria-hidden="true"><i style="width:${(100 * voted) / queue.length}%"></i></div>`;
    }
    function draw(dir) {
      cur = queue[pos].k;
      open = seen = false;
      const m = cur.m,
        c = m.cap(cur.c),
        s = load(m).c[cur.id],
        r = res[pos],
        part = c.parts && cur.pt ? ` · parte ${cur.pt}` : "";
      const tag = `${opt.multi ? `<b>${esc(m.corso)}</b> · ` : ""}${c.n} · ${esc(c.t)}${part}`;
      const badge = r
        ? `<span class="fc-voted v${r.g}">votata: ${VOTI[r.g].toLowerCase()}</span>`
        : !s
          ? `<span class="fc-new">nuova</span>`
          : "";
      const quad =
        opt.quaderno && m.quaderno
          ? `<a class="fc-quad" href="${ROOT}${encodeURI(m.quaderno)}?trova=${encodeURIComponent(plain(cur.f))}&risp=${encodeURIComponent(plain(cur.r).slice(0, 300))}&da=quiz#${cur.c}">Rivedi nel quaderno (cap. ${c.n}) →</a>`
          : "";
      // la carta ha due facce che si girano; dietro, una o due carte "di mazzo" finché ne restano
      const left = queue.length - pos - 1,
        ghosts = `${left > 0 ? '<span class="fc-ghost" aria-hidden="true"></span>' : ""}${left > 1 ? '<span class="fc-ghost two" aria-hidden="true"></span>' : ""}`;
      box.innerHTML = `${head()}
        <div class="fc-stage${dir ? (dir > 0 ? " in-r" : " in-l") : ""}" style="--c:${m.colore}">
          ${ghosts}
          <article class="fc-card" tabindex="0" aria-label="Carta: tocca per vedere la risposta, scorri per cambiare carta">
            <div class="fc-inner">
              <div class="fc-face fc-fr">
                <p class="fc-tag">${tag}${badge}</p>
                <h2 class="fc-f">${fmt(cur.f)}</h2>
                <p class="fc-hint">${ICON.gira}<span class="fc-touch">Tocca per girarla e vedere la risposta · scorri per cambiarla</span><span class="fc-mouse">Clicca per girarla e vedere la risposta · ‹ › o le frecce per cambiarla</span></p>
              </div>
              <div class="fc-face fc-bk" aria-hidden="true">
                <p class="fc-tag"><span class="fc-ans">Risposta</span>${c.n} · ${esc(c.t)}${part}</p>
                <p class="fc-q">${fmt(cur.f)}</p>
                <div class="fc-r"><p>${fmt(cur.r)}</p></div>
                <div class="fc-bk-foot">${quad}<p class="fc-hint">${ICON.gira}<span class="fc-touch">Tocca per nascondere la risposta</span><span class="fc-mouse">Clicca per nascondere la risposta</span></p></div>
              </div>
            </div>
          </article>
          <button type="button" class="fc-nav fc-prev" aria-label="Carta precedente"${pos === 0 ? " disabled" : ""}>${ICON.prev}</button>
          <button type="button" class="fc-nav fc-next" aria-label="Carta successiva">${ICON.next}</button>
        </div>
        <div class="fc-act"></div>`;
      box.querySelector(".fc-back").onclick = exit;
      box.querySelector(".fc-nav.fc-prev").onclick = () => go(-1);
      box.querySelector(".fc-nav.fc-next").onclick = () => go(1);
      const card = box.querySelector(".fc-card");
      card.onclick = e => {
        if (!e.target.closest("a") && !card.dataset.dragged) flip();
      };
      swipe(card);
    }
    // gira la carta (e la rigira); la prima volta che si vede la risposta compaiono i voti
    function flip() {
      const card = box.querySelector(".fc-card");
      if (!card) return;
      open = !open;
      card.classList.toggle("open", open);
      card.querySelector(".fc-fr").setAttribute("aria-hidden", String(open));
      card.querySelector(".fc-bk").setAttribute("aria-hidden", String(!open));
      if (open && !seen) {
        seen = true;
        grades();
      }
    }
    function grades() {
      const m = cur.m,
        t = today(),
        r = res[pos],
        s = r ? r.prima : load(m).c[cur.id],
        early = s && !isDue(s, t, m),
        v = vigilia(m);
      const lbl = g => {
        const n = next(s, g, t, m);
        if (early && g > 0) return "resta com’è";
        if (n.d === t) return quando(0);
        // tornerà proprio alla vigilia dell'esame (se non è domani, che si capisce già)
        if (v && v > t && n.d === v && n.i > 1) return "prima dell’esame";
        return quando(n.i);
      };
      const cls = ["no", "mid", "ok"];
      box.querySelector(".fc-act").innerHTML =
        `<div class="fc-grades" role="group" aria-label="Com’è andata?">${[0, 1, 2]
          .map(
            g =>
              `<button type="button" class="fc-g ${cls[g]}${r && r.g === g ? " was" : ""}" data-g="${g}"><i aria-hidden="true">${ICON[cls[g]]}</i><b>${VOTI[g]}</b><small>${lbl(g)}</small></button>`
          )
          .join("")}</div>`;
      box.querySelectorAll(".fc-g").forEach(b => (b.onclick = () => grade(Number(b.dataset.g))));
    }
    // annulla il voto dato in questa posizione (se c'era): stato di prima e copia rimessa più avanti
    function undo(st) {
      const r = res[pos];
      if (!r) return;
      if (r.prima) st.c[cur.id] = r.prima;
      else delete st.c[cur.id];
      const i = r.copy ? queue.indexOf(r.copy) : -1;
      if (i > pos && !res[i]) {
        queue.splice(i, 1);
        res.splice(i, 1);
        again[cur.id]--;
      }
      res[pos] = null;
    }
    function grade(g) {
      const m = cur.m,
        st = load(m),
        t = today();
      undo(st);
      const prima = st.c[cur.id] ? { ...st.c[cur.id] } : null,
        rec = { g, prima };
      st.c[cur.id] = next(st.c[cur.id], g, t, m);
      save(m, st);
      // non saputa: torna 3 carte più avanti (al massimo RIPETI volte in un giro)
      if (g === 0 && (again[cur.id] || 0) < RIPETI) {
        again[cur.id] = (again[cur.id] || 0) + 1;
        const at = Math.min(queue.length, pos + 4);
        rec.copy = { k: cur };
        queue.splice(at, 0, rec.copy);
        res.splice(at, 0, null);
      }
      res[pos] = rec;
      go(1);
    }
    // passa alla carta dopo (d = 1) o a quella prima (d = -1); dopo l'ultima, la fine del giro
    function go(d) {
      if (pos + d < 0) return false;
      pos += d;
      if (pos < queue.length) draw(d);
      else end();
      return true;
    }
    /* scorrere col dito (o trascinare col mouse): la carta segue il dito e, oltre una certa distanza, vola via
       e arriva la carta dopo (verso sinistra) o quella prima (verso destra). In verticale la pagina scorre. */
    function swipe(card) {
      let x0 = null,
        y0 = 0,
        dx = 0,
        drag = false,
        pid = null;
      const reset = () => {
        card.style.transition = "transform 0.25s var(--ua-ease, ease)";
        card.style.transform = "";
        setTimeout(() => (card.style.transition = ""), 260);
      };
      card.addEventListener("pointerdown", e => {
        if (e.button > 0 || e.target.closest("a")) return;
        x0 = e.clientX;
        y0 = e.clientY;
        dx = 0;
        drag = false;
        pid = e.pointerId;
      });
      card.addEventListener("pointermove", e => {
        if (x0 === null || e.pointerId !== pid) return;
        dx = e.clientX - x0;
        const dy = e.clientY - y0;
        if (!drag) {
          if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
            drag = true;
            card.setPointerCapture(pid);
            card.classList.add("drag");
          } else {
            if (Math.abs(dy) > 10) x0 = null;
            return;
          }
        }
        // prima della prima carta la carta resiste
        const ddx = pos === 0 && dx > 0 ? dx / 3 : dx;
        card.style.transform = `translateX(${ddx}px) rotate(${ddx / 24}deg)`;
      });
      const up = e => {
        if (x0 === null || e.pointerId !== pid) return;
        x0 = null;
        if (!drag) return;
        card.classList.remove("drag");
        // il clic che segue il trascinamento non deve girare la carta
        card.dataset.dragged = "1";
        setTimeout(() => delete card.dataset.dragged, 0);
        const d = dx < 0 ? 1 : -1;
        if (Math.abs(dx) < Math.min(110, card.offsetWidth * 0.28) || pos + d < 0) return reset();
        card.style.transition = "transform 0.22s ease-in, opacity 0.22s ease-in";
        card.style.transform = `translateX(${dx < 0 ? -120 : 120}%) rotate(${dx < 0 ? -10 : 10}deg)`;
        card.style.opacity = "0";
        setTimeout(() => go(d), 190);
      };
      card.addEventListener("pointerup", up);
      card.addEventListener("pointercancel", up);
    }
    // la fine del giro resta "dentro" il giro (niente selettore e testo del quiz) finché non si esce;
    // per ogni carta conta l'ultimo voto
    function end() {
      cur = null;
      const last = new Map();
      queue.forEach((q, i) => {
        if (res[i]) last.set(q.k.id, res[i].g);
        else if (!last.has(q.k.id)) last.set(q.k.id, -1);
      });
      const tally = [0, 0, 0],
        voted = [...last.values()].filter(g => g >= 0);
      voted.forEach(g => tally[g]++);
      const skipped = last.size - voted.length;
      const tom = addDays(today(), 1);
      const decks = [...new Set(opt.items.map(k => k.m))];
      const domani = decks.reduce((a, m) => a + dueOn(m, tom), 0);
      const row = (n, cls, t) => (n ? `<span class="fc-sum-${cls}"><b>${n}</b> ${t}</span>` : "");
      box.innerHTML = `<div class="fc-end">
          <p class="fc-tag">Giro finito</p>
          <h2>${carte(voted.length)} ${voted.length === 1 ? "ripassata" : "ripassate"}</h2>
          <div class="fc-sum">${row(tally[2], "ok", "la sapevi")}${row(tally[1], "mid", "così così")}${row(tally[0], "no", "da rivedere")}${row(skipped, "skip", skipped === 1 ? "saltata" : "saltate")}</div>
          <p class="fc-end-p">${domani ? `Domani ${domani === 1 ? "c’è" : "ci sono"} <b>${carte(domani)}</b> da ripassare.` : "Domani non ci sono carte da ripassare."} Le carte che sai tornano tra qualche giorno, poi tra settimane.</p>
          <div class="fc-end-act"><button type="button" class="fc-show fc-done">${opt.doneLabel}</button></div>
        </div>`;
      box.querySelector(".fc-done").onclick = () => {
        document.body.classList.remove("fc-running");
        opt.onExit(true);
      };
      if (opt.onEnd) opt.onEnd();
    }
    function exit() {
      cur = null;
      document.body.classList.remove("fc-running");
      opt.onExit(false);
    }
    function key(e) {
      if (!box.isConnected) return document.removeEventListener("keydown", key);
      if (!cur || e.target.closest("input, textarea") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        flip();
      } else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (seen && /^[123]$/.test(e.key)) grade(Number(e.key) - 1);
    }
    document.addEventListener("keydown", key);
    draw(0);
  }

  /* ---------------- scheda Flashcard nella pagina Quiz ----------------
     Selettore "Domande | Flashcard" sopra il quiz (nascosto durante un giro). La scelta resta finché si resta
     nella pagina (sessionStorage) e il link Quiz XX.html#carte apre direttamente le flashcard
     (#carte-<id> apre il giro di un capitolo o di una parte, come #cap-<id> nel quiz). */
  function inQuiz(corso) {
    const m = MAZZI[corso],
      app = document.getElementById("app");
    if (!m || !app) return;
    aggiorna(m);
    const MODE = "fc-scheda-" + corso.toLowerCase();
    const sw = document.createElement("div");
    sw.className = "fc-sw";
    sw.setAttribute("role", "tablist");
    sw.setAttribute("aria-label", "Domande o flashcard");
    sw.style.setProperty("--c", m.colore);
    sw.innerHTML = `<button type="button" role="tab" data-v="quiz">${ICON.domande}<span>Domande</span></button><button type="button" role="tab" data-v="carte">${ICON.carte}<span>Flashcard</span></button>`;
    const fc = document.createElement("section");
    fc.className = "fc-app";
    fc.setAttribute("aria-live", "polite");
    app.before(sw);
    app.after(fc);

    function setMode(v, scroll) {
      try {
        sessionStorage.setItem(MODE, v);
      } catch (e) {}
      sw.querySelectorAll("button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.v === v)));
      app.hidden = v === "carte";
      fc.hidden = v !== "carte";
      if (v === "carte") home();
      if (scroll) sw.scrollIntoView({ block: "nearest" });
    }
    sw.querySelectorAll("button").forEach(b => (b.onclick = () => setMode(b.dataset.v)));

    function chip(uid, title, sub, st, t) {
      const x = stats(unitCards(m, uid), st, t);
      const line = [carte(x.n), x.nuove ? `${x.nuove} ${x.nuove === 1 ? "nuova" : "nuove"}` : ""]
        .filter(Boolean)
        .join(" · ");
      return `<button class="chap" type="button" data-u="${uid}"><span class="n">${sub}</span><span class="t">${esc(title)}</span><span class="s">${line}</span><span class="s">le sai <b class="${x.sai === x.n ? "" : "mid"}">${x.sai}/${x.n}</b>${x.due ? ` · <span class="fc-due">${x.due} da ripassare oggi</span>` : ""}</span><span class="m"><i style="width:${(100 * x.sai) / x.n}%"></i></span></button>`;
    }
    function bindChips(back) {
      fc.querySelectorAll(".chap").forEach(b => {
        b.onclick = () => {
          const uid = b.dataset.u,
            c = m.cap(uid);
          if (c && c.parts && !uid.includes("-") && !b.dataset.all) return parts(c);
          start(uid, back);
        };
      });
    }
    function home() {
      const st = load(m),
        t = today(),
        due = m.carte.filter(k => isDue(st.c[k.id], t, m)).length,
        ex = exam(m),
        v = vigilia(m);
      // con l'esame nella Sessione: quando tornano le carte e il ripasso finale alla vigilia
      const exNote = !ex
        ? ""
        : v === t
          ? `<p class="fc-exam" style="--c:${m.colore}"><b>Domani c’è l’esame.</b> Oggi è il ripasso finale: tornano tutte le carte che hai già visto.</p>`
          : `<p class="fc-exam" style="--c:${m.colore}"><b>Esame il ${giorno(ex)}.</b> Le carte tornano al massimo entro il ${giorno(v)}, e quel giorno c’è il ripasso finale di tutte quelle che hai già visto.</p>`;
      // pulsanti delle prove, come le simulazioni del quiz: un giro con tutte le carte della prova
      const riga = p => {
        const x = stats(proveCards(m, p), st, t);
        const oggi = x.due ? `, ${x.due} da ripassare oggi` : "";
        return `<b>${esc(p.t)}</b> · tutte le ${x.n} carte ${esc(p.desc)}. Le sai: ${x.sai}/${x.n}${oggi}.`;
      };
      const tasto = p => `<button class="btn" type="button" data-prova="${p.id}">${esc(p.t)} →</button>`;
      const prove = !m.prove
        ? ""
        : `<section class="sim fc-prove">
          <h2>Ripasso per la prova</h2>
          <p>${m.prove.map(riga).join("<br>")}<br>Prima le carte da ripassare, poi le nuove in ordine di quaderno, poi tutte le altre.</p>
          <div class="actions">${m.prove.map(tasto).join("")}</div>
        </section>`;
      const list = m.capitoli
        .map(c => {
          const head = chip(c.id, c.t, c.n, st, t);
          return c.parts
            ? head.replace(
                '<span class="s">',
                `<span class="s parte">${c.parts.length} parti · scegli quale ripassare</span><span class="s">`
              )
            : head;
        })
        .join("");
      fc.innerHTML = `
        ${due ? `<div class="fc-today" style="--c:${m.colore}"><p><b>Ripasso di oggi</b> · ${carte(due)} di ${esc(m.nome)} da ripassare.</p><button class="btn" type="button" id="fc-go-due">Ripassa →</button></div>` : ""}
        ${exNote}
        ${prove}
        <p class="label">Un capitolo alla volta</p>
        <div class="chaps">${list}</div>
        <p class="note">Come funzionano: leggi la domanda, rispondi a mente e gira la carta. Poi di’ com’è andata: le carte che non sapevi tornano presto, quelle che sai tornano dopo qualche giorno e poi dopo settimane. Ogni giro di un capitolo ha fino a ${GIRO} carte, prima quelle da ripassare e poi le nuove.<br>Le carte da ripassare di tutti i corsi le trovi ogni giorno anche in Home e nella Sessione.</p>`;
      bindChips(home);
      fc.querySelectorAll("[data-prova]").forEach(b => {
        const p = m.prove.find(x => x.id === b.dataset.prova);
        b.onclick = () => run(makeProva(m, p), home);
      });
      const go = fc.querySelector("#fc-go-due");
      if (go)
        go.onclick = () => {
          const items = shuffle(m.carte.filter(k => isDue(load(m).c[k.id], today(), m)));
          run({ items, extra: false }, home);
        };
    }
    function parts(c) {
      const st = load(m),
        t = today();
      fc.innerHTML = `
        <button type="button" class="backq fc-backq">← Tutte le flashcard</button>
        <p class="label">${c.n} · ${esc(c.t)}</p>
        <h2 class="q">Quale parte vuoi ripassare?</h2>
        <div class="chaps">${c.parts.map((p, i) => chip(`${c.id}-${i + 1}`, p, `${c.n}.${i + 1}`, st, t)).join("")}${chip(c.id, "Tutto il capitolo", c.n, st, t).replace("<button", '<button data-all="1"')}</div>`;
      fc.querySelector(".fc-backq").onclick = home;
      bindChips(() => parts(c));
      window.scrollTo({ top: 0 });
    }
    function start(uid, back) {
      run(makeGiro(m, uid), back);
    }
    function run(g, back) {
      sw.hidden = true;
      giro(fc, {
        items: g.items,
        quaderno: true,
        backLabel: "← Tutte le flashcard",
        doneLabel: "Torna alle flashcard",
        onExit: () => {
          sw.hidden = false;
          back();
          window.scrollTo({ top: 0 });
        }
      });
      if (g.extra) {
        const p = document.createElement("p");
        p.className = "fc-extra";
        p.textContent = g.prova
          ? "Per oggi qui non c’è niente da ripassare né di nuovo: questo è un giro in più su tutte le carte, da quelle che tornerebbero prima."
          : "Per oggi qui non c’è niente da ripassare: questo è un giro in più, con le carte che tornerebbero prima.";
        fc.querySelector(".fc-bar").after(p);
      }
      window.scrollTo({ top: 0 });
    }

    let v = "quiz";
    try {
      v = sessionStorage.getItem(MODE) || "quiz";
    } catch (e) {}
    // #carte apre le flashcard; #carte-<id> (dalla Sessione, es. "sd-2") apre subito il giro di quel capitolo o di
    // quella parte, e "indietro" porta all'elenco delle flashcard
    const lk = location.hash.match(/^#carte(?:-([\w-]+))?$/);
    // link a un capitolo, un esercizio o una traccia del quiz (es. "Quiz" dalla Sessione): si apre il quiz, anche
    // se l'ultima volta in questa pagina era rimasta aperta la scheda Flashcard
    if (/^#(cap|es|tr|trp)-/.test(HASH0)) v = "quiz";
    const lkUnit = lk && lk[1] && m.cap(lk[1].split("-")[0]) && unitCards(m, lk[1]).length ? lk[1] : "";
    if (lk) {
      v = "carte";
      try {
        history.replaceState(history.state, "", location.pathname + location.search);
      } catch (e) {}
    }
    setMode(v);
    if (lkUnit) start(lkUnit, home);
    // pagina già aperta sulle flashcard e link a un capitolo del quiz: si torna alle domande
    window.addEventListener("hashchange", () => {
      if (/^#(cap|es|tr|trp)-/.test(hashNow)) setMode("quiz");
    });
    // ripassi arrivati da un altro dispositivo: ridisegno l'elenco (non durante un giro)
    window.addEventListener("ua-cloud-changed", () => {
      if (!fc.hidden && !document.body.classList.contains("fc-running")) home();
    });
  }

  /* ---------------- riquadro "Ripasso di oggi" (Home e Sessione) ----------------
     Si vede solo a chi ha già iniziato almeno un mazzo. Con carte da ripassare: quante sono, divise per corso,
     e "Ripassa" apre un pannello sopra la pagina con un giro di tutte, mescolate. Senza: un riquadro piccolo
     che dice quante ce ne sono domani. */
  let loading = null;
  function loadAll() {
    if (!loading)
      loading = Promise.all(
        Object.keys(MAZZI_SITO)
          .filter(n => {
            try {
              return !!localStorage.getItem(MAZZI_SITO[n]);
            } catch (e) {
              return false;
            }
          })
          .map(carica)
      );
    return loading;
  }
  /* Carica il mazzo di un corso (assets/carte/<n>.js) una volta sola; la promessa si risolve quando il mazzo
     è arrivato davvero (o non si è potuto scaricare). Riquadro "Ripasso di oggi" e pillole della Sessione lo
     chiedono insieme: prima il secondo trovava lo script già aggiunto ma non ancora arrivato e vedeva un mazzo
     vuoto, così le pillole "Flashcard" restavano nascoste (15 dicembre 2026). */
  const caricati = {};
  function carica(n) {
    if (!caricati[n])
      caricati[n] = new Promise(ok => {
        if (MAZZI[n.toUpperCase()]) return ok();
        const s = document.createElement("script");
        s.src = `${ASSETS}carte/${n}.js`;
        s.onload = s.onerror = ok;
        document.head.append(s);
      });
    return caricati[n];
  }
  /* Ci sono flashcard per questo capitolo o parte? (uid come "sd" o "sd-2"). Carica il mazzo del corso se
     serve; lo usa la Sessione per mostrare la pillola "Flashcard" solo dove ci sono carte. */
  function ha(corso, uid) {
    const n = String(corso || "").toLowerCase();
    if (!MAZZI_SITO[n]) return Promise.resolve(false);
    return carica(n).then(() => {
      const m = MAZZI[n.toUpperCase()];
      return !!(m && m.cap(uid.split("-")[0]) && unitCards(m, uid).length);
    });
  }
  /* Il riquadro si ridisegna da solo quando cambiano le carte da ripassare: dopo un giro (anche in un'altra
     scheda o pagina), al ritorno sulla pagina, con i ripassi arrivati dall'account e a mezzanotte. Un solo
     gruppo di ascoltatori per tutta la pagina: la Sessione ridisegna il suo riquadro a ogni spunta. */
  const riquadri = new Map(); // elemento → funzione che lo ridisegna
  function ridisegna(ricarica) {
    if (document.querySelector(".fc-ov")) return; // durante il ripasso: si aggiorna alla chiusura
    riquadri.forEach((draw, el) => !el.isConnected && riquadri.delete(el));
    if (!riquadri.size) return;
    if (ricarica) loading = null; // può esserci un mazzo nuovo da scaricare
    loadAll().then(() => {
      // la Home ridisegna I tuoi progressi se il riepilogo di qualche mazzo è cambiato
      if (Object.values(MAZZI).filter(aggiorna).length) window.dispatchEvent(new Event("ua-carte-riepilogo"));
      riquadri.forEach(draw => draw());
    });
  }
  let ascolta = false;
  function ascoltaCambi() {
    if (ascolta) return;
    ascolta = true;
    const negozi = Object.values(MAZZI_SITO);
    window.addEventListener("ua-cloud-changed", () => ridisegna(true));
    // ripassi fatti in un'altra scheda o finestra
    window.addEventListener("storage", e => {
      if (!e.key || negozi.includes(e.key)) ridisegna(true);
    });
    // ritorno sulla pagina (dalla pagina del quiz con "indietro", o riaprendo l'app installata)
    window.addEventListener("pageshow", e => e.persisted && ridisegna(true));
    document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && ridisegna(true));
    // a mezzanotte cambiano le carte di oggi
    (function mezzanotte() {
      const d = new Date(),
        dopo = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 5);
      setTimeout(() => {
        ridisegna(false);
        mezzanotte();
      }, dopo - d);
    })();
  }
  function riquadro(el) {
    if (!el) return;
    riquadri.set(el, draw);
    ascoltaCambi();
    ridisegna(false);
    function draw() {
      const t = today(),
        tom = addDays(t, 1),
        decks = Object.values(MAZZI).filter(m => Object.keys(load(m).c).length);
      if (!decks.length) {
        el.hidden = true;
        el.innerHTML = "";
        return;
      }
      const per = decks
        .map(m => ({ m, n: dueOn(m, t) }))
        .filter(x => x.n)
        .sort((a, b) => a.m.corso.localeCompare(b.m.corso)); // ordine fisso, non quello in cui arrivano i mazzi
      const due = per.reduce((a, x) => a + x.n, 0);
      const domani = decks.reduce((a, m) => a + dueOn(m, tom), 0) - due;
      el.hidden = false;
      el.innerHTML = due
        ? `<div class="fc-oggi">
            <div class="fc-oggi-head"><span class="fc-oggi-ic">${ICON.carte}</span><span class="fc-oggi-k">Flashcard · Ripasso di oggi</span></div>
            <div class="fc-oggi-t">${carte(due)} da ripassare</div>
            <div class="fc-oggi-foot">
              <div class="fc-oggi-chips">${per.map(x => `<span class="fc-oggi-chip" style="--c:${x.m.colore}"><i></i>${esc(x.m.corso)} ${x.n}</span>`).join("")}</div>
              <button type="button" class="fc-oggi-btn">Ripassa <span aria-hidden="true">→</span></button>
            </div>
          </div>`
        : `<div class="fc-oggi fc-oggi-ok">
            <span class="fc-oggi-ic">${ICON.carte}</span>
            <div><div class="fc-oggi-k">Flashcard · Ripasso di oggi</div><p>Fatto per oggi.${domani > 0 ? ` Domani ${domani === 1 ? "c’è" : "ci sono"} ${carte(domani)} da ripassare.` : ""}</p></div>
          </div>`;
      const b = el.querySelector(".fc-oggi-btn");
      if (b) b.onclick = () => overlay(() => ridisegna(false));
    }
  }
  /* Pannello sopra la pagina con il ripasso di oggi. Con più materie da ripassare si sceglie prima quale
     (o tutte insieme, mescolate); finito o chiuso un giro si torna alla scelta, con i numeri aggiornati.
     Con una materia sola parte subito. ✕, Esc o "Fatto" chiudono. */
  function overlay(after) {
    const per = () =>
      Object.values(MAZZI)
        .map(m => ({ m, n: dueOn(m, today()) }))
        .filter(x => x.n)
        .sort((a, b) => a.m.corso.localeCompare(b.m.corso));
    if (!per().length) return after();
    const ov = document.createElement("div");
    ov.className = "fc-ov";
    ov.setAttribute("role", "dialog");
    ov.setAttribute("aria-modal", "true");
    ov.setAttribute("aria-label", "Ripasso di oggi");
    ov.innerHTML = `<div class="fc-ov-in"><p class="fc-ov-k">Ripasso di oggi</p><div class="fc-ov-box"></div></div>`;
    document.body.append(ov);
    document.documentElement.classList.add("fc-lock");
    const box = ov.querySelector(".fc-ov-box");
    const close = () => {
      document.removeEventListener("keydown", onKey);
      document.documentElement.classList.remove("fc-lock");
      document.body.classList.remove("fc-running");
      ov.remove();
      after();
    };
    function onKey(e) {
      if (e.key === "Escape") close();
    }
    document.addEventListener("keydown", onKey);
    let scelta = false; // la scelta della materia è stata mostrata almeno una volta
    function scegli() {
      const list = per();
      if (!list.length) return close();
      if (list.length === 1 && !scelta) return start([list[0].m]);
      scelta = true;
      const tot = list.reduce((a, x) => a + x.n, 0);
      box.innerHTML = `
        <div class="fc-top"><button type="button" class="fc-back fc-ov-x">✕ Chiudi</button></div>
        <h2 class="fc-ov-q">Quale materia vuoi ripassare?</h2>
        <div class="fc-mat">
          ${list
            .map(
              x => `<button type="button" class="fc-mat-b" data-c="${esc(x.m.corso)}" style="--c:${x.m.colore}">
                <i></i><span class="fc-mat-t"><b>${esc(x.m.nome)}</b><small>${esc(x.m.corso)}</small></span><span class="fc-mat-n">${carte(x.n)}</span>
              </button>`
            )
            .join("")}
          ${
            list.length > 1
              ? `<button type="button" class="fc-mat-b fc-mat-all" data-c="*"><span class="fc-mat-ic">${ICON.carte}</span><span class="fc-mat-t"><b>Tutte le materie</b><small>mescolate</small></span><span class="fc-mat-n">${carte(tot)}</span></button>`
              : ""
          }
        </div>`;
      box.querySelector(".fc-ov-x").onclick = close;
      box.querySelectorAll(".fc-mat-b").forEach(
        b =>
          (b.onclick = () =>
            start(b.dataset.c === "*" ? list.map(x => x.m) : [MAZZI[b.dataset.c]]))
      );
      ov.scrollTo({ top: 0 });
    }
    function start(mazzi) {
      const t = today();
      let items = [];
      mazzi.forEach(m => {
        const st = load(m);
        items = items.concat(m.carte.filter(k => isDue(st.c[k.id], t, m)));
      });
      giro(box, {
        items: shuffle(items).slice(0, OGGI_MAX),
        multi: mazzi.length > 1,
        quaderno: false,
        backLabel: scelta ? "← Tutte le materie" : "✕ Chiudi",
        doneLabel: scelta ? "Torna alle materie" : "Fatto",
        onExit: () => (scelta ? scegli() : close())
      });
      ov.scrollTo({ top: 0 });
    }
    scegli();
    requestAnimationFrame(() => ov.classList.add("in"));
  }

  window.UaCarte = { mazzo, inQuiz, riquadro, load, next, ha };

  // Home: il riquadro ha l'attributo data-carte-oggi (la Sessione lo disegna da sola, vedi sessione.html)
  const auto = () => document.querySelectorAll("[data-carte-oggi]").forEach(el => riquadro(el));
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", auto);
  else auto();
})();
