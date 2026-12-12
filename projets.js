// Lecture des listes (MakePlace .txt / .json, Teamcraft, texte libre) et comparaison au stock.

export const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[  ]/g, " ")
  .toLowerCase().replace(/[’'`]/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();

// Lit un fichier en détectant l'encodage (MakePlace écrit ses .json en UTF-16)
export async function lireFichier(f) {
  const b = new Uint8Array(await f.arrayBuffer());
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b);
  // UTF-16 sans BOM : un octet nul sur deux
  if (b.length > 4 && b[1] === 0 && b[3] === 0) return new TextDecoder("utf-16le").decode(b);
  return new TextDecoder("utf-8").decode(b);
}

// ctx = { noms: Map(normNom -> meuble), parId: Map(id -> meuble), teinteParNom: Map, teinteParCouleur: Map }
export function analyser(texte, ctx, { amenagements = false } = {}) {
  const t = texte.replace(/^﻿/, "").trim();
  if (t.startsWith("{")) {
    try { return analyserJson(JSON.parse(t), ctx, amenagements); } catch { /* pas du JSON valide : texte */ }
  }
  return analyserTexte(t, ctx);
}

function ajouter(lignes, objetId, teinture, quantite) {
  const ex = lignes.find((l) => l.objetId === objetId && l.teinture === teinture);
  if (ex) ex.quantite += quantite; else lignes.push({ objetId, teinture, quantite });
}

function analyserJson(j, ctx, amenagements) {
  if (!j.interiorFurniture && !j.exteriorFurniture) throw new Error("JSON non reconnu");
  const lignes = [], inconnus = [];
  const meubles = [...(j.interiorFurniture || []), ...(j.exteriorFurniture || [])];
  for (const f of meubles) {
    const m = ctx.parId.get(f.itemId);
    if (!m) { inconnus.push({ texte: f.name || `#${f.itemId}`, quantite: 1 }); continue; }
    const c = f.properties?.color;
    const te = m.teignable && c ? (ctx.teinteParCouleur.get("#" + c.slice(0, 6).toLowerCase()) || 0) : 0;
    ajouter(lignes, m.id, te, 1);
  }
  const fixtures = [...(j.interiorFixture || []), ...(j.exteriorFixture || [])].filter((f) => ctx.parId.has(f.itemId));
  if (amenagements) for (const f of fixtures) ajouter(lignes, f.itemId, 0, 1);
  // Regroupe les inconnus identiques
  const inc = new Map(); for (const u of inconnus) inc.set(u.texte, (inc.get(u.texte) || 0) + 1);
  return { format: "MakePlace (JSON)", lignes, inconnus: [...inc].map(([texte, quantite]) => ({ texte, quantite })),
    nbAmenagements: fixtures.length, info: j.houseSize ? `Logement : ${j.houseSize}` : "" };
}

function analyserTexte(t, ctx) {
  let lignesBrutes = t.split(/\r?\n/);
  let format = "Texte";
  // Export MakePlace : on préfère la section « Furniture (With Dye) », et on saute la section des teintures
  const iDye = lignesBrutes.findIndex((l) => /^\s*furniture \(with dye\)\s*$/i.test(l));
  if (iDye >= 0) { lignesBrutes = lignesBrutes.slice(iDye + 1); format = "MakePlace (liste avec teintures)"; }
  const lignes = [], inconnus = [];
  let section = "";
  for (let i = 0; i < lignesBrutes.length; i++) {
    const brut = lignesBrutes[i].trim();
    if (!brut || /^[=\-_*]{3,}$/.test(brut)) continue;
    if (/^[=\-_*]{3,}$/.test((lignesBrutes[i + 1] || "").trim())) { section = norm(brut); if (format === "Texte") format = "MakePlace (liste)"; continue; }
    if (/^(dyes?|teintures?)$/.test(section)) continue;
    let qte = 1, nom = brut, m;
    if ((m = brut.match(/^(\d+)\s*[x×]\s*(.+)$/i))) { qte = +m[1]; nom = m[2]; }
    else if ((m = brut.match(/^(.+?)\s*[x×]\s*(\d+)$/i))) { nom = m[1]; qte = +m[2]; }
    else if ((m = brut.match(/^(.+)\s*[:\t;,]\s*(\d+)$/))) { nom = m[1]; qte = +m[2]; }
    nom = nom.replace(/^[-•*]\s*/, "").trim();
    let te = 0;
    const d = nom.match(/^(.*?)\s*\((?:teinture|dye)?\s*([^()]+)\)\s*$/i);
    if (d && ctx.teinteParNom.has(norm(d[2]))) { te = ctx.teinteParNom.get(norm(d[2])); nom = d[1]; }
    const o = ctx.noms.get(norm(nom));
    if (o) ajouter(lignes, o.id, o.teignable ? te : 0, qte);
    else inconnus.push({ texte: nom, quantite: qte, teinture: te });
  }
  return { format, lignes, inconnus, nbAmenagements: 0, info: "" };
}

// Comparaison au stock, objet par objet, en tenant compte des teintures.
// Priorité : objets déjà de la bonne teinture, puis objets sans teinture (à teindre).
export function comparer(projet, stock) {
  const parObjet = new Map();
  for (const l of projet.lignes) {
    if (!parObjet.has(l.objetId)) parObjet.set(l.objetId, []);
    parObjet.get(l.objetId).push(l);
  }
  const res = [];
  for (const [objetId, besoins] of parObjet) {
    const dispo = new Map(); // teinture -> quantité
    const ou = {};
    for (const s of stock.filter((s) => s.objetId === objetId && s.quantite > 0)) {
      dispo.set(s.teinture || 0, (dispo.get(s.teinture || 0) || 0) + s.quantite);
      ou[s.lieuId] = (ou[s.lieuId] || 0) + s.quantite;
    }
    const total = [...dispo.values()].reduce((a, b) => a + b, 0);
    // 1) correspondances exactes
    const r = besoins.map((l) => {
      const ex = Math.min(l.quantite, dispo.get(l.teinture || 0) || 0);
      dispo.set(l.teinture || 0, (dispo.get(l.teinture || 0) || 0) - ex);
      return { ...l, exact: ex, aTeindre: 0 };
    });
    // 2) le reste du stock (sans teinture d'abord, puis autres teintures) peut être (re)teint
    for (const x of r) {
      let reste = x.quantite - x.exact;
      const ordre = [...dispo.keys()].sort((a, b) => (a === 0 ? -1 : b === 0 ? 1 : 0));
      for (const te of ordre) {
        if (!reste) break;
        const q = Math.min(reste, dispo.get(te));
        if (q > 0) { dispo.set(te, dispo.get(te) - q); x.aTeindre += q; reste -= q; }
      }
    }
    for (const x of r) {
      x.manque = x.quantite - x.exact - x.aTeindre;
      x.etat = x.manque ? (x.exact + x.aTeindre ? "part" : "non") : x.aTeindre ? "teindre" : "ok";
      x.total = total; x.ou = ou;
      res.push(x);
    }
  }
  return res;
}

export function statistiques(lignes) {
  let besoin = 0, ok = 0, teindre = 0, manque = 0;
  for (const x of lignes) { besoin += x.quantite; ok += x.exact; teindre += x.aTeindre; manque += x.manque; }
  return { besoin, ok, teindre, manque };
}

// Lien d'import Teamcraft : meubles manquants + teintures nécessaires (manquants teints et objets à teindre)
export function lienTeamcraft(lignes, teintures) {
  const items = new Map();
  const add = (id, q) => { if (id && q > 0) items.set(id, (items.get(id) || 0) + q); };
  for (const x of lignes) {
    add(x.objetId, x.manque);
    // les meubles obtenus depuis restent à teindre : on garde leur teinture dans la liste
    if (x.teinture) add(teintures.get(x.teinture)?.itemId, (x.manqueInitial ?? x.manque) + x.aTeindre);
  }
  const s = [...items].map(([id, q]) => `${id},null,${q}`).join(";");
  return s ? "https://ffxivteamcraft.com/import/" + btoa(s) : "";
}

// Range les meubles d'un projet dans un lieu.
// Pour chaque ligne : ce qui est déjà sur place avec la bonne teinture, puis la même teinture ailleurs (déplacé),
// puis sans teinture ou d'une autre teinture (sur place d'abord, puis ailleurs) qu'on reteint, puis le reste ajouté.
export function planRangement(projet, stock, dest, ajouterManquants, retirerVers = null) {
  const cle = (o, l, t) => `${o}_${l}_${t || 0}`;
  const copie = new Map(stock.filter((s) => s.quantite > 0).map((s) => [s.id, { ...s, teinture: s.teinture || 0 }]));
  const prendre = (s, q) => { s.quantite -= q; };
  const deposer = (o, t, q) => {
    const k = cle(o, dest, t);
    const ex = copie.get(k);
    if (ex) ex.quantite += q; else copie.set(k, { id: k, objetId: o, lieuId: dest, teinture: t, quantite: q });
  };
  const bilan = { surPlace: 0, deplaces: 0, teints: 0, ajoutes: 0, manquants: 0, retires: 0 };
  // D'abord, les objets à retirer quittent le lieu (vers un autre lieu choisi)
  if (retirerVers && retirerVers !== dest) {
    for (const r of aRetirer(projet, stock, dest)) {
      const s = copie.get(r.id); if (!s) continue;
      s.quantite -= r.quantite;
      const k = cle(r.objetId, retirerVers, r.teinture), ex = copie.get(k);
      if (ex) ex.quantite += r.quantite; else copie.set(k, { id: k, objetId: r.objetId, lieuId: retirerVers, teinture: r.teinture, quantite: r.quantite });
      bilan.retires += r.quantite;
    }
  }
  const reserve = new Map(); // quantités déjà comptées sur place (par clé) pour d'autres lignes
  for (const l of projet.lignes) {
    const o = l.objetId, t = l.teinture || 0;
    let besoin = l.quantite;
    // 1) déjà sur place avec la bonne teinture
    const kSur = cle(o, dest, t), sur = copie.get(kSur);
    const libreSur = (sur?.quantite || 0) - (reserve.get(kSur) || 0);
    const q1 = Math.max(0, Math.min(besoin, libreSur));
    reserve.set(kSur, (reserve.get(kSur) || 0) + q1); besoin -= q1; bilan.surPlace += q1;
    // sources possibles, dans l'ordre de préférence
    const libre = (s) => s.quantite - (reserve.get(s.id) || 0);
    const sources = [...copie.values()].filter((s) => s.objetId === o && libre(s) > 0 && s.id !== kSur);
    const rang = (s) => (s.teinture === t ? 0 : 10) + (s.teinture === 0 ? 0 : 5) + (s.lieuId === dest ? 0 : 1);
    sources.sort((a, b) => rang(a) - rang(b));
    for (const s of sources) {
      if (!besoin) break;
      const q = Math.min(besoin, libre(s));
      prendre(s, q); deposer(o, t, q); besoin -= q;
      reserve.set(kSur, (reserve.get(kSur) || 0) + q);
      if (s.teinture !== t) bilan.teints += q; else bilan.deplaces += q;
    }
    if (besoin) {
      if (ajouterManquants) { deposer(o, t, besoin); reserve.set(kSur, (reserve.get(kSur) || 0) + besoin); bilan.ajoutes += besoin; }
      else bilan.manquants += besoin;
    }
  }
  // Opérations d'écriture : seulement ce qui a changé
  const avant = new Map(stock.map((s) => [s.id, s.quantite]));
  const ops = [];
  for (const [id, s] of copie) {
    if ((avant.get(id) || 0) === s.quantite) continue;
    ops.push(s.quantite > 0
      ? { op: "set", col: "stock", id, data: { objetId: s.objetId, lieuId: s.lieuId, teinture: s.teinture, quantite: s.quantite } }
      : { op: "delete", col: "stock", id });
  }
  return { bilan, ops };
}

// Lien d'import Teamcraft : tout le projet (meubles + teintures de chaque ligne teinte), sans tenir compte du stock
export function lienTeamcraftTout(projet, teintures) {
  const items = new Map();
  const add = (id, q) => { if (id && q > 0) items.set(id, (items.get(id) || 0) + q); };
  for (const l of projet.lignes) {
    add(l.objetId, l.quantite);
    if (l.teinture) add(teintures.get(l.teinture)?.itemId, l.quantite);
  }
  const s = [...items].map(([id, q]) => `${id},null,${q}`).join(";");
  return s ? "https://ffxivteamcraft.com/import/" + btoa(s) : "";
}

// Objets présents dans le lieu du projet mais dont le projet n'a pas besoin.
// Le projet « consomme » d'abord ce qui est sur place avec la bonne teinture, puis ce qui est sur place d'une autre teinte (à reteindre) ;
// le reste du lieu est à retirer.
export function aRetirer(projet, stock, lieuId) {
  if (!lieuId) return [];
  const besoin = new Map(); // objet -> Map(teinture -> qté)
  for (const l of projet.lignes) {
    if (!besoin.has(l.objetId)) besoin.set(l.objetId, new Map());
    const m = besoin.get(l.objetId); m.set(l.teinture || 0, (m.get(l.teinture || 0) || 0) + l.quantite);
  }
  const surPlace = stock.filter((s) => s.lieuId === lieuId && s.quantite > 0).map((s) => ({ ...s, teinture: s.teinture || 0, reste: s.quantite }));
  for (const [o, parTeinte] of besoin) {
    const ici = surPlace.filter((s) => s.objetId === o);
    let resteBesoin = 0;
    for (const [te, q] of parTeinte) {
      const s = ici.find((x) => x.teinture === te);
      const pris = Math.min(q, s?.reste || 0);
      if (s) s.reste -= pris;
      resteBesoin += q - pris;
    }
    for (const s of ici.sort((a, b) => (a.teinture === 0 ? -1 : 0) - (b.teinture === 0 ? -1 : 0))) {
      const pris = Math.min(resteBesoin, s.reste); s.reste -= pris; resteBesoin -= pris;
    }
  }
  return surPlace.filter((s) => s.reste > 0).map((s) => ({ id: s.id, objetId: s.objetId, teinture: s.teinture, quantite: s.reste }));
}
