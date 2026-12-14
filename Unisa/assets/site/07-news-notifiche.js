  /* site.js · parte 07: news e notifiche: pallino, tendina e pagina News, notifiche push e scelte del Profilo. */
  /* ---------------- news e notifiche ----------------
     Le notizie stanno in news.json (nella cartella Unisa). Per pubblicarne una basta aggiungerla in cima alla lista.
     - la scheda Bacheca della barra in basso porta alla pagina news.html (elenco completo e interruttore delle
       notifiche); il pallino rosso sulla scheda segnala le notizie non ancora lette
     - con le notifiche attive, ogni notizia nuova arriva come notifica del sistema quando apri il sito
       (e, se il sito è installato come app su Android/PC, anche controllando in sottofondo) */
  const NEWS_SEEN = "news-lette",
    NEWS_ON = "news-notifiche";
  const NEWS_STATE = "ua-news-stato",
    NEWS_STATE_URL = ROOT + "__news-notificate";
  const NEWS_PAGE = ROOT + "news.html";
  const IS_NEWS_PAGE = PAGE === "news.html";
  let news = [],
    newsLoaded = false,
    newsFresh = new Set();
  const lsGet = (k, d) => {
    try {
      const v = localStorage.getItem(k);
      return v === null ? d : JSON.parse(v);
    } catch (e) {
      return d;
    }
  };
  const lsSet = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch (e) {}
  };
  const notifSupported = () => "Notification" in window && "serviceWorker" in navigator;
  const isIOS =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const phone = () => matchMedia("(max-width: 640px)").matches;
  const fmtDay = d => {
    try {
      return new Date(d + "T12:00:00").toLocaleDateString("it-IT", {
        day: "numeric",
        month: "short",
        year: "numeric"
      });
    } catch (e) {
      return d;
    }
  };
  const newsImg = n => (n.immagine ? (/^https:/.test(n.immagine) ? n.immagine : ROOT + enc(n.immagine)) : "");
  const newsHref = n =>
    n.link
      ? /^https?:/.test(n.link)
        ? n.link
        : ROOT + enc(n.link)
      : NEWS_PAGE + "#" + encodeURIComponent(n.id);

  // quali notizie sono già state notificate: in una cache, così lo vedono sia la pagina sia il service worker
  async function notifiedGet() {
    try {
      const r = await (await caches.open(NEWS_STATE)).match(NEWS_STATE_URL);
      return r ? await r.json() : null;
    } catch (e) {
      return null;
    }
  }
  async function notifiedSet(ids) {
    try {
      await (
        await caches.open(NEWS_STATE)
      ).put(
        NEWS_STATE_URL,
        new Response(JSON.stringify(ids), { headers: { "Content-Type": "application/json" } })
      );
    } catch (e) {}
  }

  async function loadNews() {
    try {
      const r = await fetch(ROOT + "news.json", { cache: "no-cache" });
      const d = await r.json();
      news = (Array.isArray(d.news) ? d.news : []).filter(n => n && n.id && n.titolo);
    } catch (e) {
      news = [];
    }
    newsLoaded = true;
    paintNewsDot();
    renderNewsPage();
    notifyNew();
  }
  function unread() {
    const seen = new Set(lsGet(NEWS_SEEN, []));
    return news.filter(n => !seen.has(n.id));
  }
  function paintNewsDot() {
    const k = unread().length;
    document.querySelectorAll(".ua-dock-news").forEach(b => {
      // scheda della barra in basso con News e Segnalazioni (in quelle due pagine al posto del pallino c'è il segno)
      const dot = b.querySelector(".ua-news-dot");
      if (dot) dot.hidden = !k;
      const l = k
        ? `${BOARD_TAB.label}, ${k} ${k === 1 ? "notizia" : "notizie"} da leggere`
        : BOARD_TAB.label;
      b.setAttribute("aria-label", l);
      b.title = l;
    });
  }
  function markRead() {
    lsSet(
      NEWS_SEEN,
      news.map(n => n.id)
    );
    paintNewsDot();
  }

  async function notifyNew() {
    if (
      !notifSupported() ||
      Notification.permission !== "granted" ||
      !lsGet(NEWS_ON, false) ||
      !getNotifPref().news ||
      !news.length
    )
      return;
    const done = await notifiedGet();
    if (done === null) {
      await notifiedSet(news.map(n => n.id));
      return;
    } // prima volta: niente raffica di notizie vecchie
    const fresh = news.filter(n => !done.includes(n.id) && !lsGet(NEWS_SEEN, []).includes(n.id));
    if (!fresh.length) return;
    await notifiedSet(done.concat(fresh.map(n => n.id)));
    const reg = await navigator.serviceWorker.getRegistration(ROOT).catch(() => null);
    for (const n of fresh.slice(0, 3)) {
      const opt = {
        body: n.testo || "",
        tag: "news-" + n.id,
        icon: ROOT + "icon-192.png",
        badge: ROOT + "favicon-32.png",
        data: { url: NEWS_PAGE + "#" + encodeURIComponent(n.id) }
      };
      try {
        if (reg) await reg.showNotification(n.titolo, opt);
        else new Notification(n.titolo, opt);
      } catch (e) {}
    }
  }

  async function enableNotifications() {
    let p = Notification.permission;
    if (p === "default") {
      try {
        p = await Notification.requestPermission();
      } catch (e) {}
    } // va chiesto subito dopo il tocco (Safari)
    if (p === "granted") {
      lsSet(NEWS_ON, true);
      await notifiedSet(news.map(n => n.id)); // da adesso in poi: le notizie già uscite non arrivano come notifica
      try {
        const reg = await navigator.serviceWorker.ready;
        if (reg.periodicSync && getNotifPref().news)
          await reg.periodicSync.register("news", { minInterval: 6 * 60 * 60 * 1000 });
      } catch (e) {}
      try {
        const reg = await navigator.serviceWorker.getRegistration(ROOT);
        if (reg)
          reg.showNotification("Notifiche attive", {
            body: "Riceverai gli avvisi che hai scelto nel Profilo, anche a sito chiuso.",
            tag: "news-on",
            icon: ROOT + "icon-192.png"
          });
      } catch (e) {}
      pushSubscribe().catch(() => {}); // notifiche istantanee (Firebase Cloud Messaging)
    }
    refreshNotifControls();
  }
  async function disableNotifications() {
    lsSet(NEWS_ON, false);
    try {
      const reg = await navigator.serviceWorker.ready;
      if (reg.periodicSync) await reg.periodicSync.unregister("news");
    } catch (e) {}
    refreshNotifControls();
    pushUnsubscribe();
  }

  /* notifiche istantanee: il dispositivo riceve un codice da Firebase Cloud Messaging e lo registra
     in Firestore (notifiche/<codice>). Quando esce una notizia, l'azione di GitHub la manda a tutti i codici. */
  const PUSH_TOKEN = "news-token",
    PUSH_AT = "news-token-at",
    WEEK = 7 * 24 * 3600 * 1000;
  const swReady = () =>
    Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, ko) => setTimeout(() => ko(new Error("sw")), 15000))
    ]);
  async function pushSubscribe() {
    const c = await fbLoad();
    const m = await import(FB_URL("messaging"));
    if (!(await m.isSupported())) return false;
    const reg = await swReady();
    const token = await m.getToken(m.getMessaging(c.app), {
      vapidKey: FB_VAPID,
      serviceWorkerRegistration: reg
    });
    if (!token) return false;
    const old = lsGet(PUSH_TOKEN, null);
    await c.fs.setDoc(c.fs.doc(c.db, "notifiche", token), {
      token,
      news: getNotifPref().news,
      aggiornato: c.fs.serverTimestamp()
    });
    if (old && old !== token) c.fs.deleteDoc(c.fs.doc(c.db, "notifiche", old)).catch(() => {});
    lsSet(PUSH_TOKEN, token);
    lsSet(PUSH_AT, Date.now());
    if (old && old !== token) pushUnlinkUser(old).catch(() => {});
    pushLinkUser().catch(() => {});
    return true;
  }

  /* notifiche personali (segnalazioni): con l'accesso fatto, il codice del dispositivo si salva anche nel
     documento dell'account (utenti/<id>, campo "dispositivi"). Così l'azione di GitHub che controlla le
     segnalazioni sa a quali dispositivi mandare "stato aggiornato" o, all'amministratore, "nuova segnalazione". */
  const PUSH_LINK = "news-token-account";
  async function pushLinkUser() {
    const token = lsGet(PUSH_TOKEN, null),
      u = cloudUser;
    if (!token || !u || !lsGet(NEWS_ON, false)) return;
    const mark = u.uid + "|" + token;
    if (lsGet(PUSH_LINK, "") === mark) return; // già collegato: niente scritture a ogni pagina
    const c = await fbLoad();
    await c.fs.setDoc(
      c.fs.doc(c.db, "utenti", u.uid),
      { dispositivi: { [token]: c.fs.serverTimestamp() } },
      { merge: true }
    );
    lsSet(PUSH_LINK, mark);
  }
  async function pushUnlinkUser(token) {
    const u = cloudUser;
    try {
      localStorage.removeItem(PUSH_LINK);
    } catch (e) {}
    if (!token || !u) return;
    const c = await fbLoad();
    await c.fs.setDoc(
      c.fs.doc(c.db, "utenti", u.uid),
      { dispositivi: { [token]: c.fs.deleteField() } },
      { merge: true }
    );
  }
  async function pushUnsubscribe() {
    const old = lsGet(PUSH_TOKEN, null);
    try {
      localStorage.removeItem(PUSH_TOKEN);
      localStorage.removeItem(PUSH_AT);
    } catch (e) {}
    if (!old) return;
    await pushUnlinkUser(old).catch(() => {});
    try {
      const c = await fbLoad();
      const m = await import(FB_URL("messaging"));
      await c.fs.deleteDoc(c.fs.doc(c.db, "notifiche", old));
      if (await m.isSupported()) await m.deleteToken(m.getMessaging(c.app));
    } catch (e) {}
  }
  // il codice può cambiare o scadere: lo rinnovo una volta a settimana (o se manca)
  function pushRefresh() {
    if (!notifSupported() || Notification.permission !== "granted" || !lsGet(NEWS_ON, false)) return;
    if (lsGet(PUSH_TOKEN, null) && Date.now() - lsGet(PUSH_AT, 0) < WEEK) return;
    setTimeout(() => pushSubscribe().catch(() => {}), 3000);
  }

  /* scelte delle notifiche (tendina Profilo → Notifiche)
     - l'interruttore principale accende le notifiche su questo dispositivo (permesso del browser + codice di Firebase)
     - sotto, ognuno sceglie cosa ricevere: news, le proprie segnalazioni, (solo admin) le segnalazioni nuove,
       i promemoria della Sessione. Le scelte stanno in "ua-notifiche" e, con l'accesso, si sincronizzano:
       gli script di GitHub le leggono da utenti/<id>.progressi (segnalazioni) e da notifiche/<codice>.news (news).
     - i promemoria della Sessione sono cfg.notify dentro "ua-sessione" (gli orari restano nella pagina Sessione)
     Nelle pagine (News, Segnalazioni, Sessione) resta solo un collegamento a questa sezione. */
  const NOTIF_DEF = { news: true, segn: true, admin: true, conc: true };
  function getNotifPref() {
    const p = lsGet(NOTIF_PREF, null);
    return Object.assign({}, NOTIF_DEF, p && typeof p === "object" ? p : {});
  }
  function setNotifPref(change) {
    lsSet(NOTIF_PREF, Object.assign(getNotifPref(), change));
    notifPrefChanged();
  }
  // le scelte sono cambiate (qui o su un altro dispositivo): aggiorno il codice del dispositivo e i riquadri
  function notifPrefChanged() {
    const on = notifSupported() && Notification.permission === "granted" && lsGet(NEWS_ON, false);
    if (on) {
      pushSavePref().catch(() => {});
      navigator.serviceWorker.ready
        .then(reg => {
          if (!reg.periodicSync) return;
          return getNotifPref().news
            ? reg.periodicSync.register("news", { minInterval: 6 * 60 * 60 * 1000 })
            : reg.periodicSync.unregister("news");
        })
        .catch(() => {});
    }
    refreshNotifControls();
  }
  // "news": false nel documento del dispositivo = l'azione di GitHub non gli manda le notizie
  async function pushSavePref() {
    const token = lsGet(PUSH_TOKEN, null);
    if (!token) return;
    const c = await fbLoad();
    await c.fs.setDoc(c.fs.doc(c.db, "notifiche", token), {
      token,
      news: getNotifPref().news,
      aggiornato: c.fs.serverTimestamp()
    });
  }
  // promemoria della Sessione: cfg.notify dentro "ua-sessione"
  function sessState() {
    try {
      const st = JSON.parse(localStorage.getItem(SESS_KEY));
      return st && st.cfg ? st : null;
    } catch (e) {
      return null;
    }
  }
  function setSessNotify(on) {
    const st = sessState();
    if (!st) return;
    st.cfg.notify = on;
    try {
      localStorage.setItem(SESS_KEY, JSON.stringify(st));
    } catch (e) {}
    document.dispatchEvent(new Event("ua-sessione-notify")); // la pagina Sessione si ridisegna
    refreshNotifControls();
  }

  // interruttore principale, o una spiegazione se su questo dispositivo non si può
  function notifControl() {
    const head = `<span class="ua-nt-ic ua-nt-bell">${ICON.bell}</span>`;
    if (!notifSupported()) {
      const why =
        isIOS && !standalone()
          ? `Su iPhone e iPad: tocca <b>Condividi</b> → <b>Aggiungi alla schermata Home</b>, apri il sito dall'icona e attivale da qui.`
          : `Questo browser non supporta le notifiche. Prova con Chrome, Edge, Safari o Firefox aggiornati.`;
      return `<div class="ua-nt">${head}<div class="ua-nt-txt"><b>Notifiche</b><span>${why}</span></div></div>`;
    }
    if (Notification.permission === "denied") {
      return `<div class="ua-nt">${head}<div class="ua-nt-txt"><b>Notifiche bloccate</b><span>Le hai bloccate per questo sito: riattivale dalle impostazioni del browser, poi torna qui.</span></div></div>`;
    }
    const on = Notification.permission === "granted" && lsGet(NEWS_ON, false);
    return `<div class="ua-nt">${head}<div class="ua-nt-txt"><b>Su questo dispositivo</b><span>${on ? "Attive: scegli qui sotto cosa ricevere." : "Spente: accendile per ricevere gli avvisi, anche a sito chiuso."}</span></div>
      <button type="button" class="ua-switch" role="switch" aria-checked="${on}" aria-label="Notifiche su questo dispositivo" data-news-switch><i></i></button></div>`;
  }
  // le singole scelte, sotto l'interruttore principale (solo con le notifiche accese)
  function notifChoices() {
    if (!notifSupported() || Notification.permission !== "granted" || !lsGet(NEWS_ON, false)) return "";
    const p = getNotifPref(),
      u = cloudUser;
    const row = (k, t, x, on, off) =>
      `<li class="ua-nc"><span class="ua-nt-txt"><b>${t}</b><span>${x}</span></span>${
        off
          ? ""
          : `<button type="button" class="ua-switch ua-switch-s" role="switch" aria-checked="${on}" aria-label="${t}" data-np="${k}"><i></i></button>`
      }</li>`;
    const login = "Serve l'accesso (qui sopra).";
    const st = sessState();
    const ore = st && (st.cfg.ore || []).length ? st.cfg.ore.map(h => h + ":00").join(", ") : "";
    const sess = !u
      ? row("sess", "Promemoria della Sessione", login, false, true)
      : st
        ? row(
            "sess",
            "Promemoria della Sessione",
            `${ore ? `Alle ${ore}. ` : ""}<a href="${ROOT}sessione.html#ss-promemoria">Cambia gli orari</a>`,
            !!st.cfg.notify
          )
        : row(
            "sess",
            "Promemoria della Sessione",
            `Prima <a href="${ROOT}sessione.html">crea la tua Sessione</a>.`,
            false,
            true
          );
    return `<ul class="ua-ncs">
      ${row("news", "News", "Notizie nuove su appunti, quiz e corsi.", p.news)}
      ${row("segn", "Le mie segnalazioni", u ? "Cambi di stato e risposte alle segnalazioni che hai inviato." : login, p.segn, !u)}
      ${isNewsAdmin(u) ? row("admin", "Segnalazioni nuove", "Solo admin: segnalazioni nuove e risposte degli utenti.", p.admin) : ""}
      ${sess}
      ${row("conc", "Fine dei blocchi di concentrazione", "Quando finisce un blocco di studio o una pausa. Su iPhone arriva solo con il sito aperto.", p.conc)}
    </ul>`;
  }
  // sezione completa della tendina Profilo
  function notifSection() {
    return notifControl() + notifChoices();
  }
  // nelle pagine (News, Segnalazioni, Sessione): solo un collegamento alla sezione del Profilo
  function notifLink() {
    const on = notifSupported() && Notification.permission === "granted" && lsGet(NEWS_ON, false);
    return `<button type="button" class="ua-nt ua-nt-link" data-open-notif><span class="ua-nt-ic ua-nt-bell">${ICON.bell}</span><span class="ua-nt-txt"><b>Notifiche ${on ? "attive" : "spente"}</b><span>Scegli cosa ricevere dal Profilo.</span></span><span class="ua-nt-go" aria-hidden="true">›</span></button>`;
  }
  function refreshNotifControls() {
    document.querySelectorAll("[data-ua-nt]").forEach(box => {
      box.innerHTML = notifLink();
    });
    document.querySelectorAll("[data-ua-nt-full]").forEach(box => {
      box.innerHTML = notifSection();
    });
    paintSummaries();
  }
  // le pagine che disegnano un riquadro [data-ua-nt] dopo l'avvio (es. sessione.html) chiedono di riempirlo
  document.addEventListener("ua-nt-refresh", refreshNotifControls);
  document.addEventListener("click", e => {
    if (!e.target.closest) return;
    const s = e.target.closest("[data-news-switch]");
    if (s) {
      s.getAttribute("aria-checked") === "true" ? disableNotifications() : enableNotifications();
      return;
    }
    const c = e.target.closest("[data-np]");
    if (c) {
      const on = c.getAttribute("aria-checked") !== "true";
      c.setAttribute("aria-checked", String(on));
      if (c.dataset.np === "sess") setSessNotify(on);
      else setNotifPref({ [c.dataset.np]: on });
      return;
    }
    if (e.target.closest("[data-open-notif]")) {
      e.preventDefault();
      window.uaApriProfilo("notifiche");
    }
  });

  function newsItem(n, full) {
    const c = NEWS_CORSI.find(x => x.code === n.corso);
    const tag = c
      ? `<span class="ua-ni-tag" style="--c:var(--ua-c-${esc(c.color)})">${esc(c.code)}</span>`
      : "";
    const fresh = newsFresh.has(n.id) ? `<span class="ua-ni-new">nuova</span>` : "";
    const avv = n.tipo === "avviso" ? `<span class="ua-ni-avv">Avviso</span>` : "";
    const meta = `<span class="ua-ni-meta">${avv}${tag}<time datetime="${esc(n.data || "")}">${esc(fmtDay(n.data || ""))}</time>${fresh}</span>`;
    if (full) {
      const link = n.link ? `<a class="ua-ni-link" href="${esc(newsHref(n))}">Apri →</a>` : "";
      const img = n.immagine
        ? `<img class="ua-ni-img" src="${esc(newsImg(n))}" alt="" loading="lazy" decoding="async">`
        : "";
      return `<li class="ua-ni${newsFresh.has(n.id) ? " is-new" : ""}${n.tipo === "avviso" ? " is-avv" : ""}" id="${esc(n.id || "")}" data-corso="${esc(n.corso || "")}">${meta}<p class="ua-ni-t">${esc(n.titolo)}</p>${n.testo ? `<p class="ua-ni-x">${esc(n.testo)}</p>` : ""}${img}${link}</li>`;
    }
    const thumb = n.immagine
      ? `<img class="ua-ni-thumb" src="${esc(newsImg(n))}" alt="" loading="lazy" decoding="async">`
      : "";
    return `<li><a class="ua-ni${newsFresh.has(n.id) ? " is-new" : ""}${thumb ? " has-thumb" : ""}${n.tipo === "avviso" ? " is-avv" : ""}" href="${esc(newsHref(n))}"><span class="ua-ni-main">${meta}<span class="ua-ni-t">${esc(n.titolo)}</span>${n.testo ? `<span class="ua-ni-x">${esc(n.testo)}</span>` : ""}</span>${thumb}</a></li>`;
  }
  const emptyNews = `<div class="ua-ni-empty">${ICON.bell}<p><b>Qui arriveranno le notizie.</b> Nuovi appunti, quiz, cambi di programma e avvisi sui corsi.</p></div>`;

  /* tendine (Profilo) */
  // su telefono: il pannello si chiude trascinandolo in giù da maniglia/intestazione, o da qualsiasi punto quando il contenuto è in cima
  // (se è scorso più in basso, il dito scorre il contenuto). touchmove non passivo: serve preventDefault, se no il browser prende il gesto.
  function sheetSwipe(box, close) {
    let y0 = null,
      t0 = 0,
      dy = 0,
      drag = false,
      top = false;
    const reset = () => {
      box.style.transition = "";
      box.style.transform = "";
    };
    box.addEventListener(
      "touchstart",
      e => {
        if (!phone() || e.touches.length !== 1 || e.target.closest(".ua-np-close")) {
          y0 = null;
          return;
        }
        y0 = e.touches[0].clientY;
        t0 = Date.now();
        dy = 0;
        drag = false;
        top = !!e.target.closest(".ua-np-grip,.ua-np-head") || box.scrollTop <= 0; // da qui si può trascinare il pannello
      },
      { passive: true }
    );
    box.addEventListener(
      "touchmove",
      e => {
        if (y0 === null) return;
        dy = e.touches[0].clientY - y0;
        if (!drag) {
          if (!(top && dy > 6 && box.scrollTop <= 0)) return; // verso l'alto o contenuto scorso: scorre il contenuto
          drag = true;
          box.style.transition = "none";
        }
        if (e.cancelable) e.preventDefault();
        box.style.transform = `translateY(${Math.max(0, dy)}px)`;
      },
      { passive: false }
    );
    const end = e => {
      if (y0 === null) return;
      const was = drag,
        d = Math.max(0, dy),
        fast = d / Math.max(1, Date.now() - t0) > 0.6; // trascinata veloce: chiude anche se breve
      y0 = null;
      drag = false;
      if (!was) return;
      if (e.type === "touchend" && (d > 90 || (fast && d > 30))) {
        box.style.transition = "transform .18s ease-out";
        box.style.transform = "translateY(100%)";
        setTimeout(() => {
          close();
          reset();
        }, 170);
      } else reset();
    };
    box.addEventListener("touchend", end);
    box.addEventListener("touchcancel", end);
  }
  // su PC: la tendina si apre sotto (o sopra) il pulsante che l'ha aperta
  function placeBox(box, trigger) {
    box.style.top = box.style.bottom = box.style.right = box.style.left = "";
    if (phone() || !trigger) return; // su telefono il CSS lo mette in basso, a tutta larghezza
    const r = trigger.getBoundingClientRect(),
      vw = document.documentElement.clientWidth,
      vh = innerHeight;
    box.style.right = Math.max(12, vw - r.right) + "px";
    if (r.top < vh / 2) box.style.top = r.bottom + 8 + "px";
    else box.style.bottom = vh - r.top + 8 + "px";
  }

  /* pagina news.html: filtro per corso (solo i corsi che hanno notizie; con un solo corso non serve) */
  function newsFilters() {
    const cnt = new Map();
    news.forEach(n => {
      if (n.corso) cnt.set(n.corso, (cnt.get(n.corso) || 0) + 1);
    });
    if (cnt.size < 2) return "";
    const chips = NEWS_CORSI.filter(c => cnt.has(c.code))
      .sort((a, b) => cnt.get(b.code) - cnt.get(a.code))
      .map(
        c =>
          `<button type="button" data-f="${esc(c.code)}" aria-pressed="false" style="--c:var(--ua-c-${esc(c.color)})">${esc(c.code)}<i>${cnt.get(c.code)}</i></button>`
      )
      .join("");
    return `<div class="ua-nf" role="group" aria-label="Filtra per corso"><button type="button" data-f="" aria-pressed="true">Tutte<i>${news.length}</i></button>${chips}</div>`;
  }
  function applyNewsFilter(box, f) {
    box
      .querySelectorAll(".ua-nf button")
      .forEach(b => b.setAttribute("aria-pressed", String(b.dataset.f === f)));
    box.querySelectorAll(".ua-ni-full > li").forEach(li => {
      li.hidden = !!f && li.dataset.corso !== f;
    });
  }

  /* pagina news.html: elenco completo */
  function renderNewsPage() {
    const box = document.getElementById("ua-news-page");
    if (!box) return;
    newsFresh = new Set(unread().map(n => n.id));
    box.innerHTML = `<div id="ua-news-admin"></div><div class="ua-np-nt ua-np-nt-card" data-ua-nt>${notifLink()}</div>
      ${newsFilters()}${news.length ? `<ul class="ua-ni-list ua-ni-full">${news.map(n => newsItem(n, true)).join("")}</ul>` : emptyNews}`;
    box
      .querySelectorAll(".ua-nf button")
      .forEach(b => b.addEventListener("click", () => applyNewsFilter(box, b.dataset.f)));
    if (location.hash) {
      const t0 = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (t0 && t0.dataset.corso) applyNewsFilter(box, "");
    } // un link a una notizia la mostra sempre
    if (location.hash) {
      const t = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (t) t.scrollIntoView({ block: "center" });
    }
    markRead();
    paintNewsAdmin();
  }

  /* pagina news.html, solo per l'amministratore: scrive una notizia o un avviso, che l'azione "News dal sito"
     aggiunge a news.json e pubblica, mandando la notifica a tutti. Le regole di Firestore (newsBozze) fanno
     scrivere solo l'account amministratore: questo riquadro è solo la comodità. */
  const PING_URL = "https://unisa-ping.gpeluso03.workers.dev"; // avvia subito l'azione su GitHub (vedi cloudflare/ping-worker.js)
  /* Amministratore = account con il ruolo "admin" (custom claim di Firebase, lo assegna l'azione "Pubblica le regole
     di Firestore" con .github/scripts/imposta_admin.mjs all'email del segreto ADMIN_EMAIL): l'email non è nel codice.
     Il ruolo si legge dal "biglietto" dell'accesso, rinnovato una volta a ogni caricamento (checkAdmin). */
  let adminUid = null;
  const isNewsAdmin = u =>
    !!u && u.uid === adminUid && u.emailVerified && (u.providerData || []).some(p => p.providerId === "google.com");
  async function checkAdmin(u) {
    let yes = false;
    if (u) {
      try {
        yes = (await u.getIdTokenResult(true)).claims.admin === true;
      } catch (e) {}
    }
    if (u !== cloudUser) return; // nel frattempo è cambiato account
    const was = adminUid;
    adminUid = yes ? u.uid : null;
    if (was !== adminUid) {
      paintNewsAdmin();
      refreshNotifControls();
    }
  }
  let naUnsub = null;
  function paintNewsAdmin() {
    const box = document.getElementById("ua-news-admin");
    if (!box) return;
    if (!isNewsAdmin(cloudUser)) {
      box.innerHTML = "";
      delete box.dataset.on;
      if (naUnsub) {
        naUnsub();
        naUnsub = null;
      }
      return;
    }
    if (box.dataset.on) return;
    box.dataset.on = "1";
    const docs = CORSI.flatMap(c => c.docs.map(d => d.path));
    box.innerHTML = `<form class="ua-na" novalidate>
      <div class="ua-na-head"><b>Scrivi una notizia</b><span>Lo vedi solo tu · arriva a tutti con la notifica</span></div>
      <div class="ua-na-seg" role="radiogroup" aria-label="Tipo">
        <button type="button" role="radio" aria-checked="true" data-tipo="news">News</button>
        <button type="button" role="radio" aria-checked="false" data-tipo="avviso">Avviso</button>
      </div>
      <label class="ua-na-f"><span>Titolo <small data-cnt="titolo">0/120</small></span><input name="titolo" maxlength="120" autocomplete="off" placeholder="Es. Quiz di PD online"></label>
      <label class="ua-na-f"><span>Testo <i>facoltativo</i> <small data-cnt="testo">0/600</small></span><textarea name="testo" maxlength="600" rows="3" placeholder="Cosa c'è di nuovo, in una o due frasi"></textarea></label>
      <div class="ua-na-row">
        <label class="ua-na-f"><span>Corso <i>facoltativo</i></span><select name="corso"><option value="">Nessuno</option>${NEWS_CORSI.map(c => `<option value="${esc(c.code)}">${esc(c.code)} · ${esc(c.name)}</option>`).join("")}</select></label>
        <label class="ua-na-f"><span>Link <i>facoltativo</i></span><input name="link" maxlength="300" list="ua-na-docs" autocomplete="off" placeholder="Pagina del sito o https://…"><datalist id="ua-na-docs">${docs.map(p => `<option value="${esc(p)}">`).join("")}</datalist></label>
      </div>
      <label class="ua-na-f"><span>Immagine <i>facoltativa</i></span><select name="img"><option value="">Nessuna</option><option value="__url">Indirizzo web…</option></select></label>
      <label class="ua-na-f" data-url hidden><span>Indirizzo dell'immagine</span><input name="imgurl" maxlength="300" placeholder="https://…" autocomplete="off"></label>
      <div class="ua-na-prev"><span class="ua-na-k">Anteprima</span><ul class="ua-ni-list ua-ni-full"></ul></div>
      <div class="ua-na-go"><button type="submit" class="ua-na-send" disabled>Pubblica e avvisa tutti</button><button type="button" class="ua-na-undo" hidden>Annulla</button></div>
      <p class="ua-na-msg" role="status"></p>
      <div class="ua-na-log" hidden><span class="ua-na-k">Ultime inviate dal sito</span><ul></ul></div>
    </form>`;
    const f = box.querySelector("form"),
      $ = s => f.querySelector(s);
    let tipo = "news",
      confirm = false;
    fetch(ROOT + "news/immagini.json")
      .then(r => (r.ok ? r.json() : []))
      .then(list => {
        $('[name="img"]').insertAdjacentHTML(
          "beforeend",
          list.map(n => `<option value="news/img/${esc(n)}">${esc(n)}</option>`).join("")
        );
      })
      .catch(() => {});
    const val = () => {
      const g = n => (f.elements[n].value || "").trim();
      const img = g("img") === "__url" ? g("imgurl") : g("img");
      return {
        tipo,
        titolo: g("titolo"),
        testo: g("testo"),
        corso: g("corso"),
        link: g("link"),
        immagine: img
      };
    };
    const problem = v =>
      !v.titolo
        ? "Scrivi il titolo."
        : v.immagine && !/^https:\/\//.test(v.immagine) && !v.immagine.startsWith("news/img/")
          ? "L'indirizzo dell'immagine deve iniziare con https://"
          : v.link && /^http:\/\//.test(v.link)
            ? "Il link deve iniziare con https://"
            : "";
    const setConfirm = on => {
      confirm = on;
      $(".ua-na-send").textContent = on
        ? "Confermi? Pubblica e manda la notifica"
        : "Pubblica e avvisa tutti";
      $(".ua-na-send").classList.toggle("is-confirm", on);
      $(".ua-na-undo").hidden = !on;
    };
    const paint = () => {
      const v = val();
      f.querySelectorAll("[data-cnt]").forEach(s => {
        s.textContent = `${f.elements[s.dataset.cnt].value.length}/${f.elements[s.dataset.cnt].maxLength}`;
      });
      $("[data-url]").hidden = f.elements.img.value !== "__url";
      $(".ua-na-prev ul").innerHTML = newsItem(
        {
          ...v,
          id: "",
          titolo: v.titolo || "Titolo della notizia",
          data: new Date().toISOString().slice(0, 10),
          immagine:
            v.immagine && (v.immagine.startsWith("https://") || v.immagine.startsWith("news/img/"))
              ? v.immagine
              : ""
        },
        true
      );
      $(".ua-na-send").disabled = !!problem(v);
      if (confirm) setConfirm(false);
    };
    f.addEventListener("input", paint);
    f.addEventListener("change", paint);
    f.querySelectorAll("[data-tipo]").forEach(b =>
      b.addEventListener("click", () => {
        tipo = b.dataset.tipo;
        f.querySelectorAll("[data-tipo]").forEach(x => x.setAttribute("aria-checked", String(x === b)));
        f.classList.toggle("is-avv", tipo === "avviso");
        paint();
      })
    );
    $(".ua-na-undo").addEventListener("click", () => setConfirm(false));
    const msg = (t, bad) => {
      const m = $(".ua-na-msg");
      m.textContent = t;
      m.classList.toggle("is-bad", !!bad);
    };
    f.addEventListener("submit", async e => {
      e.preventDefault();
      const v = val(),
        p = problem(v);
      if (p) {
        msg(p, true);
        return;
      }
      if (!confirm) {
        setConfirm(true);
        msg("");
        return;
      }
      setConfirm(false);
      $(".ua-na-send").disabled = true;
      msg("Invio…");
      try {
        const c = await fbAuth();
        if (!isNewsAdmin(c.auth.currentUser)) throw new Error("account");
        await c.fs.addDoc(c.fs.collection(c.db, "newsBozze"), {
          ...v,
          stato: "in-attesa",
          uid: c.auth.currentUser.uid,
          createdAt: c.fs.serverTimestamp()
        });
        try {
          const t = await c.auth.currentUser.getIdToken();
          fetch(PING_URL, { method: "POST", headers: { Authorization: "Bearer " + t } }).catch(() => {});
        } catch (e2) {}
        f.reset();
        tipo = "news";
        f.classList.remove("is-avv");
        f.querySelectorAll("[data-tipo]").forEach(x =>
          x.setAttribute("aria-checked", String(x.dataset.tipo === "news"))
        );
        paint();
        msg("Inviata. Tra qualche minuto è online e arriva la notifica a chi l'ha attivata.");
      } catch (err) {
        $(".ua-na-send").disabled = false;
        msg(
          err && err.message === "account"
            ? "Serve l'accesso con l'account amministratore."
            : "Non sono riuscito a inviarla: controlla la connessione e riprova.",
          true
        );
      }
    });
    paint();
    // stato delle ultime inviate (in attesa → pubblicata), in tempo reale
    fbAuth()
      .then(c => {
        const q = c.fs.query(
          c.fs.collection(c.db, "newsBozze"),
          c.fs.orderBy("createdAt", "desc"),
          c.fs.limit(5)
        );
        naUnsub = c.fs.onSnapshot(
          q,
          s => {
            const log = $(".ua-na-log");
            log.hidden = s.empty;
            const ST = {
              "in-attesa": "In pubblicazione…",
              pubblicata: "Pubblicata",
              errore: "Non pubblicata"
            };
            log.querySelector("ul").innerHTML = s.docs
              .map(d => {
                const x = d.data();
                return `<li><span class="ua-na-st is-${esc(x.stato)}">${ST[x.stato] || esc(x.stato)}</span><b>${x.tipo === "avviso" ? "Avviso · " : ""}${esc(x.titolo)}</b>${x.errore ? `<small>${esc(x.errore)}</small>` : ""}</li>`;
              })
              .join("");
          },
          () => {}
        );
      })
      .catch(() => {});
  }

