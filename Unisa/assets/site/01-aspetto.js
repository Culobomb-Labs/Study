  /* site.js · parte 01: aspetto: tema, trasparenza della barra, parità della matricola, i miei corsi, lettura dei quaderni. */
  /* ---------------- dove siamo ---------------- */
  let here = null;
  for (const c of CORSI) for (const d of c.docs) if (d.path === PAGE) here = { c, d };

  /* ---------------- tema ---------------- */
  /* scelto nella tendina Profilo (sezione Aspetto); con l'accesso Google si sincronizza come la barra */
  const THEMES = [
    ["auto", "Automatico"],
    ["light", "Chiaro"],
    ["dark", "Scuro"]
  ];
  const getTheme = () => {
    try {
      return localStorage.getItem(THEME_KEY) || "auto";
    } catch (e) {
      return "auto";
    }
  };
  function applyTheme(t) {
    if (t === "auto") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", t);
    document
      .querySelectorAll(".ua-theme-seg button")
      .forEach(b => b.setAttribute("aria-checked", String(b.dataset.theme === t)));
  }
  function setTheme(t) {
    try {
      localStorage.setItem(THEME_KEY, t);
    } catch (e) {} // salvato sempre, anche "auto": così il cambio arriva agli altri dispositivi
    applyTheme(t);
  }
  window.addEventListener("storage", e => {
    if (e.key === THEME_KEY) applyTheme(getTheme());
  });

  /* ---------------- trasparenza della barra in basso ----------------
     Quattro livelli, dal più trasparente al pieno, scelti nella tendina Profilo. Salvati sul dispositivo e,
     con l'accesso Google, anche sull'account insieme alle spunte (così valgono su PC e telefono). L'avvio nella pagina li applica prima che compaia (attributo data-glass). */
  const GLASSES = [
    ["trasparente", "Trasparente"],
    ["leggero", "Leggero"],
    ["vetro", "Vetro"],
    ["pieno", "Pieno"]
  ];
  const getGlass = () => {
    let g = "trasparente";
    try {
      g = localStorage.getItem(GLASS_KEY) || g;
    } catch (e) {}
    if (g === "denso") g = "vetro"; // livello tolto: chi l'aveva scelto passa a Vetro
    return GLASSES.some(([k]) => k === g) ? g : "trasparente";
  };
  function applyGlass(g) {
    if (g === "trasparente") document.documentElement.removeAttribute("data-glass");
    else document.documentElement.setAttribute("data-glass", g);
    document
      .querySelectorAll(".ua-glass-seg button")
      .forEach(b => b.setAttribute("aria-checked", String(b.dataset.glass === g)));
  }
  function setGlass(g) {
    try {
      localStorage.setItem(GLASS_KEY, g);
    } catch (e) {} // salvata sempre, anche "trasparente": così il cambio arriva agli altri dispositivi
    applyGlass(g);
  }
  window.addEventListener("storage", e => {
    if (e.key === GLASS_KEY) applyGlass(getGlass());
  });

  /* ---------------- parità della matricola ----------------
     Pari o dispari (l'ultima cifra della matricola), scelta nella tendina Profilo oppure nel calendario di
     Accompagnamento al lavoro: serve a contare le firme dei seminari e a mostrare il prossimo (home e
     calendario, vedi assets/seminari.js). Con l'accesso Google si sincronizza come le spunte.
     Quando cambia, la pagina riceve l'evento "ua-al-matricola" e si ridisegna. */
  const MATR_KEY = "al-matricola";
  const MATRICOLE = [
    ["pari", "Pari"],
    ["dispari", "Dispari"]
  ];
  function getMatricola() {
    try {
      const p = localStorage.getItem(MATR_KEY);
      return p === "pari" || p === "dispari" ? p : null;
    } catch (e) {
      return null;
    }
  }
  function setMatricola(p) {
    try {
      localStorage.setItem(MATR_KEY, p);
    } catch (e) {}
    window.dispatchEvent(new Event("ua-al-matricola"));
  }
  window.addEventListener("storage", e => {
    if (e.key === MATR_KEY) window.dispatchEvent(new Event("ua-al-matricola"));
  });

  /* ---------------- i miei corsi ----------------
     I corsi che segui, scelti nella tendina Profilo. Nessuna scelta = tutti i corsi (come prima).
     Home, pagina Corsi e Sessione mostrano prima (o solo) questi. Con l'accesso Google si sincronizzano.
     Quando cambiano, la pagina riceve l'evento "ua-miei-corsi" e si ridisegna. */
  const MINE_KEY = "ua-miei-corsi";
  // scelte delle notifiche (news, segnalazioni…): definite qui perché servono già alla sincronizzazione,
  // il resto è nella sezione "news e notifiche"
  const NOTIF_PREF = "ua-notifiche";
  function getMine() {
    try {
      const v = JSON.parse(localStorage.getItem(MINE_KEY));
      return Array.isArray(v) ? v.filter(c => CORSI.some(x => x.code === c)) : [];
    } catch (e) {
      return [];
    }
  }
  function setMine(list) {
    try {
      if (list.length) localStorage.setItem(MINE_KEY, JSON.stringify(list));
      else localStorage.removeItem(MINE_KEY);
    } catch (e) {}
    window.dispatchEvent(new Event("ua-miei-corsi"));
  }
  // usata da home, Corsi e Sessione: i codici dei corsi scelti (vuoto = tutti)
  window.uaMieiCorsi = getMine;
  window.addEventListener("storage", e => {
    if (e.key === MINE_KEY) window.dispatchEvent(new Event("ua-miei-corsi"));
  });

  /* ---------------- lettura dei quaderni ----------------
     Grandezza del testo e interlinea, scelte nella tendina
     Profilo. Valgono nei quaderni (vedi assets/quaderno.css, attributi data-read-*). L'avvio nella pagina
     li applica prima che compaia (vedi THEME_BOOT in build_site.py). Con l'accesso Google si sincronizzano. */
  const READ_KEY = "ua-lettura";
  const READ_SIZES = [
    ["s", "Piccolo"],
    ["m", "Normale"],
    ["l", "Grande"],
    ["xl", "Molto grande"]
  ];
  const READ_LINES = [
    ["stretta", "Compatta"],
    ["normale", "Normale"],
    ["ariosa", "Ariosa"]
  ];
  function getRead() {
    let r = {};
    try {
      r = JSON.parse(localStorage.getItem(READ_KEY)) || {};
    } catch (e) {}
    return {
      size: READ_SIZES.some(([k]) => k === r.size) ? r.size : "m",
      lh: READ_LINES.some(([k]) => k === r.lh) ? r.lh : "normale"
    };
  }
  function applyRead(r) {
    const d = document.documentElement;
    if (r.size === "m") d.removeAttribute("data-read-size");
    else d.setAttribute("data-read-size", r.size);
    if (r.lh === "normale") d.removeAttribute("data-read-lh");
    else d.setAttribute("data-read-lh", r.lh);
    document
      .querySelectorAll(".ua-read-size button")
      .forEach(b => b.setAttribute("aria-checked", String(b.dataset.v === r.size)));
    document
      .querySelectorAll(".ua-read-lh button")
      .forEach(b => b.setAttribute("aria-checked", String(b.dataset.v === r.lh)));
  }
  function setRead(change) {
    const r = Object.assign(getRead(), change);
    try {
      localStorage.setItem(READ_KEY, JSON.stringify(r));
    } catch (e) {}
    applyRead(r);
  }
  window.addEventListener("storage", e => {
    if (e.key === READ_KEY) applyRead(getRead());
  });

