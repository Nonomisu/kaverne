import { demarrer, connexion, deconnexion, onData, ecrire, modeDemo, nouvelId } from "./store.js";
import { norm, lireFichier, analyser, comparer, statistiques, lienTeamcraft, lienTeamcraftTout, planRangement, aRetirer } from "./projets.js";

let SPR = { carte: {}, colonnes: 20 };
function ico(p, px = 40) {
  const c = SPR.carte[p];
  if (!c) return `<span class="ico" style="width:${px}px;height:${px}px"></span>`;
  const [s, i] = c, k = SPR.colonnes;
  return `<span class="ico" style="width:${px}px;height:${px}px;background:url(data/icones-${s}.webp) ${-(i % k) * px}px ${-Math.floor(i / k) * px}px/${k * px}px auto no-repeat"></span>`;
}
const TYPES = {
  maison: { label: "Maison", em: "🏡" },
  appartement: { label: "Appartement", em: "🏢" },
  chambre: { label: "Chambre de CL", em: "🛏️" },
  servant: { label: "Servant", em: "🎒" },
  autre: { label: "Autre", em: "📦" },
};
const $app = document.getElementById("app");
const $dlg = document.getElementById("dlg");
const $dlgc = document.getElementById("dlgc");

let MEUBLES = [], PAR_ID = new Map(), TEINTURES = [], T_PAR_ID = new Map(), VERSION = {};
let DATA = { lieux: [], stock: [], projets: [], reglages: [] };
let user = null;
let ui = { ouvert: new Map(), ouvertFiltre: new Map(), onglet: "catalogue", q: "", zone: "", groupe: "", categorie: "", lieu: "", limite: 300, projet: null, manquants: false };

// ---------- Utilitaires ----------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const stockId = (o, l, t) => `${o}_${l}_${t || 0}`;
function toast(t) {
  const d = document.createElement("div"); d.className = "toast"; d.textContent = t;
  document.body.appendChild(d); setTimeout(() => d.remove(), 2200);
}
const lieuNom = (id) => DATA.lieux.find((l) => l.id === id)?.nom ?? "Lieu supprimé";
const lieuEm = (id) => TYPES[DATA.lieux.find((l) => l.id === id)?.type]?.em ?? "📦";
const triLieux = () => [...DATA.lieux].sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
function teinteHtml(t) {
  if (!t) return `<span class="mut petit">sans teinture</span>`;
  const d = T_PAR_ID.get(t); if (!d) return "";
  return `<span class="pastille" style="background:${d.couleur}"></span> <span class="petit">${esc(d.nom)}</span>`;
}

// Index du stock
let IDX = { parObjet: new Map(), total: new Map() };
function indexer() {
  const parObjet = new Map(), total = new Map();
  for (const s of DATA.stock) {
    if (!(s.quantite > 0)) continue;
    if (!parObjet.has(s.objetId)) parObjet.set(s.objetId, []);
    parObjet.get(s.objetId).push(s);
    total.set(s.objetId, (total.get(s.objetId) || 0) + s.quantite);
  }
  IDX = { parObjet, total };
}
const qteDans = (objetId, lieuId) => (IDX.parObjet.get(objetId) || []).filter((s) => !lieuId || s.lieuId === lieuId).reduce((a, s) => a + s.quantite, 0);

// ---------- Rendu principal ----------
function rendre() {
  if (!user) { $app.innerHTML = ecranConnexion(); return; }
  if (user.refuse) {
    $app.innerHTML = `<div class="connexion carte"><div class="titre">La Kaverne de Jynette</div>
      <p>Le compte <b>${esc(user.email)}</b> n'a pas accès à cette appli.</p>
      <button class="btn" data-act="deco">Changer de compte</button></div>`; return;
  }
  const ong = [["catalogue", "Catalogue"], ["lieux", "Lieux"], ["projets", "Projets"], ["reglages", "Réglages"]];
  $app.innerHTML = `
  ${modeDemo ? `<div class="demo">Aperçu en mode démo : les données restent dans ce navigateur.</div>` : ""}
  <header><div class="barre">
    <div class="titre">La Kaverne de Jynette<small>${MEUBLES.length.toLocaleString("fr")} objets de housing</small></div>
    <nav>${ong.map(([k, l]) => `<button data-act="onglet" data-v="${k}" class="${ui.onglet === k ? "actif" : ""}">${l}</button>`).join("")}</nav>
  </div></header>
  <main>${{ catalogue: vueCatalogue, lieux: vueLieux, projets: vueProjets, reglages: vueReglages }[ui.onglet]()}</main>`;
}
function ecranConnexion() {
  return `<div class="connexion carte"><div class="titre">La Kaverne de Jynette</div>
    <p class="mut">Inventaire du housing de Final Fantasy XIV</p>
    <button class="btn prim" data-act="connexion">Se connecter avec Google</button></div>`;
}

// ---------- Catalogue ----------
function sauverPlis() { try { localStorage.setItem("kaverne-plis", JSON.stringify([...ui.ouvert])); } catch {} }
try { ui.ouvert = new Map(JSON.parse(localStorage.getItem("kaverne-plis") || "[]")); } catch {}
function filtrer() {
  const q = norm(ui.q);
  return MEUBLES.filter((m) => {
    if (ui.zone && m.zone !== ui.zone) return false;
    if (ui.groupe && m.groupe !== ui.groupe) return false;
    if (ui.categorie && m.categorie !== ui.categorie) return false;
    if (ui.lieu === "_possede" && !IDX.total.get(m.id)) return false;
    if (ui.lieu && ui.lieu !== "_possede" && !qteDans(m.id, ui.lieu)) return false;
    if (q && !m._n.includes(q) && !m._ne.includes(q)) return false;
    return true;
  });
}
function vueCatalogue() {
  const cats = [...new Set(MEUBLES.filter((m) => (!ui.zone || m.zone === ui.zone) && (!ui.groupe || m.groupe === ui.groupe)).map((m) => m.categorie))].sort((a, b) => a.localeCompare(b, "fr"));
  const res = filtrer();
  const lieu = ui.lieu && ui.lieu !== "_possede" ? DATA.lieux.find((l) => l.id === ui.lieu) : null;
  let html = `
  <div class="filtres">
    <input type="search" id="q" placeholder="Rechercher un objet (FR ou EN)…" value="${esc(ui.q)}">
    <select id="f-lieu">
      <option value="">Tout le catalogue</option>
      <option value="_possede" ${ui.lieu === "_possede" ? "selected" : ""}>Tout ce que je possède</option>
      ${triLieux().map((l) => `<option value="${l.id}" ${ui.lieu === l.id ? "selected" : ""}>${TYPES[l.type]?.em ?? ""} ${esc(l.nom)}</option>`).join("")}
    </select>
    <select id="f-zone"><option value="">Intérieur et extérieur</option>
      ${["Intérieur", "Extérieur"].map((z) => `<option ${ui.zone === z ? "selected" : ""}>${z}</option>`).join("")}</select>
    <select id="f-cat"><option value="">Toutes les catégories</option>
      ${cats.map((c) => `<option ${ui.categorie === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>
  </div>
  <div class="chips">
    ${[["", "Tout"], ["Mobilier", "Mobilier"], ["Aménagement", "Aménagements"]].map(([v, l]) => `<button class="chip ${ui.groupe === v ? "actif" : ""}" data-act="groupe" data-v="${v}">${l}</button>`).join("")}
  </div>
  ${lieu ? `<div class="carte rangee" style="margin-bottom:10px"><span style="font-size:22px">${TYPES[lieu.type]?.em}</span>
     <div style="flex:1"><b>${esc(lieu.nom)}</b><div class="mut petit">${esc(TYPES[lieu.type]?.label)}${lieu.monde ? " · " + esc(lieu.monde) : ""} · ${res.reduce((a, m) => a + qteDans(m.id, lieu.id), 0)} objets</div></div></div>` : ""}
  <div class="mut petit">${res.length.toLocaleString("fr")} résultat${res.length > 1 ? "s" : ""}</div>`;
  if (!res.length) return html + `<div class="vide">${ui.lieu ? "Rien ici pour l'instant. Ouvre un objet du catalogue pour l'ajouter à un lieu." : "Aucun objet ne correspond."}</div>`;
  // Regroupement par catégorie, chaque catégorie pouvant être pliée / dépliée
  const groupes = [];
  for (const m of res) {
    const k = `${m.zone} · ${m.categorie}`;
    if (!groupes.length || groupes[groupes.length - 1].k !== k) groupes.push({ k, items: [] });
    groupes[groupes.length - 1].items.push(m);
  }
  const filtreActif = !!(ui.q || ui.lieu || ui.categorie);
  const plis = filtreActif ? ui.ouvertFiltre : ui.ouvert;
  const ouvert = (k) => (plis.has(k) ? plis.get(k) : filtreActif || groupes.length === 1);
  const qte = (m) => (ui.lieu && ui.lieu !== "_possede" ? qteDans(m.id, ui.lieu) : IDX.total.get(m.id) || 0);
  html += `<div class="rangee" style="margin:6px 0 2px"><button class="btn petit" data-act="plier-tout" data-v="1">Tout déplier</button><button class="btn petit" data-act="plier-tout" data-v="0">Tout replier</button></div>`;
  let n = 0;
  const parts = [];
  for (const g of groupes) {
    const o = ouvert(g.k);
    const possedes = g.items.filter((m) => qte(m)).length;
    parts.push(`<h3 class="cat"><button class="plier" data-act="plier" data-v="${esc(g.k)}" aria-expanded="${o}">
      <span>${o ? "▾" : "▸"} ${esc(g.k)}</span><span class="mut">${possedes ? `<span class="badge ok">${possedes} possédé${possedes > 1 ? "s" : ""}</span> ` : ""}${g.items.length}</span></button></h3>`);
    if (!o) continue;
    parts.push(`<div class="liste">`);
    for (const m of g.items) {
      if (n >= ui.limite) break;
      const q = qte(m);
      parts.push(`<button class="objet" data-act="objet" data-id="${m.id}">
      ${ico(m.icone)}
      <span class="nom"><b>${esc(m.nom)}</b><span class="mut petit">${m.teignable ? "🎨 teignable" : esc(m.nomEn)}</span></span>
      <span class="badge ${q ? "ok" : ""}">${q || "–"}</span></button>`); n++;
    }
    parts.push(`</div>`);
    if (n >= ui.limite) { parts.push(`<div class="vide"><button class="btn" data-act="plus">Afficher plus</button></div>`); break; }
  }
  html += parts.join("");
  return html;
}

// ---------- Fiche objet ----------
function ouvrirObjet(id) {
  const m = PAR_ID.get(id); if (!m) return;
  const lignes = (IDX.parObjet.get(id) || []).sort((a, b) => lieuNom(a.lieuId).localeCompare(lieuNom(b.lieuId), "fr"));
  const total = IDX.total.get(id) || 0;
  $dlgc.innerHTML = `
    <div class="rangee" style="align-items:flex-start">
      ${ico(m.icone, 56)}
      <div style="flex:1"><h2 style="margin:0">${esc(m.nom)}</h2>
        <div class="mut petit">${esc(m.nomEn)}<br>${esc(m.zone)} · ${esc(m.categorie)}${m.teignable ? " · 🎨 teignable" : ""}</div></div>
      <button class="btn petit" data-act="fermer">✕</button>
    </div>
    <div class="resume"><div><b>${total}</b><span class="mut petit">au total</span></div><div><b>${new Set(lignes.map((l) => l.lieuId)).size}</b><span class="mut petit">lieu(x)</span></div></div>
    <div class="lignes">${lignes.length ? lignes.map((s) => `
      <div class="ligne">
        <span style="flex:1;min-width:140px">${lieuEm(s.lieuId)} ${esc(lieuNom(s.lieuId))}${m.teignable || s.teinture ? `<br><span class="rangee" style="gap:6px;margin-top:3px">${s.teinture ? `<span class="pastille" style="background:${T_PAR_ID.get(s.teinture)?.couleur || "#000"}"></span>` : ""}
          <select data-act="changer-teinte" data-id="${s.id}" title="Corriger la teinture" style="width:auto;padding:3px 6px;font-size:13px"><option value="0">Sans teinture</option>${TEINTURES.filter((t) => t.id).map((t) => `<option value="${t.id}" ${t.id === s.teinture ? "selected" : ""}>${esc(t.nom)}</option>`).join("")}</select></span>` : ""}</span>
        <span class="q"><button data-act="qte" data-id="${s.id}" data-d="-1">−</button><span>${s.quantite}</span><button data-act="qte" data-id="${s.id}" data-d="1">+</button></span>
        <button class="btn petit" data-act="deplacer" data-id="${s.id}">Déplacer</button>
      </div>`).join("") : `<div class="mut">Cet objet n'est rangé nulle part pour l'instant.</div>`}</div>
    <div class="carte form">
      <b>Ajouter dans un lieu</b>
      ${DATA.lieux.length ? `
      <select id="a-lieu">${triLieux().map((l) => `<option value="${l.id}" ${ui.lieu === l.id ? "selected" : ""}>${TYPES[l.type]?.em} ${esc(l.nom)}</option>`).join("")}</select>
      ${m.teignable ? `<select id="a-teinte"><option value="0">Sans teinture</option>${TEINTURES.filter((t) => t.id).map((t) => `<option value="${t.id}">${esc(t.nom)}</option>`).join("")}</select>` : ""}
      <div class="rangee"><input type="number" id="a-qte" min="1" value="1" style="width:90px"><button class="btn prim" data-act="ajouter" data-id="${id}">Ajouter</button></div>`
      : `<span class="mut">Crée d'abord un lieu dans l'onglet « Lieux ».</span>`}
    </div>`;
  if (!$dlg.open) $dlg.showModal();
  $dlg.dataset.objet = id;
}
async function ajouterStock(objetId, lieuId, teinture, qte) {
  const sid = stockId(objetId, lieuId, teinture);
  const ex = DATA.stock.find((s) => s.id === sid);
  await ecrire([{ op: "set", col: "stock", id: sid, data: { objetId, lieuId, teinture, quantite: (ex?.quantite || 0) + qte } }]);
}
function ouvrirDeplacer(sid) {
  const s = DATA.stock.find((x) => x.id === sid); if (!s) return;
  const autres = triLieux().filter((l) => l.id !== s.lieuId);
  const m = PAR_ID.get(s.objetId);
  $dlgc.innerHTML = `<h2>Déplacer</h2>
    <p><b>${esc(m?.nom)}</b> ${m?.teignable ? teinteHtml(s.teinture) : ""}<br><span class="mut">depuis ${lieuEm(s.lieuId)} ${esc(lieuNom(s.lieuId))} (${s.quantite} disponible${s.quantite > 1 ? "s" : ""})</span></p>
    ${autres.length ? `<div class="form"><label>Vers</label><select id="d-lieu">${autres.map((l) => `<option value="${l.id}">${TYPES[l.type]?.em} ${esc(l.nom)}</option>`).join("")}</select>
    <label>Quantité</label><input type="number" id="d-qte" min="1" max="${s.quantite}" value="${s.quantite}">
    <div class="rangee"><button class="btn prim" data-act="deplacer-ok" data-id="${sid}">Déplacer</button><button class="btn" data-act="objet" data-id="${s.objetId}">Annuler</button></div></div>`
    : `<p class="mut">Il n'y a pas d'autre lieu.</p><button class="btn" data-act="objet" data-id="${s.objetId}">Retour</button>`}`;
}

// ---------- Lieux ----------
function vueLieux() {
  const lieux = triLieux();
  return `<div class="rangee" style="justify-content:space-between"><h2>Mes lieux</h2><button class="btn prim" data-act="lieu-edit">+ Nouveau lieu</button></div>
  ${lieux.length ? `<div class="grille">${lieux.map((l) => {
    const st = DATA.stock.filter((s) => s.lieuId === l.id && s.quantite > 0);
    const tot = st.reduce((a, s) => a + s.quantite, 0);
    return `<div class="carte lieu"><span class="em">${TYPES[l.type]?.em ?? "📦"}</span>
      <div style="flex:1;min-width:180px"><b>${esc(l.nom)}</b>${l.protege ? ` <span class="badge part" title="Housing à conserver">🔒 à conserver</span>` : ""}
        <div class="mut petit">${esc(TYPES[l.type]?.label ?? "")}${l.monde ? " · " + esc(l.monde) : ""}${l.notes ? " · " + esc(l.notes) : ""}</div>
        <div class="petit">${tot} objet${tot > 1 ? "s" : ""} · ${new Set(st.map((s) => s.objetId)).size} différent${st.length > 1 ? "s" : ""}</div></div>
      <div class="rangee"><button class="btn petit" data-act="voir-lieu" data-id="${l.id}">Contenu</button>
      <button class="btn petit" data-act="lieu-import" data-id="${l.id}">Importer</button>
      <button class="btn petit" data-act="lieu-edit" data-id="${l.id}">Modifier</button>
      <button class="btn petit danger" data-act="lieu-suppr" data-id="${l.id}">Retirer</button></div></div>`;
  }).join("")}</div>` : `<div class="vide carte">Aucun lieu pour l'instant. Ajoute tes maisons, appartements, chambres et servants.</div>`}`;
}
function ouvrirLieu(id) {
  const l = DATA.lieux.find((x) => x.id === id) || { type: "maison", nom: "", monde: "", notes: "" };
  $dlgc.innerHTML = `<h2>${id ? "Modifier le lieu" : "Nouveau lieu"}</h2><div class="form">
    <label>Type</label><select id="l-type">${Object.entries(TYPES).map(([k, t]) => `<option value="${k}" ${l.type === k ? "selected" : ""}>${t.em} ${t.label}</option>`).join("")}</select>
    <label>Nom</label><input type="text" id="l-nom" value="${esc(l.nom)}" placeholder="ex. Maison de la Lavandière">
    <label>Monde / adresse (facultatif)</label><input type="text" id="l-monde" value="${esc(l.monde)}" placeholder="ex. Moogle · Lavandière, secteur 12, n° 34">
    <label>Notes (facultatif)</label><input type="text" id="l-notes" value="${esc(l.notes)}" placeholder="ex. servant d'Eoor">
    <label style="color:var(--txt);display:flex;gap:8px;align-items:flex-start;margin-top:4px"><input type="checkbox" id="l-protege" ${l.protege ? "checked" : ""} style="width:20px;height:20px;flex:none"> <span>🔒 <b>Housing à conserver</b><br><span class="mut petit">Ses meubles ne sont pas proposés dans les projets et le rangement automatique n'y touche pas. Ils restent visibles dans le catalogue.</span></span></label>
    <div class="rangee"><button class="btn prim" data-act="lieu-ok" data-id="${id || ""}">Enregistrer</button><button class="btn" data-act="fermer">Annuler</button></div></div>`;
  $dlg.showModal();
}
function ouvrirSupprLieu(id) {
  const l = DATA.lieux.find((x) => x.id === id); if (!l) return;
  const st = DATA.stock.filter((s) => s.lieuId === id && s.quantite > 0);
  const tot = st.reduce((a, s) => a + s.quantite, 0);
  const autres = triLieux().filter((x) => x.id !== id);
  $dlgc.innerHTML = `<h2>Retirer « ${esc(l.nom)} »</h2>
    ${tot ? `<p>Ce lieu contient encore <b>${tot} objet${tot > 1 ? "s" : ""}</b>. Que veux-tu en faire ?</p>
    <div class="form">
      ${autres.length ? `<label><input type="radio" name="s-mode" value="deplacer" checked> Les déplacer vers :</label>
      <select id="s-dest">${autres.map((x) => `<option value="${x.id}">${TYPES[x.type]?.em} ${esc(x.nom)}</option>`).join("")}</select>` : ""}
      <label><input type="radio" name="s-mode" value="supprimer" ${autres.length ? "" : "checked"}> Les supprimer avec le lieu</label>
    </div>` : `<p class="mut">Ce lieu est vide.</p>`}
    <div class="rangee" style="margin-top:12px"><button class="btn prim" data-act="lieu-suppr-ok" data-id="${id}">Retirer le lieu</button><button class="btn" data-act="fermer">Annuler</button></div>`;
  $dlg.showModal();
}

// ---------- Projets (import MakePlace / Teamcraft) ----------
let NOMS = new Map(), CTX = null;
function contexte() {
  if (CTX) return CTX;
  const teinteParNom = new Map(), teinteParCouleur = new Map();
  for (const t of TEINTURES) if (t.id) { teinteParNom.set(norm(t.nom), t.id); teinteParCouleur.set(t.couleur.toLowerCase(), t.id); }
  return (CTX = { noms: NOMS, parId: PAR_ID, teinteParNom, teinteParCouleur });
}
const protege = (lid) => !!DATA.lieux.find((l) => l.id === lid)?.protege;
const lieuxProjet = () => triLieux().filter((l) => !l.protege);
// Stock utilisable par un projet : tout sauf les lieux « housing à conserver » (hors lieu du projet lui-même)
const stockPour = (p) => DATA.stock.filter((s) => !protege(s.lieuId) || s.lieuId === p.lieuId);
// Comparaison au stock, en tenant compte des meubles manquants déjà obtenus (achetés, fabriqués…)
// Valeur d'un compteur par meuble (accepte aussi les anciennes clés « meuble_teinture »)
const parMeuble = (obj, o) => Object.entries(obj || {}).filter(([k]) => k === String(o) || k.startsWith(o + "_")).reduce((x, [, v]) => x + (v === true ? 1 : +v || 0), 0);
const comparaison = (p) => {
  const lignes = comparer(p, stockPour(p));
  const reste = new Map();
  for (const r of lignes) {
    if (!reste.has(r.objetId)) reste.set(r.objetId, parMeuble(p.obtenus, r.objetId));
    r.manqueInitial = r.manque;
    r.obtenu = Math.min(reste.get(r.objetId), r.manque);
    reste.set(r.objetId, reste.get(r.objetId) - r.obtenu);
    r.manque -= r.obtenu;
    if (r.manqueInitial && !r.manque) r.etat = "obtenu";
    else if (r.obtenu && r.etat === "non") r.etat = "part";
  }
  return lignes;
};
// Une ligne d'affichage par meuble, avec le détail de ses teintures
function grouper(lignes) {
  const g = new Map();
  for (const r of lignes) {
    if (!g.has(r.objetId)) g.set(r.objetId, { objetId: r.objetId, lignes: [], quantite: 0, exact: 0, aTeindre: 0, manque: 0, manqueInitial: 0, obtenu: 0, ou: r.ou });
    const x = g.get(r.objetId);
    x.lignes.push(r);
    for (const k of ["quantite", "exact", "aTeindre", "manque", "manqueInitial", "obtenu"]) x[k] += r[k];
  }
  for (const x of g.values()) {
    x.etat = x.manque ? (x.exact + x.aTeindre + x.obtenu ? "part" : "non") : x.aTeindre ? "teindre" : x.obtenu ? "obtenu" : "ok";
    x.lignes.sort((a, b) => (a.teinture || 0) - (b.teinture || 0));
  }
  return [...g.values()];
}
function vueProjets() {
  if (ui.projet) return vueProjet(ui.projet);
  const pr = [...DATA.projets].sort((a, b) => (b.cree || 0) - (a.cree || 0));
  return `<div class="rangee" style="justify-content:space-between"><h2>Projets</h2><button class="btn prim" data-act="import">+ Importer une liste</button></div>
  ${pr.length ? `<div class="grille">${pr.map((p) => {
    const st = statistiques(comparaison(p));
    return `<button class="carte objet" data-act="projet" data-id="${p.id}" style="padding:12px">
      <span class="nom"><b>${esc(p.nom)}</b><span class="mut petit">${p.lieuId ? `${lieuEm(p.lieuId)} ${esc(lieuNom(p.lieuId))} · ` : ""}${st.besoin} objets${p.rangeLe ? " · rangé ✓" : ""}</span></span>
      <span class="badge ${st.manque ? (st.ok + st.teindre ? "part" : "non") : st.teindre ? "teindre" : "ok"}">${st.manque ? `${st.manque} manquant${st.manque > 1 ? "s" : ""}` : st.teindre ? `${st.teindre} à teindre` : "complet ✓"}</span></button>`;
  }).join("")}</div>` : `<div class="vide carte">Aucun projet. Importe un export MakePlace (.txt ou .json) ou une liste Teamcraft copiée en texte pour la comparer à ton stock.</div>`}`;
}
function vueProjet(id) {
  const p = DATA.projets.find((x) => x.id === id); if (!p) { ui.projet = null; return vueProjets(); }
  const toutes = comparaison(p);
  const st = statistiques(toutes);
  const groupes = grouper(toutes);
  for (const r of groupes) {
    const ailleurs = Object.entries(r.ou).filter(([lid]) => lid !== p.lieuId).reduce((a, [, q]) => a + q, 0);
    r.aRecuperer = ailleurs > 0 && r.exact + r.aTeindre > 0;
    r.recupere = r.aRecuperer && parMeuble(p.recup, r.objetId) > 0;
  }
  const nbRecup = groupes.filter((r) => r.aRecuperer).length, nbFait = groupes.filter((r) => r.recupere).length;
  const retirer = protege(p.lieuId) ? [] : aRetirer(p, DATA.stock, p.lieuId);
  const retires = p.retires || {};
  const nbRetirer = retirer.length, nbRetire = retirer.filter((r) => retires[r.id]).length;
  const filtre = ui.filtreProjet || "tout";
  let rows = filtre === "recup" ? groupes.filter((r) => r.aRecuperer && !r.recupere)
    : filtre === "manque" ? groupes.filter((r) => r.manque || r.aTeindre) : groupes;
  const ordre = { non: 0, part: 1, teindre: 2, obtenu: 3, ok: 4 };
  rows = [...rows].sort((a, b) => ordre[a.etat] - ordre[b.etat] || (PAR_ID.get(a.objetId)?.nom || "").localeCompare(PAR_ID.get(b.objetId)?.nom || "", "fr"));
  const lien = lienTeamcraft(toutes, T_PAR_ID);
  return `<div class="rangee"><button class="btn petit" data-act="projets">← Projets</button></div>
  <h2 style="margin-top:12px">${esc(p.nom)}</h2>
  <div class="rangee" style="margin-bottom:8px"><span class="mut petit">Lieu du projet</span>
    <select data-act="projet-lieu" data-id="${p.id}" style="width:auto;flex:1;max-width:320px"><option value="">Aucun</option>${triLieux().filter((l) => !l.protege || l.id === p.lieuId).map((l) => `<option value="${l.id}" ${l.id === p.lieuId ? "selected" : ""}>${l.protege ? "🔒" : TYPES[l.type]?.em} ${esc(l.nom)}</option>`).join("")}</select></div>
  ${p.lieuId && protege(p.lieuId) ? `<p class="petit" style="color:var(--orange)">🔒 Ce lieu est marqué « housing à conserver » : le rangement et la liste des objets à retirer sont désactivés. Retire ce marquage dans l'onglet Lieux, ou choisis un autre lieu.</p>` : ""}
  <div class="resume"><div><b>${st.besoin}</b><span class="mut petit">nécessaires</span></div><div><b style="color:var(--vert)">${st.ok}</b><span class="mut petit">prêts</span></div>${st.teindre ? `<div><b style="color:var(--bleu)">${st.teindre}</b><span class="mut petit">à teindre</span></div>` : ""}<div><b style="color:${st.manque ? "var(--rouge)" : "var(--vert)"}">${st.manque}</b><span class="mut petit">manquants</span></div>${toutes.some((r) => r.obtenu) ? `<div><b style="color:#6fd0c0">${toutes.reduce((x, r) => x + r.obtenu, 0)}</b><span class="mut petit">obtenus</span></div>` : ""}${nbRecup ? `<div><b style="color:var(--or2)">${nbFait}/${nbRecup}</b><span class="mut petit">récupérés</span></div>` : ""}</div>
  <div class="rangee" style="margin-bottom:10px">
    ${[["tout", "Tout"], ["recup", `À récupérer (${nbRecup - nbFait})`], ["manque", "Manquants / à teindre"], ...(nbRetirer ? [["retirer", `À retirer (${nbRetirer - nbRetire})`]] : [])].map(([v, l]) => `<button class="chip ${filtre === v ? "actif" : ""}" data-act="filtre-projet" data-v="${v}">${l}</button>`).join("")}
    ${lien ? `<a class="btn" style="text-decoration:none" target="_blank" rel="noopener" href="${lien}">Envoyer ce qui manque vers Teamcraft ↗</a>` : ""}
    <a class="btn" style="text-decoration:none" target="_blank" rel="noopener" href="${lienTeamcraftTout(p, T_PAR_ID)}">Envoyer tout le projet ↗</a>
    ${protege(p.lieuId) ? "" : `<button class="btn" data-act="ranger" data-id="${p.id}">📦 ${p.lieuId ? `Ranger dans ${esc(lieuNom(p.lieuId))}…` : "Ranger dans un lieu…"}</button>`}
    <button class="btn petit danger" data-act="projet-suppr" data-id="${p.id}" style="margin-left:auto">Supprimer le projet</button>
  </div>
  ${p.rangeLe && p.lieuId ? `<p class="petit" style="margin:-4px 0 10px">✓ Rangé dans ${lieuEm(p.lieuId)} <b>${esc(lieuNom(p.lieuId))}</b> le ${new Date(p.rangeLe).toLocaleDateString("fr")}</p>` : ""}
  <p class="mut petit" style="margin:-4px 0 10px">${lien ? "« Ce qui manque » : meubles manquants et teintures nécessaires. " : ""}« Tout le projet » : tous les meubles et toutes leurs teintures ; tu coches dans Teamcraft ce que tu as déjà.</p>
  ${[[lien, "ce qui manque"], [lienTeamcraftTout(p, T_PAR_ID), "tout le projet"]].filter(([u]) => u).map(([u, titre]) => {
    const items = atob(u.split("/import/")[1]).split(";").map((x) => { const [id, , q] = x.split(","); return { id: +id, q: +q }; });
    const nomItem = (id) => PAR_ID.get(id)?.nom || (TEINTURES.find((t) => t.itemId === id) ? "Teinture " + TEINTURES.find((t) => t.itemId === id).nom.toLowerCase() : `Objet n° ${id}`);
    return `<details class="petit" style="margin:-4px 0 8px"><summary class="mut" style="cursor:pointer">Voir ce qui est envoyé pour « ${titre} » (${items.length} objets différents, ${items.reduce((x, i) => x + i.q, 0)} au total)</summary>
      <div style="columns:2 180px;margin-top:6px">${items.map((i) => `<div>${esc(nomItem(i.id))} ×${i.q}</div>`).join("")}</div></details>`;
  }).join("")}
  ${p.ignores?.length ? `<div class="mut petit" style="margin-bottom:8px">Ignoré à l'import : ${p.ignores.map(esc).join(", ")}</div>` : ""}
  ${filtre === "retirer" ? "" : `<p class="tl-etat petit mut" style="margin:0 0 6px">Détail par teinture : <span class="v">✓</span> prêts · <span class="b">🎨</span> à teindre · <span class="t">⬇</span> obtenus · <span class="r">✗</span> manquants</p>`}
  ${filtre === "retirer" ? "" : `<div class="lignes">${rows.map((r) => {
    const m = PAR_ID.get(r.objetId);
    const badge = r.etat === "ok" ? "complet ✓" : r.etat === "obtenu" ? "obtenu ✓" : r.etat === "teindre" ? `${r.aTeindre} à teindre` : `manque ${r.manque}`;
    return `<div class="pl ${r.etat}${r.recupere ? " fait" : ""}">
      ${ico(m?.icone)}
      <div class="pl-c">
        <a href="#" data-act="objet" data-id="${r.objetId}"><b>${esc(m?.nom ?? "Objet inconnu")}</b></a>
        ${r.lignes.length > 1 || r.lignes[0].teinture ? `<div class="teintes">${r.lignes.map((l) => `<div class="tl">
          <span class="tl-nom">${teinteHtml(l.teinture)}</span>
          <input type="number" min="0" value="${l.quantite}" data-act="besoin" data-p="${p.id}" data-o="${l.objetId}" data-t="${l.teinture || 0}" title="Besoin">
          <span class="tl-etat">${[l.exact ? `<span class="v">✓ ${l.exact}</span>` : "", l.aTeindre ? `<span class="b">🎨 ${l.aTeindre}</span>` : "", l.obtenu ? `<span class="t">⬇ ${l.obtenu}</span>` : "", l.manque ? `<span class="r">✗ ${l.manque}</span>` : ""].filter(Boolean).join(" ")}</span>
        </div>`).join("")}</div>
        <div class="rangee petit" style="margin:4px 0"><span class="mut">Besoin</span><b>${r.quantite}</b><span class="mut">Prêts</span><b>${r.exact}</b>` : `
        <div class="rangee petit" style="margin:4px 0">
          <span class="mut">Besoin</span><input type="number" min="0" value="${r.quantite}" data-act="besoin" data-p="${p.id}" data-o="${r.objetId}" data-t="0" style="width:58px;padding:3px 6px;text-align:center">
          <span class="mut">Prêts</span><b>${r.exact}</b>`}
          <span class="badge ${r.etat}">${badge}</span>
          ${r.aTeindre && r.manque ? `<span class="badge teindre">${r.aTeindre} à teindre</span>` : ""}
        </div>
        ${r.manqueInitial ? `<div class="obt">
          <span class="mut">Obtenus</span>
          <button data-act="obtenu" data-p="${p.id}" data-o="${r.objetId}" data-v="${r.obtenu - 1}" ${r.obtenu ? "" : "disabled"}>−</button>
          <b>${r.obtenu}/${r.manqueInitial}</b>
          <button data-act="obtenu" data-p="${p.id}" data-o="${r.objetId}" data-v="${r.obtenu + 1}" ${r.obtenu < r.manqueInitial ? "" : "disabled"}>+</button>
          <label class="recup" style="margin:0"><input type="checkbox" data-act="obtenu-tout" data-p="${p.id}" data-o="${r.objetId}" data-n="${r.manqueInitial}" ${r.obtenu >= r.manqueInitial ? "checked" : ""}> Tout</label>
        </div>` : ""}
        <div class="petit">${Object.entries(r.ou).map(([lid, q]) => `<span class="ou">${lieuEm(lid)} ${esc(lieuNom(lid))} ×${q}${lid === p.lieuId ? " (sur place)" : ""}</span>`).join("") || `<span class="mut">Rangé nulle part</span>`}${(() => {
          const qp = DATA.stock.filter((s) => s.objetId === r.objetId && s.lieuId !== p.lieuId && s.quantite > 0 && protege(s.lieuId)).reduce((x, s) => x + s.quantite, 0);
          return qp ? ` <span class="mut">· 🔒 ${qp} dans un housing à conserver</span>` : "";
        })()}</div>
        ${r.aRecuperer ? `<label class="recup"><input type="checkbox" data-act="recup" data-p="${p.id}" data-o="${r.objetId}" ${r.recupere ? "checked" : ""}> ${r.recupere ? "Récupéré ✓" : "Récupéré ?"}</label>` : ""}
      </div></div>`;
  }).join("")}
    ${rows.length ? "" : `<div class="vide carte">Tout est prêt 🎉</div>`}</div>`}
  ${nbRetirer && (filtre === "tout" || filtre === "retirer") ? `
  <h3 style="margin:18px 0 4px;color:var(--or2);font-weight:normal;font-family:Georgia,serif">À retirer de ${lieuEm(p.lieuId)} ${esc(lieuNom(p.lieuId))} <span class="mut petit">(${nbRetire}/${nbRetirer} retirés)</span></h3>
  <p class="mut petit" style="margin:0 0 8px">Objets actuellement dans ce lieu qui ne font pas partie du projet. Le bouton « Ranger » peut les envoyer dans un autre lieu.</p>
  <div class="lignes">${retirer.filter((r) => filtre === "tout" || !retires[r.id]).map((r) => {
    const m = PAR_ID.get(r.objetId), fait = !!retires[r.id];
    return `<div class="pl retirer${fait ? " fait" : ""}">${ico(m?.icone)}<div class="pl-c">
      <a href="#" data-act="objet" data-id="${r.objetId}"><b>${esc(m?.nom ?? "Objet inconnu")}</b></a>
      ${m?.teignable ? `<div>${teinteHtml(r.teinture)}</div>` : ""}
      <div class="rangee petit" style="margin-top:4px"><span class="badge retirer">retirer ×${r.quantite}</span>
      <label class="recup" style="margin:0"><input type="checkbox" data-act="retire" data-p="${p.id}" data-k="${r.id}" ${fait ? "checked" : ""}> ${fait ? "Retiré ✓" : "Retiré ?"}</label></div>
    </div></div>`;
  }).join("")}</div>` : ""}`;
}
function ouvrirRanger(pid) {
  const p = DATA.projets.find((x) => x.id === pid); if (!p) return;
  if (!DATA.lieux.length) { toast("Crée d'abord un lieu dans l'onglet « Lieux »"); return; }
  if (!lieuxProjet().length) { toast("Tous tes lieux sont en « housing à conserver »"); return; }
  const dest = document.getElementById("r-lieu")?.value || (p.lieuId && !protege(p.lieuId) ? p.lieuId : lieuxProjet()[0].id);
  const ajout = document.getElementById("r-ajout") ? document.getElementById("r-ajout").checked : true;
  const nbRet = aRetirer(p, DATA.stock, dest).reduce((x, r) => x + r.quantite, 0);
  const selRet = document.getElementById("r-retrait");
  const versRet = selRet ? selRet.value : (p.retraitVers || "");
  const { bilan } = planRangement(p, stockPour({ lieuId: dest }), dest, ajout, versRet || null);
  const total = p.lignes.reduce((a, l) => a + l.quantite, 0);
  const ligne = (n, txt, coul) => n ? `<div class="ligne"><b style="min-width:34px;color:${coul}">${n}</b><span>${txt}</span></div>` : "";
  $dlgc.innerHTML = `<h2>Ranger « ${esc(p.nom)} »</h2>
    <p class="mut petit">Une fois les meubles posés dans le jeu, l'appli met ton stock à jour : les ${total} meubles du projet se retrouvent dans le lieu choisi, avec leur teinture.</p>
    <div class="form"><label>Lieu où les meubles sont posés${p.lieuId ? "" : " (il deviendra le lieu du projet)"}</label>
      <select id="r-lieu" data-act="r-maj">${lieuxProjet().map((l) => `<option value="${l.id}" ${l.id === dest ? "selected" : ""}>${TYPES[l.type]?.em} ${esc(l.nom)}</option>`).join("")}</select>
      <label class="petit" style="color:var(--txt)"><input type="checkbox" id="r-ajout" data-act="r-maj" ${ajout ? "checked" : ""}> Ajouter aussi les meubles qui manquaient (achetés ou fabriqués depuis)</label>
      ${nbRet ? `<label>${nbRet} objet${nbRet > 1 ? "s" : ""} de ce lieu ne font pas partie du projet. Les déplacer vers :</label>
      <select id="r-retrait" data-act="r-maj"><option value="">Ne pas les déplacer (laisser dans le lieu)</option>${lieuxProjet().filter((l) => l.id !== dest).map((l) => `<option value="${l.id}" ${l.id === versRet ? "selected" : ""}>${TYPES[l.type]?.em} ${esc(l.nom)}</option>`).join("")}</select>` : ""}
    </div>
    <div class="lignes" style="margin-top:12px">
      ${ligne(bilan.surPlace, "déjà sur place, rien à changer", "var(--vert)")}
      ${ligne(bilan.deplaces, "déplacés depuis tes autres lieux", "var(--or2)")}
      ${ligne(bilan.teints, "teints ou reteints (pris parmi tes meubles d'une autre teinte)", "var(--bleu)")}
      ${ligne(bilan.ajoutes, "ajoutés au stock", "var(--or2)")}
      ${ligne(bilan.manquants, "manquants, laissés de côté", "var(--rouge)")}
      ${ligne(bilan.retires, "retirés du lieu et rangés ailleurs", "#c39be0")}
    </div>
    <div class="rangee" style="margin-top:12px"><button class="btn prim" data-act="ranger-ok" data-id="${pid}">Ranger</button><button class="btn" data-act="fermer">Annuler</button></div>`;
  if (!$dlg.open) $dlg.showModal();
}
let IMPORT = null, IMPORT_TEXTE = "";
let IMPORT_LIEU = null;
function ouvrirImport(lieuId = null) {
  IMPORT = null; IMPORT_TEXTE = ""; IMPORT_LIEU = lieuId;
  const lieu = lieuId && DATA.lieux.find((l) => l.id === lieuId);
  $dlgc.innerHTML = `<h2>${lieu ? `Importer le contenu de « ${esc(lieu.nom)} »` : "Importer une liste"}</h2>
    <p class="mut petit">${lieu ? "Le plus simple : l'export MakePlace de ce logement (.txt ou .json), avec les teintures. Tu peux aussi coller une liste tapée à la main, une ligne par objet : « Armoire uldienne: 2 » ou « 2x Armoire uldienne »." : "Formats acceptés : export MakePlace (.txt ou .json, avec les teintures) et liste Teamcraft copiée en texte. Une ligne par objet, du type « Armoire uldienne: 2 » ou « 2x Armoire uldienne »."}</p>
    <div class="form">${lieu ? `
    <label><input type="radio" name="i-mode" value="ajouter" checked> Ajouter au contenu actuel</label>
    <label><input type="radio" name="i-mode" value="remplacer"> Remplacer tout le contenu actuel du lieu</label>
    <input type="hidden" id="i-nom"><input type="hidden" id="i-lieu" value="${lieuId}">` : `<label>Nom du projet</label><input type="text" id="i-nom" placeholder="ex. Appartement de Khubunjin">
    <label>Lieu du projet</label><select id="i-lieu"><option value="">Aucun pour l'instant</option>${lieuxProjet().map((l) => `<option value="${l.id}">${TYPES[l.type]?.em} ${esc(l.nom)}</option>`).join("")}</select>`}
    <label>Liste : glisse un fichier ici, colle le texte, ou <label for="i-fichier" style="color:var(--or2);text-decoration:underline;cursor:pointer">choisis un fichier</label></label>
    <input type="file" id="i-fichier" accept=".txt,.json,.csv,text/plain,application/json" style="display:none">
    <textarea id="i-texte" placeholder="Aqueduc en acajou (Teinture marron écorce): 8&#10;Cloison royale: 2&#10;2x Armoire uldienne"></textarea>
    <div class="rangee"><button class="btn prim" data-act="import-analyse">Analyser</button><button class="btn" data-act="fermer">Annuler</button></div></div>
    <div id="i-res"></div>`;
  $dlg.showModal();
}
function analyserImport() {
  const am = document.getElementById("i-amen")?.checked || false;
  IMPORT = analyser(IMPORT_TEXTE, contexte(), { amenagements: am });
  rendreImport();
}
function rendreImport() {
  const r = IMPORT; const el = document.getElementById("i-res"); if (!el) return;
  const tot = r.lignes.reduce((a, l) => a + l.quantite, 0);
  const teints = r.lignes.filter((l) => l.teinture).reduce((a, l) => a + l.quantite, 0);
  el.innerHTML = `<div class="carte" style="margin-top:12px">
    <div class="mut petit">Format détecté : ${esc(r.format)}${r.info ? " · " + esc(r.info) : ""}</div>
    <b>${tot} objet${tot > 1 ? "s" : ""} reconnu${tot > 1 ? "s" : ""}</b> <span class="mut petit">(${r.lignes.length} lignes${teints ? `, dont ${teints} teints` : ""})</span>
    ${r.nbAmenagements ? `<label class="petit" style="display:block;margin-top:6px"><input type="checkbox" id="i-amen" data-act="i-amen" ${document.getElementById("i-amen")?.checked ? "checked" : ""}> Inclure les ${r.nbAmenagements} aménagements (sol, luminaire, murs…)</label>` : ""}
    ${r.inconnus.length ? `<p class="petit">${r.inconnus.length} ligne${r.inconnus.length > 1 ? "s" : ""} non reconnue${r.inconnus.length > 1 ? "s" : ""}. Choisis l'objet correspondant ou laisse vide pour l'ignorer (matériaux, objets hors housing…).</p>
    <datalist id="dl-noms">${MEUBLES.map((m) => `<option value="${esc(m.nom)}">`).join("")}</datalist>
    <div class="lignes">${r.inconnus.map((u, i) => `<div class="ligne"><span style="flex:1;min-width:120px">${esc(u.texte)} <span class="mut">×${u.quantite}</span></span>
      <input type="text" list="dl-noms" data-inc="${i}" placeholder="Objet correspondant…" style="flex:2;min-width:160px"></div>`).join("")}</div>` : ""}
    <button class="btn prim" data-act="import-ok" style="margin-top:8px">${IMPORT_LIEU ? "Ranger dans ce lieu" : "Créer le projet"}</button></div>`;
}
// Met à jour un compteur par meuble d'un projet (obtenus, récupérés), en remplaçant les anciennes clés par teinture
async function majCompteur(pid, champ, objetId, valeur) {
  const p = DATA.projets.find((x) => x.id === pid); if (!p) return;
  const obj = Object.fromEntries(Object.entries(p[champ] || {}).filter(([k]) => k !== String(objetId) && !k.startsWith(objetId + "_")));
  if (valeur) obj[objetId] = valeur;
  await ecrire([{ op: "update", col: "projets", id: pid, data: { [champ]: obj } }]);
}
async function chargerFichier(f) {
  if (!f) return;
  IMPORT_TEXTE = await lireFichier(f);
  const ta = document.getElementById("i-texte");
  ta.value = IMPORT_TEXTE.length > 4000 ? `Fichier « ${f.name} » chargé (${Math.round(IMPORT_TEXTE.length / 1024)} Ko)` : IMPORT_TEXTE;
  ta.dataset.fichier = "1";
  const nom = document.getElementById("i-nom");
  if (!nom.value.trim()) nom.value = f.name.replace(/(\.list)?\.[^.]+$/, "").replace(/_/g, " ");
  analyserImport();
}

// ---------- Réglages ----------
function vueReglages() {
  const d = DATA.reglages.find((r) => r.id === "discord") || {};
  return `<h2>Réglages</h2>
  <div class="carte form"><b>Alertes Discord</b>
    <span class="mut petit">Quand un patch ajoute des meubles, le serveur envoie un message dans ce salon. Dans Discord : Paramètres du salon › Intégrations › Webhooks › Nouveau webhook › Copier l'URL.</span>
    <input type="url" id="r-webhook" placeholder="https://discord.com/api/webhooks/…" value="${esc(d.webhook || "")}">
    <div class="rangee"><button class="btn prim" data-act="webhook-ok">Enregistrer</button>${d.webhook ? `<span class="mut petit">✓ Webhook enregistré</span>` : ""}</div>
  </div>
  <div class="carte" style="margin-top:12px"><b>Catalogue</b>
    <p class="mut petit" style="margin:6px 0 0">${MEUBLES.length.toLocaleString("fr")} objets · ${TEINTURES.length - 1} teintures · mis à jour le ${VERSION.importeLe ? new Date(VERSION.importeLe).toLocaleString("fr") : "?"}<br>Données du jeu fournies par XIVAPI.</p>
  </div>
  <div class="carte rangee" style="margin-top:12px;justify-content:space-between"><span>Connecté : <b>${esc(user.email)}</b></span>${modeDemo ? `<button class="btn petit danger" data-act="demo-reset">Réinitialiser la démo</button>` : `<button class="btn petit" data-act="deco">Se déconnecter</button>`}</div>`;
}

// ---------- Évènements ----------
async function action(e) {
  const t = e.target.closest("[data-act]"); if (!t) return;
  const act = t.dataset.act, id = t.dataset.id;
  if (t.tagName === "A") e.preventDefault();
  try {
    switch (act) {
      case "connexion": await connexion(); break;
      case "deco": await deconnexion(); break;
      case "onglet": ui.onglet = t.dataset.v; ui.projet = null; ui.limite = 300; rendre(); scrollTo(0, 0); break;
      case "groupe": ui.groupe = t.dataset.v; ui.categorie = ""; ui.limite = 300; rendre(); break;
      case "plus": ui.limite += 300; rendre(); break;
      case "plier": { const k = t.dataset.v; const etait = t.getAttribute("aria-expanded") === "true"; (ui.q || ui.lieu || ui.categorie ? ui.ouvertFiltre : ui.ouvert).set(k, !etait); sauverPlis(); rendre(); break; }
      case "plier-tout": {
        const plis = ui.q || ui.lieu || ui.categorie ? ui.ouvertFiltre : ui.ouvert;
        for (const m of filtrer()) plis.set(`${m.zone} · ${m.categorie}`, t.dataset.v === "1");
        sauverPlis(); rendre(); break;
      }
      case "objet": ouvrirObjet(+id); break;
      case "fermer": $dlg.close(); break;
      case "qte": {
        const s = DATA.stock.find((x) => x.id === id); const q = s.quantite + +t.dataset.d;
        await ecrire([q > 0 ? { op: "update", col: "stock", id, data: { quantite: q } } : { op: "delete", col: "stock", id }]); break;
      }
      case "ajouter": {
        const q = Math.max(1, +document.getElementById("a-qte").value || 1);
        const te = +(document.getElementById("a-teinte")?.value || 0);
        await ajouterStock(+id, document.getElementById("a-lieu").value, te, q); toast("Ajouté ✓"); break;
      }
      case "deplacer": ouvrirDeplacer(id); break;
      case "deplacer-ok": {
        const s = DATA.stock.find((x) => x.id === id); const dest = document.getElementById("d-lieu").value;
        const q = Math.min(s.quantite, Math.max(1, +document.getElementById("d-qte").value || 1));
        const did = stockId(s.objetId, dest, s.teinture); const ex = DATA.stock.find((x) => x.id === did);
        await ecrire([
          s.quantite - q > 0 ? { op: "update", col: "stock", id, data: { quantite: s.quantite - q } } : { op: "delete", col: "stock", id },
          { op: "set", col: "stock", id: did, data: { objetId: s.objetId, lieuId: dest, teinture: s.teinture || 0, quantite: (ex?.quantite || 0) + q } },
        ]);
        toast("Déplacé ✓"); ouvrirObjet(s.objetId); break;
      }
      case "lieu-edit": ouvrirLieu(id); break;
      case "lieu-ok": {
        const nom = document.getElementById("l-nom").value.trim(); if (!nom) { toast("Donne un nom au lieu"); return; }
        await ecrire([{ op: id ? "update" : "set", col: "lieux", id: id || nouvelId(), data: {
          type: document.getElementById("l-type").value, nom,
          monde: document.getElementById("l-monde").value.trim(), notes: document.getElementById("l-notes").value.trim(),
          protege: document.getElementById("l-protege").checked,
          ...(id ? {} : { cree: Date.now() }) } }]);
        $dlg.close(); toast(id ? "Lieu modifié ✓" : "Lieu créé ✓"); break;
      }
      case "voir-lieu": ui.ouvertFiltre = new Map(); ui.onglet = "catalogue"; ui.lieu = id; ui.zone = ui.groupe = ui.categorie = ui.q = ""; rendre(); break;
      case "lieu-suppr": ouvrirSupprLieu(id); break;
      case "lieu-suppr-ok": {
        const mode = document.querySelector("input[name=s-mode]:checked")?.value || "supprimer";
        const dest = document.getElementById("s-dest")?.value;
        const ops = [];
        const ajouts = new Map();
        for (const s of DATA.stock.filter((s) => s.lieuId === id)) {
          ops.push({ op: "delete", col: "stock", id: s.id });
          if (mode === "deplacer" && dest && s.quantite > 0) {
            const did = stockId(s.objetId, dest, s.teinture);
            const base = ajouts.get(did)?.quantite ?? (DATA.stock.find((x) => x.id === did)?.quantite || 0);
            ajouts.set(did, { objetId: s.objetId, lieuId: dest, teinture: s.teinture || 0, quantite: base + s.quantite });
          }
        }
        for (const [did, data] of ajouts) ops.push({ op: "set", col: "stock", id: did, data });
        for (const p of DATA.projets.filter((p) => p.lieuId === id))
          ops.push({ op: "update", col: "projets", id: p.id, data: { lieuId: mode === "deplacer" && dest ? dest : null } });
        ops.push({ op: "delete", col: "lieux", id });
        await ecrire(ops); if (ui.lieu === id) ui.lieu = "";
        $dlg.close(); toast("Lieu retiré ✓"); break;
      }
      case "import": ouvrirImport(); break;
      case "lieu-import": ouvrirImport(id); break;
      case "import-analyse": {
        const ta = document.getElementById("i-texte");
        if (!ta.dataset.fichier) IMPORT_TEXTE = ta.value;
        analyserImport(); break;
      }
      case "import-ok": {
        const nom = document.getElementById("i-nom").value.trim() || "Projet du " + new Date().toLocaleDateString("fr");
        const lignes = IMPORT.lignes.map((l) => ({ ...l })); const ignores = [];
        document.querySelectorAll("[data-inc]").forEach((inp) => {
          const u = IMPORT.inconnus[+inp.dataset.inc]; const o = NOMS.get(norm(inp.value));
          if (o) {
            const te = o.teignable ? u.teinture || 0 : 0;
            const ex = lignes.find((l) => l.objetId === o.id && l.teinture === te);
            if (ex) ex.quantite += u.quantite; else lignes.push({ objetId: o.id, teinture: te, quantite: u.quantite });
          } else ignores.push(u.texte);
        });
        if (!lignes.length) { toast("Aucun objet de housing reconnu"); return; }
        if (IMPORT_LIEU) {
          const lid = IMPORT_LIEU, remplacer = document.querySelector("input[name=i-mode]:checked")?.value === "remplacer";
          const qte = new Map();
          if (!remplacer) for (const st of DATA.stock.filter((x) => x.lieuId === lid)) qte.set(st.id, st.quantite);
          for (const l of lignes) { const k = stockId(l.objetId, lid, l.teinture); qte.set(k, (qte.get(k) || 0) + l.quantite); }
          const ops = [];
          if (remplacer) for (const st of DATA.stock.filter((x) => x.lieuId === lid && !qte.has(x.id))) ops.push({ op: "delete", col: "stock", id: st.id });
          for (const [k, q] of qte) {
            const [o, , te] = k.split("_");
            ops.push({ op: "set", col: "stock", id: k, data: { objetId: +o, lieuId: lid, teinture: +te, quantite: q } });
          }
          await ecrire(ops); $dlg.close();
          toast(`${lignes.reduce((a, l) => a + l.quantite, 0)} objets rangés dans ${lieuNom(lid)} ✓`); break;
        }
        const pid = nouvelId();
        await ecrire([{ op: "set", col: "projets", id: pid, data: { nom, lignes, ignores, source: IMPORT.format, lieuId: document.getElementById("i-lieu").value || null, cree: Date.now() } }]);
        $dlg.close(); ui.projet = pid; ui.onglet = "projets"; rendre(); break;
      }
      case "ranger": ouvrirRanger(id); break;
      case "obtenu": await majCompteur(t.dataset.p, "obtenus", t.dataset.o, Math.max(0, +t.dataset.v)); break;
      case "filtre-projet": ui.filtreProjet = t.dataset.v; rendre(); break;
      case "ranger-ok": {
        const p = DATA.projets.find((x) => x.id === id);
        const dest = document.getElementById("r-lieu").value;
        const vers = document.getElementById("r-retrait")?.value || null;
        const { ops, bilan } = planRangement(p, stockPour({ lieuId: dest }), dest, document.getElementById("r-ajout").checked, vers);
        ops.push({ op: "update", col: "projets", id, data: { obtenus: {}, lieuId: dest, rangeLe: Date.now(), retraitVers: vers || null, ...(vers ? { retires: {} } : {}) } });
        await ecrire(ops); $dlg.close();
        toast(`Rangé ✓ ${bilan.deplaces + bilan.teints + bilan.ajoutes} meubles mis à jour`); break;
      }
      case "projet": ui.filtreProjet = "tout"; ui.projet = id; rendre(); scrollTo(0, 0); break;
      case "projets": ui.projet = null; rendre(); break;
      case "projet-suppr":
        $dlgc.innerHTML = `<h2>Supprimer ce projet ?</h2><p class="mut">Ton stock n'est pas touché.</p>
          <div class="rangee"><button class="btn prim" data-act="projet-suppr-ok" data-id="${id}">Supprimer</button><button class="btn" data-act="fermer">Annuler</button></div>`;
        $dlg.showModal(); break;
      case "projet-suppr-ok": await ecrire([{ op: "delete", col: "projets", id }]); ui.projet = null; $dlg.close(); rendre(); break;
      case "webhook-ok": {
        const v = document.getElementById("r-webhook").value.trim();
        if (v && !/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(v)) { toast("Ce n'est pas une adresse de webhook Discord"); return; }
        await ecrire([{ op: "set", col: "reglages", id: "discord", data: { webhook: v } }]); toast("Enregistré ✓"); break;
      }
      case "demo-reset": try { localStorage.removeItem("kaverne-demo"); } catch {} location.reload(); break;
    }
  } catch (err) { console.error(err); toast("Erreur : " + (err.message || err)); }
}
document.addEventListener("click", action);
document.addEventListener("change", async (e) => {
  const t = e.target;
  if (/^f-/.test(t.id)) ui.ouvertFiltre = new Map();
  if (t.id === "f-lieu") { ui.lieu = t.value; ui.limite = 300; rendre(); }
  else if (t.id === "f-zone") { ui.zone = t.value; ui.categorie = ""; rendre(); }
  else if (t.id === "f-cat") { ui.categorie = t.value; rendre(); }
  else if (t.dataset.act === "changer-teinte") {
    const s = DATA.stock.find((x) => x.id === t.dataset.id); if (!s) return;
    const te = +t.value; if (te === (s.teinture || 0)) return;
    const nid = stockId(s.objetId, s.lieuId, te), ex = DATA.stock.find((x) => x.id === nid);
    await ecrire([{ op: "delete", col: "stock", id: s.id },
      { op: "set", col: "stock", id: nid, data: { objetId: s.objetId, lieuId: s.lieuId, teinture: te, quantite: (ex?.quantite || 0) + s.quantite } }]);
    toast(te ? `Teinture changée : ${T_PAR_ID.get(te)?.nom}` : "Teinture retirée");
  }
  else if (t.dataset.act === "obtenu-tout") await majCompteur(t.dataset.p, "obtenus", t.dataset.o, t.checked ? +t.dataset.n : 0);
  else if (t.dataset.act === "retire") {
    const p = DATA.projets.find((x) => x.id === t.dataset.p);
    const retires = { ...(p.retires || {}) };
    if (t.checked) retires[t.dataset.k] = true; else delete retires[t.dataset.k];
    await ecrire([{ op: "update", col: "projets", id: p.id, data: { retires } }]);
  }
  else if (t.dataset.act === "recup") await majCompteur(t.dataset.p, "recup", t.dataset.o, t.checked ? 1 : 0);
  else if (t.id === "i-amen") analyserImport();
  else if (t.dataset.act === "projet-lieu") await ecrire([{ op: "update", col: "projets", id: t.dataset.id, data: { lieuId: t.value || null } }]);
  else if (t.dataset.act === "r-maj") ouvrirRanger(document.querySelector("[data-act=ranger-ok]").dataset.id);
  else if (t.dataset.act === "besoin") {
    const p = DATA.projets.find((x) => x.id === t.dataset.p); const q = Math.max(0, +t.value || 0);
    const lignes = p.lignes.map((l) => (l.objetId === +t.dataset.o && (l.teinture || 0) === +t.dataset.t ? { ...l, quantite: q } : l)).filter((l) => l.quantite > 0);
    await ecrire([{ op: "update", col: "projets", id: p.id, data: { lignes } }]);
  }
});
let tq;
document.addEventListener("input", (e) => {
  if (e.target.id === "i-texte") delete e.target.dataset.fichier;
  if (e.target.id !== "q") return;
  clearTimeout(tq);
  tq = setTimeout(() => {
    ui.q = e.target.value; ui.limite = 300; ui.ouvertFiltre = new Map(); const pos = e.target.selectionStart; rendre();
    const n = document.getElementById("q"); n.focus(); n.setSelectionRange(pos, pos);
  }, 180);
});
document.addEventListener("change", (e) => { if (e.target.id === "i-fichier") chargerFichier(e.target.files[0]); });
document.addEventListener("dragover", (e) => { if (e.target.closest?.("#i-texte")) { e.preventDefault(); e.target.style.borderColor = "var(--or)"; } });
document.addEventListener("dragleave", (e) => { if (e.target.id === "i-texte") e.target.style.borderColor = ""; });
document.addEventListener("drop", (e) => {
  if (!e.target.closest?.("#i-texte") || !e.dataTransfer?.files?.length) return;
  e.preventDefault(); e.target.style.borderColor = ""; chargerFichier(e.dataTransfer.files[0]);
});
$dlg.addEventListener("close", () => { delete $dlg.dataset.objet; });

// ---------- Détection des mises à jour du site ----------
let BUILD = null, alerteMaj = false;
const lireJson = (f) => fetch(new URL(`${f}?t=${Date.now()}`, new URL(".", import.meta.url)), { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
async function verifierMaj() {
  if (alerteMaj || document.hidden) return;
  const [b, v] = await Promise.all([lireJson("build.json"), lireJson("data/version.json")]);
  const siteChange = b && BUILD && b.build !== BUILD.build;
  const catChange = v && VERSION.importeLe && v.importeLe !== VERSION.importeLe;
  if (!siteChange && !catChange) return;
  alerteMaj = true;
  const d = document.createElement("div");
  d.className = "maj";
  d.innerHTML = `<span>✨ ${catChange && !siteChange ? "De nouveaux meubles sont arrivés dans le catalogue" : "Une nouvelle version de La Kaverne est disponible"}</span>
    <button class="btn prim" id="maj-ok">Recharger</button><button class="btn petit" id="maj-plus-tard">Plus tard</button>`;
  document.body.appendChild(d);
  d.querySelector("#maj-plus-tard").onclick = () => { d.remove(); setTimeout(() => (alerteMaj = false), 30 * 60 * 1000); };
  d.querySelector("#maj-ok").onclick = async () => {
    d.querySelector("#maj-ok").textContent = "Rechargement…";
    // Force le navigateur à reprendre les fichiers du site plutôt que sa copie en cache
    const base = new URL(".", import.meta.url);
    await Promise.all(["index.html", "app.js", "store.js", "projets.js", "config.js", "data/meubles.json", "data/teintures.json", "data/version.json", "data/icones.json"]
      .map((f) => fetch(new URL(f, base), { cache: "reload" }).catch(() => {})));
    location.reload();
  };
}
setInterval(verifierMaj, 5 * 60 * 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) verifierMaj(); });

// ---------- Démarrage ----------
function donneesDemo() {
  const trouve = (n) => MEUBLES.find((m) => m.nom.startsWith(n))?.id;
  const L = [
    { id: "d1", type: "maison", nom: "Maison de la Lavandière", monde: "Moogle · secteur 12, n° 34", notes: "" },
    { id: "d2", type: "appartement", nom: "Appartement de Kugane", monde: "Moogle · Shirogane", notes: "" },
    { id: "d3", type: "servant", nom: "Servant n°1", monde: "Moogle", notes: "" },
  ];
  const S = [["Armoire uldienne", "d1", 0, 2], ["Armoire uldienne", "d3", 0, 1], ["Vase de fleurs ahriman", "d2", 0, 3], ["Table basse", "d1", 1, 1], ["Tapis", "d3", 0, 2], ["Portail de jardin en bois", "d1", 14, 1]]
    .map(([n, l, te, q]) => { const o = trouve(n); return o && { op: "set", col: "stock", id: stockId(o, l, te), data: { objetId: o, lieuId: l, teinture: te, quantite: q } }; }).filter(Boolean);
  const P = [["Armoire uldienne", 4], ["Vase de fleurs ahriman", 2], ["Portail de jardin en bois", 2], ["Horloge de table noscéenne", 1]].map(([n, q]) => ({ objetId: trouve(n), teinture: 0, quantite: q })).filter((x) => x.objetId);
  return [...L.map((l) => ({ op: "set", col: "lieux", id: l.id, data: l })), ...S, { op: "set", col: "projets", id: "dp", data: { nom: "Déco salon (exemple)", lignes: P, ignores: ["Bois de chêne"], lieuId: "d1", cree: Date.now() } }];
}

(async () => {
  const base = new URL(".", import.meta.url);
  const [m, t, v, sp] = await Promise.all(["meubles", "teintures", "version", "icones"].map((f) => fetch(new URL(`data/${f}.json`, base)).then((r) => r.json())));
  SPR = sp;
  lireJson("build.json").then((b) => (BUILD = b));
  const oz = { "Intérieur": 0, "Extérieur": 1 }, og = { "Mobilier": 0, "Aménagement": 1 };
  const emp = (x) => (x.categorie === "Employés de maison" ? 1 : 0);
  MEUBLES = m.sort((a, b) => oz[a.zone] - oz[b.zone] || og[a.groupe] - og[b.groupe] || emp(a) - emp(b) ||
    a.categorie.localeCompare(b.categorie, "fr") || a.nom.localeCompare(b.nom, "fr"));
  TEINTURES = t; VERSION = v;
  for (const x of MEUBLES) { x._n = norm(x.nom); x._ne = norm(x.nomEn); PAR_ID.set(x.id, x); NOMS.set(x._n, x); if (!NOMS.has(x._ne)) NOMS.set(x._ne, x); }
  for (const x of TEINTURES) T_PAR_ID.set(x.id, x);
  onData((d) => {
    DATA = d; indexer();
    const ouvert = $dlg.open && $dlg.dataset.objet;
    rendre(); if (ouvert) ouvrirObjet(+$dlg.dataset.objet);
  });
  await demarrer((u) => { user = u; rendre(); });
  if (modeDemo && !DATA.lieux.length) { let fait = false; try { fait = localStorage.getItem("kaverne-demo-ok"); } catch {} if (!fait) { await ecrire(donneesDemo()); try { localStorage.setItem("kaverne-demo-ok", "1"); } catch {} } }
})();
