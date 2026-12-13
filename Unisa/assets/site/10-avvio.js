  /* site.js · parte 10: avvio: costruisce tutto all'apertura della pagina e chiude lo script. */
  /* ---------------- avvio ---------------- */
  if (EMBED) {
    // quaderno dentro il pannello di un quiz: solo il testo e il punto evidenziato, niente barra, pulsanti,
    // accesso, news o "riprendi da dove eri" (quelli restano alla pagina del quiz sotto)
    document.documentElement.classList.add("ua-embed");
    applyTheme(getTheme());
    applyRead(getRead());
    quizTarget();
    window.UA = { findPassage };
    return;
  }
  buildBar();
  buildCopyright();
  buildServizi();
  buildDock();
  buildSubnav();
  buildPalette();
  loadNews();
  buildSyncDialog();
  applyTheme(getTheme());
  applyGlass(getGlass()); // corregge anche una scelta non più valida salvata in passato
  applyRead(getRead());
  // note ed evidenziatore: solo nei quaderni (assets/note.js, caricato a parte per non appesantire le altre pagine)
  if (IS_QUADERNO) {
    const s = el("script", { src: ROOT + "assets/note.js", defer: "" });
    // la chiave segue quella delle spunte, che non cambia mai (vedi corsi.js); senza, il codice del corso
    s.dataset.key = "ua-note-" + (here.d.progressKey || here.c.code.toLowerCase() + "-quaderno");
    s.dataset.doc = here.d.name;
    document.head.append(s);
  }
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest(".ua-open-search, .ua-open-sync");
    if (!b) return;
    if (b.classList.contains("ua-open-sync"))
      ap && !ap.hidden && apTrigger === b ? closeAccount() : openAccount(b);
    else openSearch();
  });
  paintAccount();
  startCloud();
  pushRefresh();
  refreshNotifControls();
  checkImport();
  trackLast();
  quizTarget();
  quizChapter();
  registerSW();
  document.addEventListener("keydown", e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      pal.hidden ? openSearch() : closeSearch();
      return;
    }
    if (
      (IS_HOME || IS_CORSI_PAGE) &&
      e.key === "/" &&
      pal.hidden &&
      !/input|textarea|select/i.test((document.activeElement || {}).tagName || "")
    ) {
      e.preventDefault();
      openSearch();
    }
  });
  if (IS_HOME || IS_CORSI_PAGE) homeEffects();

  window.UA = { openSearch, closeSearch, setTheme, findPassage, switchAccount, signIn };
})();
