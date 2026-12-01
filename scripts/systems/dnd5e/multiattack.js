// D&D 5e Multiattack and Extra Attack: one Attack action that makes several attacks.
//
// A monster's Multiattack is a feat whose text names its attacks, e.g. "makes three attacks: one
// with its [[/item .abc]]{bite} and two with its [[/item .def]]{claws}". The SRD links each weapon
// by item id; homebrew text often only names it. Only the first option counts ("Or it makes two
// ranged attacks..." is an alternative, not more attacks). Riders such as "It can use its Frightful
// Presence" name non-weapons and are ignored.

import { collectionValues } from "../../foundry-data.js";

const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, once: 1, twice: 2 };
const COUNT = "(one|two|three|four|five|six|once|twice|\\d+)";

function countOf(word) {
  const value = NUMBER_WORDS[String(word).toLowerCase()] ?? Number(word);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// A name and its simple plural/singular ("claw" / "claws"), longest first.
function nameVariants(name) {
  const base = String(name ?? "").trim().toLowerCase();
  if (!base) return [];
  const variants = new Set([base, base.endsWith("s") ? base.slice(0, -1) : `${base}s`]);
  return [...variants].filter((variant) => variant.length > 1).toSorted((left, right) => right.length - left.length);
}

// Plain text with every attack weapon replaced by a token "@<id>@".
export function tokenizeMultiattackText(html, weapons) {
  const byId = new Map(weapons.map((weapon) => [weapon.id, weapon]));
  const byName = (label) => {
    const wanted = String(label ?? "").trim().toLowerCase();
    return weapons.find((weapon) => nameVariants(weapon.name).includes(wanted)) ?? null;
  };
  let text = String(html ?? "")
    // [[/item .id]]{label} or [[/item Compendium.x.y.Item.id]]{label}
    .replace(/\[\[\/item\s+([^\]\s]+)\]\](?:\{([^}]*)\})?/gi, (_match, reference, label) => {
      const id = String(reference).split(".").at(-1);
      const weapon = byId.get(id) ?? byName(label);
      return weapon ? ` @${weapon.id}@ ` : ` ${label ?? ""} `;
    })
    // @UUID[...]{label} links work the same way.
    .replace(/@UUID\[([^\]]+)\](?:\{([^}]*)\})?/g, (_match, reference, label) => {
      const id = String(reference).split(".").at(-1);
      const weapon = byId.get(id) ?? byName(label);
      return weapon ? ` @${weapon.id}@ ` : ` ${label ?? ""} `;
    })
    .replace(/\[\[[^\]]*\]\](?:\{([^}]*)\})?/g, (_match, label) => ` ${label ?? ""} `)
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ");
  // Bare weapon names (homebrew text without links), longest names first so "light crossbow"
  // isn't eaten by "crossbow".
  const named = weapons.flatMap((weapon) => nameVariants(weapon.name).map((variant) => ({ weapon, variant })))
    .toSorted((left, right) => right.variant.length - left.variant.length);
  for (const { weapon, variant } of named) {
    text = text.replace(new RegExp(`(^|[^@\\w])${escapeRegExp(variant)}(?![\\w@])`, "gi"), `$1 @${weapon.id}@ `);
  }
  return text.replace(/\s+/g, " ").trim();
}

// [weaponId, weaponId, ...] in the order the attacks are made, or [] when the text names none.
export function parseMultiattackSequence(html, weapons) {
  if (!weapons.length) return [];
  const full = tokenizeMultiattackText(html, weapons);
  // Only the first option: "Or ...", "Alternatively ...", "or it makes ..." start another.
  const text = full.split(/(?:[.;]\s*(?:or|alternatively)\b|,?\s+or\s+(?:it|the\s+\w+|they)\s+(?:makes?|uses?)\b)/i)[0];
  const counts = new Map();
  const add = (id, count) => counts.set(id, (counts.get(id) ?? 0) + count);
  // "two with its @claws@", "one melee attack with its @bite@"
  for (const [, word, id] of text.matchAll(new RegExp(`\\b${COUNT}\\s+(?:[a-z]+\\s+){0,3}?with\\s+(?:its|his|her|their|a|an)?\\s*@(\\w+)@`, "gi"))) add(id, countOf(word));
  // "two @longsword@ attacks"
  for (const [, word, id] of text.matchAll(new RegExp(`\\b${COUNT}\\s+@(\\w+)@\\s+attacks?`, "gi"))) add(id, countOf(word));
  // "@bite@ twice" / "attacks twice with its @claws@" handled above; "uses its @claws@ twice"
  for (const [, id, word] of text.matchAll(/@(\w+)@\s+(once|twice)\b/gi)) add(id, countOf(word));
  if (!counts.size) {
    // "makes two attacks with its @scimitar@" (no per-weapon split) or "makes two melee attacks".
    const total = countOf(new RegExp(`makes?\\s+${COUNT}\\s+(?:[a-z]+\\s+){0,2}?attacks?`, "i").exec(text)?.[1] ?? 0);
    const linked = [...new Set([...text.matchAll(/@(\w+)@/g)].map((match) => match[1]))];
    if (total && linked.length === 1) add(linked[0], total);
    else if (total && !linked.length) {
      const wantsRanged = /\branged\b/i.test(text);
      const wantsMelee = /\bmelee\b/i.test(text);
      const pick = weapons.find((weapon) => (wantsRanged ? weapon.ranged : wantsMelee ? !weapon.ranged : true)) ?? weapons[0];
      add(pick.id, total);
    }
  }
  return [...counts.entries()].flatMap(([id, count]) => Array.from({ length: Math.min(count, 8) }, () => id));
}

// The weapon attacks an actor can make: one entry per item with an attack activity.
export function attackWeapons(actor) {
  return collectionValues(actor?.items).flatMap((item) => {
    if (!["weapon", "feat"].includes(item?.type)) return [];
    const activity = collectionValues(item.system?.activities).find((entry) => entry?.type === "attack");
    if (!activity) return [];
    return [{ id: item.id, name: item.name, item, activity, ranged: activity.attack?.type?.value === "ranged" }];
  });
}

export function isMultiattackItem(item) {
  return item?.type === "feat" && /^multiattack\b/i.test(String(item?.name ?? ""));
}

// Action Surge (Fighter): one more action this turn. Its activation is "special" (or none), so it
// is recognized by identifier or name.
export function isActionSurgeItem(item) {
  const identifier = String(item?.system?.identifier ?? "").toLowerCase();
  return identifier === "action-surge" || /^action surge\b/i.test(String(item?.name ?? ""));
}

// Extra Attack (PCs): attacks per Attack action, including the first.
export function extraAttackCount(actor) {
  const names = collectionValues(actor?.items).map((item) => String(item?.name ?? ""));
  // 2014 "Extra Attack (2)/(3)"; 2024 "Two/Three Extra Attacks".
  if (names.some((name) => /^extra attack \(3\)/i.test(name) || /^three extra attacks\b/i.test(name))) return 4;
  if (names.some((name) => /^extra attack \(2\)/i.test(name) || /^two extra attacks\b/i.test(name))) return 3;
  if (names.some((name) => /^extra attack\b/i.test(name))) return 2;
  return 1;
}

// The attacks one Multiattack makes, resolved to items and activities.
export function multiattackSequence(actor, item) {
  const weapons = attackWeapons(actor);
  const ids = parseMultiattackSequence(item?.system?.description?.value, weapons);
  const byId = new Map(weapons.map((weapon) => [weapon.id, weapon]));
  return ids.map((id) => byId.get(id)).filter(Boolean);
}

// The one weapon a feature's text makes an attack with ("The dragon makes a [[/item .x]]{tail}
// attack."), or null when it names none or several.
export function linkedAttackWeapon(actor, item) {
  const weapons = attackWeapons(actor).filter((weapon) => weapon.id !== item?.id);
  const text = tokenizeMultiattackText(item?.system?.description?.value, weapons);
  if (!/\battack/i.test(text)) return null;
  const ids = [...new Set([...text.matchAll(/@(\w+)@/g)].map((match) => match[1]))];
  return ids.length === 1 ? weapons.find((weapon) => weapon.id === ids[0]) ?? null : null;
}
