// Couche de données : Firebase (Auth Google + Firestore) ou mode démo (navigateur seulement).
import { firebaseConfig, comptesAutorises } from "./config.js";

const COLLECTIONS = ["lieux", "stock", "projets", "reglages"];
export const modeDemo = !firebaseConfig || !firebaseConfig.projectId;

let state = { lieux: [], stock: [], projets: [], reglages: [] };
let listeners = [];
const emit = () => listeners.forEach((f) => f(state));
export const onData = (f) => { listeners.push(f); f(state); };
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

// ---------- Mode démo ----------
const CLE = "kaverne-demo";
function demoLoad() {
  try { const s = JSON.parse(localStorage.getItem(CLE)); if (s) state = { ...state, ...s }; } catch {}
}
function demoSave() { try { localStorage.setItem(CLE, JSON.stringify(state)); } catch {} }

// ---------- Firebase ----------
let fb = null; // { auth, db, fs, authMod }

export async function demarrer(onUser) {
  if (modeDemo) {
    demoLoad(); emit();
    onUser({ email: "demo", displayName: "Mode démo" });
    return;
  }
  const v = "10.12.2";
  const [{ initializeApp }, authMod, fs] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${v}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${v}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${v}/firebase-firestore.js`),
  ]);
  const app = initializeApp(firebaseConfig);
  const auth = authMod.getAuth(app);
  const db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache() });
  fb = { auth, db, fs, authMod };
  let unsubs = [];
  authMod.onAuthStateChanged(auth, (user) => {
    unsubs.forEach((u) => u()); unsubs = [];
    if (!user) { onUser(null); return; }
    if (!comptesAutorises.includes((user.email || "").toLowerCase())) {
      onUser({ refuse: true, email: user.email }); return;
    }
    onUser(user);
    for (const c of COLLECTIONS) {
      unsubs.push(fs.onSnapshot(fs.collection(db, c), (snap) => {
        state = { ...state, [c]: snap.docs.map((d) => ({ id: d.id, ...d.data() })) };
        emit();
      }, (err) => console.error(c, err)));
    }
  });
}

export async function connexion() {
  if (modeDemo) return;
  const { authMod, auth } = fb;
  const p = new authMod.GoogleAuthProvider();
  p.setCustomParameters({ prompt: "select_account" });
  try { await authMod.signInWithPopup(auth, p); }
  catch (e) {
    if (String(e.code).includes("popup")) await authMod.signInWithRedirect(auth, p);
    else throw e;
  }
}
export async function deconnexion() { if (!modeDemo) await fb.authMod.signOut(fb.auth); }

// Opérations groupées : [{op:"set"|"update"|"delete", col, id?, data?}]
export async function ecrire(ops) {
  if (modeDemo) {
    const s = structuredClone(state);
    for (const o of ops) {
      const list = s[o.col];
      if (o.op === "set") {
        const id = o.id || uid(); const i = list.findIndex((x) => x.id === id);
        const doc = { id, ...o.data }; if (i >= 0) list[i] = doc; else list.push(doc);
      } else if (o.op === "update") {
        const x = list.find((x) => x.id === o.id); if (x) Object.assign(x, o.data);
      } else if (o.op === "delete") {
        s[o.col] = list.filter((x) => x.id !== o.id);
      }
    }
    state = s; demoSave(); emit(); return;
  }
  const { fs, db } = fb;
  for (let i = 0; i < ops.length; i += 450) {
    const b = fs.writeBatch(db);
    for (const o of ops.slice(i, i + 450)) {
      const ref = o.id ? fs.doc(db, o.col, o.id) : fs.doc(fs.collection(db, o.col));
      if (o.op === "set") b.set(ref, o.data);
      else if (o.op === "update") b.update(ref, o.data);
      else if (o.op === "delete") b.delete(ref);
    }
    await b.commit();
  }
}
export const nouvelId = uid;
