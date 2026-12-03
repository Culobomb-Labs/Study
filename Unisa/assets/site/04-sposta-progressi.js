  /* site.js · parte 04: sposta i progressi tra dispositivi (link e QR, senza account). */
  /* ---------------- sposta i progressi tra dispositivi ----------------
     Le spunte (piano di studio, capitoli fatti) stanno nel browser. Qui le impacchettiamo
     in un link /QR: aprendolo sull'altro dispositivo vengono copiate lì. */
  const SKIP_KEYS = [THEME_KEY, GLASS_KEY]; // preferenze, non spunte: non vanno nel link "Sposta le spunte"
  const b64 = s =>
    btoa(unescape(encodeURIComponent(s)))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  const unb64 = s => decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/"))));

  function collectProgress() {
    const data = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (SKIP_KEYS.includes(k)) continue;
        let v = localStorage.getItem(k);
        try {
          // togliamo le caselle non spuntate: il link resta corto
          const o = JSON.parse(v);
          if (o && typeof o === "object" && !Array.isArray(o)) {
            for (const x in o) if (o[x] === false) delete o[x];
            v = JSON.stringify(o);
          }
        } catch (e) {}
        data[k] = v;
      }
    } catch (e) {}
    return data;
  }
  const countChecks = data =>
    Object.values(data).reduce((n, v) => {
      try {
        const o = JSON.parse(v);
        if (o && typeof o === "object") return n + Object.values(o).filter(x => x === true).length;
      } catch (e) {}
      return n;
    }, 0);

  let sync;
  function buildSyncDialog() {
    sync = el("div", {
      class: "ua-pal ua-sync",
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": "ua-sync-t",
      hidden: ""
    });
    sync.innerHTML = `<div class="ua-veil"></div><div class="ua-panel ua-sync-panel"><div class="ua-sync-body"></div></div>`;
    document.body.append(sync);
    sync.querySelector(".ua-veil").addEventListener("click", closeSync);
    sync.addEventListener("keydown", e => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeSync();
      }
    });
  }
  function showSync(html) {
    lastFocus = document.activeElement;
    sync.querySelector(".ua-sync-body").innerHTML = html;
    sync.hidden = false;
    document.documentElement.style.overflow = "hidden";
    const f = sync.querySelector("[data-focus]") || sync.querySelector("button");
    if (f) f.focus();
    sync.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", closeSync));
  }
  function closeSync() {
    sync.hidden = true;
    document.documentElement.style.overflow = "";
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function loadQrLib() {
    if (window.qrcode) return Promise.resolve(window.qrcode);
    return new Promise((ok, ko) => {
      const s = el("script", { src: ROOT + "assets/qrcode.min.js" });
      s.onload = () => ok(window.qrcode);
      s.onerror = ko;
      document.head.append(s);
    });
  }

  /* Il link/QR porta solo le spunte (le chiavi progressKey di corsi.js), e solo quelle messe:
     { chiave: ["id1","id2",…] }. Così resta abbastanza corto per un QR.
     I link vecchi (tutto il contenuto del browser) si possono ancora importare. */
  function exportData() {
    const out = {};
    PROGRESS_KEYS.forEach(k => {
      try {
        const o = JSON.parse(localStorage.getItem(k) || "null");
        if (o && typeof o === "object") {
          const on = Object.keys(o).filter(x => o[x] === true);
          if (on.length) out[k] = on;
        }
      } catch (e) {}
    });
    return out;
  }
  const exportCount = d => Object.values(d).reduce((n, v) => n + (Array.isArray(v) ? v.length : 0), 0);
  function exportLink() {
    const d = exportData();
    return {
      n: exportCount(d),
      link: new URL(ROOT + "index.html", location.href).href + "#sync=" + b64(JSON.stringify({ v: 2, s: d }))
    };
  }
  function fillExport(box) {
    const { n, link } = exportLink();
    box.innerHTML = `<p class="ua-ap-p">${n ? `Su questo dispositivo hai <b>${n}</b> ${n === 1 ? "spunta" : "spunte"} (piano di studio e capitoli fatti).` : "Su questo dispositivo non hai ancora spunte da spostare."}
        Inquadra il codice con la fotocamera dell'altro dispositivo, oppure copia il link e aprilo lì.</p>
      <div class="ua-qr ua-ap-qr" aria-label="Codice QR con le tue spunte"><span class="ua-qr-wait">Preparo il codice…</span></div>
      <div class="ua-sync-row">
        <input class="ua-sync-link" readonly value="${esc(link)}" aria-label="Link con le spunte">
        <button type="button" class="ua-btn ua-sync-copy">Copia link</button>
      </div>
      <p class="ua-ap-note">Sull'altro dispositivo le spunte vengono <b>sostituite</b> con queste. Il link contiene solo le spunte, niente dati personali.</p>`;
    const copy = box.querySelector(".ua-sync-copy"),
      inp = box.querySelector(".ua-sync-link");
    copy.addEventListener("click", () => {
      const done = () => {
        copy.textContent = "Copiato ✓";
        setTimeout(() => (copy.textContent = "Copia link"), 1800);
      };
      (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(done).catch(() => {
        inp.select();
        try {
          document.execCommand("copy");
          done();
        } catch (e) {}
      });
    });
    inp.addEventListener("focus", () => inp.select());
    const q = box.querySelector(".ua-qr");
    loadQrLib()
      .then(qrcode => {
        const qr = qrcode(0, "L");
        qr.addData(link);
        qr.make();
        q.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
      })
      .catch(() => {
        q.innerHTML = '<span class="ua-qr-wait">Troppe spunte per un QR: usa “Copia link”.</span>';
      });
  }

  function checkImport() {
    const m = location.hash.match(/^#sync=([A-Za-z0-9_-]+)/);
    if (!m) return;
    let data;
    try {
      data = JSON.parse(unb64(m[1]));
    } catch (e) {
      data = null;
    }
    history.replaceState(null, "", location.pathname + location.search);
    if (!data || typeof data !== "object") {
      showSync(
        `<h2 class="ua-sync-t" id="ua-sync-t">Link non valido</h2><p class="ua-sync-p">Il link dei progressi è incompleto. Rigeneralo dall'altro dispositivo e riprova.</p><div class="ua-sync-actions"><button type="button" class="ua-btn" data-close data-focus>Chiudi</button></div>`
      );
      return;
    }
    if (data.v === 2 && data.s && typeof data.s === "object") {
      // formato nuovo: { chiave: [id spuntati] }
      const conv = {};
      for (const k in data.s)
        if (Array.isArray(data.s[k])) {
          const o = {};
          data.s[k].forEach(id => (o[id] = true));
          conv[k] = JSON.stringify(o);
        }
      data = conv;
    }
    const n = countChecks(data),
      here = countChecks(collectProgress());
    showSync(`<h2 class="ua-sync-t" id="ua-sync-t">Importare i progressi?</h2>
      <p class="ua-sync-p">Il link contiene <b>${n}</b> ${n === 1 ? "spunta" : "spunte"}. ${here ? `Su questo dispositivo ne hai ${here}: verranno sostituite.` : ""}</p>
      <div class="ua-sync-actions"><button type="button" class="ua-btn" data-close>Annulla</button><button type="button" class="ua-btn ua-btn-solid ua-do-import" data-focus>Importa</button></div>`);
    sync.querySelector(".ua-do-import").addEventListener("click", () => {
      try {
        for (const k in data)
          if (!SKIP_KEYS.includes(k) && typeof data[k] === "string") localStorage.setItem(k, data[k]);
      } catch (e) {}
      showSync(
        `<h2 class="ua-sync-t" id="ua-sync-t">Fatto ✓</h2><p class="ua-sync-p">Progressi importati. Apri il piano di studio o i quaderni: trovi le stesse spunte dell'altro dispositivo.</p><div class="ua-sync-actions"><button type="button" class="ua-btn ua-btn-solid" data-close data-focus>Ok</button></div>`
      );
    });
  }

