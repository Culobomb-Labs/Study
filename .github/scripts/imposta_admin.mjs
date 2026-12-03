// Dà il ruolo "admin" (custom claim di Firebase) all'account amministratore e lo toglie a tutti gli altri.
// L'email dell'amministratore non è scritta in nessun file: sta nel segreto ADMIN_EMAIL del repository
// (GitHub → Settings → Secrets and variables → Actions). Il ruolo lo controllano:
//   - le regole di Firestore (isAdmin in firestore.rules)
//   - il sito (pagina Segnalazioni, scrittura delle news, Notifiche del Profilo)
//   - gli script news_dal_sito.mjs e notifiche_segnalazioni.mjs
// L'account deve aver fatto almeno una volta l'accesso con Google sul sito, se no non esiste ancora in Firebase.
// Dopo il cambio, il sito vede il ruolo al primo caricamento (rinnova da solo il "biglietto" dell'accesso).
//
//   FIREBASE_SERVICE_ACCOUNT  il contenuto del file .json dell'account di servizio (segreto del repository)
//   ADMIN_EMAIL               l'email dell'account amministratore (segreto del repository)
import { initializeApp, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const email = (process.env.ADMIN_EMAIL || "").trim();
if (!email) {
  console.error("::error::Manca il segreto ADMIN_EMAIL: aggiungilo in Settings → Secrets and variables → Actions.");
  process.exit(1);
}
let account;
try {
  account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || "");
} catch {
  console.error("::error::Manca il segreto FIREBASE_SERVICE_ACCOUNT (o non è il contenuto completo del file .json).");
  process.exit(1);
}
initializeApp({ credential: cert(account) });
const auth = getAuth();

let admin;
try {
  admin = await auth.getUserByEmail(email);
} catch (e) {
  console.error(
    `::error::Nessun account con l'email del segreto ADMIN_EMAIL (${e.code || e}). Fai prima l'accesso con Google sul sito.`
  );
  process.exit(1);
}

// il ruolo all'amministratore (gli altri claim, se ce ne sono, restano)
if (!(admin.customClaims && admin.customClaims.admin === true)) {
  await auth.setCustomUserClaims(admin.uid, { ...(admin.customClaims || {}), admin: true });
  console.log("Ruolo admin assegnato all'account amministratore.");
} else console.log("L'account amministratore ha già il ruolo admin.");

// e tolto a chiunque altro lo avesse (per esempio se cambi l'email del segreto)
let pageToken,
  tolti = 0;
do {
  const page = await auth.listUsers(1000, pageToken);
  for (const u of page.users) {
    if (u.uid === admin.uid || !(u.customClaims && u.customClaims.admin)) continue;
    const { admin: _, ...rest } = u.customClaims;
    await auth.setCustomUserClaims(u.uid, Object.keys(rest).length ? rest : null);
    tolti++;
  }
  pageToken = page.pageToken;
} while (pageToken);
if (tolti) console.log(`Ruolo admin tolto a ${tolti} ${tolti === 1 ? "account" : "account"}.`);
