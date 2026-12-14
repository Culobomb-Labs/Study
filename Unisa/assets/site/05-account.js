  /* site.js · parte 05: accesso con Google e sincronizzazione (Firebase), tendina Profilo. */
  /* ---------------- accesso con Google: spunte salvate online (Firebase) ----------------
     Chi accede con Google ritrova le stesse spunte su tutti i dispositivi.
     Le pagine continuano a salvare nel browser come sempre: qui ascoltiamo quei salvataggi e li copiamo
     su Firestore (documento utenti/<id>), e viceversa copiamo nel browser quelli fatti altrove.
     La libreria di Firebase si scarica solo per chi ha fatto l'accesso o attiva le notifiche.
     Le chiavi qui sotto sono pubbliche per natura: i dati li proteggono le regole di sicurezza di Firestore. */
  const T0 = Date.now();
  const FB_V = "13.1.0";
  const FB_URL = m => `https://www.gstatic.com/firebasejs/${FB_V}/firebase-${m}.js`;
  const FB_CONFIG = {
    apiKey: "AIzaSyAI8QZjC3qSNq33bNBk7Ls19bjanc4-QnQ",
    authDomain: "appunti-unisa.firebaseapp.com",
    projectId: "appunti-unisa",
    storageBucket: "appunti-unisa.firebasestorage.app",
    messagingSenderId: "682409351930",
    appId: "1:682409351930:web:728a3ba5a1d23ffe0a0743"
  };
  const FB_VAPID = "BDF4bbxkQpLtnCEwTAuHnmPnNcEznKknF_QaEfQ910ATwDbu31pTlv0GUs-lhgVyfAieSh02-4zKnOG6V1nl45k";
  const CLOUD_ON = "ua-cloud",
    CLOUD_UID = "ua-cloud-uid",
    CLOUD_DIRTY = "ua-cloud-dirty",
    CLOUD_MSG = "ua-cloud-msg",
    CLOUD_PROV = "ua-cloud-prov", // con cosa si è entrati ("google.com" o "github.com"): resta su questo dispositivo
    CLOUD_GH = "ua-cloud-gh", // username di GitHub ({ id, login }): Firebase non lo salva nell'account
    CLOUD_AV = "ua-cloud-av"; // ultima foto e iniziale del Profilo: si mostrano subito, prima che Firebase carichi
  const PROGRESS_KEYS = new Set();
  CORSI.forEach(c =>
    c.docs.forEach(d => {
      if (d.progressKey) PROGRESS_KEYS.add(d.progressKey);
    })
  );
  // Accompagnamento al lavoro: parità della matricola, firme dei seminari e checklist del CV
  const AL_KEYS = [MATR_KEY, "al-firme", "al-cv-checklist"];
  // cosa si sincronizza: le spunte (progressKey in corsi.js), i risultati dei quiz (chiavi "quiz-..."), la Sessione
  // d'esami (piano e spunte, "ua-sessione"), le chiavi di Accompagnamento al lavoro e l'aspetto (tema e barra)
  // preferenze: valgono subito, senza ricaricare la pagina (tema, barra, lettura, i miei corsi, notifiche)
  const PREF_APPLY = {
    [THEME_KEY]: () => applyTheme(getTheme()),
    [GLASS_KEY]: () => applyGlass(getGlass()),
    [READ_KEY]: () => applyRead(getRead()),
    [MINE_KEY]: () => window.dispatchEvent(new Event("ua-miei-corsi")),
    [NOTIF_PREF]: () => notifPrefChanged()
  };
  const isPref = k => Object.prototype.hasOwnProperty.call(PREF_APPLY, k);
  const applyPref = k => PREF_APPLY[k]();
  // note ed evidenziature dei quaderni: una chiave per quaderno, "ua-note-<codice>" (vedi assets/note.js)
  const isNote = k => k.startsWith("ua-note-");
  const isSynced = k =>
    typeof k === "string" &&
    (PROGRESS_KEYS.has(k) ||
      k.startsWith("quiz-") ||
      k === SESS_KEY ||
      k === CONC_IMP ||
      k === CONC_LOG ||
      AL_KEYS.includes(k) ||
      isPref(k) ||
      isNote(k));
  const IS_QUIZ = !!(here && here.d.kind === "Quiz");
  const IS_QUADERNO = !!(here && here.d.kind === "Quaderno");
  const usesKey = k =>
    IS_HOME ||
    IS_CORSI_PAGE ||
    (here && here.d.progressKey === k) ||
    (here && here.c.code === "AL" && AL_KEYS.includes(k)) ||
    (IS_QUIZ && k.startsWith("quiz-")) ||
    (IS_SESS_PAGE && k === SESS_KEY);
  // note arrivate da un altro dispositivo: il quaderno le ridisegna da solo (vedi assets/note.js)
  const noteChanged = k => {
    if (IS_QUADERNO) window.dispatchEvent(new CustomEvent("ua-note-changed", { detail: k }));
  };

  const origSet = Storage.prototype.setItem,
    origRemove = Storage.prototype.removeItem;
  let LS = null;
  try {
    LS = window.localStorage;
  } catch (e) {}
  const rawGet = k => {
    try {
      return LS ? LS.getItem(k) : null;
    } catch (e) {
      return null;
    }
  };
  const rawSet = (k, v) => {
    try {
      if (LS) origSet.call(LS, k, v);
    } catch (e) {}
  };
  const rawDel = k => {
    try {
      if (LS) origRemove.call(LS, k);
    } catch (e) {}
  };
  const dirtyList = () => {
    try {
      return JSON.parse(rawGet(CLOUD_DIRTY)) || [];
    } catch (e) {
      return [];
    }
  };
  const cloudOn = () => rawGet(CLOUD_ON) === "1";

  let fbCore = null,
    fbAuthP = null,
    fbNow = null;
  let cloudUser = null,
    cloudRef = null,
    cloudUnsub = null,
    cloudTimer = null,
    cloudBusy = false;
  // "Porta le mie spunte nel nuovo account": vale per il prossimo cambio di account, fino a questa ora (ms)
  let carryUntil = 0;

  function fbLoad() {
    if (!fbCore) {
      fbCore = Promise.all([import(FB_URL("app")), import(FB_URL("firestore"))]).then(([a, fs]) => {
        const app = a.getApps().length ? a.getApp() : a.initializeApp(FB_CONFIG);
        return { a, fs, app, db: fs.getFirestore(app) };
      });
      fbCore.catch(() => {
        fbCore = null;
      }); // senza rete: si riprova la volta dopo
    }
    return fbCore;
  }
  function fbAuth() {
    if (!fbAuthP) {
      fbAuthP = Promise.all([fbLoad(), import(FB_URL("auth"))]).then(([c, au]) => {
        const auth = au.getAuth(c.app);
        auth.languageCode = "it";
        au.onAuthStateChanged(auth, onUser);
        return (fbNow = Object.assign({}, c, { au, auth }));
      });
      fbAuthP.catch(() => {
        fbAuthP = null;
      });
    }
    return fbAuthP;
  }

  // La pagina delle segnalazioni condivide lo stesso accesso e la sincronizzazione.
  window.addEventListener("ua-reports-auth", () => {
    fbAuth().catch(() => {});
  });

  // ogni volta che una pagina salva una spunta, la segniamo "da inviare"
  function watchStorage() {
    if (!LS) return;
    const mark = k => {
      if (!cloudOn() || !isSynced(k)) return;
      const d = dirtyList();
      if (!d.includes(k)) {
        d.push(k);
        rawSet(CLOUD_DIRTY, JSON.stringify(d));
      }
      clearTimeout(cloudTimer);
      cloudTimer = setTimeout(pushDirty, 700);
    };
    Storage.prototype.setItem = function (k, v) {
      origSet.call(this, k, v);
      if (this === LS) mark(String(k));
    };
    Storage.prototype.removeItem = function (k) {
      origRemove.call(this, k);
      if (this === LS) mark(String(k));
    };
    const flush = () => {
      if (dirtyList().length) {
        clearTimeout(cloudTimer);
        pushDirty();
      }
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) flush();
    });
    window.addEventListener("online", flush);
  }

  async function pushDirty() {
    if (!cloudUser || !cloudRef || cloudBusy) return;
    const keys = dirtyList();
    if (!keys.length) return;
    cloudBusy = true;
    try {
      const { fs } = await fbLoad();
      const sent = {},
        prog = {};
      keys.forEach(k => {
        const v = rawGet(k);
        sent[k] = v;
        prog[k] = v === null ? fs.deleteField() : v;
      });
      await fs.setDoc(cloudRef, { progressi: prog, aggiornato: fs.serverTimestamp() }, { merge: true });
      // tolgo dall'elenco solo quello che non è cambiato di nuovo nel frattempo
      rawSet(CLOUD_DIRTY, JSON.stringify(dirtyList().filter(k => !(k in sent) || rawGet(k) !== sent[k])));
    } catch (e) {
      /* senza rete: resta "da inviare" e riparte alla prossima occasione */
    } finally {
      cloudBusy = false;
    }
    if (dirtyList().length) {
      clearTimeout(cloudTimer);
      cloudTimer = setTimeout(pushDirty, 5000);
    }
  }

  // unione delle spunte al primo accesso: una spunta messa su un dispositivo resta messa
  function mergeAny(x, y) {
    const obj = o => o && typeof o === "object" && !Array.isArray(o);
    if (typeof x === "boolean" && typeof y === "boolean") return x || y;
    if (obj(x) && obj(y)) {
      if (typeof x.v === "number" && typeof y.v === "number") return x.v >= y.v ? x : y; // statistiche dei quiz: vince chi ha visto di più
      const o = Object.assign({}, y);
      for (const k in x) o[k] = k in y ? mergeAny(x[k], y[k]) : x[k];
      return o;
    }
    return x === undefined ? y : x;
  }
  function mergeVal(local, remote) {
    if (local === null) return typeof remote === "string" ? remote : null;
    if (typeof remote !== "string") return local;
    try {
      return JSON.stringify(mergeAny(JSON.parse(local), JSON.parse(remote)));
    } catch (e) {
      return local;
    }
  }
  function localSyncedKeys() {
    const out = [];
    try {
      for (let i = 0; i < LS.length; i++) {
        const k = LS.key(i);
        if (isSynced(k)) out.push(k);
      }
    } catch (e) {}
    return out;
  }

  async function linkAccount(user, switched, carry) {
    const { fs, db } = await fbLoad();
    cloudRef = fs.doc(db, "utenti", user.uid);
    if (rawGet(CLOUD_UID) !== user.uid) {
      // primo accesso su questo dispositivo: unisco le spunte del browser con quelle online
      const snap = await fs.getDoc(cloudRef);
      const remote = (snap.exists() && snap.data().progressi) || {};
      const keys = new Set(localSyncedKeys().concat(Object.keys(remote).filter(isSynced)));
      const out = {};
      let touched = false;
      keys.forEach(k => {
        // spunte portate da un altro account: la Sessione portata prende il posto di quella del nuovo account
        // (unire due piani diversi darebbe un piano sbagliato); il resto si unisce come al solito
        const m = carry && k === SESS_KEY && rawGet(k) !== null ? rawGet(k) : mergeVal(rawGet(k), remote[k]);
        if (m === null) return;
        out[k] = m;
        if (rawGet(k) !== m) {
          rawSet(k, m);
          if (isPref(k)) applyPref(k);
          else if (isNote(k)) noteChanged(k);
          else if (usesKey(k)) touched = true;
        }
      });
      await fs.setDoc(cloudRef, { progressi: out, aggiornato: fs.serverTimestamp() }, { merge: true });
      rawSet(CLOUD_UID, user.uid);
      rawSet(CLOUD_DIRTY, "[]");
      if (switched) {
        // la pagina mostra ancora le spunte dell'altro account: ricarico con quelle nuove
        try {
          sessionStorage.setItem(
            CLOUD_MSG,
            carry
              ? "Ora sei entrato con " + (user.email || "l'altro account") + ": le tue spunte e la Sessione sono state portate qui."
              : "Ora sei entrato con " + (user.email || "l'altro account") + ": vedi le sue spunte."
          );
        } catch (e) {}
        location.reload();
        return;
      }
      if (touched && redrawInPlace()) {
        toast("Accesso fatto: le spunte sono state unite con quelle del tuo account.");
      } else if (touched) {
        try {
          sessionStorage.setItem(
            CLOUD_MSG,
            "Accesso fatto: le spunte sono state unite con quelle del tuo account."
          );
        } catch (e) {}
        location.reload();
        return;
      } else toast("Accesso fatto: le spunte ora si salvano sul tuo account.");
    } else {
      await pushDirty();
    }
    listenCloud();
  }

  // aggiornamenti in tempo reale dagli altri dispositivi
  function listenCloud() {
    if (!cloudRef) return;
    let first = true;
    fbLoad().then(({ fs }) => {
      if (cloudUnsub) cloudUnsub();
      cloudUnsub = fs.onSnapshot(
        cloudRef,
        snap => {
          if (snap.metadata.hasPendingWrites) return;
          const remote = (snap.exists() && snap.data().progressi) || {};
          const dirty = new Set(dirtyList());
          const changed = [];
          for (const k in remote) {
            if (!isSynced(k) || dirty.has(k) || typeof remote[k] !== "string" || rawGet(k) === remote[k])
              continue;
            rawSet(k, remote[k]);
            changed.push(k);
          }
          changed.filter(isPref).forEach(applyPref);
          changed.filter(isNote).forEach(noteChanged);
          if (changed.some(k => !isPref(k) && usesKey(k))) remoteChanged(first);
          first = false;
        },
        () => {}
      );
    });
  }

  // Le pagine che sanno ridisegnarsi da sole (Home e Corsi) ascoltano "ua-cloud-changed" e chiamano
  // preventDefault(): così non serve ricaricare la pagina (niente salti e niente animazioni ripetute).
  function redrawInPlace() {
    const ev = new CustomEvent("ua-cloud-changed", { cancelable: true });
    window.dispatchEvent(ev);
    return ev.defaultPrevented;
  }
  // primo tocco, rotella o tasto: da qui in poi la pagina non si ricarica più da sola
  let touchedPage = false;
  ["touchstart", "pointerdown", "wheel", "keydown"].forEach(ev =>
    addEventListener(
      ev,
      () => {
        touchedPage = true;
      },
      { once: true, passive: true, capture: true }
    )
  );

  let reloadOnShow = false;
  function remoteChanged(first) {
    if (redrawInPlace()) return;
    // la pagina ha già disegnato le spunte vecchie: la ricarico, ma solo nei primi secondi e se non l'hai
    // ancora toccata (mai a metà di un quiz); altrimenti compare l'avviso con "Aggiorna"
    if (!IS_QUIZ && first && !touchedPage && Date.now() - T0 < 10000) {
      location.reload();
      return;
    }
    if (!IS_QUIZ && document.hidden) {
      reloadOnShow = true;
      return;
    }
    toast("Spunte aggiornate da un altro dispositivo.", "Aggiorna", () => location.reload());
  }
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && reloadOnShow) location.reload();
  });

  function onUser(user) {
    const prev = cloudUser;
    const switched = !!(prev && user && prev.uid !== user.uid);
    const carry = switched && Date.now() < carryUntil;
    carryUntil = 0;
    if (switched) {
      // cambio di account senza uscire: questo dispositivo non riceve più le notifiche dell'account di prima
      const t = lsGet(PUSH_TOKEN, null);
      if (t)
        fbLoad()
          .then(c =>
            c.fs.setDoc(
              c.fs.doc(c.db, "utenti", prev.uid),
              { dispositivi: { [t]: c.fs.deleteField() } },
              { merge: true }
            )
          )
          .catch(() => {});
      try {
        localStorage.removeItem(PUSH_LINK);
      } catch (e) {}
      // le spunte del browser sono già nell'account di prima: le tolgo, così il nuovo account parte dalle sue
      // (nessuna spunta passa da un account all'altro). Se si è scelto di portarle, restano e linkAccount le unisce.
      if (!carry) localSyncedKeys().forEach(rawDel);
      rawSet(CLOUD_DIRTY, "[]");
      rawDel(CLOUD_UID);
    }
    cloudUser = user || null;
    checkAdmin(cloudUser); // ruolo admin: news, notifiche delle segnalazioni nuove
    if (cloudUnsub) {
      cloudUnsub();
      cloudUnsub = null;
    }
    if (user) {
      rawSet(CLOUD_ON, "1");
      // con cosa si è entrati (Google o GitHub): lo dice il token. Serve per la riga sotto il nome e per la foto
      user
        .getIdTokenResult()
        .then(r => setSignedWith(r && r.signInProvider))
        .catch(() => {});
      setTimeout(() => pushLinkUser().catch(() => {}), 1500);
      linkAccount(user, switched, carry).catch(() =>
        toast(
          "Non riesco a raggiungere il tuo account. Le spunte restano salvate qui e si inviano appena torna la rete."
        )
      );
    } else {
      cloudRef = null;
      [CLOUD_ON, CLOUD_UID, CLOUD_DIRTY, CLOUD_PROV, CLOUD_GH, CLOUD_AV].forEach(rawDel);
    }
    paintAccount();
    if (ap && !ap.hidden) renderAccount();
    if (IS_NEWS_PAGE) paintNewsAdmin();
    // le pagine che chiedono l'accesso (es. la Sessione per creare o modificare il piano) si ridisegnano
    document.dispatchEvent(new Event("ua-account"));
  }

  // con cosa si accede: Google (mostra sempre la scelta dell'account, invece di entrare da solo con l'ultimo
  // usato) oppure GitHub. Il provider di GitHub va acceso nella console di Firebase (Authentication).
  const PROVIDERS = { google: "Google", github: "GitHub" };
  const PROV_ID = { google: "google.com", github: "github.com" };
  // dopo un accesso con GitHub: lo username arriva insieme al risultato
  function rememberGh(A, r) {
    try {
      const info = r && A.au.getAdditionalUserInfo(r);
      const gh = r && r.user && (r.user.providerData || []).find(p => p && p.providerId === "github.com");
      if (info && info.providerId === "github.com" && info.username && gh) saveGhLogin(gh.uid, info.username);
    } catch (e) {}
  }
  // segna con cosa si è entrati e ridisegna foto e Profilo, se è cambiato
  function setSignedWith(id) {
    if (!id || !/^(google|github)\.com$/.test(id) || rawGet(CLOUD_PROV) === id) return;
    rawSet(CLOUD_PROV, id);
    paintAccount();
    if (ap && !ap.hidden) renderAccount();
  }
  const providerOf = (A, prov) => {
    if (prov === "github") return new A.au.GithubAuthProvider();
    const p = new A.au.GoogleAuthProvider();
    p.setCustomParameters({ prompt: "select_account" });
    return p;
  };
  // messaggio per gli errori di accesso che non sono "finestra chiusa"
  const loginError = (code, prov, fallback) =>
    /network/.test(code)
      ? "Serve la connessione a internet. Riprova quando sei online."
      : /popup-blocked/.test(code)
        ? `Il browser ha bloccato la finestra di ${PROVIDERS[prov]}: consenti i popup per questo sito e riprova.`
        : /operation-not-allowed/.test(code)
          ? `L'accesso con ${PROVIDERS[prov]} non è ancora attivo. Usa Google, intanto.`
          : /account-exists-with-different-credential/.test(code)
            ? "Questa email è già usata con un altro accesso (per esempio Google): entra con quello."
            : /credential-already-in-use/.test(code)
              ? `Questo account ${PROVIDERS[prov]} è già collegato a un altro account del sito.`
            : /unauthorized-domain/.test(code)
              ? "Questo indirizzo non è autorizzato per l'accesso (impostazioni di Firebase)."
              : fallback;

  /* Stessa email già usata con l'altro accesso (es. dentro con Google, ora si prova GitHub): Firebase tiene un solo
     account per email e non ne crea un secondo. Allora si collega il nuovo accesso all'account che c'è già: se è
     quello con cui sei dentro, subito; se no, prima lo si conferma con l'altro accesso (una volta sola). Da lì si
     entra con Google o con GitHub e si trova lo stesso account, con le stesse spunte. Restituisce true se ha
     gestito l'errore (anche solo mostrando la richiesta di conferma). */
  async function linkExisting(A, e, prov, err, carry) {
    if (!err) return false;
    const P = prov === "github" ? A.au.GithubAuthProvider : A.au.GoogleAuthProvider;
    const cred = P.credentialFromError(e);
    if (!cred) return false;
    const email = (e.customData && e.customData.email) || "";
    const other = prov === "github" ? "google" : "github";
    const same = u => !!(u && u.email && email && u.email.toLowerCase() === email.toLowerCase());
    const say = m => {
      err.innerHTML = m;
      err.hidden = !m;
    };
    const done = () =>
      say(
        `<span class="ua-link-ok">Fatto: ${PROVIDERS[prov]} è collegato al tuo account. Ora puoi entrare con ${PROVIDERS[other]} o con ${PROVIDERS[prov]}.</span>`
      );
    const cur = A.auth.currentUser;
    if (same(cur)) {
      await A.au.linkWithCredential(cur, cred);
      done();
      return true;
    }
    say(
      `<span class="ua-link-ask">Questa email${email ? ` (${esc(email)})` : ""} ha già un account con ${PROVIDERS[other]}. Confermalo con ${PROVIDERS[other]}, una volta sola: poi ${PROVIDERS[prov]} viene collegato e potrai entrare con tutti e due.</span>
       <button type="button" class="ua-login-opt ua-link-confirm">${other === "github" ? GH_ICON : G_ICON}<span>Conferma con ${PROVIDERS[other]}</span></button>`
    );
    const b = err.querySelector(".ua-link-confirm");
    b.addEventListener("click", async () => {
      b.disabled = true;
      try {
        const p = providerOf(A, other);
        if (other === "google" && email) p.setCustomParameters({ prompt: "select_account", login_hint: email });
        carryUntil = carry ? Date.now() + 120000 : 0;
        const r = await A.au.signInWithPopup(A.auth, p);
        if (email && !same(r.user)) {
          say(
            `Hai scelto un account con un'altra email: ${PROVIDERS[prov]} non è stato collegato. Riprova scegliendo ${esc(email)}.`
          );
          return;
        }
        await A.au.linkWithCredential(r.user, cred);
        setSignedWith(PROV_ID[other]);
        done();
      } catch (e2) {
        carryUntil = 0;
        const c = (e2 && e2.code) || "";
        if (!/popup-closed-by-user|cancelled-popup-request|user-cancelled/.test(c))
          say(loginError(c, other, "Collegamento non riuscito. Riprova tra poco."));
        else b.disabled = false;
      }
    });
    return true;
  }

  /* "Accedi con un altro account": si sceglie un altro account (Google o GitHub) senza uscire prima.
     Le spunte di questo browser sono già salvate nell'account di prima: per non mescolarle con quelle del nuovo
     account, se l'account cambia davvero le spunte del browser lasciano il posto a quelle del nuovo (vedi onUser).
     Con carry = true ("Porta le mie spunte nel nuovo account") invece restano e vanno nel nuovo account, Sessione
     compresa (vedi linkAccount). Se si annulla o si sceglie lo stesso account, non cambia niente. */
  async function switchAccount(btn, err, carry, prov) {
    const say = m => {
      if (err) {
        err.innerHTML = m;
        err.hidden = !m;
      }
    };
    say("");
    if (btn) {
      btn.disabled = true;
    }
    let A = fbNow;
    try {
      await pushDirty();
      if (dirtyList().length) {
        say(
          "Alcune spunte non sono ancora salvate nel tuo account (manca la rete?). Riprova quando sei online."
        );
        return;
      }
      if (!A) A = await fbAuth();
      carryUntil = carry ? Date.now() + 120000 : 0;
      const before = cloudUser && cloudUser.uid;
      const r = await A.au.signInWithPopup(A.auth, providerOf(A, prov));
      rememberGh(A, r);
      setSignedWith(PROV_ID[prov || "google"]);
      // stesso account di prima (Google e GitHub collegati): niente da cambiare, ma lo si dice
      if (r && r.user && r.user.uid === before) {
        const e2 = ap && ap.querySelector('[data-sec="cambio"] .ua-acct-err');
        if (e2) {
          e2.innerHTML = `<span class="ua-link-ok">Ora sei dentro con ${PROVIDERS[prov || "google"]}: è lo stesso account di prima, perché Google e GitHub sono collegati.</span>`;
          e2.hidden = false;
        }
      }
    } catch (e) {
      carryUntil = 0;
      const code = (e && e.code) || "";
      if (A && /account-exists-with-different-credential/.test(code)) {
        try {
          if (await linkExisting(A, e, prov || "google", err, carry)) return;
        } catch (e2) {
          say(loginError((e2 && e2.code) || "", prov || "google", "Collegamento non riuscito. Riprova tra poco."));
          return;
        }
      }
      if (!/popup-closed-by-user|cancelled-popup-request|user-cancelled/.test(code))
        say(loginError(code, prov || "google", "Cambio account non riuscito. Riprova tra poco."));
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function signIn(btn, err, prov = "google") {
    const say = m => {
      err.innerHTML = m;
      err.hidden = !m;
    };
    say("");
    const orig = btn.innerHTML; // il pulsante può avere un'icona: dopo un errore torna com'era
    btn.disabled = true;
    btn.textContent = `Apro ${PROVIDERS[prov]}…`;
    const reset = () => {
      btn.disabled = false;
      btn.innerHTML = orig;
    };
    let A = fbNow;
    try {
      if (!A) A = await fbAuth();
      rememberGh(A, await A.au.signInWithPopup(A.auth, providerOf(A, prov)));
      setSignedWith(PROV_ID[prov]);
    } catch (e) {
      const code = (e && e.code) || "";
      if (A && /popup-blocked|operation-not-supported/.test(code)) {
        // finestra bloccata: si passa dalla pagina di Google o di GitHub
        rawSet(CLOUD_ON, "1");
        try {
          await A.au.signInWithRedirect(A.auth, providerOf(A, prov));
          return;
        } catch (e2) {}
      }
      reset();
      if (/popup-closed-by-user|cancelled-popup-request|user-cancelled/.test(code)) return;
      if (A && /account-exists-with-different-credential/.test(code)) {
        try {
          if (await linkExisting(A, e, prov, err, false)) return;
        } catch (e2) {
          say(loginError((e2 && e2.code) || "", prov, "Collegamento non riuscito. Riprova tra poco."));
          return;
        }
      }
      say(
        !A
          ? "Serve la connessione a internet per accedere. Riprova quando sei online."
          : loginError(code, prov, "Accesso non riuscito. Riprova tra poco.")
      );
    }
  }
  async function signOutNow() {
    try {
      concSignOut(); // parte 09b: il blocco di concentrazione in corso si ferma e il tempo fatto parte col resto
      await pushDirty();
      await pushUnlinkUser(lsGet(PUSH_TOKEN, null)).catch(() => {});
      const A = fbNow || (await fbAuth());
      await A.au.signOut(A.auth);
    } catch (e) {}
    onUser(null);
  }

  // con cosa si è entrati: quello segnato (se l'account lo ha davvero), se no il primo accesso collegato
  const signedWith = u => {
    const ids = ((u && u.providerData) || []).map(p => p && p.providerId).filter(Boolean);
    const id = rawGet(CLOUD_PROV);
    return ids.includes(id) ? id : ids.find(x => x === "google.com" || x === "github.com") || "google.com";
  };
  // foto dell'accesso usato: con GitHub quella di GitHub, con Google quella di Google. Il nome resta quello
  // dell'account (uguale con tutti e due gli accessi)
  const provData = u => ((u && u.providerData) || []).find(p => p && p.providerId === signedWith(u)) || {};
  // username di GitHub: si salva all'accesso (getAdditionalUserInfo); se manca, lo si chiede una volta a GitHub
  // dal suo id numerico (api.github.com/user/<id>, pubblico) e si ridisegna
  let ghAsked = "";
  const ghLogin = u => {
    const gh = ((u && u.providerData) || []).find(p => p && p.providerId === "github.com");
    if (!gh || !gh.uid) return "";
    let c = null;
    try {
      c = JSON.parse(rawGet(CLOUD_GH) || "null");
    } catch (e) {}
    if (c && c.id === gh.uid && c.login) return c.login;
    if (ghAsked !== gh.uid) {
      ghAsked = gh.uid;
      fetch(`https://api.github.com/user/${encodeURIComponent(gh.uid)}`)
        .then(r => (r.ok ? r.json() : null))
        .then(j => {
          if (j && j.login) saveGhLogin(gh.uid, j.login);
        })
        .catch(() => {});
    }
    return "";
  };
  function saveGhLogin(id, login) {
    if (!id || !login) return;
    rawSet(CLOUD_GH, JSON.stringify({ id: String(id), login: String(login) }));
    paintAccount();
    if (ap && !ap.hidden) renderAccount();
  }
  // nome mostrato: con GitHub lo username di GitHub, con Google il nome dell'account
  const nameOf = u =>
    (u && ((signedWith(u) === "github.com" && ghLogin(u)) || u.displayName || provData(u).displayName)) || "";
  const initialOf = u => esc(((u && (nameOf(u) || u.email)) || "?").trim().charAt(0).toUpperCase());
  const photoOf = u => {
    const candidates = [provData(u).photoURL, u && u.photoURL];
    if (u && Array.isArray(u.providerData)) u.providerData.forEach(p => p && candidates.push(p.photoURL));
    for (const value of candidates) {
      try {
        const photo = new URL(value);
        if (photo.protocol === "https:") return photo.href;
      } catch (e) {}
    }
    return "";
  };
  const avatarOf = (u, small = false) => {
    const photo = photoOf(u);
    return `<span class="ua-avatar${small ? " ua-avatar-sm" : ""}" aria-hidden="true"${photo ? ' style="position:relative;overflow:hidden"' : ""}>${initialOf(u)}${photo ? `<img src="${esc(photo)}" alt="" referrerpolicy="no-referrer" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:inherit">` : ""}</span>`;
  };
  function installAvatarFallbacks(root = document) {
    root
      .querySelectorAll(".ua-avatar img")
      .forEach(img => img.addEventListener("error", () => img.remove(), { once: true }));
  }
  function paintAccount() {
    // foto e iniziale dell'ultima volta: mentre Firebase carica (a ogni pagina) si mostra quella, non l'omino
    let saved = null;
    if (cloudUser) {
      saved = { a: avatarOf(cloudUser, true), w: nameOf(cloudUser) || cloudUser.email || "il tuo account" };
      if (rawGet(CLOUD_AV) !== JSON.stringify(saved)) rawSet(CLOUD_AV, JSON.stringify(saved));
    } else if (rawGet(CLOUD_ON) === "1") {
      try {
        saved = JSON.parse(rawGet(CLOUD_AV) || "null");
      } catch (e) {}
    } else rawDel(CLOUD_AV);
    document.querySelectorAll(".ua-open-sync").forEach(b => {
      if (saved && saved.a) {
        const who = saved.w || "il tuo account";
        const ic = b.querySelector(".ua-tab-ic") || b; // nella barra in basso la foto prende il posto dell'icona, la scritta resta
        if (ic.innerHTML !== saved.a) {
          ic.innerHTML = saved.a;
          installAvatarFallbacks(ic);
        }
        b.setAttribute("aria-label", `Profilo: accesso fatto come ${who}, spunte sincronizzate`);
        b.title = `Accesso fatto come ${who}`;
      } else {
        (b.querySelector(".ua-tab-ic") || b).innerHTML = ICON.user;
        b.setAttribute("aria-label", "Accedi: salva i tuoi progressi su tutti i dispositivi");
        b.title = "Accedi per salvare i progressi";
      }
    });
  }

  /* servizi UNISA: un solo elenco per i link a destra della barra in alto e per la tendina
     della colonna "Link esterni" in fondo alla home. Per aggiungere, togliere o cambiare un link basta modificare qui.
     "corto" è la scritta nella barra in alto, "t" e "x" il nome completo e la descrizione. */
  const SERVIZI = [
    {
      ic: "esse3",
      href: "https://esse3web.unisa.it/Root.do",
      t: "Esse3",
      corto: "Esse3",
      x: "Carriera, esami e prenotazioni"
    },
    {
      ic: "elearning",
      href: "https://elearning.informatica.unisa.it/el-platform/",
      t: "E-learning Informatica",
      corto: "E-learning",
      x: "Materiale e avvisi dei corsi"
    },
    {
      ic: "biblio",
      href: "https://www.biblioteche.unisa.it/chiedi-al-bibliotecario",
      t: "Biblioteca UNISA",
      corto: "Biblioteca",
      x: "Chiedi al bibliotecario"
    }
  ];
  // disegni delle icone: uno per ogni servizio
  const SERVIZI_IC = {
    esse3: '<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/>',
    elearning: '<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/>',
    biblio:
      '<path d="M2 5h6a4 4 0 0 1 4 4v11a3 3 0 0 0-3-3H2z"/><path d="M22 5h-6a4 4 0 0 0-4 4v11a3 3 0 0 1 3-3h7z"/>'
  };
  // barra in alto: 16 px e tratto 2, come le altre icone; fondo della home: 18 px e tratto 1.8, come le cartelle Drive
  const servIcon = (k, size = 16, stroke = 2) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SERVIZI_IC[k]}</svg>`;
  // home: riempie la tendina "Servizi UNISA" sotto le cartelle Drive (resta nascosta finché non è pronta)
  function buildServizi() {
    const box = document.querySelector("[data-ua-servizi]");
    if (!box) return;
    box.querySelector(".drives-sum .drive-s").textContent = SERVIZI.length + " link";
    box.querySelector(".drives-list").innerHTML = SERVIZI.map(
      s =>
        `<a class="drive uni" href="${s.href}" target="_blank" rel="noopener"><span class="drive-ic">${servIcon(s.ic, 18, 1.8)}</span><span class="drive-t">${s.t}</span><span class="drive-s">${s.x}</span><span class="drive-go" aria-hidden="true">↗</span></a>`
    ).join("");
    box.hidden = false;
  }

  /* tendina Profilo (accesso, aspetto, spunte): sopra la scheda Profilo su PC, dal basso su telefono */
  let ap = null,
    apTrigger = null;
  function buildAccountPanel() {
    ap = el("div", {
      class: "ua-np ua-ap",
      role: "dialog",
      "aria-modal": "false",
      "aria-label": "Profilo",
      hidden: ""
    });
    ap.innerHTML = `<div class="ua-np-veil"></div><div class="ua-np-box" tabindex="-1"><span class="ua-np-grip" aria-hidden="true"></span><div class="ua-np-in"></div></div>`;
    document.body.append(ap);
    ap.querySelector(".ua-np-veil").addEventListener("click", () => closeAccount());
    ap.addEventListener("click", e => {
      if (e.target.closest(".ua-np-close")) closeAccount();
    });
    sheetSwipe(ap.querySelector(".ua-np-box"), () => closeAccount());
  }
  // sezione apribile della tendina (I miei corsi, Lettura, Notifiche): una riga come il menu, che si apre sotto
  function apSection(id, ic, t, x, body) {
    return `<div class="ua-ap-sec" data-sec="${id}">
        <button type="button" class="ua-ap-item ua-ap-sec-b" aria-expanded="false" aria-controls="ua-ap-${id}"><span class="ua-nt-ic">${ic}</span><span class="ua-nt-txt"><b>${t}</b><span class="ua-ap-sec-x">${x}</span></span>${ICON.chev}</button>
        <div class="ua-ap-sec-in" id="ua-ap-${id}" hidden>${body}</div>
      </div>`;
  }
  function mineSummary() {
    const m = getMine();
    return m.length ? m.join(" · ") : "Tutti i corsi";
  }
  function readSummary() {
    const r = getRead();
    const t = READ_SIZES.find(([k]) => k === r.size)[1],
      l = READ_LINES.find(([k]) => k === r.lh)[1];
    return `Testo ${t.toLowerCase()} · interlinea ${l.toLowerCase()}`;
  }
  function notifSummary() {
    if (!notifSupported()) return "Non disponibili qui";
    if (Notification.permission === "denied") return "Bloccate nel browser";
    if (Notification.permission !== "granted" || !lsGet(NEWS_ON, false)) return "Spente su questo dispositivo";
    const p = getNotifPref(),
      st = sessState(),
      on = [];
    if (p.news) on.push("news");
    if (cloudUser && p.segn) on.push("segnalazioni");
    if (cloudUser && st && st.cfg.notify) on.push("promemoria");
    return on.length ? "Attive: " + on.join(", ") : "Attive, ma non hai scelto niente";
  }
  function paintSummaries() {
    if (!ap) return;
    const set = (id, x) => {
      const s = ap.querySelector(`[data-sec="${id}"] .ua-ap-sec-x`);
      if (s) s.textContent = x;
    };
    set("corsi", mineSummary());
    set("lettura", readSummary());
    set("notifiche", notifSummary());
    set("conc", concSummary());
  }
  function openSection(id, scroll) {
    const sec = ap && ap.querySelector(`[data-sec="${id}"]`);
    if (!sec) return;
    const b = sec.querySelector(".ua-ap-sec-b");
    b.setAttribute("aria-expanded", "true");
    sec.querySelector(".ua-ap-sec-in").hidden = false;
    if (!phone()) placeBox(ap.querySelector(".ua-np-box"), apTrigger);
    if (scroll) sec.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
  /* "Accedi" nel Profilo: una schermata per scegliere con quale account accedere, Google o GitHub. La usa anche la pagina Sessione: per crearla o modificarla serve l'accesso
     (window.uaApriProfilo("accedi")). Le stesse scelte, con switching = true, stanno nella tendina "Accedi con
     un altro account": chi ha già fatto l'accesso sceglie il nuovo account (Google o GitHub) senza uscire prima,
     e può portarci le sue spunte. */
  const G_ICON = `<svg class="ua-login-ic" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9h-4v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.4 14.4a7.2 7.2 0 0 1 0-4.7V6.6h-4a12 12 0 0 0 0 10.8l4-3z"/><path fill="#EA4335" d="M12 4.8c1.7 0 3.3.6 4.5 1.8l3.4-3.4A12 12 0 0 0 1.4 6.6l4 3.1C6.3 6.9 8.9 4.8 12 4.8z"/></svg>`;
  const GH_ICON = `<svg class="ua-login-ic" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.16-1.18 3.16-1.18.63 1.58.24 2.75.12 3.04.74.81 1.18 1.83 1.18 3.09 0 4.42-2.69 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5z"/></svg>`;
  // scelte di accesso (Google, GitHub); con switching anche "Porta le mie spunte nel nuovo account"
  function loginOptions(switching) {
    return `${
      switching
        ? `<label class="ua-login-carry"><input type="checkbox" class="ua-carry"><span><b>Porta le mie spunte nel nuovo account</b><small>Spunte, quiz, note, Sessione e impostazioni. Se il nuovo account ha già una Sessione, viene sostituita da questa.</small></span></label>`
        : ""
    }
        <button type="button" class="ua-login-opt ua-do-login" data-prov="google">${G_ICON}<span>Continua con Google</span></button>
        <button type="button" class="ua-login-opt ua-do-login" data-prov="github">${GH_ICON}<span>Continua con GitHub</span></button>
        <p class="ua-ap-p ua-acct-err" role="alert" hidden></p>
        <p class="ua-ap-note">${
          switching
            ? "Le spunte di questo account restano salvate. Se non le porti, nel nuovo account vedi solo le sue."
            : "Le spunte già presenti qui vengono unite a quelle del tuo account."
        }</p>`;
  }
  function wireLogin(root, switching) {
    const err = root.querySelector(".ua-acct-err");
    const carryBox = root.querySelector(".ua-carry");
    const btns = [...root.querySelectorAll(".ua-do-login")];
    btns.forEach(b =>
      b.addEventListener("click", () =>
        switching
          ? switchAccount(b, err, !!(carryBox && carryBox.checked), b.dataset.prov)
          : signIn(b, err, b.dataset.prov)
      )
    );
    return btns[0];
  }
  function showLogin() {
    if (!ap || cloudUser) return;
    const body = ap.querySelector(".ua-ap-body");
    body.innerHTML = `<div class="ua-login">
        <button type="button" class="ua-login-back">${ICON.chev}<span>Indietro</span></button>
        <h3>Con quale account vuoi accedere?</h3>
        ${loginOptions(false)}
      </div>`;
    const g = wireLogin(body, false);
    body.querySelector(".ua-login-back").addEventListener("click", renderAccount);
    g.focus({ preventScroll: true });
  }
  function renderAccount() {
    const u = cloudUser;
    const item = (cls, ic, t, x, href) => {
      const inner = `<span class="ua-nt-ic">${ic}</span><span class="ua-nt-txt"><b>${t}</b><span>${x}</span></span>`;
      return `<li>${href ? `<a class="ua-ap-item ${cls}" href="${href}">${inner}</a>` : `<button type="button" class="ua-ap-item ${cls}">${inner}</button>`}</li>`;
    };
    const top = u
      ? `<div class="ua-acct-box">${avatarOf(u)}
          <div class="ua-acct-who"><b>${esc(nameOf(u) || "Il tuo account")}</b><span class="ua-acct-prov">${
            signedWith(u) === "github.com" ? `${GH_ICON}Account GitHub` : `${G_ICON}Account Google`
          }</span></div></div>
        <p class="ua-ap-p"><span class="ua-acct-ok">Sincronizzate ✓</span> Spunte del piano di studio, dei quaderni, risultati dei quiz, tema e barra si aggiornano da soli su ogni dispositivo dove accedi.</p>`
      : `<p class="ua-ap-p">Accedi per ritrovare <b>le stesse spunte su PC e telefono</b>, sempre aggiornate, e per creare la tua Sessione d'esami. Ognuno vede solo le proprie.</p>
        <button type="button" class="ua-btn ua-btn-solid ua-btn-wide ua-do-choose">Accedi</button>`;
    ap.querySelector(".ua-np-in").innerHTML = `
      <div class="ua-np-head"><h2>Profilo</h2><button type="button" class="ua-np-close" aria-label="Chiudi">×</button></div>
      <div class="ua-ap-body">${top}</div>
      <div class="ua-ap-look"><b class="ua-ap-look-t">Matricola</b>
        <span class="ua-ap-look-l" id="ua-matr-t">Ultima cifra della matricola</span>
        <div class="ua-seg ua-matr-seg" role="radiogroup" aria-labelledby="ua-matr-t">${MATRICOLE.map(
          ([k, t]) =>
            `<button type="button" role="radio" data-matr="${k}" aria-checked="${getMatricola() === k}">${t}</button>`
        ).join("")}</div>
        <p class="ua-ap-note">Serve per Accompagnamento al lavoro: in home vedi le firme dei seminari della tua parità e il prossimo seminario.${u ? " Salvata sul tuo account." : ""}</p></div>
      <div class="ua-ap-look"><b class="ua-ap-look-t">Aspetto</b>
        <span class="ua-ap-look-l" id="ua-theme-t">Tema</span>
        <div class="ua-seg ua-theme-seg" role="radiogroup" aria-labelledby="ua-theme-t">${THEMES.map(
          ([k, t]) =>
            `<button type="button" role="radio" data-theme="${k}" aria-checked="${getTheme() === k}">${ICON[k]}${t}</button>`
        ).join("")}</div>
        <span class="ua-ap-look-l" id="ua-glass-t">Barra in basso</span>
        <div class="ua-seg ua-glass-seg" role="radiogroup" aria-labelledby="ua-glass-t">${GLASSES.map(
          ([k, t]) =>
            `<button type="button" role="radio" data-glass="${k}" aria-checked="${getGlass() === k}">${t}</button>`
        ).join("")}</div>
        <p class="ua-ap-note">${u ? "Tema e barra sono salvati sul tuo account: valgono su tutti i dispositivi dove accedi." : "Salvati su questo dispositivo. Accedi per averli uguali su tutti."}</p></div>
      ${apSection(
        "corsi",
        ICON.cap,
        "I miei corsi",
        mineSummary(),
        `<p class="ua-ap-note">Home, Corsi e Sessione mostrano prima questi. Se non ne scegli nessuno, vedi tutti i corsi.</p>
        <div class="ua-mine" role="group" aria-label="I miei corsi">${CORSI.map(
          c =>
            `<button type="button" class="ua-mine-c" style="--c:var(--ua-c-${esc(c.color)}, var(--ua-muted))" data-mine="${esc(c.code)}" aria-pressed="${getMine().includes(c.code)}"><b>${esc(c.code)}</b><span>${esc(c.name)}</span></button>`
        ).join("")}</div>`
      )}
      ${apSection(
        "lettura",
        ICON.read,
        "Lettura dei quaderni",
        readSummary(),
        `<span class="ua-ap-look-l" id="ua-read-size-t">Testo</span>
        <div class="ua-seg ua-read-size" role="radiogroup" aria-labelledby="ua-read-size-t">${READ_SIZES.map(
          ([k, t]) =>
            `<button type="button" role="radio" data-v="${k}" aria-checked="${getRead().size === k}">${t}</button>`
        ).join("")}</div>
        <span class="ua-ap-look-l" id="ua-read-lh-t">Interlinea</span>
        <div class="ua-seg ua-read-lh" role="radiogroup" aria-labelledby="ua-read-lh-t">${READ_LINES.map(
          ([k, t]) =>
            `<button type="button" role="radio" data-v="${k}" aria-checked="${getRead().lh === k}">${t}</button>`
        ).join("")}</div>
        <p class="ua-ap-note">Valgono nei quaderni. ${u ? "Salvate sul tuo account." : "Salvate su questo dispositivo."}</p>`
      )}
      ${apSection("conc", ICON.timer, "Concentrazione", concSummary(), concSection())}
      ${apSection("notifiche", ICON.bell, "Notifiche", notifSummary(), `<div data-ua-nt-full>${notifSection()}</div>`)}
      ${
        u
          ? apSection(
              "cambio",
              ICON.swap,
              "Accedi con un altro account",
              "Scegli tu: Google o GitHub",
              `<div class="ua-login">${loginOptions(true)}</div>`
            )
          : ""
      }
      <ul class="ua-ap-menu">
        ${item("ua-ap-report", ICON.bug, "Segnala un problema", "Qualcosa non va negli appunti o nel sito?", `${ROOT}segnalazioni.html`)}
      </ul>
      ${u ? `<button type="button" class="ua-np-all ua-do-logout">${ICON.logout}<span>Esci</span></button>` : ""}`;
    installAvatarFallbacks(ap);
    const choose = ap.querySelector(".ua-do-choose");
    if (choose) choose.addEventListener("click", () => showLogin());
    // "Accedi con un altro account": la tendina con Google, GitHub e "Porta le mie spunte"
    const cambio = ap.querySelector('[data-sec="cambio"] .ua-ap-sec-in');
    if (cambio) wireLogin(cambio, true);
    ap.querySelectorAll(".ua-theme-seg button").forEach(b =>
      b.addEventListener("click", () => setTheme(b.dataset.theme))
    );
    ap.querySelectorAll(".ua-glass-seg button").forEach(b =>
      b.addEventListener("click", () => setGlass(b.dataset.glass))
    );
    ap.querySelectorAll(".ua-matr-seg button").forEach(b =>
      b.addEventListener("click", () => {
        setMatricola(b.dataset.matr);
        ap.querySelectorAll(".ua-matr-seg button").forEach(x => x.setAttribute("aria-checked", String(x === b)));
      })
    );
    ap.querySelectorAll(".ua-ap-sec-b").forEach(b =>
      b.addEventListener("click", () => {
        const sec = b.closest(".ua-ap-sec");
        if (b.getAttribute("aria-expanded") === "true") {
          b.setAttribute("aria-expanded", "false");
          sec.querySelector(".ua-ap-sec-in").hidden = true;
        } else openSection(sec.dataset.sec, true);
      })
    );
    ap.querySelectorAll("[data-mine]").forEach(b =>
      b.addEventListener("click", () => {
        const on = b.getAttribute("aria-pressed") !== "true";
        b.setAttribute("aria-pressed", String(on));
        // nell'ordine di corsi.js, come nel resto del sito
        setMine(CORSI.map(c => c.code).filter(c => (c === b.dataset.mine ? on : getMine().includes(c))));
        paintSummaries();
      })
    );
    // durate della modalità concentrazione (parte 09b)
    ap.querySelectorAll(".ua-conc-seg button").forEach(b =>
      b.addEventListener("click", () => {
        setConcImp(b.dataset.k, Number(b.dataset.v));
        b.parentElement
          .querySelectorAll("button")
          .forEach(x => x.setAttribute("aria-checked", String(x === b)));
        paintSummaries();
      })
    );
    ap.querySelectorAll(".ua-read-size button").forEach(b =>
      b.addEventListener("click", () => {
        setRead({ size: b.dataset.v });
        paintSummaries();
      })
    );
    ap.querySelectorAll(".ua-read-lh button").forEach(b =>
      b.addEventListener("click", () => {
        setRead({ lh: b.dataset.v });
        paintSummaries();
      })
    );
    const out = ap.querySelector(".ua-do-logout");
    if (out)
      out.addEventListener("click", () => {
        out.disabled = true;
        signOutNow();
      });
  }
  let apJustOpened = false; // il clic che apre il pannello non deve anche chiuderlo (vedi il clic fuori, sotto)
  function openAccount(trigger) {
    apJustOpened = true;
    setTimeout(() => (apJustOpened = false));
    if (!cloudUser) fbAuth().catch(() => {}); // la libreria arriva mentre leggi: il tocco su "Accedi" apre subito Google
    if (!ap) buildAccountPanel();
    if (pal && !pal.hidden) closeSearch();
    apTrigger = trigger || document.querySelector(".ua-open-sync");
    renderAccount();
    ap.hidden = false;
    placeBox(ap.querySelector(".ua-np-box"), apTrigger);
    document.documentElement.classList.add("ua-sheet-open"); // telefono: la pagina dietro il pannello non scorre (vedi site.css)
    document.querySelectorAll(".ua-open-sync").forEach(b => b.setAttribute("aria-expanded", "true"));
    ap.querySelector(".ua-np-box").focus({ preventScroll: true });
  }
  // usata dalla home (scheda AL, "Scegli pari o dispari"): apre la tendina dalla scheda Profilo visibile
  // con una sezione (es. "notifiche") la apre già: la usano i collegamenti "Notifiche" delle pagine
  window.uaApriProfilo = section => {
    const t = [...document.querySelectorAll(".ua-open-sync")].find(b => b.offsetParent !== null);
    openAccount(t);
    if (section === "accedi") showLogin();
    else if (section) openSection(section, true);
  };
  function closeAccount(noFocus) {
    if (!ap || ap.hidden) return;
    ap.hidden = true;
    document.documentElement.classList.remove("ua-sheet-open");
    document.querySelectorAll(".ua-open-sync").forEach(b => b.setAttribute("aria-expanded", "false"));
    if (!noFocus && apTrigger && document.contains(apTrigger)) apTrigger.focus({ preventScroll: true });
  }
  // clic fuori dal pannello: si chiude. Non vale per il clic che lo ha appena aperto (es. "Accedi dal Profilo"
  // nella Sessione) né per un pulsante del pannello che ne cambia il contenuto (es. "Accedi", "Indietro"):
  // quel pulsante non è più nella pagina e sembrerebbe un clic fuori.
  document.addEventListener("click", e => {
    if (!ap || ap.hidden || phone() || apJustOpened || !e.target.isConnected) return;
    if (!e.target.closest(".ua-np-box, .ua-open-sync")) closeAccount(true);
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && ap && !ap.hidden) {
      e.preventDefault();
      closeAccount();
    }
  });
  window.addEventListener("resize", () => {
    if (ap && !ap.hidden) placeBox(ap.querySelector(".ua-np-box"), apTrigger);
  });
  window.addEventListener(
    "scroll",
    () => {
      if (ap && !ap.hidden && !phone()) closeAccount(true);
    },
    { passive: true }
  );

  /* avviso breve in basso */
  let toastEl = null,
    toastTimer = null;
  function toast(msg, action, onAction) {
    if (!toastEl) {
      toastEl = el("div", { class: "ua-toast", role: "status" });
      document.body.append(toastEl);
    }
    toastEl.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button" class="ua-toast-act">${esc(action)}</button>` : ""}<button type="button" class="ua-toast-x" aria-label="Chiudi">×</button>`;
    const hide = () => {
      toastEl.classList.remove("is-on");
    };
    toastEl.querySelector(".ua-toast-x").addEventListener("click", hide);
    if (action)
      toastEl.querySelector(".ua-toast-act").addEventListener("click", () => {
        hide();
        onAction();
      });
    requestAnimationFrame(() => toastEl.classList.add("is-on"));
    clearTimeout(toastTimer);
    if (!action) toastTimer = setTimeout(hide, 5000);
  }

  function startCloud() {
    watchStorage();
    if (cloudOn()) fbAuth().catch(() => {});
    let msg = null;
    try {
      msg = sessionStorage.getItem(CLOUD_MSG);
      sessionStorage.removeItem(CLOUD_MSG);
    } catch (e) {}
    if (msg) setTimeout(() => toast(msg), 400);
  }

