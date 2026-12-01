// D&D 5e tactic profiles.
//
// The shared tactic personality (a role like Brute or Skirmisher, a temperament like Cautious) is
// system-neutral once it knows the role; this file infers that role from a 5e sheet:
// - characters by class (dnd5e class items carry an identifier) and their best equipped weapon,
//   then their spells by what the activities do;
// - monsters by CR against the party's levels (legendary actions make a boss), their attacks
//   (ranged -> artillery, Multiattack in melee -> brute), and a few signature traits (Nimble
//   Escape -> skirmisher, Pack Tactics -> opportunist, Reckless/Rage -> berserker).
// It also prices the class features whose value is about timing, which the generic scorer reads as
// plain utilities: Rage, Hunter's Mark, Hex, Bardic Inspiration.

import { collectionValues } from "../../foundry-data.js";
import { contextAllies, contextEnemies } from "../../engine/target-pool.js";
import { t } from "../../i18n.js";
import { dnd5eConcentration } from "./economy.js";

function numeric(value, fallback = null) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function items(actor) {
  return collectionValues(actor?.items);
}

function activitiesOf(item) {
  return collectionValues(item?.system?.activities);
}

function hasItemNamed(actor, pattern) {
  return items(actor).some((item) => pattern.test(String(item?.name ?? "")));
}

export function dnd5eClassIdentifiers(actor) {
  return items(actor).filter((item) => item?.type === "class")
    .toSorted((left, right) => numeric(right.system?.levels, 0) - numeric(left.system?.levels, 0))
    .map((item) => String(item.system?.identifier ?? item.name ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-"))
    .filter(Boolean);
}

const CLASS_ROLE_PRIORS = {
  barbarian: { "melee-striker": 10 },
  fighter: { "melee-striker": 8 },
  paladin: { "melee-striker": 7, defender: 4 },
  monk: { "melee-striker": 6, skirmisher: 4 },
  rogue: { "melee-striker": 4, skirmisher: 5 },
  ranger: { "ranged-striker": 6, "melee-striker": 2 },
  wizard: { "spell-damage": 8 },
  sorcerer: { "spell-damage": 8 },
  warlock: { "spell-damage": 8 },
  cleric: { healer: 6, buffer: 3 },
  druid: { "spell-damage": 4, healer: 3 },
  bard: { buffer: 7, support: 3 },
  artificer: { support: 4, "ranged-striker": 3 },
};

function scores() {
  return { role: {}, temperament: {} };
}

function add(bag, group, key, amount) {
  bag[group][key] = (bag[group][key] ?? 0) + amount;
}

function attackActivities(actor) {
  return items(actor).flatMap((item) => activitiesOf(item)
    .filter((activity) => activity?.type === "attack")
    .map((activity) => ({ item, activity, ranged: activity.attack?.type?.value === "ranged", spell: item.type === "spell" })));
}

function averageDamage(activity) {
  const formula = activity?.labels?.damages?.[0]?.formula ?? "";
  let total = 0;
  for (const [, count, faces] of String(formula).matchAll(/(\d*)d(\d+)/g)) total += (Number(count) || 1) * (Number(faces) + 1) / 2;
  const flat = String(formula).replace(/\d*d\d+/g, "").match(/[+-]\s*\d+/g) ?? [];
  return total + flat.reduce((sum, part) => sum + Number(part.replace(/\s+/g, "")), 0);
}

// What a spell's activities do: "healer", "debuffer", "spell-damage", "buffer" or null.
function spellKind(item) {
  const activities = activitiesOf(item);
  if (activities.some((activity) => activity?.type === "heal")) return "healer";
  const damaging = activities.some((activity) => (activity?.labels?.damages ?? []).length > 0 || activity?.type === "attack");
  if (damaging) return "spell-damage";
  if (activities.some((activity) => activity?.type === "save")) return "debuffer";
  if (/\b(bless|aid|haste|heroism|shield of faith|guidance|enhance ability|bardic)\b/i.test(item?.name ?? "")) return "buffer";
  return null;
}

function legendary(actor) {
  return numeric(actor?.system?.resources?.legact?.max, 0) > 0;
}

function challengeRating(actor) {
  return numeric(actor?.system?.details?.cr, null);
}

function creatureLevel(actor) {
  if (actor?.type === "character") return numeric(actor.system?.details?.level, null);
  return challengeRating(actor);
}

function opposingLevels(context) {
  return contextEnemies(context)
    .map((entry) => creatureLevel(entry?.actor?.document ?? entry?.actor ?? entry?.token?.actor))
    .filter((level) => level !== null);
}

function hpPercent(context, actor) {
  const percent = numeric(context?.profile?.hp?.percent, null);
  if (percent !== null) return percent;
  const hp = actor?.system?.attributes?.hp;
  return numeric(hp?.max, 0) > 0 ? numeric(hp.value, 0) / Number(hp.max) : 1;
}

function scoreCharacter(bag, actor) {
  const classes = dnd5eClassIdentifiers(actor);
  for (const [role, amount] of Object.entries(CLASS_ROLE_PRIORS[classes[0]] ?? {})) add(bag, "role", role, amount);
  const martial = ["barbarian", "fighter", "paladin", "monk", "rogue", "ranger"].includes(classes[0]);
  const weapons = attackActivities(actor).filter((entry) => !entry.spell && entry.item.type === "weapon"
    && entry.item.system?.equipped !== false);
  const best = weapons.toSorted((left, right) => averageDamage(right.activity) - averageDamage(left.activity))[0];
  if (best) add(bag, "role", best.ranged ? "ranged-striker" : "melee-striker", martial ? 8 : 3);
  const seen = new Set();
  for (const item of items(actor).filter((entry) => entry?.type === "spell")) {
    if (seen.has(item.name)) continue;
    seen.add(item.name);
    const kind = spellKind(item);
    if (kind) add(bag, "role", kind, numeric(item.system?.level, 0) === 0 ? 2 : 1);
  }
  if (items(actor).some((item) => item?.type === "equipment" && item.system?.type?.value === "shield" && item.system?.equipped)) {
    add(bag, "role", "defender", 2);
  }
}

function scoreMonster(bag, context, actor) {
  const level = challengeRating(actor);
  const party = opposingLevels(context);
  if (legendary(actor)) add(bag, "role", "boss", 20);
  if (level !== null && party.length) {
    const average = party.reduce((sum, value) => sum + value, 0) / party.length;
    if (level >= average + 3) add(bag, "role", "boss", 12);
    else if (level >= average + 1) add(bag, "role", "lieutenant", 5);
    // A CR well under the party's level: one of many (goblins against level 3 heroes).
    if (level <= average / 4 && level < average - 1) add(bag, "role", "minion", 12);
  }
  const attacks = attackActivities(actor);
  const multiattack = hasItemNamed(actor, /^multiattack\b/i);
  for (const { activity, ranged, spell } of attacks) {
    if (ranged || spell) {
      add(bag, "role", "artillery", 6);
      add(bag, "role", "ranged-striker", 4);
    } else {
      add(bag, "role", "melee-striker", 5);
      add(bag, "role", "brute", multiattack ? 6 : 3);
    }
    if (averageDamage(activity) >= 15) add(bag, "temperament", "aggressive", 3);
    add(bag, "temperament", "aggressive", 1);
  }
  const spells = items(actor).filter((item) => item?.type === "spell");
  for (const spell of spells) {
    const kind = spellKind(spell);
    if (kind === "healer") add(bag, "role", "support", 4);
    else if (kind === "debuffer") add(bag, "role", "controller", 4);
    else if (kind === "buffer") add(bag, "role", "support", 3);
    else if (kind === "spell-damage") add(bag, "role", "artillery", 3);
  }
  if (hasItemNamed(actor, /\b(nimble escape|cunning action|flyby)\b/i)) {
    add(bag, "role", "skirmisher", 10);
    add(bag, "temperament", "opportunist", 8);
  }
  if (hasItemNamed(actor, /\b(pack tactics|sneak attack|ambush)\b/i)) add(bag, "temperament", "opportunist", 6);
  if (hasItemNamed(actor, /\b(reckless|rage|blood frenzy|rampage|aggressive)\b/i)) add(bag, "temperament", "berserker", 8);
  // Parry, a shield, Protection: built to hold the line.
  if (hasItemNamed(actor, /\b(parry|shield|protection)\b/i)) add(bag, "role", "defender", 12);
  const speed = numeric(actor?.system?.attributes?.movement?.walk, 30);
  const fly = numeric(actor?.system?.attributes?.movement?.fly, 0);
  if (speed >= 40 || fly >= 40) add(bag, "role", "skirmisher", 3);
  // Mindless beasts don't retreat; everything else gets careful when hurt.
  const int = numeric(actor?.system?.abilities?.int?.value, 10);
  if (int <= 3) add(bag, "temperament", "aggressive", 4);
  const hp = hpPercent(context, actor);
  if (int > 3 && hp <= 0.25) add(bag, "temperament", "coward", 12);
  else if (hp <= 0.4) add(bag, "temperament", "cautious", 9);
}

// Raw role/temperament scores; the shared tactic code picks the winners it allows.
export function inferDnd5eTacticScores(context, actor) {
  const bag = scores();
  if (actor?.type === "character") scoreCharacter(bag, actor);
  else scoreMonster(bag, context, actor);
  return bag;
}

// --- Class features priced by timing --------------------------------------------------------------

function activeEffectNamed(actor, pattern) {
  if ([...(actor?.statuses ?? [])].some((status) => pattern.test(String(status)))) return true;
  return collectionValues(actor?.effects).concat(collectionValues(actor?.appliedEffects))
    .some((effect) => !effect?.disabled && pattern.test(String(effect?.name ?? effect?.label ?? "")));
}

// dnd5e doesn't always apply a feature's effect itself (the card offers a button), so a use posted
// by this creature since the encounter began counts too: Rage lasts a minute, a mark until dropped.
export function usedThisCombat(context, actor, pattern, { messages = globalThis.game?.messages, combat = globalThis.game?.combat } = {}) {
  const since = numeric(combat?._stats?.createdTime, null);
  if (!combat?.started || since === null) return false;
  const tokenId = context?.token?.id ?? context?.combatant?.tokenId ?? null;
  return collectionValues(messages).some((message) => numeric(message?.timestamp, 0) >= since
    && message?.type === "usage"
    && pattern.test(String(message?.system?.item?.name ?? message?.item?.name ?? ""))
    && ((tokenId && message.speaker?.token === tokenId) || (!message.speaker?.token && actor?.id && message.speaker?.actor === actor.id)));
}

function enemyWithin(context, feet) {
  return contextEnemies(context).some((enemy) => numeric(enemy?.distance, Infinity) <= feet && numeric(enemy?.hpPercent, 1) > 0);
}

const SIGNATURES = [
  {
    // Rage: the barbarian's whole fight runs on it. Start it when a fight is on; never twice.
    name: /^rage$/i,
    first: true,
    delta: (context, actor) => {
      if (activeEffectNamed(actor, /\brag(e|ing)\b/i) || usedThisCombat(context, actor, /^rage$/i)) return { delta: -120, reason: t("Dnd5e.TacticAlreadyRaging", "Already raging.") };
      if (!enemyWithin(context, 60)) return { delta: 0 };
      return { delta: 60, reason: t("Dnd5e.TacticRage", "Rage first: more damage and resistance for the whole fight.") };
    },
  },
  {
    // Hunter's Mark / Hex: a bonus action that pays off over every later attack. Once is enough.
    name: /^(hunter's mark|hex)$/i,
    first: true,
    delta: (context, actor) => {
      if (dnd5eConcentration(actor).active || activeEffectNamed(actor, /\b(hunter's mark|hex)\b/i) || usedThisCombat(context, actor, /^(hunter's mark|hex)$/i)) return { delta: -60, reason: t("Dnd5e.TacticMarkActive", "Already concentrating.") };
      if (!enemyWithin(context, 90)) return { delta: 0 };
      return { delta: 45, reason: t("Dnd5e.TacticMark", "Mark a target: extra damage on every hit while it lasts.") };
    },
  },
  {
    // Bardic Inspiration: worth a die to an ally who's about to roll.
    name: /^bardic inspiration$/i,
    delta: (context) => {
      const ally = contextAllies(context).find((entry) => numeric(entry?.distance, Infinity) <= 60 && numeric(entry?.hpPercent, 1) > 0);
      if (!ally) return { delta: 0 };
      return { delta: 30, reason: t("Dnd5e.TacticInspire", "Inspire {name}: a die for their next roll.", { name: ally.name }) };
    },
  },
];

// The feature's timing adjustment, or { scoreDelta: 0 } for anything else.
export function dnd5eClassTacticAdjustment(context, candidate, actor) {
  const signature = SIGNATURES.find((entry) => entry.name.test(String(candidate?.item?.name ?? candidate?.name ?? "")));
  if (!signature) return { scoreDelta: 0, reasons: [] };
  const { delta, reason } = signature.delta(context, actor);
  // Rage and marks boost the attacks after them: a plan takes them first.
  return { scoreDelta: delta, reasons: reason ? [reason] : [], first: Boolean(signature.first && delta > 0) };
}
