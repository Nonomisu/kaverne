// Mise à jour automatique du catalogue de La Kaverne de Jynette (service pm2 sur le VPS).
// Une fois par jour : regarde si XIVAPI sert une nouvelle version du jeu. Si oui, régénère les données,
// les publie sur GitHub (le site se met à jour tout seul) et prévient sur Discord.
//
// Usage : node maj-auto.mjs           (vérification normale)
//         node maj-auto.mjs --test    (envoie juste un message de test sur Discord)
//         node maj-auto.mjs --forcer  (régénère même si la version n'a pas changé)
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import os from "node:os";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const DEPOT = path.resolve(ICI, "..");
const DATA = path.join(DEPOT, "data");
const CLE = process.env.KAVERNE_CLE || path.join(os.homedir(), "secrets", "kaverne-cle.json");
const SITE = "https://nonomisu.github.io/kaverne/";
const args = new Set(process.argv.slice(2));
const log = (...m) => console.log(new Date().toLocaleString("fr-FR"), "-", ...m);

const lancer = (cmd, a, cwd = DEPOT) => execFileSync(cmd, a, { cwd, stdio: ["ignore", "pipe", "inherit"] }).toString().trim();
const git = (...a) => lancer("git", ["-c", "user.name=Kaverne (VPS)", "-c", "user.email=kaverne@users.noreply.github.com", ...a]);

async function webhookDiscord() {
  const { initializeApp, cert } = await import("firebase-admin/app");
  const { getFirestore } = await import("firebase-admin/firestore");
  initializeApp({ credential: cert(JSON.parse(await readFile(CLE, "utf8"))) });
  const doc = await getFirestore().doc("reglages/discord").get();
  return doc.exists ? doc.data().webhook || "" : "";
}
async function discord(contenu) {
  const url = await webhookDiscord();
  if (!url) { log("Pas de webhook Discord enregistré dans l'appli (Réglages) : pas de message envoyé."); return; }
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: contenu.slice(0, 1990) }) });
  log(r.ok ? "Message Discord envoyé." : `Discord a refusé le message (${r.status}).`);
}

async function main() {
  if (args.has("--test")) { await discord("🏠 Test de **La Kaverne de Jynette** : les alertes de nouveaux meubles arriveront ici."); return; }

  git("pull", "--ff-only", "--quiet");
  const avant = JSON.parse(await readFile(path.join(DATA, "version.json"), "utf8"));
  const r = await fetch("https://v2.xivapi.com/api/sheet/Item/1?fields=Name");
  if (!r.ok) throw new Error(`XIVAPI ne répond pas (${r.status})`);
  const versionJeu = (await r.json()).version;
  log(`Version servie par XIVAPI : ${versionJeu} (catalogue : ${avant.jeu})`);
  if (versionJeu === avant.jeu && !args.has("--forcer")) { log("Rien de nouveau."); return; }

  const anciens = new Set(JSON.parse(await readFile(path.join(DATA, "meubles.json"), "utf8")).map((m) => m.id));
  lancer("node", ["import-meubles.mjs", DATA], ICI);
  lancer("node", ["planches-icones.mjs", DATA, path.join(ICI, "cache-icones")], ICI);
  const meubles = JSON.parse(await readFile(path.join(DATA, "meubles.json"), "utf8"));
  const nouveaux = meubles.filter((m) => !anciens.has(m.id));
  log(`${meubles.length} objets, dont ${nouveaux.length} nouveaux.`);

  git("add", "data");
  if (!git("status", "--porcelain", "data")) { log("Données identiques, rien à publier."); return; }
  git("commit", "--quiet", "-m", `Catalogue : ${nouveaux.length} nouveaux objets (version ${versionJeu})`);
  git("push", "--quiet");
  log("Catalogue publié sur GitHub.");

  if (nouveaux.length) {
    const liste = nouveaux.slice(0, 25).map((m) => `• ${m.nom} *(${m.categorie})*`).join("\n");
    await discord(`🏠 **${nouveaux.length} nouveau${nouveaux.length > 1 ? "x" : ""} meuble${nouveaux.length > 1 ? "s" : ""}** dans La Kaverne de Jynette !\n${liste}${nouveaux.length > 25 ? `\n… et ${nouveaux.length - 25} autres` : ""}\n${SITE}`);
  }
}

main().then(() => process.exit(0)).catch(async (e) => {
  log("ERREUR :", e.message);
  try { await discord(`⚠️ La mise à jour du catalogue de La Kaverne a échoué : ${e.message}`); } catch {}
  process.exit(1);
});
