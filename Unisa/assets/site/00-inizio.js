/* Studium (Appunti Unisa) · script comune a tutte le pagine (assets/site.js).
   Si carica con: <script src=".../assets/site.js" data-root="percorso/della/home/" data-page="percorso/della/pagina"></script>
   (lo aggiunge da solo lo script di pubblicazione, .github/scripts/build_site.py).

   DIVISO IN PARTI: nel repository site.js non c'è. Il codice sta in assets/site/, un file per argomento; la
   pubblicazione li unisce in ordine di numero in un solo assets/site.js (funzione join_site_parts in build_site.py).
   Le parti sono pezzi di un'unica funzione: questa (00) la apre e 10-avvio la chiude, quindi variabili e funzioni
   di una parte si vedono in tutte le altre. Una parte da sola non è uno script completo.
   - 00-inizio ............... dove siamo (pagina, corso, documento) e utilità comuni
   - 01-aspetto .............. tema, trasparenza della barra, parità della matricola, i miei corsi, lettura dei quaderni
   - 02-barre ................ barra in alto, copyright, selettore News/Segnalazioni, barra in basso stile iOS
   - 03-ricerca .............. ricerca nel testo di tutti gli appunti (Ctrl/Cmd + K)
   - 05-account .............. accesso con Google, spunte salvate online (Firebase), tendina Profilo
   - 06-riprendi ............. ultimo punto letto, mostrato in home
   - 07-news-notifiche ....... pallino sulla scheda, tendina e pagina News, notifiche push e scelte del Profilo
   - 08-offline-home ......... service worker (sw.js) per l'app installabile, effetti della home
   - 09-quiz-quaderno ........ dal quiz al punto giusto del quaderno, pannello "Rivedi"
   - 09b-concentrazione ...... modalità concentrazione: timer a blocchi, barra in alto, tempo studiato
   - 10-avvio ................ costruisce tutto all'apertura della pagina
   Per una parte nuova: un file "NN-nome.js" con il numero che decide dove va (le variabili vanno dichiarate
   prima di usarle all'avvio, cioè in una parte con numero più basso di 10). */
(function () {
  // I caratteri (anche il corsivo del marchio, Dancing Script) stanno in assets/fonts/fonts.css, che la pubblicazione
  // mette in ogni pagina: qui non serve più caricarli.
  // Nota: questa riga non attiva la modalità rigorosa ("strict"), perché non è la prima istruzione della funzione.
  // È lasciata così di proposito: spostarla cambierebbe il comportamento dello script.
  ("use strict");

  // alcune pagine lo includono già da sole e la pubblicazione lo aggiunge di nuovo: basta una volta
  if (window.__uaSite) return;
  window.__uaSite = true;
  const me = document.currentScript;
  // pagina aperta nel pannello "Rivedi questo punto" di un quiz
  const EMBED = window.self !== window.top && /[?&]da=quiz\b/.test(location.search);
  const ROOT = (me && me.dataset.root) || "./";
  const PAGE = decodeURIComponent((me && me.dataset.page) || "index.html");
  const IS_HOME = PAGE === "index.html";
  // pagina della Sessione d'esami (sessione.html): i suoi dati stanno in "ua-sessione" (vedi assets/sessione.js)
  const IS_SESS_PAGE = PAGE === "sessione.html";
  // pagina con l'elenco dei corsi (corsi.html): la scheda Corsi della barra in basso
  const IS_CORSI_PAGE = PAGE === "corsi.html";
  // pagina Segnalazioni: sta sotto la stessa scheda della barra in basso della pagina News
  const IS_SEGN_PAGE = PAGE === "segnalazioni.html";
  // la scheda della barra in basso con News e Segnalazioni: nome e icona (sempre uguali, come Corsi)
  const BOARD_TAB = {
    label: "Bacheca",
    icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 4.5l-4 4-4 1.5-1.5 1.5 7 7 1.5-1.5 1.5-4 4-4"/><path d="M9 15l-4.5 4.5"/><path d="M14.5 4l5.5 5.5"/></svg>'
  };
  const SESS_KEY = "ua-sessione";
  // modalità concentrazione (parte 09b): durate scelte nel Profilo e minuti studiati per giorno (si sincronizzano)
  const CONC_IMP = "ua-conc-imp",
    CONC_LOG = "ua-conc-tempo";
  const CORSI = window.CORSI || [];
  // corsi delle news: quelli della home più quelli che compaiono solo nelle news (se non sono già in home)
  const NEWS_CORSI = CORSI.concat(
    [{ code: "AL", name: "Accompagnamento al lavoro", color: "al", docs: [] }].filter(
      x => !CORSI.some(c => c.code === x.code)
    )
  );
  const THEME_KEY = "ua-theme";
  const KBD = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘ K" : "Ctrl K"; // scorciatoia della ricerca
  const KBD_ARIA = KBD === "⌘ K" ? "Meta+K" : "Control+K";
  const GLASS_KEY = "ua-glass"; // trasparenza della barra in basso: trasparente (predefinita), leggero, vetro, pieno

  const enc = p => p.split("/").map(encodeURIComponent).join("/");
  const url = (p, hash) => ROOT + enc(p) + (hash ? "#" + hash : "");
  const norm = s => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const esc = s =>
    (s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const el = (tag, attrs = {}, html = "") => {
    const e = document.createElement(tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (html) e.innerHTML = html;
    return e;
  };

  const ICON = {
    search:
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    home: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/></svg>',
    up: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
    light:
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    dark: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z"/></svg>',
    user: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
    timer:
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="13.5" r="7.5"/><path d="M12 10v3.5l2.2 1.6"/><path d="M9.5 2.5h5"/><path d="M12 2.5V6"/></svg>',
    pause:
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6.5" y="5" width="3.8" height="14" rx="1.2"/><rect x="13.7" y="5" width="3.8" height="14" rx="1.2"/></svg>',
    play: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.6v12.8a1 1 0 0 0 1.5.86l10.6-6.4a1 1 0 0 0 0-1.72L9.5 4.74A1 1 0 0 0 8 5.6z"/></svg>',
    stop: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2.5"/></svg>',
    coffee:
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9z"/><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8 3.5c-.6.8-.6 1.7 0 2.5M12 3.5c-.6.8-.6 1.7 0 2.5"/></svg>',
    bell: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>',
    bug: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2l1.9 1.9M16 2l-1.9 1.9"/><path d="M9 7.1V6a3 3 0 0 1 6 0v1.1"/><path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6z"/><path d="M12 20v-9M6.5 9H3.5M20.5 9h-3M6 13H2M22 13h-4M6.5 17.5 3.5 20M17.5 17.5l3 2.5"/></svg>',
    cal: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M8 3v4M16 3v4M3.5 10h17"/><path d="m9 15 2 2 4-4"/></svg>',
    cap: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 9.5 12 5l9.5 4.5L12 14z"/><path d="M6.5 12v4c0 1.6 2.5 3 5.5 3s5.5-1.4 5.5-3v-4"/><path d="M21.5 9.5v5"/></svg>',
    read: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 5.5C5 4.5 8.5 4.5 12 6.5c3.5-2 7-2 9.5-1v13c-2.5-1-6-1-9.5 1-3.5-2-7-2-9.5-1z"/><path d="M12 6.5v13"/></svg>',
    note: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h16v12l-4 4H4z"/><path d="M16 20v-4h4"/><path d="M8 9h8M8 13h5"/></svg>',
    chev: '<svg class="ua-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    swap: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M3 20a6 6 0 0 1 10.5-4"/><path d="M15 14h7M19 11l3 3-3 3"/></svg>',
    logout:
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg>',
    auto: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor"/></svg>'
  };

