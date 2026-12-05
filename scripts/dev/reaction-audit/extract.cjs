// Reads every compendium pack of a system (from a copy, so a running server's LOCK is untouched) and
// writes each reaction it finds to .cache/reactions-<system>.json (compendium data: never commit).
// usage: node scripts/dev/reaction-audit/extract.cjs <pf2e|sf2e|dnd5e>
// FOUNDRY_APP and FOUNDRY_DATA override where Foundry and its Data folder live.
const fs = require("fs");
const path = require("path");
const APP = process.env.FOUNDRY_APP ?? "C:/Program Files/Foundry Virtual Tabletop/resources/app";
const { ClassicLevel } = require(path.join(APP, "node_modules/classic-level"));

const system = process.argv[2];
const DATA = process.env.FOUNDRY_DATA ?? path.resolve(__dirname, "../../../../..");
const CACHE = path.join(__dirname, ".cache");
const src = path.join(DATA, "systems", system, "packs");
const work = path.join(CACHE, "packs", system);
const strip = (html) => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

function copyPack(name) {
  const from = path.join(src, name);
  const to = path.join(work, name);
  fs.rmSync(to, { recursive: true, force: true });
  fs.mkdirSync(to, { recursive: true });
  for (const file of fs.readdirSync(from)) {
    if (file === "LOCK") continue;
    const full = path.join(from, file);
    if (fs.statSync(full).isFile()) fs.copyFileSync(full, path.join(to, file));
  }
  return to;
}

function pf2eReaction(item) {
  if (!["action", "feat"].includes(item.type)) return null;
  if (item.system?.actionType?.value !== "reaction") return null;
  const description = String(item.system?.description?.value ?? "");
  const match = /<strong>\s*Trigger\s*<\/strong>\s*([\s\S]*?)(?:<\/p>|<hr|<br|<strong>)/i.exec(description);
  return {
    name: item.name, type: item.type, slug: item.system?.slug ?? null,
    traits: item.system?.traits?.value ?? [],
    trigger: strip(match?.[1] ?? item.system?.trigger?.value ?? ""),
    category: item.system?.category ?? null,
  };
}

function dnd5eReaction(item) {
  const activities = Object.values(item.system?.activities ?? {});
  const reaction = activities.find((activity) => activity?.activation?.type === "reaction");
  const legacy = item.system?.activation?.type === "reaction";
  if (!reaction && !legacy) return null;
  return {
    name: item.name, type: item.type, identifier: item.system?.identifier ?? null,
    activityType: reaction?.type ?? null,
    condition: strip(reaction?.activation?.condition ?? item.system?.activation?.condition ?? ""),
    description: strip(item.system?.description?.value ?? "").slice(0, 600),
  };
}

(async () => {
  const read = system === "dnd5e" ? dnd5eReaction : pf2eReaction;
  const out = [];
  const errors = [];
  for (const pack of fs.readdirSync(src)) {
    if (!fs.statSync(path.join(src, pack)).isDirectory()) continue;
    let db;
    try {
      db = new ClassicLevel(copyPack(pack), { keyEncoding: "utf8", valueEncoding: "json" });
      await db.open();
      // Actors sort before their items ("!actors!" < "!actors.items!"): a hazard's reaction is a trap, not a creature's.
      const owners = new Map();
      for await (const [key, value] of db.iterator()) {
        if (key.startsWith("!actors!")) owners.set(key.slice(8), value?.type ?? null);
        if (!key.startsWith("!items!") && !key.startsWith("!actors.items!")) continue;
        const reaction = read(value);
        const embedded = key.startsWith("!actors.items!");
        if (reaction) out.push({ pack, embedded, owner: embedded ? owners.get(key.slice(14).split(".")[0]) ?? null : null, ...reaction });
      }
    } catch (error) {
      errors.push(`${pack}: ${error.message}`);
    } finally {
      try { await db?.close(); } catch (_error) { /* closed */ }
    }
  }
  fs.writeFileSync(path.join(CACHE, `reactions-${system}.json`), JSON.stringify(out));
  console.log(system, "reactions:", out.length, "errors:", errors.length, errors.slice(0, 5));
  fs.rmSync(work, { recursive: true, force: true });
})();
