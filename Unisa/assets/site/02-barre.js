  /* site.js · parte 02: barre: barra in alto, copyright, selettore News/Segnalazioni, barra in basso. */
  /* ---------------- barra in alto ---------------- */
  function buildBar() {
    let bar = document.getElementById("ua-bar");
    if (!bar) {
      bar = el("div", { id: "ua-bar" });
      document.body.prepend(bar);
    }
    bar.className = "ua-bar";
    bar.setAttribute("role", "banner");
    let crumbs = `<a class="ua-brand" href="${ROOT}index.html"><svg class="ua-logo" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21.8" fill="none" stroke="url(#uaGradL)" stroke-width="2.4"/><path d="M24 6.80c3.60 5.81 4.80 10.29 0 16.60-4.80-6.31-3.60-10.79 0-16.60z" transform="rotate(0 24 24)" fill="url(#uaGradL)" fill-opacity=".2"/><path d="M24 6.80c3.60 5.81 4.80 10.29 0 16.60-4.80-6.31-3.60-10.79 0-16.60z" transform="rotate(0 24 24)" fill="none" stroke="url(#uaGradL)" stroke-width="2.4" stroke-linejoin="round"/><path d="M24 6.80c3.60 5.81 4.80 10.29 0 16.60-4.80-6.31-3.60-10.79 0-16.60z" transform="rotate(90 24 24)" fill="url(#uaGradL)" fill-opacity=".2"/><path d="M24 6.80c3.60 5.81 4.80 10.29 0 16.60-4.80-6.31-3.60-10.79 0-16.60z" transform="rotate(90 24 24)" fill="none" stroke="url(#uaGradL)" stroke-width="2.4" stroke-linejoin="round"/><path d="M24 6.80c3.60 5.81 4.80 10.29 0 16.60-4.80-6.31-3.60-10.79 0-16.60z" transform="rotate(180 24 24)" fill="url(#uaGradL)" fill-opacity=".2"/><path d="M24 6.80c3.60 5.81 4.80 10.29 0 16.60-4.80-6.31-3.60-10.79 0-16.60z" transform="rotate(180 24 24)" fill="none" stroke="url(#uaGradL)" stroke-width="2.4" stroke-linejoin="round"/><path d="M24 6.80c3.60 5.81 4.80 10.29 0 16.60-4.80-6.31-3.60-10.79 0-16.60z" transform="rotate(270 24 24)" fill="url(#uaGradL)" fill-opacity=".2"/><path d="M24 6.80c3.60 5.81 4.80 10.29 0 16.60-4.80-6.31-3.60-10.79 0-16.60z" transform="rotate(270 24 24)" fill="none" stroke="url(#uaGradL)" stroke-width="2.4" stroke-linejoin="round"/></svg><span class="ua-brand-u">Studium</span></a>`;
    if (here) {
      crumbs += `<span class="ua-sep" aria-hidden="true">/</span><a class="ua-crumb" href="${ROOT}corsi.html#${esc(here.c.code.toLowerCase())}">${esc(here.c.name)}</a>`;
      crumbs += `<span class="ua-sep" aria-hidden="true">/</span><span class="ua-dot" style="--c:var(--ua-c-${esc(here.c.color)})" aria-hidden="true"></span><span class="ua-crumb ua-here" aria-current="page">${esc(here.d.name)}</span>`;
    }
    bar.innerHTML = `<div class="ua-bar-in"><svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs><linearGradient id="uaGrad" gradientUnits="userSpaceOnUse" x1="2" y1="0" x2="22" y2="0"><stop offset="0" style="stop-color:var(--ua-b1)"/><stop offset=".55" style="stop-color:var(--ua-b2)"/><stop offset="1" style="stop-color:var(--ua-b3)"/></linearGradient><linearGradient id="uaGradL" gradientUnits="userSpaceOnUse" x1="4" y1="4" x2="44" y2="44"><stop offset="0" style="stop-color:var(--ua-b1)"/><stop offset=".55" style="stop-color:var(--ua-b2)"/><stop offset="1" style="stop-color:var(--ua-b3)"/></linearGradient><linearGradient id="uaBug" gradientUnits="userSpaceOnUse" x1="3" y1="2" x2="21" y2="21"><stop offset="0" style="stop-color:var(--ua-g-bug)"/><stop offset="1" style="stop-color:var(--ua-b1)"/></linearGradient><linearGradient id="uaBell" gradientUnits="userSpaceOnUse" x1="2" y1="2" x2="22" y2="22"><stop offset="0" style="stop-color:var(--ua-g-bell1)"/><stop offset="1" style="stop-color:var(--ua-g-bell2)"/></linearGradient><linearGradient id="uaSun" gradientUnits="userSpaceOnUse" x1="2" y1="2" x2="22" y2="22"><stop offset="0" style="stop-color:var(--ua-g-sun1)"/><stop offset="1" style="stop-color:var(--ua-g-sun2)"/></linearGradient><linearGradient id="uaMoon" gradientUnits="userSpaceOnUse" x1="2" y1="2" x2="22" y2="22"><stop offset="0" style="stop-color:var(--ua-g-moon1)"/><stop offset="1" style="stop-color:var(--ua-g-moon2)"/></linearGradient><linearGradient id="uaAuto" gradientUnits="userSpaceOnUse" x1="2" y1="2" x2="22" y2="22"><stop offset="0" style="stop-color:var(--ua-g-auto1)"/><stop offset="1" style="stop-color:var(--ua-g-auto2)"/></linearGradient></defs></svg>
      <nav class="ua-crumbs" aria-label="Percorso">${crumbs}</nav>
      <button class="ua-btn ua-open-search ua-bar-search" type="button" aria-label="Cerca nel sito" title="Cerca nel sito (${KBD})" aria-keyshortcuts="${KBD_ARIA}">${ICON.search}<span class="ua-bar-search-t">Cerca nel sito</span><span class="ua-kbd">${KBD}</span></button>
      <nav class="ua-bar-links" aria-label="Servizi UNISA">${SERVIZI.map(
        s =>
          `<a class="ua-bar-link" href="${s.href}" target="_blank" rel="noopener" title="${s.t}: ${s.x}" aria-label="${s.t} (si apre in una nuova scheda)">${servIcon(s.ic)}<span class="ua-bar-link-t">${s.corto}</span></a>`
      ).join("")}</nav></div>`;
    // la lente sta in alto su ogni schermo (su telefono più compatta); News e Profilo stanno nella barra in basso
    // i Servizi UNISA stanno a destra su ogni schermo: su schermi stretti restano solo le icone
    /* alcune pagine hanno un margine laterale sul body: la barra lo scavalca e va da bordo a bordo */
    const fit = () => {
      bar.style.marginLeft = bar.style.marginRight = "0px";
      bar.style.width = "";
      const left = bar.getBoundingClientRect().left,
        full = document.documentElement.clientWidth;
      if (left > 0.5 || bar.offsetWidth < full - 0.5) {
        bar.style.marginLeft = -left + "px";
        bar.style.width = full + "px";
      }
    };
    fit();
    window.addEventListener("resize", fit);
  }

  /* ---------------- copyright in fondo a ogni pagina ---------------- */
  const COPY_START = 2026;
  function buildCopyright() {
    if (document.querySelector(".ua-copy")) return;
    const y = new Date().getFullYear(),
      years = y > COPY_START ? `${COPY_START}–${y}` : `${COPY_START}`;
    const foot = el("footer", { class: "ua-copy ua-copy-dock" }); // spazio sotto per la barra in basso, presente in tutte le pagine
    foot.innerHTML = `<div class="ua-copy-in"><span class="ua-copy-b">© ${years} Culobomb-Labs<span class="ua-copy-sep" aria-hidden="true">·</span>Studium</span></div>`;
    document.body.append(foot);
    /* alcune pagine hanno un margine laterale sul body: il piè di pagina va da bordo a bordo, come la barra */
    const fit = () => {
      foot.style.marginLeft = "0px";
      foot.style.width = "";
      const left = foot.getBoundingClientRect().left,
        full = document.documentElement.clientWidth;
      if (left > 0.5 || foot.offsetWidth < full - 0.5) {
        foot.style.marginLeft = -left + "px";
        foot.style.width = full + "px";
      }
    };
    fit();
    window.addEventListener("resize", fit);
  }

  /* ---------------- News e Segnalazioni: selettore in cima alla pagina ----------------
     Le due pagine stanno sotto la stessa scheda Bacheca della barra in basso: in cima a ognuna una pillola
     "News | Segnala un problema" porta all'altra, con evidenziata quella in cui sei. */
  function buildSubnav() {
    if (!IS_NEWS_PAGE && !IS_SEGN_PAGE) return;
    const main = document.querySelector("main");
    if (!main) return;
    const link = (cls, href, icon, label, on) =>
      `<a class="${cls}" href="${ROOT}${href}"${on ? ' aria-current="page"' : ""}>${icon}<span>${label}</span></a>`;
    const nav = el("nav", { class: "ua-subnav", "aria-label": "News e segnalazioni" });
    nav.innerHTML =
      link("ua-subnav-news", "news.html", ICON.bell, "News", IS_NEWS_PAGE) +
      link("ua-subnav-segn", "segnalazioni.html", ICON.bug, "Segnala un problema", IS_SEGN_PAGE);
    main.prepend(nav);
  }

  /* ---------------- barra in basso (schede, stile iOS) ----------------
     In tutte le pagine la barra in alto scorre via: qui restano le schede Home, Corsi (l'elenco dei corsi),
     Sessione (la sessione d'esami), Bacheca (News e Segnalazioni) e Profilo (con la foto Google se hai fatto
     l'accesso), con la scheda della pagina in cui sei evidenziata. Corsi resta accesa anche dentro un quaderno,
     un piano di studio o un quiz, con un pallino del colore del corso: toccandola si apre l'elenco dei corsi
     posizionato su quel corso, con la pagina da cui arrivi segnata "sei qui". Allo stesso modo Bacheca resta
     accesa in News e in Segnalazioni, con un segno piccolo che dice quale delle due (campanello o insetto);
     nelle altre pagine al posto del segno c'è il pallino delle news da leggere.
     "Torna su" è un bottone rotondo a parte, sopra la barra, che compare dopo un po' di scorrimento: nei quaderni
     riporta anche all'indice, che sta in cima, quindi non serve un bottone apposta per l'Indice. */
  function buildDock() {
    // here: la scheda è quella della pagina (o della sezione) in cui sei; page: è proprio questa pagina
    const tab = ({ tag = "a", cls, attrs, icon, label, here = false, page = here }) =>
      `<${tag} class="ua-tab ${cls}${here ? " is-on" : ""}" ${attrs}${here ? " data-here" : ""}${page ? ' aria-current="page"' : ""}><span class="ua-tab-ic">${icon}</span><span class="ua-label">${label}</span></${tag}>`;
    const corsiHref = here
      ? `${ROOT}corsi.html?qui=${encodeURIComponent(here.d.path)}#${here.c.code.toLowerCase()}`
      : `${ROOT}corsi.html`;
    const corsiDot = here
      ? `<span class="ua-course-dot" style="--c:var(--ua-c-${esc(here.c.color)})" aria-hidden="true"></span>`
      : "";
    // come per i corsi, un segno piccolo dice in quale pagina della sezione sei: campanello in News, insetto in
    // Segnalazioni; nelle altre pagine al suo posto c'è il pallino delle news da leggere
    const boardMark = IS_NEWS_PAGE
      ? `<span class="ua-sub-badge ua-sub-news" aria-hidden="true">${ICON.bell}</span>`
      : IS_SEGN_PAGE
        ? `<span class="ua-sub-badge ua-sub-segn" aria-hidden="true">${ICON.bug}</span>`
        : '<span class="ua-news-dot" hidden></span>';
    const dock = el("div", { class: "ua-dock", role: "navigation", "aria-label": "Navigazione rapida" });
    dock.innerHTML = `<div class="ua-tabs">
      ${tab({ cls: "ua-dock-home", attrs: `href="${ROOT}index.html"`, icon: ICON.home, label: "Home", here: IS_HOME })}
      ${tab({ cls: "ua-dock-corsi", attrs: `href="${corsiHref}"`, icon: ICON.cap + corsiDot, label: "Corsi", here: IS_CORSI_PAGE || !!here, page: IS_CORSI_PAGE })}
      ${tab({ cls: "ua-dock-sess", attrs: `href="${ROOT}sessione.html"`, icon: ICON.cal, label: "Sessione", here: IS_SESS_PAGE })}
      ${tab({ cls: "ua-dock-news", attrs: `href="${ROOT}news.html"`, icon: BOARD_TAB.icon + boardMark, label: BOARD_TAB.label, here: IS_NEWS_PAGE || IS_SEGN_PAGE, page: IS_NEWS_PAGE })}
      ${tab({ tag: "button", cls: "ua-open-sync", attrs: 'type="button" aria-haspopup="dialog"', icon: ICON.user, label: "Profilo" })}
    </div>
    <button type="button" class="ua-up" aria-label="Torna in cima" tabindex="-1">${ICON.up}</button>`;
    document.body.append(dock);
    const smooth = () => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");
    const toTop = () => window.scrollTo({ top: 0, behavior: smooth() });
    dock.querySelectorAll('[aria-current="page"]').forEach(a =>
      a.addEventListener("click", e => {
        e.preventDefault();
        toTop();
      })
    ); // la scheda della pagina in cui sei riporta in cima
    lensTabs(dock.querySelector(".ua-tabs"));
    const up = dock.querySelector(".ua-up");
    up.addEventListener("click", toTop);
    let ticking = false;
    window.addEventListener(
      "scroll",
      () => {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(() => {
          const far = scrollY > 700;
          dock.classList.toggle("ua-scrolled", far);
          up.tabIndex = far ? 0 : -1;
          ticking = false;
        });
      },
      { passive: true }
    );
  }

  /* Lente delle schede, come in iOS: a riposo è la pillola scura sotto la scheda della pagina in cui sei.
     Premendo la barra diventa una lente di vetro più grande che ingrandisce la scheda sotto. La lente si muove
     come una goccia: segue il dito con una molla e si allunga nella direzione del movimento; al rilascio si posa
     sulla scheda scelta, che poi si apre. Da tastiera le schede funzionano come sempre. */
  function lensTabs(bar) {
    const tabs = [...bar.querySelectorAll(".ua-tab")];
    const lens = el("span", { class: "ua-lens", "aria-hidden": "true" });
    bar.prepend(lens);
    tabs.forEach(t => t.setAttribute("draggable", "false"));
    bar.addEventListener("dragstart", e => e.preventDefault()); // altrimenti il browser trascina il link e annulla il gesto
    bar.addEventListener("contextmenu", e => e.preventDefault()); // niente anteprima del link tenendo premuto (iPhone)
    const dock = bar.closest(".ua-dock");
    // il bordo di selezione serve solo da tastiera: con il dito si sommerebbe alla lente
    dock.addEventListener("pointerdown", () => dock.classList.add("ua-pointer"));
    dock.addEventListener("keydown", () => dock.classList.remove("ua-pointer"));
    const PAD = 8; // la lente premuta sporge un po' ai lati
    const home = () => bar.querySelector(".ua-tab.is-on");
    const under = x =>
      tabs.reduce((a, t) =>
        Math.abs(t.offsetLeft + t.offsetWidth / 2 - x) < Math.abs(a.offsetLeft + a.offsetWidth / 2 - x)
          ? t
          : a
      );
    const centerOf = t => t.offsetLeft + t.offsetWidth / 2;
    // stato della goccia: posizione del centro, velocità, larghezza; il disegno avviene una volta per fotogramma
    const g = { x: 0, v: 0, w: 0, tx: 0, tw: 0, raf: 0 };
    const draw = () => {
      const st = Math.min(Math.abs(g.v) / 22, 0.32); // allungamento dovuto alla velocità
      bar.style.setProperty("--lx", g.x - g.w / 2 + "px");
      bar.style.setProperty("--lw", g.w + "px");
      bar.style.setProperty("--ls", (1 + st).toFixed(3));
      bar.style.setProperty("--lsy", (1 - st * 0.45).toFixed(3));
    };
    const step = () => {
      // molla: rigida abbastanza da stare vicino al dito, smorzata per non oscillare troppo
      const k = 0.22,
        d = 0.68;
      g.v = (g.v + (g.tx - g.x) * k) * d;
      g.x += g.v;
      g.w += (g.tw - g.w) * 0.3;
      draw();
      if (Math.abs(g.tx - g.x) > 0.3 || Math.abs(g.v) > 0.3 || Math.abs(g.tw - g.w) > 0.3)
        g.raf = requestAnimationFrame(step);
      else {
        g.x = g.tx;
        g.v = 0;
        g.w = g.tw;
        draw();
        g.raf = 0;
        if (g.done) {
          const f = g.done;
          g.done = null;
          f();
        }
      }
    };
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const go = (x, w) => {
      g.tx = x;
      g.tw = w;
      if (still.matches) {
        snap(x, w);
        if (g.done) {
          const f = g.done;
          g.done = null;
          f();
        }
        return;
      } // animazioni ridotte: niente molla
      if (!g.raf) g.raf = requestAnimationFrame(step);
    };
    const snap = (x, w) => {
      cancelAnimationFrame(g.raf);
      g.raf = 0;
      g.x = g.tx = x;
      g.w = g.tw = w;
      g.v = 0;
      draw();
    };
    const rest = () => {
      if (press || g.raf) return;
      const h = home();
      bar.classList.toggle("has-on", !!h);
      if (h) snap(centerOf(h), h.offsetWidth);
    };
    let press = null,
      swallowUntil = 0;
    const local = e => e.clientX - press.left; // misurata dal bordo della barra preso alla pressione
    const clampX = x => Math.min(Math.max(x, press.w / 2 - PAD), bar.clientWidth - press.w / 2 + PAD);
    const mark = t => {
      if (t !== press.on) {
        if (press.on) press.on.classList.remove("is-under");
        t.classList.add("is-under");
        press.on = t;
      }
    };
    const warmed = new Set();
    const warm = href => {
      if (warmed.has(href)) return;
      warmed.add(href);
      fetch(href, { credentials: "same-origin" }).catch(() => warmed.delete(href));
    };
    const open = t => {
      if (t.matches('a[aria-current="page"]'))
        window.scrollTo({ top: 0, behavior: "smooth" }); // la scheda della pagina in cui sei: torna in cima
      else if (t.tagName === "A")
        location.href = t.href; // i link si aprono direttamente: più affidabile su iPhone
      else t.click();
    };
    bar.addEventListener("pointerdown", e => {
      if (e.button) return;
      const left = bar.getBoundingClientRect().left,
        x = e.clientX - left,
        t = under(x);
      press = { id: e.pointerId, left, x0: x, moved: false, last: t, on: null, w: t.offsetWidth + PAD * 2 };
      try {
        bar.setPointerCapture(e.pointerId);
      } catch (_) {}
      snap(centerOf(t), press.w); // la goccia nasce subito sotto il dito, senza attese
      if (t.tagName === "A" && !t.matches('[aria-current="page"]')) warm(t.href); // la pagina inizia a caricarsi già al tocco
      bar.classList.add("is-pressing");
      mark(t);
    });
    bar.addEventListener("pointermove", e => {
      if (!press || e.pointerId !== press.id) return;
      const x = local(e);
      if (!press.moved && Math.abs(x - press.x0) > 6) press.moved = true;
      if (!press.moved) return;
      const t = under(x);
      press.last = t;
      mark(t);
      go(clampX(x), press.w);
    });
    // anche se il sistema annulla il gesto (pointercancel), si apre la scheda su cui era la lente
    const end = (e, cancelled) => {
      if (!press || e.pointerId !== press.id) return;
      const t = cancelled ? press.last : under(local(e)),
        w = press.w;
      press = null;
      swallowUntil = Date.now() + 600;
      // Se la scheda porta a un'altra pagina, diventa subito la scheda attiva. Chrome ed Edge continuano a mostrare
      // la pagina vecchia finché non arriva la nuova: senza questo la goccia tornerebbe sulla scheda della pagina
      // vecchia (es. News) e poi ricomparirebbe sulla nuova (es. Home), con uno scatto. Safari cambia pagina prima.
      if (t.tagName === "A" && !t.matches('[aria-current="page"]')) {
        tabs.forEach(o => o.classList.toggle("is-on", o === t));
      }
      // la scheda si apre subito; intanto la goccia si posa con la molla e torna pillola
      g.done = () => {
        bar.classList.remove("is-pressing");
        tabs.forEach(o => o.classList.remove("is-under"));
        const h = home();
        bar.classList.toggle("has-on", !!h);
        go(h ? centerOf(h) : centerOf(t), h ? h.offsetWidth : w); // sotto la scheda della pagina in cui sei
      };
      go(centerOf(t), w);
      requestAnimationFrame(() => open(t)); // un fotogramma per far partire l'animazione, poi si apre
    };
    bar.addEventListener("pointerup", e => end(e, false));
    bar.addEventListener("pointercancel", e => end(e, true));
    // il clic "vero" del dito arriva subito dopo il rilascio: lo fermiamo, la scheda l'abbiamo già aperta noi.
    // Lo cerchiamo su tutta la pagina: se la scheda apre una tendina, il clic finirebbe sul velo e la richiuderebbe.
    // Solo il primo e solo per un attimo dopo il gesto: Invio e spazio da tastiera restano normali.
    window.addEventListener(
      "click",
      e => {
        if (e.isTrusted && Date.now() < swallowUntil) {
          swallowUntil = 0;
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      },
      true
    );
    // tornando indietro col browser la pagina può riaprirsi dalla memoria (bfcache) così com'era lasciata:
    // la scheda attiva torna quella della pagina in cui sei davvero
    window.addEventListener("pageshow", e => {
      if (!e.persisted) return;
      tabs.forEach(o => o.classList.toggle("is-on", o.hasAttribute("data-here")));
      bar.classList.remove("is-pressing");
      cancelAnimationFrame(g.raf);
      g.raf = 0;
      g.done = null;
      rest();
    });
    new ResizeObserver(rest).observe(bar);
    rest();
    requestAnimationFrame(() => requestAnimationFrame(() => bar.classList.add("ua-ready"))); // da qui in poi la lente si anima
  }

