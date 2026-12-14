/* Studium · formulari (Formulario XX.html): ricerca nel testo, filtro per tipo e pulsante "Copia" sul codice.
   Il contenuto è scritto nella pagina (sezioni class="ch" con le schede .fo-item), così lo trova anche la ricerca
   del sito. Ogni scheda ha data-tipo = formula | sintassi | definizione. */
(function () {
  "use strict";
  const input = document.getElementById("fo-q"),
    filters = document.querySelectorAll(".fo-filters button"),
    secs = [...document.querySelectorAll(".fo-ch")],
    empty = document.getElementById("fo-empty");
  if (!input) return;
  const norm = s => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  let tipo = "tutto";

  // testo originale di ogni scheda, per cercare e per togliere le evidenziature
  const items = [...document.querySelectorAll(".fo-item")].map(el => ({
    el,
    html: el.innerHTML,
    text: norm(el.textContent + " " + el.closest(".fo-ch").dataset.t)
  }));

  // evidenzia le parole cercate solo nel testo (non dentro i tag)
  function mark(el, words) {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walk.nextNode())
      if (!walk.currentNode.parentElement.closest("button")) nodes.push(walk.currentNode);
    nodes.forEach(n => {
      const t = n.nodeValue,
        nt = norm(t);
      const hits = [];
      words.forEach(w => {
        let i = nt.indexOf(w);
        while (i >= 0) {
          hits.push([i, i + w.length]);
          i = nt.indexOf(w, i + w.length);
        }
      });
      if (!hits.length) return;
      hits.sort((a, b) => a[0] - b[0]);
      const frag = document.createDocumentFragment();
      let last = 0;
      hits.forEach(([a, b]) => {
        if (a < last) return;
        frag.append(t.slice(last, a));
        const m = document.createElement("mark");
        m.className = "fo-hit";
        m.textContent = t.slice(a, b);
        frag.append(m);
        last = b;
      });
      frag.append(t.slice(last));
      n.replaceWith(frag);
    });
  }

  function apply() {
    const words = norm(input.value).split(/\s+/).filter(Boolean);
    let shown = 0;
    items.forEach(x => {
      const ok = (tipo === "tutto" || x.el.dataset.tipo === tipo) && words.every(w => x.text.includes(w));
      x.el.hidden = !ok;
      if (x.el.innerHTML !== x.html) {
        x.el.innerHTML = x.html;
        copyButtons(x.el);
      }
      if (ok && words.length) mark(x.el, words);
      if (ok) shown++;
    });
    secs.forEach(s => (s.hidden = !s.querySelector(".fo-item:not([hidden])")));
    empty.hidden = shown > 0;
  }
  input.addEventListener("input", apply);
  filters.forEach(b =>
    b.addEventListener("click", () => {
      tipo = b.dataset.tipo;
      filters.forEach(x => x.setAttribute("aria-pressed", String(x === b)));
      apply();
    })
  );

  // "Copia" sui blocchi di codice
  function copyButtons(root) {
    root.querySelectorAll(".fo-code").forEach(box => {
      if (box.querySelector(".fo-copy")) return;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "fo-copy";
      b.textContent = "Copia";
      b.addEventListener("click", () => {
        const t = box.querySelector("pre").textContent;
        (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject())
          .then(() => (b.textContent = "Copiato"))
          .catch(() => (b.textContent = "Non riuscito"))
          .finally(() => setTimeout(() => (b.textContent = "Copia"), 1500));
      });
      box.append(b);
    });
  }
  copyButtons(document);
  // "/" porta alla ricerca del formulario (Ctrl/⌘ K resta la ricerca del sito)
  document.addEventListener("keydown", e => {
    if (e.key === "/" && !/input|textarea|select/i.test((document.activeElement || {}).tagName || "")) {
      e.preventDefault();
      input.focus();
    }
  });
})();
