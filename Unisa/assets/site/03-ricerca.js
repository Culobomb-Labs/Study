  /* site.js · parte 03: ricerca nel testo di tutti gli appunti (Ctrl/Cmd + K). */
  /* ---------------- ricerca ---------------- */
  let pal,
    input,
    results,
    index = null,
    loading = null,
    sel = 0,
    items = [],
    lastFocus = null;

  function buildPalette() {
    pal = el("div", {
      class: "ua-pal",
      role: "dialog",
      "aria-modal": "true",
      "aria-label": "Cerca negli appunti",
      hidden: ""
    });
    pal.innerHTML = `<div class="ua-veil"></div>
      <div class="ua-panel">
        <div class="ua-np-head ua-pal-head"><h2 class="ua-pal-t">Cerca</h2><button type="button" class="ua-np-close ua-close" aria-label="Chiudi">×</button></div>
        <label class="ua-field">${ICON.search}
          <input type="search" id="ua-q" placeholder="es. spirale, deadlock, intent…" autocomplete="off" spellcheck="false" aria-controls="ua-res" aria-autocomplete="list"></label>
        <div class="ua-results" id="ua-res" role="listbox" aria-label="Risultati"></div>
        <div class="ua-foot"><span><span class="ua-kbd">↑</span><span class="ua-kbd">↓</span> scegli</span><span><span class="ua-kbd">↵</span> apri</span><span><span class="ua-kbd">esc</span> chiudi</span></div>
      </div>`;
    document.body.append(pal);
    input = pal.querySelector("input");
    results = pal.querySelector(".ua-results");
    pal.querySelector(".ua-veil").addEventListener("click", closeSearch);
    pal.querySelector(".ua-close").addEventListener("click", closeSearch);
    input.addEventListener("input", () => {
      sel = 0;
      render();
    });
    input.addEventListener("keydown", e => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        move(1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        move(-1);
      } else if (e.key === "Enter") {
        e.preventDefault();
        const a = items[sel];
        if (a) go(a);
      }
    });
    pal.addEventListener("keydown", e => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeSearch();
      }
      if (e.key === "Tab") {
        e.preventDefault();
        input.focus();
      }
    });
  }

  function loadIndex() {
    if (index) return Promise.resolve(index);
    if (!loading)
      loading = fetch(ROOT + "search-index.json")
        .then(r => (r.ok ? r.json() : null))
        .then(j => {
          if (!j) return null;
          j.secs.forEach(s => {
            s._t = norm(s.t);
            s._x = norm(s.x);
          });
          return (index = j);
        })
        .catch(() => null);
    return loading;
  }

  function openSearch(prefill) {
    lastFocus = document.activeElement;
    pal.hidden = false;
    document.documentElement.style.overflow = "hidden";
    if (typeof prefill === "string") input.value = prefill;
    input.focus();
    input.select();
    sel = 0;
    render();
    loadIndex().then(() => render());
  }
  function closeSearch() {
    pal.hidden = true;
    document.documentElement.style.overflow = "";
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function snippet(x, xn, terms) {
    let at = -1;
    for (const t of terms) {
      const i = xn.indexOf(t);
      if (i !== -1 && (at === -1 || i < at)) at = i;
    }
    if (at === -1) return esc(x.slice(0, 150)) + (x.length > 150 ? "…" : "");
    const start = Math.max(0, at - 50),
      end = Math.min(x.length, at + 130);
    let piece = x.slice(start, end),
      pn = xn.slice(start, end),
      out = "",
      i = 0;
    while (i < piece.length) {
      let hit = 0;
      for (const t of terms) if (t && pn.startsWith(t, i) && t.length > hit) hit = t.length;
      if (hit) {
        out += "<mark>" + esc(piece.slice(i, i + hit)) + "</mark>";
        i += hit;
      } else {
        out += esc(piece[i]);
        i++;
      }
    }
    return (start > 0 ? "…" : "") + out + (end < x.length ? "…" : "");
  }

  function courseOf(path) {
    for (const c of CORSI) for (const d of c.docs) if (d.path === path) return { c, d };
    return null;
  }

  function render() {
    const q = norm(input.value).trim();
    const terms = q.split(/\s+/).filter(Boolean);
    let html = "";
    items = [];
    const add = (group, list) => {
      if (!list.length) return;
      html += `<div class="ua-group">${group}</div>`;
      for (const it of list) {
        const id = "ua-r" + items.length;
        items.push(it);
        html += `<a class="ua-hit" id="${id}" role="option" href="${it.href}" data-i="${items.length - 1}" aria-selected="false" style="--c:var(--ua-c-${esc(it.color)})">
          <span class="ua-hit-tag">${esc(it.tag || "")}</span>
          <span class="ua-hit-t">${it.title}</span>
          <span class="ua-hit-x">${it.text}</span></a>`;
      }
    };

    const docs = [];
    for (const c of CORSI)
      for (const d of c.docs) {
        const tipo = d.label || d.kind; // "label": nome mostrato al posto del tipo (es. "Quiz e flashcard")
        const hay = norm(
          c.name + " " + c.code + " " + d.name + " " + tipo + (c.resto ? " resto " + c.resto : "")
        );
        if (!terms.length || terms.every(t => hay.includes(t)))
          docs.push({
            href: url(d.path),
            path: d.path,
            color: c.color,
            title: esc(d.name),
            tag: c.code,
            text: esc(c.name + " · " + tipo + (c.resto ? " · Resto " + c.resto : ""))
          });
      }

    const secs = [],
      quiz = [];
    if (terms.length && index) {
      for (const s of index.secs) {
        if (!terms.every(t => s._t.includes(t) || s._x.includes(t))) continue;
        let score = 0;
        for (const t of terms) {
          if (s._t.includes(t)) score += 20;
          let n = 0,
            i = s._x.indexOf(t);
          while (i !== -1 && n < 8) {
            n++;
            i = s._x.indexOf(t, i + t.length);
          }
          score += n;
        }
        const info = courseOf(s.p);
        (info && info.d.kind === "Quiz" && s.i ? quiz : secs).push({
          score,
          href: url(s.p, s.i),
          path: s.p,
          hash: s.i,
          color: info ? info.c.color : "",
          title: (s.n ? `<span style="color:var(--ua-muted)">${esc(s.n)}</span>&nbsp; ` : "") + esc(s.t),
          tag: info ? info.c.code : "",
          text: snippet(s.x, s._x, terms)
        });
      }
      secs.sort((a, b) => b.score - a.score);
      quiz.sort((a, b) => b.score - a.score);
    }

    // news e avvisi (già scaricati per il pallino rosso): titolo e testo, si aprono sulla notizia nella pagina News
    const hits = [];
    if (terms.length)
      for (const n of news) {
        if (!n._t) {
          n._t = norm(n.titolo);
          n._x = n.testo || "";
          n._n = norm(n._x);
        }
        if (!terms.every(t => n._t.includes(t) || n._n.includes(t))) continue;
        const c = n.corso && CORSI.find(k => k.code === n.corso);
        hits.push({
          score: terms.filter(t => n._t.includes(t)).length,
          href: NEWS_PAGE + "#" + encodeURIComponent(n.id),
          path: "news.html",
          hash: n.id,
          color: c ? c.color : "",
          tag: c ? c.code : "",
          title: esc(n.titolo) + ` <small>${esc(fmtDay(n.data))}</small>`,
          text: snippet(n._x, n._n, terms)
        });
      }
    hits.sort((a, b) => b.score - a.score); // a parità, resta l'ordine di news.json (dalla più recente)

    add(terms.length ? "Documenti" : "Tutti i documenti", docs.slice(0, 8));
    add("Nei capitoli", secs.slice(0, 40));
    add("Nei quiz", quiz.slice(0, 8)); // capitoli dei quiz con domande che contengono la parola (le risposte non sono indicizzate)
    add("News", hits.slice(0, 6));
    if (!items.length) {
      html =
        terms.length && !index && loading
          ? `<p class="ua-empty">Carico gli appunti…</p>`
          : `<p class="ua-empty">Nessun risultato per “${esc(input.value)}”. Prova con un'altra parola.</p>`;
    }
    results.innerHTML = html;
    results.querySelectorAll(".ua-hit").forEach(a => {
      a.addEventListener("mousemove", () => {
        const i = +a.dataset.i;
        if (i !== sel) {
          sel = i;
          mark();
        }
      });
      a.addEventListener("click", e => {
        e.preventDefault();
        go(items[+a.dataset.i]);
      });
    });
    if (sel >= items.length) sel = 0;
    mark(false);
  }
  function mark(scroll = true) {
    results
      .querySelectorAll(".ua-hit")
      .forEach((a, i) => a.setAttribute("aria-selected", i === sel ? "true" : "false"));
    const cur = results.querySelector(`#ua-r${sel}`);
    if (cur) {
      input.setAttribute("aria-activedescendant", cur.id);
      if (scroll) cur.scrollIntoView({ block: "nearest" });
    }
  }
  function move(d) {
    if (!items.length) return;
    sel = (sel + d + items.length) % items.length;
    mark();
  }
  function go(it) {
    if (it.path === PAGE && it.hash) {
      closeSearch();
      const t = document.getElementById(it.hash);
      if (t) {
        history.replaceState(null, "", "#" + it.hash);
        jumpTo(t); // vedi parte 06: un salto animato sbaglierebbe meta nei quaderni
        return;
      }
    }
    location.href = it.href;
  }

