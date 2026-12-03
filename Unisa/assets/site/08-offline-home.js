  /* site.js · parte 08: uso offline (service worker) ed effetti della home. */
  /* ---------------- uso offline (app installabile) ---------------- */
  function registerSW() {
    if (
      !("serviceWorker" in navigator) ||
      !(location.protocol === "https:" || location.hostname === "localhost")
    )
      return;
    window.addEventListener("load", () => navigator.serviceWorker.register(ROOT + "sw.js").catch(() => {}));
  }

  /* ---------------- effetti della home ---------------- */
  function homeEffects() {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduce) {
      document.querySelectorAll("[data-ua-rise]").forEach((e, i) => {
        e.style.animation = `ua-rise .6s var(--ua-ease) ${80 + i * 70}ms both`;
      });
      document.querySelectorAll("[data-ua-count]").forEach(e => {
        const to = +e.dataset.uaCount,
          t0 = performance.now(),
          dur = 700;
        const step = now => {
          const k = Math.min(1, (now - t0) / dur);
          e.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
          if (k < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    }
    document.addEventListener(
      "pointermove",
      e => {
        const card = e.target.closest && e.target.closest(".docs");
        if (!card) return;
        const r = card.getBoundingClientRect();
        card.style.setProperty("--mx", e.clientX - r.left + "px");
        card.style.setProperty("--my", e.clientY - r.top + "px");
      },
      { passive: true }
    );
  }

