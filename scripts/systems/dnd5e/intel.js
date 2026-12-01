// D&D 5e Intel: what the party knows about a creature, read from a dnd5e sheet.
//
// The ledger, the Intel window and the GM's reveal flow are shared with PF2e; only the facts are
// 5e: creature type, AC and the six saves (one "AC & saves" category), passive Perception, senses,
// skills, languages, vulnerabilities/resistances/immunities (damage and condition), attacks,
// actions and passive traits.
//
// Player plans use what the party knows. An unknown AC or save is estimated from the creature's
// apparent challenge (its CR once its identity is known, else the party's level), never read off
// the sheet. Study (2024 rules) is the 5e Recall Knowledge: an Intelligence check with the skill
// that fits the creature's type, against DC 10 + CR; the GM reveals what it learns in the Intel window.

import { collectionValues } from "../../foundry-data.js";
import { contextAllies, contextEnemies } from "../../engine/target-pool.js";
import { contextActorDocument } from "../../engine/actor-context.js";
import { t } from "../../i18n.js";

function numeric(value, fallback = null) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export function factId(value) {
  const id = String(value ?? "").trim().toLowerCase().replace(/['"]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return id || "unknown";
}

function titleCase(value) {
  return String(value ?? "").replace(/[-_]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function fact(id, label, extra = {}) {
  return { id: factId(id), label, exactLabel: label, bandLabel: label, ...extra };
}

function signed(value) {
  return value >= 0 ? `+${value}` : `${value}`;
}

function setValues(value) {
  if (!value) return [];
  if (value instanceof Set || Array.isArray(value)) return [...value];
  if (typeof value === "object") return Object.keys(value).filter((key) => value[key]);
  return [];
}

function configLabel(group, key) {
  const entry = globalThis.CONFIG?.DND5E?.[group]?.[key];
  const label = typeof entry === "string" ? entry : entry?.label;
  const localized = label ? globalThis.game?.i18n?.localize?.(label) ?? label : "";
  return localized && !localized.includes(".") ? localized : titleCase(key);
}

export const DND5E_ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];
const ABILITY_LABELS = { str: "STR", dex: "DEX", con: "CON", int: "INT", wis: "WIS", cha: "CHA" };

function actorOf(enemy) {
  const actor = enemy?.actor?.document ?? enemy?.actor ?? null;
  return actor?.system ? actor : null;
}

export function creatureType(actor) {
  return String(actor?.system?.details?.type?.value ?? actor?.system?.details?.race ?? "").toLowerCase();
}

export function challengeRating(actor) {
  return numeric(actor?.system?.details?.cr, null);
}

export function saveModifier(actor, ability) {
  const save = actor?.system?.abilities?.[ability]?.save;
  return numeric(typeof save === "object" ? save?.value : save, null);
}

// Damage defenses as entries: [{ type, label }].
const PHYSICAL_DAMAGE = new Set(["bludgeoning", "piercing", "slashing"]);

function isPhysicalDamage(type) {
  const configured = globalThis.CONFIG?.DND5E?.damageTypes?.[type]?.isPhysical;
  return typeof configured === "boolean" ? configured : PHYSICAL_DAMAGE.has(String(type).toLowerCase());
}

export function dnd5eDefenseEntries(actor, category) {
  const traits = actor?.system?.traits ?? {};
  const key = category === "weaknesses" ? "dv" : category === "resistances" ? "dr" : "di";
  // "Resistant to nonmagical bludgeoning, piercing and slashing": the properties (mgc, sil, ada) whose
  // physical damage gets past it.
  const bypasses = setValues(traits[key]?.bypasses).map((value) => String(value).toLowerCase());
  const entries = setValues(traits[key]?.value).map((type) => ({
    type,
    label: configLabel("damageTypes", type),
    ...(bypasses.length && isPhysicalDamage(type) ? { bypasses } : {}),
  }));
  const custom = String(traits[key]?.custom ?? "").split(/[;,]/).map((entry) => entry.trim()).filter(Boolean)
    .map((entry) => ({ type: factId(entry), label: entry }));
  const conditions = category === "immunities"
    ? setValues(traits.ci?.value).map((type) => ({ type, label: configLabel("conditionTypes", type), condition: true }))
    : [];
  return [...entries, ...custom, ...conditions];
}

// --- Facts --------------------------------------------------------------------------------------

function identityFacts(actor) {
  const name = String(actor?.name ?? "").trim();
  return name ? [fact("identity", name)] : [];
}

function traitFacts(actor) {
  const details = actor?.system?.details ?? {};
  const type = creatureType(actor);
  const size = actor?.system?.traits?.size;
  const subtype = String(details.type?.subtype ?? "").trim();
  return [
    type ? fact(type, configLabel("creatureTypes", type)) : null,
    subtype ? fact(subtype, titleCase(subtype)) : null,
    size ? fact(`size-${size}`, configLabel("actorSizes", size)) : null,
  ].filter(Boolean);
}

function defenseNumberFacts(actor) {
  const ac = numeric(actor?.system?.attributes?.ac?.value, null);
  const facts = ac === null ? [] : [fact("ac", t("Dnd5e.IntelAc", "AC {ac}", { ac }), { value: ac })];
  for (const ability of DND5E_ABILITIES) {
    const mod = saveModifier(actor, ability);
    if (mod === null) continue;
    facts.push(fact(ability, t("Dnd5e.IntelSave", "{ability} save {mod}", { ability: ABILITY_LABELS[ability], mod: signed(mod) }), { value: mod }));
  }
  return facts;
}

function perceptionFacts(actor) {
  const passive = numeric(actor?.system?.skills?.prc?.passive, null);
  return passive === null ? [] : [fact("perception", t("Dnd5e.IntelPassive", "Passive Perception {value}", { value: passive }), { value: passive })];
}

function defenseFacts(actor, category) {
  return dnd5eDefenseEntries(actor, category).map((entry) => fact(entry.type, entry.label));
}

function senseFacts(actor) {
  const senses = actor?.system?.attributes?.senses ?? {};
  const ranges = senses.ranges ?? senses;
  const facts = Object.entries(ranges).flatMap(([type, range]) => {
    const feet = numeric(range, 0);
    return feet > 0 ? [fact(type, `${configLabel("senses", type)} ${feet} ft`)] : [];
  });
  const special = String(senses.special ?? "").trim();
  return special ? [...facts, fact(special, special)] : facts;
}

function skillFacts(actor) {
  return Object.entries(actor?.system?.skills ?? {}).flatMap(([key, skill]) => {
    if (!(numeric(skill?.value ?? skill?.proficient, 0) > 0)) return [];
    const mod = numeric(skill?.total ?? skill?.mod, null);
    const name = configLabel("skills", key);
    const label = mod === null ? name : `${name} ${signed(mod)}`;
    return [fact(key, label, { bandLabel: name, ...(mod === null ? {} : { value: mod }) })];
  });
}

function languageFacts(actor) {
  const languages = actor?.system?.traits?.languages ?? {};
  const known = setValues(languages.value).map((key) => fact(key, configLabel("languages", key)));
  const custom = String(languages.custom ?? "").split(/[;,]/).map((entry) => entry.trim()).filter(Boolean).map((entry) => fact(entry, entry));
  return [...known, ...custom];
}

function activitiesOf(item) {
  return collectionValues(item?.system?.activities);
}

function attackFacts(actor) {
  return collectionValues(actor?.items).flatMap((item) => {
    const attack = activitiesOf(item).find((activity) => activity?.type === "attack");
    if (!attack || item.type === "spell") return [];
    const ranged = attack.attack?.type?.value === "ranged";
    const reach = numeric(item.system?.range?.reach ?? attack.range?.reach, null);
    const note = ranged ? ` (${t("Intel.Ranged", "ranged")})` : reach && reach > 5 ? ` (reach ${reach} ft)` : "";
    return [fact(item.name, `${item.name}${note}`, { uuid: item.uuid })];
  });
}

const ACTIVATION_NOTE = { bonus: " (bonus)", reaction: " (reaction)", legendary: " (legendary)" };

function featureFacts(actor, passives) {
  const seen = new Set();
  return collectionValues(actor?.items).flatMap((item) => {
    if (item?.type !== "feat") return [];
    const activities = activitiesOf(item);
    const attack = activities.some((activity) => activity?.type === "attack");
    if (attack) return [];
    const activation = activities.map((activity) => activity?.activation?.type).find(Boolean) ?? "";
    const isPassive = !activities.length || !activation || activation === "none";
    if (passives !== isPassive) return [];
    const id = factId(item.name);
    if (seen.has(id)) return [];
    seen.add(id);
    return [fact(item.name, `${item.name}${ACTIVATION_NOTE[activation] ?? ""}`, { uuid: item.uuid })];
  });
}

// Every fact the sheet holds, by ledger category (the PF2e category ids, 5e contents).
export function dnd5eIntelFacts(enemy) {
  const actor = actorOf(enemy);
  if (!actor) return {};
  return {
    identity: identityFacts(actor),
    traits: traitFacts(actor),
    saves: defenseNumberFacts(actor),
    perception: perceptionFacts(actor),
    weaknesses: defenseFacts(actor, "weaknesses"),
    resistances: defenseFacts(actor, "resistances"),
    immunities: defenseFacts(actor, "immunities"),
    senses: senseFacts(actor),
    skills: skillFacts(actor),
    languages: languageFacts(actor),
    strikes: attackFacts(actor),
    actions: featureFacts(actor, false),
    passives: featureFacts(actor, true),
  };
}

// 5e names for the shared categories.
export const DND5E_CATEGORY_LABELS = {
  saves: "AC & Saves",
  perception: "Passive Perception",
  weaknesses: "Vulnerabilities",
  traits: "Type & Size",
  strikes: "Attacks",
  passives: "Traits",
};

// --- What a plan may use ----------------------------------------------------------------------

// Defenses for a creature's board entry. The GM (and an ally) sees the sheet; a player sees what the
// party knows: `known(category, id)` says whether a fact is in the ledger.
export function dnd5eDefensiveMeta(actor, { canSee, known = () => false }) {
  const all = (category) => dnd5eDefenseEntries(actor, category);
  const pick = (category) => (canSee ? all(category) : all(category).filter((entry) => known(category, factId(entry.type))));
  const saves = {};
  for (const ability of DND5E_ABILITIES) {
    const mod = saveModifier(actor, ability);
    if (mod !== null && (canSee || known("saves", ability))) saves[ability] = mod;
  }
  const ac = numeric(actor?.system?.attributes?.ac?.value, null);
  const identityKnown = canSee || known("identity", "identity");
  return {
    ac: canSee || known("saves", "ac") ? ac : null,
    saves,
    resistances: pick("resistances"),
    weaknesses: pick("weaknesses"),
    immunities: pick("immunities"),
    // The challenge it shows once identified, for estimating what isn't known.
    dnd5eCr: identityKnown ? challengeRating(actor) : null,
    // What kind of creature it is shows at a glance (it picks the Study skill).
    creatureType: creatureType(actor),
  };
}

// Typical AC and proficiency by challenge (DMG "Monster Statistics by Challenge Rating").
export function expectedDefenses(cr) {
  const value = Math.max(0, numeric(cr, 1));
  const ac = value <= 3 ? 13 : value <= 4 ? 14 : value <= 7 ? 15 : value <= 9 ? 16 : value <= 12 ? 17 : value <= 16 ? 18 : 19;
  const proficiency = value <= 4 ? 2 : value <= 8 ? 3 : value <= 12 ? 4 : value <= 16 ? 5 : value <= 20 ? 6 : value <= 24 ? 7 : 8;
  // An average save: about half proficient, a +1 ability.
  return { ac, save: Math.round(proficiency / 2) + 1 };
}

function creatureLevel(entry) {
  const actor = actorOf(entry) ?? entry;
  return actor?.type === "character" ? numeric(actor?.system?.details?.level, null) : null;
}

// The party's level: the challenge an unknown creature is assumed to pose.
export function partyLevel(context) {
  const own = creatureLevel(context?.actor?.document ?? contextActorDocument(context, { allowActorFallback: true }));
  const levels = [own, ...contextAllies(context).map(creatureLevel)].filter((level) => level !== null);
  return levels.length ? levels.reduce((sum, level) => sum + level, 0) / levels.length : 1;
}

export function estimatedCr(context, target) {
  return numeric(target?.dnd5eCr, null) ?? partyLevel(context);
}

// --- Damage defenses in scoring -------------------------------------------------------------------

// The damage types an entry list covers. A physical entry with bypasses doesn't cover damage that
// carries one of them (a magic sword against "nonmagical slashing").
function entryTypes(entries, properties = new Set()) {
  return new Set((entries ?? []).filter((entry) => !entry?.condition)
    .filter((entry) => !(Array.isArray(entry?.bypasses) && entry.bypasses.some((value) => properties.has(value))))
    .map((entry) => String(entry?.type ?? entry ?? "").toLowerCase()));
}

// Damage multiplier for `types` against what's known of the target: 0 immune, 0.5 resistant, 2
// vulnerable, 1 otherwise. { multiplier, note } with the reason when it isn't 1. `properties`: the
// attack's properties that can bypass a defense (mgc, sil, ada).
export function damageMultiplier(target, types, { properties = [] } = {}) {
  const list = (types ?? []).map((type) => String(type).toLowerCase()).filter(Boolean);
  if (!list.length) return { multiplier: 1, note: "" };
  const actor = actorOf(target);
  const read = (category) => (Array.isArray(target?.[category]) ? target[category] : actor ? dnd5eDefenseEntries(actor, category) : []);
  const bypass = new Set([...(properties ?? [])].map((value) => String(value).toLowerCase()));
  const immune = entryTypes(read("immunities"), bypass);
  const resist = entryTypes(read("resistances"), bypass);
  const vulnerable = entryTypes(read("weaknesses"), bypass);
  const name = target?.name ?? "";
  if (list.every((type) => immune.has(type))) {
    return { multiplier: 0, note: t("Dnd5e.ImmuneNote", "{name} is immune to {type}.", { name, type: list.join("/") }) };
  }
  if (list.some((type) => vulnerable.has(type))) {
    return { multiplier: 2, note: t("Dnd5e.VulnerableNote", "{name} is vulnerable to {type}: double damage.", { name, type: list.find((type) => vulnerable.has(type)) }) };
  }
  if (list.every((type) => resist.has(type) || immune.has(type))) {
    return { multiplier: 0.5, note: t("Dnd5e.ResistNote", "{name} resists {type}: half damage.", { name, type: list.join("/") }) };
  }
  return { multiplier: 1, note: "" };
}

// --- Study ------------------------------------------------------------------------------------------

// 2024 Study: the knowledge skill for a creature type.
const STUDY_SKILLS = {
  aberration: "arc", construct: "arc", elemental: "arc", fey: "arc", monstrosity: "nat",
  beast: "nat", dragon: "nat", ooze: "nat", plant: "nat", giant: "his", humanoid: "his",
  celestial: "rel", fiend: "rel", undead: "rel",
};

export function studySkill(type) {
  return STUDY_SKILLS[String(type ?? "").toLowerCase()] ?? "arc";
}

export function studyDc(cr) {
  return Math.max(10, 10 + Math.floor(Math.max(0, numeric(cr, 0))));
}

// How much of a creature the party doesn't know yet (0..1) from its ledger.
function unknownShare(target, read) {
  const ledger = read(target) ?? {};
  const categories = ["identity", "saves", "weaknesses", "resistances", "immunities"];
  const missing = categories.filter((category) => !(ledger[category] === true || (Array.isArray(ledger[category]) && ledger[category].length)));
  return missing.length / categories.length;
}

// The Study candidate: worth an action when a creature in sight is mostly unknown and the actor is
// decent at the skill it needs. `readLedger(target)` returns that creature's known ledger.
export function studyCandidate(context, base, { readLedger, isGM = globalThis.game?.user?.isGM === true } = {}) {
  const actor = contextActorDocument(context, { allowActorFallback: true });
  if (!actor || actor.type !== "character") return null;
  const targets = contextEnemies(context).filter((enemy) => Number(enemy?.hpPercent ?? 1) > 0);
  if (!targets.length) return null;
  const scored = targets.map((enemy) => {
    const doc = actorOf(enemy);
    const skill = studySkill(doc ? creatureType(doc) : enemy?.creatureType);
    const bonus = numeric(actor.system?.skills?.[skill]?.total, numeric(actor.system?.abilities?.int?.mod, 0));
    return { enemy, skill, bonus, unknown: unknownShare(enemy, readLedger) };
  }).toSorted((left, right) => right.unknown - left.unknown || right.bonus - left.bonus)[0];
  const skillLabel = configLabel("skills", scored.skill);
  const reason = scored.unknown > 0
    ? t("Dnd5e.StudyReason", "Study {name} ({skill} {bonus}): learn its defenses before committing.", { name: scored.enemy.name, skill: skillLabel, bonus: signed(scored.bonus) })
    : t("Dnd5e.StudyKnown", "The party already knows {name} well.", { name: scored.enemy.name });
  // Planning-wise it costs the action; it's only ahead of an attack when little is known and the
  // character is good at it. A GM plans with everything known, so it never pays for an NPC turn.
  const score = isGM && actor.hasPlayerOwner !== true ? -30 : Math.round(scored.unknown * (10 + scored.bonus * 3)) - 12;
  return {
    ...base,
    id: "dnd5e-study",
    name: t("Dnd5e.Study", "Study"),
    slug: "study",
    actionCost: 1,
    actionType: "action",
    executable: "dnd5e-study",
    role: "utility",
    available: true,
    score,
    reason,
    reasons: [reason],
    preferredTarget: { id: scored.enemy.id ?? null, name: scored.enemy.name ?? "", type: "enemy" },
    suggestedTarget: { id: scored.enemy.id ?? null, name: scored.enemy.name ?? "", type: "enemy" },
    requiresTarget: true,
    targetingProfile: { enemy: true, ally: false, self: false, area: false, maxRange: 120, targetCount: 1 },
    dnd5e: { ...(base.dnd5e ?? {}), studySkill: scored.skill },
  };
}

// Runs Study: the skill check against DC 10 + CR, then a card saying how it went. The GM reveals the
// facts it earned in the Intel window. Returns { status, outcome, total, dc, messageIds }.
export async function executeDnd5eStudy(context, step, target) {
  const actor = contextActorDocument(context, { allowActorFallback: true });
  const enemyActor = target?.token?.actor ?? target?.actor ?? null;
  const targetName = target?.token?.name ?? target?.name ?? enemyActor?.name ?? "";
  if (!actor || !enemyActor) return { status: "failed", message: t("Dnd5e.StudyNoTarget", "Choose a creature to study.") };
  const skill = step?.dnd5e?.studySkill ?? step?.action?.dnd5e?.studySkill ?? studySkill(creatureType(enemyActor));
  const dc = studyDc(challengeRating(enemyActor));
  const rolls = await actor.rollSkill?.({ skill, target: dc }, { configure: false }, {});
  const roll = Array.isArray(rolls) ? rolls[0] : rolls;
  const total = numeric(roll?.total, null);
  if (total === null) return { status: "failed", message: t("Dnd5e.StudyNoRoll", "The check wasn't rolled.") };
  const outcome = total >= dc ? (total >= dc + 5 ? "great" : "success") : "failure";
  const rollMessage = globalThis.game?.messages?.contents?.at?.(-1) ?? null;
  const content = outcome === "failure"
    ? t("Dnd5e.StudyFailed", "{actor} studies {target}: {total} vs DC {dc}, nothing useful.", { actor: actor.name, target: targetName, total, dc })
    : outcome === "great"
      ? t("Dnd5e.StudyGreat", "{actor} studies {target}: {total} vs DC {dc}, beats it by 5 or more. GM: reveal what they learn in Intel (identity, defenses and more).", { actor: actor.name, target: targetName, total, dc })
      : t("Dnd5e.StudySucceeded", "{actor} studies {target}: {total} vs DC {dc}, success. GM: reveal what they learn in Intel.", { actor: actor.name, target: targetName, total, dc });
  const card = await globalThis.ChatMessage?.create?.({
    content: `<p>${content}</p>`,
    speaker: globalThis.ChatMessage?.getSpeaker?.({ actor }),
    flags: { "pf2e-combater": { dnd5eStudy: { target: enemyActor.uuid, outcome, total, dc } } },
  });
  return {
    status: "done",
    outcome,
    total,
    dc,
    message: content,
    messageIds: [rollMessage?.id, card?.id].filter(Boolean),
  };
}
