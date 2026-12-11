// Import des objets de housing FFXIV (FR + EN) depuis XIVAPI v2.
// Usage : node import-meubles.mjs [dossier_sortie]
// Produit : meubles.json, teintures.json, categories.json, version.json
import { writeFile, mkdir } from "node:fs/promises";

const API = "https://v2.xivapi.com/api";
const OUT = process.argv[2] || "./donnees";
const ITEM_FIELDS = [
  "Item.Name", "Item.Name@lang(en)", "Item.Icon", "Item.DyeCount",
  "Item.ItemUICategory.Name", "Item.ItemUICategory.Name@lang(en)",
  "Item.ItemUICategory.OrderMajor", "Item.ItemUICategory.OrderMinor",
  "Item.IsUntradable", "Item.SubcategorySort",
].join(",");

async function get(url, tries = 4) {
  for (let i = 1; ; i++) {
    const r = await fetch(url);
    if (r.ok) return r.json();
    if (i >= tries) throw new Error(`${r.status} sur ${url}`);
    await new Promise((s) => setTimeout(s, 1500 * i));
  }
}

async function fetchSheet(sheet, fields) {
  const rows = [];
  let after = null, version = null;
  for (;;) {
    const url = `${API}/sheet/${sheet}?limit=500&language=fr&fields=${encodeURIComponent(fields)}` +
      (after !== null ? `&after=${after}` : "");
    const data = await get(url);
    version = data.version;
    if (!data.rows.length) break;
    rows.push(...data.rows);
    after = data.rows[data.rows.length - 1].row_id;
    process.stdout.write(`\r${sheet} : ${rows.length} lignes`);
  }
  process.stdout.write("\n");
  return { rows, version };
}

// Chemin court de l'icône, ex. "053000/053012" (l'URL complète est reconstruite par le site)
const iconUrl = (path) => (path ? path.replace("ui/icon/", "").replace(".tex", "") : null);

function toMeuble(row, zone) {
  const it = row.fields.Item;
  if (!it || !it.row_id || !it.fields?.Name) return null; // lignes vides
  const f = it.fields;
  const cat = f.ItemUICategory || {};
  return {
    id: it.row_id,                       // identifiant d'objet (utilisé par Teamcraft)
    nom: f.Name,
    nomEn: f["Name@lang(en)"],
    zone,                                // "Intérieur" | "Extérieur"
    categorie: cat.fields?.Name ?? "Autre",
    teignable: (f.DyeCount ?? 0) > 0,
    icone: iconUrl(f.Icon?.path),
  };
}

await mkdir(OUT, { recursive: true });

const inter = await fetchSheet("HousingFurniture", ITEM_FIELDS);
const exter = await fetchSheet("HousingYardObject", ITEM_FIELDS);

const parId = new Map();
for (const r of inter.rows) { const m = toMeuble(r, "Intérieur"); if (m) parId.set(m.id, m); }
for (const r of exter.rows) { const m = toMeuble(r, "Extérieur"); if (m && !parId.has(m.id)) parId.set(m.id, m); }
for (const m of parId.values()) {
  m.groupe = "Mobilier";
  // Les licences de recrutement (employés de maison) sont classées « Divers » par le jeu
  if (m.categorie === "Divers") m.categorie = "Employés de maison";
}

// Aménagements (toits, murs, sols, luminaires…) et peintures : recherchés par catégorie d'objet
const AMENAGEMENTS = {
  65: "Extérieur", 66: "Extérieur", 67: "Extérieur", 68: "Extérieur", 69: "Extérieur",
  70: "Extérieur", 71: "Extérieur", 72: "Extérieur",
  73: "Intérieur", 74: "Intérieur", 75: "Intérieur", 95: "Intérieur",
};
const SEARCH_FIELDS = ITEM_FIELDS.replaceAll("Item.", "");
for (const [catId, zone] of Object.entries(AMENAGEMENTS)) {
  let url = `${API}/search?sheets=Item&query=${encodeURIComponent(`ItemUICategory=${catId}`)}&limit=500&language=fr&fields=${encodeURIComponent(SEARCH_FIELDS)}`;
  let n = 0;
  for (;;) {
    const data = await get(url);
    for (const r of data.results) {
      if (parId.has(r.row_id)) continue;
      const m = toMeuble({ fields: { Item: { row_id: r.row_id, fields: r.fields } } }, zone);
      if (m) { m.groupe = catId == 95 ? "Mobilier" : "Aménagement"; parId.set(m.id, m); n++; }
    }
    if (!data.next || !data.results.length) break;
    url = `${API}/search?cursor=${data.next}&limit=500`;
  }
  console.log(`Catégorie ${catId} (${zone}) : ${n} objets`);
}
const meubles = [...parId.values()].sort((a, b) =>
  a.zone.localeCompare(b.zone) || a.groupe.localeCompare(b.groupe) || a.categorie.localeCompare(b.categorie, "fr") || a.nom.localeCompare(b.nom, "fr"));

// Teintures (feuille Stain) : on garde celles qui ont un nom
const stain = await fetchSheet("Stain", "Name,Name@lang(en),Color,Shade");
const teintures = stain.rows
  .filter((r) => r.fields.Name)
  .map((r) => ({
    id: r.row_id, nom: r.fields.Name, nomEn: r.fields["Name@lang(en)"],
    couleur: "#" + (r.fields.Color ?? 0).toString(16).padStart(6, "0"), groupe: r.fields.Shade,
  }));

// Objets « Teinture X » (catégorie 55), pour pouvoir les envoyer vers Teamcraft
const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
{
  let url = `${API}/search?sheets=Item&query=${encodeURIComponent("ItemUICategory=55")}&limit=500&language=fr&fields=Name`;
  const parNom = new Map();
  for (;;) {
    const data = await get(url);
    for (const r of data.results) if (r.fields.Name) parNom.set(norm(r.fields.Name.replace(/^teinture\s+/i, "")), r.row_id);
    if (!data.next || !data.results.length) break;
    url = `${API}/search?cursor=${data.next}&limit=500`;
  }
  for (const t of teintures) { const id = parNom.get(norm(t.nom)); if (id) t.itemId = id; }
  console.log(`Teintures reliées à un objet : ${teintures.filter((t) => t.itemId).length}/${teintures.length}`);
}

// Récapitulatif des catégories
const cats = {};
for (const m of meubles) {
  const k = `${m.zone}|${m.groupe}|${m.categorie}`;
  cats[k] ??= { zone: m.zone, groupe: m.groupe, categorie: m.categorie, nombre: 0, teignables: 0 };
  cats[k].nombre++; if (m.teignable) cats[k].teignables++;
}
const categories = Object.values(cats);

const version = { jeu: inter.version, importeLe: new Date().toISOString(), nbMeubles: meubles.length, nbTeintures: teintures.length };

await writeFile(`${OUT}/meubles.json`, JSON.stringify(meubles));
await writeFile(`${OUT}/teintures.json`, JSON.stringify(teintures));
await writeFile(`${OUT}/categories.json`, JSON.stringify(categories, null, 1));
await writeFile(`${OUT}/version.json`, JSON.stringify(version, null, 1));
console.log(version);
