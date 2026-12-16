  /* site.js · parte 09b: modalità concentrazione (timer di studio a blocchi, tipo Pomodoro).
     - Si avvia dalla Sessione ("Inizia" sulle attività di oggi) e dal pulsante "Concentrati" di quaderni, quiz
       (flashcard comprese) e formulari: UaConc.avvia({ corso, cosa, link }).
     - Mentre è attiva c'è una barra piccola in alto, sotto la barra del sito, in tutte le pagine: corso, cosa stai
       studiando, tempo che resta, pausa e stop. Resta attaccata in cima quando scorri.
     - Blocchi: studio, pausa e ogni 4 blocchi una pausa lunga; le durate si scelgono dal Profilo (CONC_IMP).
     - A fine blocco il timer si ferma e aspetta: notifica (se attive e scelte nel Profilo) e vibrazione (Android).
       Su iPhone, con il sito chiuso, iOS non lascia avvisare all'ora giusta: quando si riapre il sito la barra dice
       "Pausa finita da 3 min".
     - Il tempo di studio fatto davvero va nelle statistiche (CONC_LOG, sincronizzate con l'account) e si vede in
       Home e nella Sessione ("Oggi hai studiato 1 h 40 min"); il piano della Sessione non cambia.
     - Serve l'accesso con un account (come per la Sessione): senza, "Concentrati" apre una finestrella che porta
       al Profilo. Se esci dall'account mentre un blocco è in corso, il blocco si ferma e il tempo fatto si salva.
     Il timer in corso sta in localStorage "ua-conc" (solo su questo dispositivo), così passa da una pagina all'altra. */
  const CONC_KEY = "ua-conc";
  // durate tra cui scegliere nel Profilo (minuti) e quelle di partenza
  const CONC_SCELTE = {
    studio: [25, 30, 45, 50, 60],
    pausa: [5, 10, 15],
    lunga: [15, 20, 30]
  };
  const CONC_DEF = { studio: 25, pausa: 5, lunga: 15 };
  const CONC_OGNI = 4; // una pausa lunga ogni 4 blocchi di studio
  const CONC_FASI = { studio: "Studio", pausa: "Pausa", lunga: "Pausa lunga" };
  const MIN = 60000;

  function concImp() {
    const x = lsGet(CONC_IMP, null) || {},
      out = {};
    for (const k in CONC_DEF) out[k] = CONC_SCELTE[k].includes(x[k]) ? x[k] : CONC_DEF[k];
    return out;
  }
  function setConcImp(k, v) {
    lsSet(CONC_IMP, Object.assign(concImp(), { [k]: v }));
  }
  function concSummary() {
    const i = concImp();
    return `Studio ${i.studio} min · pausa ${i.pausa} · lunga ${i.lunga}`;
  }
  // sezione "Concentrazione" del Profilo
  function concSection() {
    const i = concImp();
    const seg = (k, t) =>
      `<span class="ua-ap-look-l" id="ua-conc-${k}-t">${t}</span>
        <div class="ua-seg ua-conc-seg" role="radiogroup" aria-labelledby="ua-conc-${k}-t">${CONC_SCELTE[k]
          .map(
            v =>
              `<button type="button" role="radio" data-k="${k}" data-v="${v}" aria-checked="${i[k] === v}">${v} min</button>`
          )
          .join("")}</div>`;
    return `${seg("studio", "Blocco di studio")}${seg("pausa", "Pausa")}${seg("lunga", `Pausa lunga (ogni ${CONC_OGNI} blocchi)`)}
      <p class="ua-ap-note">La modalità concentrazione parte dalla Sessione o dal pulsante «Concentrati» di quaderni e quiz. ${cloudUser ? "Salvate sul tuo account." : "Salvate su questo dispositivo."}</p>`;
  }

  const concGet = () => lsGet(CONC_KEY, null);
  function concPut(s) {
    if (s) lsSet(CONC_KEY, s);
    else
      try {
        localStorage.removeItem(CONC_KEY);
      } catch (e) {}
    concPaint();
  }
  const concDay = (d = new Date()) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const concCourse = code => CORSI.find(c => c.code === code);
  const concColor = code => {
    const c = concCourse(code);
    return c ? `var(--ua-c-${c.color})` : "var(--ua-b1)";
  };

  /* statistiche: minuti di studio per giorno e corso, ultimi 60 giorni. In ogni giorno, accanto ai totali per corso
     ({ BD: 75, IS: 25 }), "_a" tiene i minuti per argomento (corso + cosa si studiava), per il riepilogo della
     Sessione: { "_a": { "BD␁Rileggi: …": 50 } }. */
  const CONC_SEP = "\u0001";
  function concLog(corso, ms, cosa) {
    const min = Math.round(ms / MIN);
    if (min < 1) return;
    const log = lsGet(CONC_LOG, {}) || {},
      day = concDay(),
      k = corso || "altro";
    log[day] = log[day] || {};
    log[day][k] = (log[day][k] || 0) + min;
    const a = (log[day]._a = log[day]._a || {}),
      ka = k + CONC_SEP + (cosa || "");
    a[ka] = (a[ka] || 0) + min;
    const old = concDay(new Date(Date.now() - 60 * 864e5));
    Object.keys(log).forEach(d => {
      if (d < old) delete log[d];
    });
    lsSet(CONC_LOG, log);
    concPaintOggi();
  }
  const concFmt = m => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`);
  /* "Oggi hai studiato …" negli elementi [data-conc-oggi]: in Home per corso; nella Sessione
     (data-conc-oggi="argomenti") anche il riepilogo per argomento, cioè cosa hai studiato e per quanto. */
  function concPaintOggi(box) {
    const day = (lsGet(CONC_LOG, {}) || {})[concDay()] || {},
      corsi = Object.entries(day).filter(([k]) => k !== "_a"),
      tot = corsi.reduce((a, [, m]) => a + m, 0);
    const boxes = box ? [box] : document.querySelectorAll("[data-conc-oggi]");
    boxes.forEach(b => {
      b.hidden = !tot;
      if (!tot) return (b.innerHTML = "");
      const chips = corsi
        .sort((a, c) => c[1] - a[1])
        .map(
          ([k, m]) =>
            `<span class="ua-conc-chip" style="--c:${concColor(k)}"><i></i>${esc(k === "altro" ? "Altro" : k)} ${concFmt(m)}</span>`
        )
        .join("");
      let rows = "";
      if (b.dataset.concOggi === "argomenti") {
        /* i minuti di un corso che non hanno un argomento (salvati prima del riepilogo per argomento, il 14 dicembre
           2026) vanno nella riga del corso senza argomento: così la somma delle righe è uguale al totale */
        const perArg = { ...(day._a || {}) };
        corsi.forEach(([k, m]) => {
          const conArg = Object.entries(perArg)
            .filter(([ka]) => ka.split(CONC_SEP)[0] === k)
            .reduce((s, [, x]) => s + x, 0);
          if (m > conArg) perArg[k + CONC_SEP] = (perArg[k + CONC_SEP] || 0) + m - conArg;
        });
        const arg = Object.entries(perArg).sort((a, c) => c[1] - a[1]);
        rows = arg.length
          ? `<ul class="ua-conc-arg">${arg
              .map(([k, m]) => {
                const [c, cosa] = k.split(CONC_SEP),
                  co = concCourse(c);
                return `<li style="--c:${concColor(c)}"><em>${esc(c === "altro" ? "Altro" : c)}</em><span>${esc(cosa || (co ? co.name : "Studio libero"))}</span><b>${concFmt(m)}</b></li>`;
              })
              .join("")}</ul>`
          : "";
      }
      b.innerHTML = `<div class="ua-conc-oggi"><span class="ua-conc-oggi-ic">${ICON.timer}</span><div><span class="ua-conc-oggi-k">Concentrazione · oggi</span><p>Hai studiato <b>${concFmt(tot)}</b></p>${rows ? rows : `<div class="ua-conc-chips">${chips}</div>`}</div></div>`;
    });
  }

  /* ---------------- il timer ----------------
     Stato: { corso, cosa, link, fase: studio|pausa|lunga, dur (ms), stato: via|ferma|finita,
              fine (ms, se via), resto (ms, se ferma), finitaAlle (ms, se finita), n (blocchi di studio fatti) } */
  function concDur(fase) {
    return concImp()[fase] * MIN;
  }
  function concStart(fase, base) {
    const dur = concDur(fase);
    concPut(Object.assign({}, base, { fase, dur, stato: "via", fine: Date.now() + dur }));
    concSchedule();
  }
  /* Il link si salva intero (https://…): la barra lo mostra in tutte le pagine, e un indirizzo relativo
     (es. "Ingenieria%20del%20Software/Quaderno….html" preso nella Sessione) da una pagina in una cartella puntava
     al file sbagliato (404, corretto il 16 dicembre 2026). I link relativi già salvati partono tutti dalla radice
     del sito (ROOT + percorso): tolti i "../" e "./" iniziali, si risolvono rispetto alla radice. */
  function concAbs(link) {
    if (!link) return "";
    if (/^[a-z]+:/i.test(link)) return link;
    try {
      return new URL(link.replace(/^(\.\.?\/)+/, ""), new URL(ROOT, location.href)).href;
    } catch (e) {
      return link;
    }
  }
  // true se il timer è partito (o aggiornato); false se serve l'accesso o la conferma è stata annullata
  function avvia(o) {
    o = Object.assign({}, o, { link: concAbs(o.link) });
    if (!concLogged()) {
      concGate();
      return false;
    }
    const s = concGet();
    if (s && s.stato !== "finita" && s.corso === o.corso) {
      // stesso corso: aggiorno solo cosa stai studiando
      concPut(Object.assign(s, { cosa: o.cosa || s.cosa, link: o.link || s.link }));
      concFlash();
      return true;
    }
    if (s && s.stato !== "finita") {
      const c = concCourse(s.corso);
      if (!confirm(`Stai già studiando ${c ? c.name : s.cosa}. Vuoi passare a ${o.cosa || o.corso}?`)) return false;
      concStop();
    }
    concStart("studio", { corso: o.corso || "", cosa: o.cosa || "", link: o.link || "", n: 0 });
    return true;
  }
  // tempo di studio fatto nel blocco in corso (per fermarlo a metà)
  function concDone(s) {
    if (!s || s.fase !== "studio") return 0;
    if (s.stato === "via") return s.dur - Math.max(0, s.fine - Date.now());
    if (s.stato === "ferma") return s.dur - s.resto;
    return 0;
  }
  function concStop() {
    const s = concGet();
    if (s) concLog(s.corso, concDone(s), s.cosa);
    concPut(null);
  }
  function concPause() {
    const s = concGet();
    if (!s || s.stato !== "via") return;
    concPut(Object.assign(s, { stato: "ferma", resto: Math.max(0, s.fine - Date.now()) }));
  }
  function concResume() {
    const s = concGet();
    if (!s || s.stato !== "ferma") return;
    concPut(Object.assign(s, { stato: "via", fine: Date.now() + s.resto }));
    concSchedule();
  }
  // dopo un blocco finito: la fase che viene dopo
  function concNext(s) {
    if (s.fase !== "studio") return "studio";
    return s.n % CONC_OGNI === 0 ? "lunga" : "pausa";
  }
  function concGoNext() {
    const s = concGet();
    if (!s || s.stato !== "finita") return;
    concStart(concNext(s), { corso: s.corso, cosa: s.cosa, link: s.link, n: s.n });
  }
  // il blocco è finito: lo segno (una volta sola, anche con più schede aperte) e avviso
  function concCheck() {
    const s = concGet();
    if (!s || s.stato !== "via" || Date.now() < s.fine) return;
    const studio = s.fase === "studio";
    if (studio) concLog(s.corso, s.dur, s.cosa);
    concPut(Object.assign(s, { stato: "finita", finitaAlle: s.fine, n: s.n + (studio ? 1 : 0) }));
    concAlert(s, studio);
  }
  function concAlert(s, studio) {
    // vibrazione: solo con la pagina davanti (Android; iPhone non la permette ai siti)
    if (!document.hidden && navigator.vibrate)
      try {
        navigator.vibrate([200, 100, 200]);
      } catch (e) {}
    const p = getNotifPref();
    if (!notifSupported() || Notification.permission !== "granted" || !lsGet(NEWS_ON, false) || p.conc === false) return;
    const nx = concNext(Object.assign({}, s, { n: s.n + (studio ? 1 : 0) })),
      c = concCourse(s.corso);
    const title = studio ? "Blocco di studio finito" : "Pausa finita";
    const body = studio
      ? `${c ? c.code + " · " : ""}Ora ${nx === "lunga" ? "una pausa lunga" : "una pausa"} di ${concImp()[nx]} minuti.`
      : `Si riprende: ${s.cosa || (c ? c.name : "studio")}.`;
    navigator.serviceWorker.ready
      .then(reg =>
        reg.showNotification(title, {
          body,
          tag: "ua-conc",
          renotify: true,
          icon: ROOT + "icon-192.png",
          badge: ROOT + "icon-192.png",
          data: { url: location.href }
        })
      )
      .catch(() => {});
  }
  // un controllo alla fine del blocco (le schede in secondo piano possono ritardare fino a circa un minuto)
  let concTo = null;
  function concSchedule() {
    clearTimeout(concTo);
    const s = concGet();
    if (s && s.stato === "via") concTo = setTimeout(concCheck, Math.max(0, s.fine - Date.now()) + 50);
  }
  // ogni secondo, solo quando la barra c'è
  let concIv = null;
  function concTimer() {
    const s = concGet();
    const need = s && s.stato === "via";
    if (need && !concIv) concIv = setInterval(concTick, 1000);
    if (!need && concIv) {
      clearInterval(concIv);
      concIv = null;
    }
  }
  function concTick() {
    concCheck();
    const s = concGet();
    if (!s || s.stato !== "via") return concPaint();
    const b = document.querySelector(".ua-conc");
    if (!b) return concPaint();
    const left = Math.max(0, s.fine - Date.now());
    b.querySelector(".ua-conc-time").textContent = concClock(left);
    b.style.setProperty("--p", String(1 - left / s.dur));
  }
  const concClock = ms => {
    const t = Math.ceil(ms / 1000);
    return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
  };
  const concAgo = ms => {
    const m = Math.floor(ms / MIN);
    return m < 1 ? "adesso" : `da ${concFmt(m)}`;
  };

  /* ---------------- la barra in alto ---------------- */
  let concBar = null,
    concSentinel = null;
  function concPaint() {
    concTimer();
    concButtons();
    const s = concGet();
    if (!s) {
      if (concBar) concBar.hidden = true;
      document.documentElement.classList.remove("ua-conc-on");
      return;
    }
    if (!concBar) {
      concSentinel = el("div", { class: "ua-conc-sent", "aria-hidden": "true" });
      concBar = el("div", { class: "ua-conc", role: "region", "aria-label": "Modalità concentrazione" });
      const top = document.getElementById("ua-bar");
      if (top) top.after(concSentinel, concBar);
      else document.body.prepend(concSentinel, concBar);
      // larga quanto la barra del sito (in alcune pagine esce dai margini del corpo della pagina)
      const fit = () => {
        if (!top) return;
        const cs = getComputedStyle(top);
        for (const k of ["marginLeft", "marginRight", "width"]) concBar.style[k] = cs[k];
      };
      fit();
      window.addEventListener("resize", fit);
      // in cima allo schermo la barra lascia lo spazio della tacca dell'iPhone (app installata)
      if ("IntersectionObserver" in window)
        new IntersectionObserver(([e]) => concBar.classList.toggle("stuck", !e.isIntersecting)).observe(
          concSentinel
        );
      concBar.addEventListener("click", e => {
        const b = e.target.closest("[data-conc]");
        if (!b) return;
        const a = b.dataset.conc;
        if (a === "pausa") concPause();
        else if (a === "riprendi") concResume();
        else if (a === "stop") concStop();
        else if (a === "via") concGoNext();
      });
    }
    concBar.hidden = false;
    document.documentElement.classList.add("ua-conc-on");
    const c = concCourse(s.corso),
      fase = CONC_FASI[s.fase],
      pausa = s.fase !== "studio";
    concBar.classList.toggle("relax", pausa);
    concBar.style.setProperty("--c", pausa ? "var(--ua-conc-relax)" : concColor(s.corso));
    const what = `${c ? `<em>${esc(c.code)}</em>` : ""}${esc(s.cosa || (c ? c.name : ""))}`;
    const label = s.link
      ? `<a class="ua-conc-t" href="${esc(concAbs(s.link))}">`
      : `<span class="ua-conc-t">`;
    const labelEnd = s.link ? "</a>" : "</span>";
    const btn = (a, ic, t, cls = "") =>
      `<button type="button" class="ua-conc-b${cls}" data-conc="${a}" aria-label="${t}" title="${t}">${ic}</button>`;
    let left, right;
    if (s.stato === "finita") {
      const nx = concNext(s),
        ago = concAgo(Date.now() - s.finitaAlle);
      concBar.style.setProperty("--p", "1");
      left = `${label}<b>${s.fase === "studio" ? "Studio finito" : `${fase} finita`} · ${ago}</b><span>${what}</span>${labelEnd}`;
      right = `<button type="button" class="ua-conc-next" data-conc="via">${nx === "studio" ? "Riprendi lo studio" : `${CONC_FASI[nx]} ${concImp()[nx]} min`}</button>${btn("stop", ICON.stop, "Ferma la concentrazione")}`;
    } else {
      const ms = s.stato === "via" ? Math.max(0, s.fine - Date.now()) : s.resto;
      concBar.style.setProperty("--p", String(1 - ms / s.dur));
      left = `${label}<b>${fase}${s.stato === "ferma" ? " · in pausa" : ""}</b><span>${what}</span>${labelEnd}`;
      right = `<span class="ua-conc-time">${concClock(ms)}</span>${
        s.stato === "via"
          ? btn("pausa", ICON.pause, "Metti in pausa il timer")
          : btn("riprendi", ICON.play, "Riprendi il timer", " on")
      }${btn("stop", ICON.stop, "Ferma la concentrazione")}`;
    }
    concBar.innerHTML = `<div class="ua-conc-in${s.stato === "finita" ? " done" : ""}">
        <span class="ua-conc-ring" aria-hidden="true">${pausa ? ICON.coffee : ICON.timer}</span>
        ${left}
        <div class="ua-conc-r">${right}</div>
      </div>`;
  }
  function concFlash() {
    if (!concBar) return;
    concBar.classList.remove("flash");
    void concBar.offsetWidth;
    concBar.classList.add("flash");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------------- accesso con un account ---------------- */
  const concLogged = () => rawGet(CLOUD_ON) === "1";
  // senza accesso: finestrella "Accedi per usare la modalità concentrazione", che apre il Profilo
  let concGateBox = null,
    concGateFocus = null;
  function concGate() {
    concGateFocus = document.activeElement;
    if (!concGateBox) {
      concGateBox = el("div", {
        class: "ua-pal ua-conc-gate",
        role: "dialog",
        "aria-modal": "true",
        "aria-labelledby": "ua-conc-gate-t"
      });
      concGateBox.innerHTML = `<div class="ua-veil"></div>
        <div class="ua-panel">
          <span class="ua-conc-gate-ic" aria-hidden="true">${ICON.timer}</span>
          <h2 id="ua-conc-gate-t">Accedi per usare la modalità concentrazione</h2>
          <p>Il tempo di studio si salva nel tuo account: lo ritrovi uguale su telefono e computer, in Home e nella Sessione. Accedi dal Profilo e scegli con quale account.</p>
          <div class="ua-conc-gate-b">
            <button type="button" class="ua-btn ua-btn-solid" data-go>Accedi dal Profilo</button>
            <button type="button" class="ua-btn" data-no>Non ora</button>
          </div>
        </div>`;
      concGateBox.querySelector(".ua-veil").addEventListener("click", concGateClose);
      concGateBox.querySelector("[data-no]").addEventListener("click", concGateClose);
      concGateBox.querySelector("[data-go]").addEventListener("click", () => {
        concGateClose(true);
        if (window.uaApriProfilo) window.uaApriProfilo("accedi");
      });
      concGateBox.addEventListener("keydown", e => {
        if (e.key === "Escape") {
          e.preventDefault();
          concGateClose();
        }
      });
      document.body.append(concGateBox);
    }
    concGateBox.hidden = false;
    concGateBox.querySelector("[data-go]").focus();
  }
  function concGateClose(noFocus) {
    if (!concGateBox || concGateBox.hidden) return;
    concGateBox.hidden = true;
    if (noFocus !== true && concGateFocus && concGateFocus.focus) concGateFocus.focus();
  }
  // uscita dall'account: il blocco in corso si ferma (il tempo fatto va nelle statistiche)
  function concSignOut() {
    if (!concGet()) return;
    concStop();
    concSchedule();
    concButtons();
  }

  /* ---------------- pulsante "Concentrati" in quaderni e quiz ---------------- */
  function concButtons() {
    document.querySelectorAll(".ua-conc-go").forEach(b => {
      const s = concGet(),
        on = s && s.corso === b.dataset.corso;
      b.classList.toggle("on", !!on);
      b.querySelector("span").textContent = on ? "Concentrazione in corso" : "Concentrati";
    });
  }
  function concButton() {
    if (!here || !(IS_QUADERNO || IS_QUIZ || here.d.kind === "Formulario")) return;
    const h = document.querySelector("main h1") || document.querySelector("h1");
    if (!h) return;
    const b = el(
      "button",
      { type: "button", class: "ua-conc-go", "data-corso": here.c.code, style: `--c:var(--ua-c-${here.c.color})` },
      `${ICON.timer}<span>Concentrati</span>`
    );
    b.addEventListener("click", () =>
      avvia({ corso: here.c.code, cosa: here.d.name, link: url(PAGE) })
    );
    h.after(b);
  }

  function concBoot() {
    concButton();
    concCheck();
    concPaint();
    concSchedule();
    concPaintOggi();
    // al ritorno sulla pagina (iPhone: timer fermi in secondo piano) e da altre schede
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) return;
      concCheck();
      concPaint();
      concSchedule();
    });
    window.addEventListener("storage", e => {
      if (e.key === CONC_KEY) {
        concPaint();
        concSchedule();
      }
      if (e.key === CONC_LOG) concPaintOggi();
    });
    window.addEventListener("ua-cloud-changed", () => concPaintOggi());
    // accesso fatto: si chiude la finestrella; uscita (anche da un'altra scheda): si ferma il blocco
    document.addEventListener("ua-account", () => {
      if (concLogged()) concGateClose(true);
      else concSignOut();
    });
    // nella barra "finita da …" si aggiorna ogni minuto
    setInterval(() => {
      const s = concGet();
      if (s && s.stato === "finita") concPaint();
    }, 30000);
    window.UaConc = { avvia, oggi: box => concPaintOggi(box) };
  }
