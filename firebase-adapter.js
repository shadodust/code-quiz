// Firebase 연결부: 페이지 코드가 쓰는 db / user 인터페이스를 Firebase로 이어준다.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc as fDoc, collection as fCol, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  onSnapshot, query, where as fWhere, orderBy as fOrderBy, limit as fLimit
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const cfg = window.FIREBASE_CONFIG || {};
const ADMIN_UID = window.ADMIN_UID || "";
let fs = null, auth = null;
let authReady;

if (cfg.apiKey && cfg.projectId) {
  const app = initializeApp(cfg);
  fs = getFirestore(app);
  auth = getAuth(app);
  authReady = new Promise(res => { const off = onAuthStateChanged(auth, u => { off(); res(u); }); });
} else {
  console.warn("config.js에 Firebase 설정이 없습니다.");
  authReady = Promise.resolve(null);
}

const wrapDoc = s => ({ id: s.id, exists: s.exists(), data: () => s.data(), metadata: s.metadata });
const wrapQuery = s => ({ docs: s.docs.map(wrapDoc), size: s.size, empty: s.empty, metadata: s.metadata, docChanges: () => s.docChanges() });
const err = e => ({ code: e && e.code === "permission-denied" ? "invalid_argument" : "unavailable", message: String(e && e.message || e) });

function docRef(path) {
  const r = fDoc(fs, path);
  return {
    id: r.id, path,
    get: async () => wrapDoc(await getDoc(r)),
    set: d => setDoc(r, d),
    update: d => updateDoc(r, d),
    delete: () => deleteDoc(r),
    onSnapshot: (next, error) => onSnapshot(r, s => next(wrapDoc(s)), e => error && error(err(e))),
    collection: sub => colRef(path + "/" + sub)
  };
}
function makeQuery(path, cons) {
  const build = () => query(fCol(fs, path), ...cons);
  return {
    where: (f, op, v) => makeQuery(path, [...cons, fWhere(f, op, v)]),
    orderBy: (f, d) => makeQuery(path, [...cons, fOrderBy(f, d || "asc")]),
    limit: n => makeQuery(path, [...cons, fLimit(n)]),
    get: async () => wrapQuery(await getDocs(build())),
    onSnapshot: (next, error) => onSnapshot(build(), s => next(wrapQuery(s)), e => error && error(err(e)))
  };
}
function colRef(path) {
  const q = makeQuery(path, []);
  return {
    ...q, path,
    doc: id => docRef(id ? path + "/" + id : fDoc(fCol(fs, path)).path),
    add: async d => { const r = docRef(fDoc(fCol(fs, path)).path); await r.set(d); return r; }
  };
}
const db = { doc: docRef, collection: colRef };

const user = {
  id: async () => (await authReady, auth && auth.currentUser ? auth.currentUser.uid : null),
  me: async () => { await authReady; const u = auth && auth.currentUser; return { id: u ? u.uid : "", name: u ? (u.displayName || "") : "" }; },
  isOwner: async () => { await authReady; return !!(auth && auth.currentUser && ADMIN_UID && auth.currentUser.uid === ADMIN_UID); }
};

window.siteAuth = {
  login: () => signInWithPopup(auth, new GoogleAuthProvider()),
  logout: () => signOut(auth)
};
window.claude = {
  use: async name => { await authReady; if (!fs) return null; return name === "db" ? db : name === "user" ? user : null; }
};
