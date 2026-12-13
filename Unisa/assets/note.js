/* Studium (Appunti Unisa) · note ed evidenziatore dei quaderni.
   Lo carica site.js solo nei quaderni, con data-key (la chiave in cui salvare) e data-doc (il nome del quaderno).

   Come si usa: selezioni del testo in un capitolo → compare una barretta con quattro colori e "Nota".
   Toccando una parte evidenziata la cambi, ci scrivi una nota o la togli. "Le mie note" (in copertina)
   le elenca tutte, capitolo per capitolo.

   Dove si salvano: localStorage["ua-note-…"] = { v: 1, items: { <id>: { s, t, p, c, n, at } } }
     s = id del capitolo (<section class="ch" id="…">), t = testo evidenziato, p = le 30 lettere prima
     (per ritrovare il punto giusto se lo stesso testo compare più volte), c = colore, n = nota, at = quando.
   Con l'accesso Google la chiave si sincronizza come le spunte (vedi isNote in site.js): quando arriva
   da un altro dispositivo, site.js manda l'evento "ua-note-changed" e qui si ridisegna tutto.
   Se il quaderno cambia e un testo evidenziato non c'è più, la nota resta nell'elenco ("testo non trovato"). */
(function () {
  "use strict";
  const me = document.currentScript;
  const KEY = me && me.dataset.key;
  if (!KEY || window.__uaNote) return;
  window.__uaNote = true;

  const COLORS = [
    ["giallo", "Giallo"],
    ["verde", "Verde"],
    ["azzurro", "Azzurro"],
    ["rosa", "Rosa"]
  ];
  const PRE = 30; // lettere prima del testo evidenziato, per ritrovarlo
  const MAX_NOTE = 1000;
  const esc = s =>
    String(s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  /* ---------------- dati ---------------- */
  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY));
      return d && d.items ? d : { v: 1, items: {} };
    } catch (e) {
      return { v: 1, items: {} };
    }
  }
  function save(d) {
    try {
      if (Object.keys(d.items).length) localStorage.setItem(KEY, JSON.stringify(d));
      else localStorage.removeItem(KEY);
    } catch (e) {}
  }
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  /* ---------------- testo dei capitoli ---------------- */
  // tutti i nodi di testo di un capitolo, nell'ordine (le evidenziature non cambiano il testo)
  function textNodes(sec) {
    const out = [],
      w = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) out.push(n);
    return out;
  }
  // posizione (in lettere dall'inizio del capitolo) di un punto di un Range
  function offsetOf(sec, node, off) {
    const r = document.createRange();
    r.setStart(sec, 0);
    r.setEnd(node, off);
    return r.toString().length;
  }
  // dove si trova un'evidenziatura nel testo del capitolo (inizio, fine), oppure null
  function locate(sec, it) {
    const all = sec.textContent;
    let i = it.p ? all.indexOf(it.p + it.t) : -1;
    if (i >= 0) i += it.p.length;
    else i = all.indexOf(it.t);
    return i < 0 ? null : [i, i + it.t.length];
  }
  // avvolge le lettere [a, b) del capitolo in <mark>, un pezzo per ogni nodo di testo
  function wrap(sec, a, b, id, it) {
    let pos = 0;
    const marks = [];
    for (const n of textNodes(sec)) {
      const len = n.data.length,
        s = Math.max(a, pos),
        e = Math.min(b, pos + len);
      if (s < e && n.data.slice(s - pos, e - pos).trim() !== "" && !n.parentNode.closest("svg")) {
        let t = n;
        if (s > pos) t = t.splitText(s - pos);
        if (e < pos + len) t.splitText(e - s);
        const m = document.createElement("mark");
        m.className = "ua-hl ua-hl-" + it.c + (it.n ? " has-note" : "");
        m.dataset.hl = id;
        t.parentNode.insertBefore(m, t);
        m.append(t);
        marks.push(m);
      }
      pos += len;
      if (pos >= b) break;
    }
    if (marks.length) {
      marks[marks.length - 1].classList.add("ua-hl-end");
      if (it.n) marks[marks.length - 1].title = it.n;
    }
    return marks.length > 0;
  }
  function unwrapAll() {
    document.querySelectorAll("mark.ua-hl").forEach(m => {
      const p = m.parentNode;
      while (m.firstChild) p.insertBefore(m.firstChild, m);
      p.removeChild(m);
      p.normalize();
    });
  }
  let missing = new Set(); // evidenziature il cui testo non c'è più
  function paint() {
    unwrapAll();
    missing = new Set();
    const d = load();
    // dalla più lunga alla più corta: così le più piccole finiscono dentro le più grandi
    Object.entries(d.items)
      .sort((x, y) => y[1].t.length - x[1].t.length)
      .forEach(([id, it]) => {
        const sec = document.getElementById(it.s);
        const at = sec && sec.matches("section.ch") ? locate(sec, it) : null;
        if (!at || !wrap(sec, at[0], at[1], id, it)) missing.add(id);
      });
    paintOpener();
  }

  /* ---------------- barretta sulla selezione ---------------- */
  const bar = document.createElement("div");
  bar.className = "ua-hlbar";
  bar.setAttribute("role", "toolbar");
  bar.setAttribute("aria-label", "Evidenzia");
  bar.hidden = true;
  bar.innerHTML =
    COLORS.map(
      ([k, t]) =>
        `<button type="button" class="ua-hlc ua-hlc-${k}" data-c="${k}" aria-label="Evidenzia in ${t.toLowerCase()}"></button>`
    ).join("") + `<button type="button" class="ua-hlbar-note" data-c="nota">Nota</button>`;
  document.body.append(bar);
  // il tocco sui pulsanti non deve togliere la selezione
  bar.addEventListener("pointerdown", e => e.preventDefault());
  bar.addEventListener("mousedown", e => e.preventDefault());

  let pending = null; // { sec, a, b, t, p }
  function selectionInfo() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const r = sel.getRangeAt(0);
    const sa = (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentNode).closest(
      "section.ch"
    );
    const sb = (r.endContainer.nodeType === 1 ? r.endContainer : r.endContainer.parentNode).closest(
      "section.ch"
    );
    if (!sa || sa !== sb || !sa.id) return null;
    if (
      (r.commonAncestorContainer.nodeType === 1
        ? r.commonAncestorContainer
        : r.commonAncestorContainer.parentNode
      ).closest("input, textarea, button, svg, .ua-hlbar, .ua-hlpop")
    )
      return null;
    let a = offsetOf(sa, r.startContainer, r.startOffset),
      b = offsetOf(sa, r.endContainer, r.endOffset);
    const all = sa.textContent;
    // niente spazi ai bordi, e parole intere (una selezione a metà parola si allarga fino alla parola intera)
    while (a < b && /\s/.test(all[a])) a++;
    while (b > a && /\s/.test(all[b - 1])) b--;
    const letter = ch => !!ch && /[\p{L}\p{N}]/u.test(ch);
    while (a > 0 && letter(all[a - 1]) && letter(all[a])) a--;
    while (b < all.length && letter(all[b]) && letter(all[b - 1])) b++;
    if (b - a < 2) return null;
    return {
      sec: sa,
      a,
      b,
      t: all.slice(a, b),
      p: all.slice(Math.max(0, a - PRE), a),
      rect: r.getBoundingClientRect()
    };
  }
  const touch = matchMedia("(pointer: coarse)").matches;
  function showBar() {
    pending = selectionInfo();
    if (!pending) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    const r = pending.rect,
      w = bar.offsetWidth,
      h = bar.offsetHeight;
    // su telefono sotto la selezione (sopra c'è il menu del sistema), su PC sopra
    let top = touch ? r.bottom + 12 : r.top - h - 10;
    if (top < 60) top = r.bottom + 12;
    if (top + h > innerHeight - 90) top = Math.max(60, r.top - h - 10);
    const left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8);
    bar.style.top = top + scrollY + "px";
    bar.style.left = left + scrollX + "px";
  }
  let selTimer = null;
  document.addEventListener("selectionchange", () => {
    clearTimeout(selTimer);
    selTimer = setTimeout(showBar, touch ? 350 : 120);
  });
  addEventListener("resize", () => (bar.hidden = true));

  function create(color, withNote) {
    if (!pending) return;
    const d = load(),
      id = newId();
    d.items[id] = { s: pending.sec.id, t: pending.t, p: pending.p, c: color, n: "", at: Date.now() };
    save(d);
    window.getSelection().removeAllRanges();
    bar.hidden = true;
    pending = null;
    paint();
    if (withNote) {
      const m = document.querySelector(`mark[data-hl="${id}"]`);
      if (m) openPop(id, m, true);
    }
  }
  bar.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    e.stopPropagation(); // se no lo stesso tocco chiuderebbe subito il riquadro della nota appena aperto
    if (b.dataset.c === "nota") create("giallo", true);
    else create(b.dataset.c, false);
  });

  /* ---------------- riquadro di un'evidenziatura ---------------- */
  const pop = document.createElement("div");
  pop.className = "ua-hlpop";
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", "Evidenziatura");
  pop.hidden = true;
  document.body.append(pop);
  let popId = null;
  function openPop(id, anchor, edit) {
    const it = load().items[id];
    if (!it) return;
    popId = id;
    pop.innerHTML = `<div class="ua-hlpop-cs">${COLORS.map(
      ([k, t]) =>
        `<button type="button" class="ua-hlc ua-hlc-${k}" data-c="${k}" aria-label="${t}" aria-pressed="${it.c === k}"></button>`
    ).join(
      ""
    )}<button type="button" class="ua-hlpop-del" aria-label="Togli l'evidenziatura">Togli</button></div>
      <label class="ua-hlpop-l"><span>Nota</span><textarea maxlength="${MAX_NOTE}" rows="3" placeholder="Scrivi una nota su questo punto…">${esc(it.n)}</textarea></label>
      <div class="ua-hlpop-ft"><span class="ua-hlpop-saved" aria-live="polite"></span><button type="button" class="ua-hlpop-ok">Fatto</button></div>`;
    pop.hidden = false;
    const r = anchor.getBoundingClientRect(),
      w = pop.offsetWidth,
      h = pop.offsetHeight;
    let top = r.bottom + 10;
    if (top + h > innerHeight - 90) top = Math.max(60, r.top - h - 10);
    pop.style.top = top + scrollY + "px";
    pop.style.left = Math.min(Math.max(8, r.left), innerWidth - w - 8) + scrollX + "px";
    const ta = pop.querySelector("textarea");
    if (edit) ta.focus({ preventScroll: true });
  }
  function closePop() {
    if (pop.hidden) return;
    const ta = pop.querySelector("textarea");
    if (ta && popId) setNote(popId, ta.value);
    pop.hidden = true;
    popId = null;
  }
  function setNote(id, text) {
    const d = load(),
      it = d.items[id];
    if (!it) return;
    const n = text.trim().slice(0, MAX_NOTE);
    if (n === it.n) return;
    it.n = n;
    save(d);
    document.querySelectorAll(`mark[data-hl="${id}"]`).forEach(m => m.classList.toggle("has-note", !!n));
    const last = [...document.querySelectorAll(`mark[data-hl="${id}"]`)].pop();
    if (last) last.title = n;
    paintOpener();
  }
  pop.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b || !popId) return;
    const d = load(),
      it = d.items[popId];
    if (!it) return;
    if (b.dataset.c) {
      it.c = b.dataset.c;
      save(d);
      document.querySelectorAll(`mark[data-hl="${popId}"]`).forEach(m => {
        m.className = m.className.replace(/ua-hl-(giallo|verde|azzurro|rosa)/, "ua-hl-" + it.c);
      });
      pop.querySelectorAll("[data-c]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    } else if (b.classList.contains("ua-hlpop-del")) {
      delete d.items[popId];
      save(d);
      pop.hidden = true;
      popId = null;
      paint();
    } else if (b.classList.contains("ua-hlpop-ok")) closePop();
  });
  let noteTimer = null;
  pop.addEventListener("input", e => {
    if (!e.target.matches("textarea")) return;
    clearTimeout(noteTimer);
    const id = popId,
      v = e.target.value;
    noteTimer = setTimeout(() => {
      setNote(id, v);
      const s = pop.querySelector(".ua-hlpop-saved");
      if (s) s.textContent = "Salvata";
    }, 600);
  });
  document.addEventListener("click", e => {
    const m = e.target.closest && e.target.closest("mark.ua-hl");
    if (m && !window.getSelection().toString()) {
      e.preventDefault();
      closePop();
      openPop(m.dataset.hl, m, false);
      return;
    }
    if (!pop.hidden && !e.target.closest(".ua-hlpop")) closePop();
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      closePop();
      bar.hidden = true;
    }
  });

  /* ---------------- "Le mie note" ---------------- */
  const opener = document.createElement("button");
  opener.type = "button";
  opener.className = "ua-notes-open";
  opener.hidden = true;
  const cover = document.querySelector(".cover") || document.querySelector("main");
  if (cover) cover.append(opener);
  function paintOpener() {
    const n = Object.keys(load().items).length;
    opener.hidden = !n;
    opener.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h16v12l-4 4H4z"/><path d="M16 20v-4h4"/><path d="M8 9h8M8 13h5"/></svg>Le mie note <b>${n}</b>`;
  }
  const list = document.createElement("div");
  list.className = "ua-notes";
  list.setAttribute("role", "dialog");
  list.setAttribute("aria-modal", "true");
  list.setAttribute("aria-label", "Le mie note");
  list.hidden = true;
  document.body.append(list);
  function openList() {
    const d = load(),
      by = new Map();
    document.querySelectorAll("section.ch[id]").forEach(s => by.set(s.id, { s, items: [] }));
    const lost = [];
    Object.entries(d.items)
      .sort((x, y) => x[1].at - y[1].at)
      .forEach(([id, it]) => {
        if (missing.has(id) || !by.has(it.s)) lost.push([id, it]);
        else by.get(it.s).items.push([id, it]);
      });
    // nell'ordine in cui compaiono nel capitolo
    const posOf = id => {
      const m = document.querySelector(`mark[data-hl="${id}"]`);
      return m ? m.getBoundingClientRect().top + scrollY : 0;
    };
    const item = ([id, it], gone) =>
      `<li class="ua-notes-it"><${gone ? "div" : `a href="#" data-go="${id}"`} class="ua-notes-q ua-hl-${it.c}">${esc(it.t.length > 220 ? it.t.slice(0, 219) + "…" : it.t)}</${gone ? "div" : "a"}>${it.n ? `<p class="ua-notes-n">${esc(it.n)}</p>` : ""}${gone ? `<p class="ua-notes-lost">Testo non trovato: il quaderno è cambiato. <button type="button" data-del="${id}">Elimina</button></p>` : ""}</li>`;
    const groups = [...by.values()]
      .filter(g => g.items.length)
      .map(g => {
        const num = (g.s.querySelector(".ch-num") || {}).textContent || "";
        const t = g.s.dataset.t || (g.s.querySelector("h2") || {}).textContent || g.s.id;
        return `<section><h3>${num ? `<span>${esc(num.trim())}</span>` : ""}${esc(t)}</h3><ul>${g.items
          .sort((x, y) => posOf(x[0]) - posOf(y[0]))
          .map(x => item(x, false))
          .join("")}</ul></section>`;
      })
      .join("");
    list.innerHTML = `<div class="ua-notes-veil"></div><div class="ua-notes-box" tabindex="-1">
        <div class="ua-notes-head"><h2>Le mie note</h2><button type="button" class="ua-notes-x" aria-label="Chiudi">×</button></div>
        <p class="ua-notes-tip">Seleziona del testo in un capitolo per evidenziarlo o scriverci una nota.</p>
        ${groups}${lost.length ? `<section><h3>Non più nel quaderno</h3><ul>${lost.map(x => item(x, true)).join("")}</ul></section>` : ""}
      </div>`;
    list.hidden = false;
    document.documentElement.classList.add("ua-sheet-open");
    list.querySelector(".ua-notes-box").focus({ preventScroll: true });
  }
  function closeList() {
    list.hidden = true;
    document.documentElement.classList.remove("ua-sheet-open");
  }
  opener.addEventListener("click", openList);
  list.addEventListener("click", e => {
    if (e.target.closest(".ua-notes-x, .ua-notes-veil")) return closeList();
    const go = e.target.closest("[data-go]");
    if (go) {
      e.preventDefault();
      closeList();
      const m = document.querySelector(`mark[data-hl="${go.dataset.go}"]`);
      if (m) {
        // i capitoli chiusi (details) si aprono prima di scorrere
        for (let p = m.parentElement; p; p = p.parentElement) if (p.tagName === "DETAILS") p.open = true;
        // window.uaJump (site.js) corregge il salto mentre i capitoli si disegnano
        if (window.uaJump) window.uaJump(m, "center");
        else m.scrollIntoView({ block: "center", behavior: "smooth" });
        document.querySelectorAll(`mark[data-hl="${go.dataset.go}"]`).forEach(x => {
          x.classList.remove("ua-hl-flash");
          void x.offsetWidth;
          x.classList.add("ua-hl-flash");
        });
      }
      return;
    }
    const del = e.target.closest("[data-del]");
    if (del) {
      const d = load();
      delete d.items[del.dataset.del];
      save(d);
      paint();
      openList();
    }
  });
  list.addEventListener("keydown", e => {
    if (e.key === "Escape") closeList();
  });

  /* ---------------- avvio ---------------- */
  window.addEventListener("ua-note-changed", e => {
    if (e.detail !== KEY) return;
    closePop();
    paint();
    if (!list.hidden) openList();
  });
  window.addEventListener("storage", e => {
    if (e.key === KEY) paint();
  });
  paint();
})();
