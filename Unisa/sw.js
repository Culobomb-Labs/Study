/* Studium (Appunti Unisa) · service worker: permette di leggere il sito anche senza connessione.
   La pubblicazione (build_site.py) mette al posto dei due segnaposto qui sotto la versione del sito e l'elenco
   dei file da salvare, ognuno con un'impronta del suo contenuto. Non serve modificarlo a mano.

   Aggiornamenti "intelligenti": tutti i file stanno in una sola cache ("appunti-file") insieme a un elenco
   (MANIFEST) con l'impronta di ogni file salvato. A ogni nuova versione del sito si scaricano solo i file nuovi o
   con l'impronta cambiata, e si tolgono quelli che non ci sono più. Prima si riscaricava tutto il sito (circa 18 MB)
   a ogni pubblicazione. Un file che non si riesce a scaricare resta con l'impronta vecchia e si riprova alla volta dopo. */
const VERSION = "__VERSIONE__";
const FILES = __FILE__; // { "./percorso": "impronta" }
const CACHE = "appunti-file";
const MANIFEST = "./__elenco-file-salvati";
const PARALLEL = 6; // download contemporanei, per non intasare la connessione del telefono

async function readManifest(c) {
  try {
    const r = await c.match(MANIFEST);
    return r ? await r.json() : {};
  } catch (e) {
    return {};
  }
}
async function updateCache() {
  const c = await caches.open(CACHE);
  const old = await readManifest(c);
  const next = {};
  const todo = [];
  for (const [u, h] of Object.entries(FILES)) {
    if (old[u] === h) next[u] = h;
    else todo.push(u);
  }
  // pochi alla volta: con il telefono in mobilità tanti download insieme rallentano tutto il resto
  let i = 0;
  const worker = async () => {
    while (i < todo.length) {
      const u = todo[i++];
      try {
        await c.add(new Request(u, { cache: "reload" }));
        next[u] = FILES[u];
      } catch (e) {
        if (old[u]) next[u] = old[u]; // resta la copia vecchia, si riprova alla prossima versione
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  // file tolti dal sito
  await Promise.all(Object.keys(old).filter(u => !(u in FILES)).map(u => c.delete(u)));
  await c.put(MANIFEST, new Response(JSON.stringify(next), { headers: { "Content-Type": "application/json" } }));
}

self.addEventListener("install", event => {
  event.waitUntil(updateCache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  // via le cache delle versioni di prima (una per pubblicazione, "appunti-<versione>") e quella di Google Fonts
  event.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith("appunti-") && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // pagine e dati: prima la rete (così vedi sempre la versione nuova), senza rete la copia salvata
  const fresh =
    req.mode === "navigate" ||
    url.pathname.endsWith(".html") ||
    url.pathname.endsWith(".json") ||
    url.pathname.endsWith("/");
  if (fresh) {
    const net = fetch(req).then(r => {
      if (r.ok) {
        const copy = r.clone();
        return caches
          .open(CACHE)
          .then(c => c.put(req, copy))
          .then(
            () => r,
            () => r
          );
      }
      return r;
    });
    event.waitUntil(net.catch(() => {})); // la copia nuova si salva anche se intanto è stata mostrata quella vecchia
    const saved = () => caches.match(req, { ignoreSearch: true });
    if (req.mode === "navigate") {
      // aprendo una pagina non si aspetta una rete lenta: se entro 350 ms non risponde, si mostra la copia salvata
      // (la nuova arriva in sottofondo e si vede alla visita dopo). Senza copia salvata si aspetta la rete.
      const slow = new Promise(res => setTimeout(() => res(null), 350));
      event.respondWith(
        Promise.race([net.catch(() => null), slow])
          .then(r => r || saved().then(hit => hit || net))
          .catch(() => saved().then(hit => hit || caches.match("./index.html")))
      );
      return;
    }
    event.respondWith(net.catch(() => saved().then(hit => hit || caches.match("./index.html"))));
    return;
  }

  // stile, script, immagini: subito dalla cache, aggiornati in sottofondo
  event.respondWith(
    caches.open(CACHE).then(async c => {
      const hit = await c.match(req);
      const net = fetch(req)
        .then(r => {
          if (r.ok) c.put(req, r.clone());
          return r;
        })
        .catch(async () => hit || (await c.match(req, { ignoreSearch: true })));
      return hit || net;
    })
  );
});

/* ---------------- news: notifiche ----------------
   La pagina tiene in una cache ("ua-news-stato") l'elenco delle notizie già notificate.
   Se il sito è installato come app (Chrome su Android o PC), il browser ogni tanto sveglia il service worker
   con "periodicsync": qui si controlla news.json e si notificano le notizie nuove. */
const NEWS_STATE = "ua-news-stato";
const stateUrl = () => new URL("__news-notificate", self.registration.scope).href;

async function checkNews() {
  const c = await caches.open(NEWS_STATE);
  const hit = await c.match(stateUrl());
  if (!hit) return; // notifiche mai attivate da questo dispositivo
  const done = await hit.json();
  let news = [];
  try {
    const r = await fetch(new URL("news.json", self.registration.scope).href, { cache: "no-cache" });
    news = (await r.json()).news || [];
  } catch (e) {
    return;
  }
  const fresh = news.filter(n => n && n.id && n.titolo && !done.includes(n.id));
  if (!fresh.length) return;
  await c.put(
    stateUrl(),
    new Response(JSON.stringify(done.concat(fresh.map(n => n.id))), {
      headers: { "Content-Type": "application/json" }
    })
  );
  for (const n of fresh.slice(0, 3)) {
    await self.registration.showNotification(n.titolo, {
      body: n.testo || "",
      tag: "news-" + n.id,
      icon: new URL("icon-192.png", self.registration.scope).href,
      badge: new URL("favicon-32.png", self.registration.scope).href,
      data: {
        url: new URL("news.html" + (n && n.id ? "#" + encodeURIComponent(n.id) : ""), self.registration.scope)
          .href
      }
    });
  }
}

self.addEventListener("periodicsync", event => {
  if (event.tag === "news") event.waitUntil(checkNews());
});

// Notifiche istantanee (arrivano anche col sito chiuso): le manda l'azione di GitHub tramite Firebase Cloud Messaging.
// Firebase mette i campi della notizia in "data": id, titolo, testo, url.
async function markNotified(id) {
  try {
    const c = await caches.open(NEWS_STATE);
    const hit = await c.match(stateUrl());
    const done = hit ? await hit.json() : [];
    if (!done.includes(id)) done.push(id);
    await c.put(
      stateUrl(),
      new Response(JSON.stringify(done), { headers: { "Content-Type": "application/json" } })
    );
  } catch (e) {}
}
async function showPush(d) {
  const p = d.data || d;
  const titolo = p.titolo || (d.notification && d.notification.title);
  if (!titolo) return checkNews();
  const id = p.id || "";
  if (id) await markNotified(id); // così la pagina non la mostra una seconda volta
  const scope = self.registration.scope;
  const url =
    p.url && String(p.url).startsWith(scope)
      ? p.url
      : new URL("news.html" + (id ? "#" + encodeURIComponent(id) : ""), scope).href;
  return self.registration.showNotification(titolo, {
    body: p.testo || (d.notification && d.notification.body) || "",
    tag: "news-" + (id || Date.now()),
    icon: new URL("icon-192.png", scope).href,
    badge: new URL("favicon-32.png", scope).href,
    data: { url }
  });
}
self.addEventListener("push", event => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch (e) {
    d = { titolo: event.data && event.data.text() };
  }
  event.waitUntil(showPush(d || {}));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || self.registration.scope;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
      for (const w of list)
        if (w.url.startsWith(self.registration.scope) && "focus" in w) {
          w.navigate(target).catch(() => {});
          return w.focus();
        }
      return self.clients.openWindow(target);
    })
  );
});
