// Regroupe les icônes des meubles en planches WebP (servies par le site lui-même).
// Usage : node planches-icones.mjs <dossier_donnees> [dossier_cache]
// Lit meubles.json, télécharge les icônes manquantes dans le cache, écrit icones-N.webp et icones.json.
import { readFile, writeFile, mkdir, access, readdir, unlink } from "node:fs/promises";
import sharp from "sharp";

const DATA = process.argv[2] || "./donnees";
const CACHE = process.argv[3] || "./cache-icones";
const T = 80, COLS = 20, PAR_PLANCHE = 400;
await mkdir(CACHE, { recursive: true });

const meubles = JSON.parse(await readFile(`${DATA}/meubles.json`, "utf8"));
const chemins = [...new Set(meubles.map((m) => m.icone).filter(Boolean))].sort();
const fichier = (p) => `${CACHE}/${p.replace("/", "_")}.png`;
const existe = (f) => access(f).then(() => true, () => false);

let n = 0, faits = 0;
const aTelecharger = [];
for (const p of chemins) if (!(await existe(fichier(p)))) aTelecharger.push(p);
async function travailleur() {
  while (aTelecharger.length) {
    const p = aTelecharger.pop();
    for (let i = 1; i <= 4; i++) {
      try {
        const r = await fetch(`https://v2.xivapi.com/api/asset/ui/icon/${p}_hr1.tex?format=png`);
        if (!r.ok) throw new Error(r.status);
        await writeFile(fichier(p), Buffer.from(await r.arrayBuffer())); break;
      } catch (e) { if (i === 4) console.error("\nIcône manquante", p, e.message); else await new Promise((s) => setTimeout(s, 1000 * i)); }
    }
    if (++faits % 200 === 0) console.log(`Téléchargées : ${faits}`);
  }
}
await Promise.all(Array.from({ length: 10 }, travailleur));


// Supprime les anciennes planches
for (const f of await readdir(DATA)) if (/^icones-\d+\.webp$/.test(f)) await unlink(`${DATA}/${f}`);

const carte = {};
for (let s = 0; s * PAR_PLANCHE < chemins.length; s++) {
  const lot = chemins.slice(s * PAR_PLANCHE, (s + 1) * PAR_PLANCHE);
  const rows = Math.ceil(lot.length / COLS);
  const comps = [];
  for (const [i, p] of lot.entries()) {
    carte[p] = [s, i];
    if (!(await existe(fichier(p)))) continue;
    const buf = await sharp(fichier(p)).resize(T, T).png().toBuffer();
    comps.push({ input: buf, left: (i % COLS) * T, top: Math.floor(i / COLS) * T });
  }
  await sharp({ create: { width: COLS * T, height: rows * T, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(comps).webp({ quality: 82 }).toFile(`${DATA}/icones-${s}.webp`);
  n++;
}
await writeFile(`${DATA}/icones.json`, JSON.stringify({ taille: T, colonnes: COLS, carte }));
console.log(`${chemins.length} icônes en ${n} planches`);
