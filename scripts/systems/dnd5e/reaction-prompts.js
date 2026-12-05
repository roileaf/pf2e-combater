// D&D 5e for the reaction trigger engine (scripts/reactions): what its chat cards mean as trigger
// events, which of a creature's features are reactions, and how one is used from a prompt card.
//
// dnd5e posts typed chat messages (attack, damage, save, check, usage) whose `system.targets` name
// the tokens aimed at with their AC, so a hit or miss is read straight from the card. Applied
// damage has no card: the engine watches hit points drop instead (hpDropEvent).

import { collectionValues } from "../../foundry-data.js";
import { t } from "../../i18n.js";
import { EVENT_KIND, turnStamp } from "../../reactions/events.js";
import { reactionAcBonus, reactionTriggerText } from "./reactions.js";

export const OPPORTUNITY_ATTACK_ID = "dnd5e-opportunity-attack";

function numeric(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function lastId(uuid) {
  return String(uuid ?? "").split(".").at(-1) || null;
}

function list(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  return typeof value[Symbol.iterator] === "function" ? [...value] : Object.values(value);
}

function slugify(value) {
  return String(value ?? "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

// --- Chat cards -> events --------------------------------------------------------------------------

function natural(roll) {
  const d20 = list(roll?.dice)[0] ?? list(roll?.terms).find((term) => term?.faces === 20);
  const kept = list(d20?.results).find((entry) => entry?.active !== false && entry?.discarded !== true);
  return numeric(kept?.result ?? d20?.total);
}

function messageActivity(message) {
  try {
    return message?.getAssociatedActivity?.() ?? null;
  } catch (_error) {
    return null;
  }
}

function messageItem(message) {
  try {
    return message?.getAssociatedItem?.() ?? message?.item ?? null;
  } catch (_error) {
    return null;
  }
}

function attackOutcome(roll, ac) {
  const total = numeric(roll?.total);
  const die = natural(roll);
  if (total === null) return null;
  if (roll?.isCritical === true || die === 20) return "criticalSuccess";
  if (die === 1) return "failure";
  if (ac === null) return null;
  return total >= ac ? "success" : "failure";
}

// A save or check against a known DC; null when the card carries none.
function checkOutcome(roll) {
  const total = numeric(roll?.total);
  const dc = numeric(roll?.options?.target);
  if (total === null || dc === null) return null;
  return total >= dc ? "success" : "failure";
}

function damageTypes(message) {
  const types = new Set();
  for (const roll of list(message?.rolls)) {
    for (const type of [roll?.options?.type, ...list(roll?.options?.types)]) if (type) types.add(String(type));
  }
  return [...types];
}

const MESSAGE_KINDS = new Map([
  ["attack", EVENT_KIND.STRIKE],
  ["damage", EVENT_KIND.DAMAGE_ROLL],
  ["save", EVENT_KIND.SAVE],
  ["check", EVENT_KIND.SKILL_CHECK],
]);

/** One dnd5e chat message -> the trigger event it represents, or null when it is nobody's trigger. */
export function dnd5eMessageEvent(message, combat) {
  if (!message || !combat?.started) return null;
  if (message.flags?.["pf2e-combater"]?.reactionPrompt) return null;
  const system = message.system ?? {};
  const type = String(message.type ?? "");
  const item = messageItem(message);
  const activity = messageActivity(message);
  let kind = MESSAGE_KINDS.get(type) ?? null;
  if (type === "usage") {
    const spell = String(system.item?.type ?? item?.type ?? "") === "spell";
    // A reaction's own card answers a trigger; it is not one. A spell cast as a reaction is still a
    // spell being cast (Counterspell answers Shield, or another Counterspell).
    if (!spell && (system.activation?.type === "reaction" || activity?.activation?.type === "reaction")) return null;
    kind = spell ? EVENT_KIND.SPELL_CAST : EVENT_KIND.ACTION_USED;
  }
  if (!kind) return null;
  // Initiative, death saves and concentration checks are nobody's trigger.
  if (type === "check" && system.type === "initiative") return null;
  if (type === "save" && system.type && system.type !== "ability") return null;

  const speaker = message.speaker ?? {};
  const source = { tokenId: speaker.token ?? null, actorId: speaker.actor ?? null, name: speaker.alias ?? message.alias ?? "" };
  if (!source.tokenId && !source.actorId) return null;
  const targets = list(system.targets).map((target) => ({ tokenId: lastId(target?.token), actorId: lastId(target?.actor), ac: numeric(target?.ac) }))
    .filter((target) => target.tokenId || target.actorId);
  const roll = list(message.rolls)[0] ?? null;
  const isDamage = kind === EVENT_KIND.DAMAGE_ROLL;
  const attackType = String(activity?.attack?.type?.value ?? "");
  const actionType = String(activity?.actionType ?? "");
  const ranged = attackType ? attackType === "ranged" : /^r[sw]ak$/.test(actionType);
  const dc = kind === EVENT_KIND.STRIKE ? targets[0]?.ac ?? null : numeric(roll?.options?.target);
  const activityUuid = system.activity?.uuid ?? activity?.uuid ?? null;

  return {
    id: String(message.id ?? message._id ?? ""),
    kind,
    combatId: combat.id,
    stamp: turnStamp(combat),
    source,
    targets: targets.map(({ tokenId, actorId }) => ({ tokenId, actorId })),
    outcome: kind === EVENT_KIND.STRIKE ? attackOutcome(roll, targets[0]?.ac ?? null) : isDamage ? null : checkOutcome(roll),
    total: isDamage ? null : numeric(roll?.total),
    dc,
    traits: [],
    options: [],
    ranged: kind === EVENT_KIND.STRIKE && ranged,
    amount: isDamage ? list(message.rolls).reduce((sum, entry) => sum + (numeric(entry?.total) ?? 0), 0) : null,
    damageTypes: isDamage ? damageTypes(message) : [],
    path: [],
    maybeStep: false,
    originUuid: activityUuid ?? item?.uuid ?? null,
    originActorId: source.actorId,
    itemName: item?.name ?? null,
    slug: item?.system?.identifier ?? null,
    messageId: String(message.id ?? message._id ?? ""),
    messagePublic: !message.blind && !list(message.whisper).length,
    seenBy: message.blind ? [] : list(message.whisper).map((entry) => String(entry?.id ?? entry)),
    isReroll: false,
  };
}

let dropCounter = 0;

/**
 * Hit points dropping -> a "damage taken" event. dnd5e passes the hit points from before the update
 * along in its options (`options.dnd5e.hp`), on every client.
 */
export function hpDropEvent({ actor, options, combat } = {}) {
  if (!actor || !combat?.started) return null;
  // Temporary hit points soak damage first: damage they absorb whole is still damage taken.
  const pool = (hp) => (numeric(hp?.value) === null ? null : numeric(hp.value) + (numeric(hp.temp) ?? 0));
  const before = pool(options?.dnd5e?.hp);
  const now = pool(actor.system?.attributes?.hp);
  if (before === null || now === null || now >= before) return null;
  const tokenId = actor.token?.id ?? null;
  const combatant = collectionValues(combat.combatants).find((entry) => (tokenId ? entry.tokenId === tokenId : entry.actorId === actor.id));
  if (!combatant) return null;
  dropCounter += 1;
  const stamp = turnStamp(combat);
  return {
    id: `hp:${combatant.id}:${stamp}:${dropCounter}`,
    kind: EVENT_KIND.DAMAGE_TAKEN,
    combatId: combat.id,
    stamp,
    source: { tokenId: null, actorId: null, name: "" },
    targets: [{ tokenId: combatant.tokenId ?? null, actorId: combatant.actorId ?? actor.id ?? null }],
    outcome: null,
    total: null,
    dc: null,
    traits: [],
    options: [],
    ranged: false,
    amount: before - now,
    damageTypes: [],
    path: [],
    maybeStep: false,
    originUuid: null,
    originActorId: null,
    itemName: null,
    slug: null,
    messageId: null,
    messagePublic: true,
    seenBy: [],
    isReroll: false,
  };
}

// --- A creature's reactions ------------------------------------------------------------------------

function reactionActivity(item) {
  return list(item?.system?.activities).find((activity) => activity?.activation?.type === "reaction") ?? null;
}

// A spell a feature casts (a 2024 Mage's Protective Magic casting Counterspell or Shield): dnd5e
// keeps a copy of the spell on the actor, marked with the cast activity it belongs to.
function castSource(actor, item) {
  const match = /\.Item\.([^.]+)\.Activity\.([^.]+)$/.exec(String(item?.flags?.dnd5e?.cachedFor ?? ""));
  if (!match) return null;
  const activities = actor?.items?.get?.(match[1])?.system?.activities;
  return activities?.get?.(match[2]) ?? list(activities).find((activity) => (activity?.id ?? activity?._id) === match[2]) ?? null;
}

// What the core reaction spells wait for, for a copy of the spell that lost its own wording (the
// copy a feature casts carries no activation condition).
const SPELL_TRIGGERS = new Map([
  ["shield", "when you are hit by an attack roll or targeted by the Magic Missile spell"],
  ["counterspell", "when you see a creature within 60 feet of yourself casting a spell"],
  ["hellish-rebuke", "taking damage from a creature that you can see within 60 feet of yourself"],
  ["absorb-elements", "when you take acid, cold, fire, lightning, or thunder damage"],
  ["feather-fall", "when you or a creature you can see within 60 feet of you falls"],
]);

function plain(html) {
  return String(html ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

/** A creature's melee attacks, hardest hitting first: [{ id, label, reach, item, activity }]. */
export function dnd5eMeleeAttacks(actor) {
  const attacks = [];
  for (const item of collectionValues(actor?.items)) {
    if (item?.type === "weapon" && item.system?.equipped === false && actor?.type === "character") continue;
    const activity = list(item?.system?.activities).find((entry) => entry?.type === "attack"
      && (entry.attack?.type?.value ? entry.attack.type.value === "melee" : /^m[sw]ak$/.test(String(entry.actionType ?? ""))));
    if (!activity || activity.attack?.type?.classification === "spell") continue;
    const reach = numeric(activity.range?.reach) ?? numeric(item.system?.range?.reach) ?? 5;
    const formula = String(list(activity.damage?.parts)[0]?.formula ?? list(item.system?.damage?.base ? [item.system.damage.base] : [])[0]?.formula ?? "");
    const dice = /(\d+)d(\d+)/.exec(formula);
    attacks.push({ id: item.id, label: item.name ?? "", reach: reach > 0 ? reach : 5, item, activity, average: dice ? Number(dice[1]) * (Number(dice[2]) + 1) / 2 : 0 });
  }
  return attacks.toSorted((left, right) => right.average - left.average);
}

export function dnd5eMeleeReach(actor) {
  return Math.max(5, ...dnd5eMeleeAttacks(actor).map((attack) => attack.reach));
}

/**
 * The reactions the engine can offer: every feature, spell or item with a reaction activity, plus
 * the Opportunity Attack any creature with a melee attack can make.
 */
export function dnd5eActorReactions(actor) {
  const reactions = [];
  for (const item of collectionValues(actor?.items)) {
    const activity = reactionActivity(item);
    if (!activity) continue;
    // A character's unprepared spell cannot be cast as a reaction. A monster's spells are all
    // castable, and a spell a feature casts is never "prepared".
    const granted = Boolean(item.flags?.dnd5e?.cachedFor);
    if (item.type === "spell" && !granted && actor?.type === "character" && item.system?.prepared === 0 && item.system?.method === "spell") continue;
    // The feature that casts those spells has no trigger of its own: its spells are the reactions.
    if (item.type !== "spell" && list(item.system?.activities).filter((entry) => entry?.activation?.type === "reaction").every((entry) => entry?.type === "cast")) continue;
    reactions.push({
      id: item.id,
      slug: slugify(item.system?.identifier ?? item.name),
      name: item.name ?? "",
      item,
      activityId: activity.id ?? activity._id ?? null,
      // Monster reactions keep their trigger in the description ("Trigger: ... Response: ..."). A
      // spell's description is what it does, never what it waits for.
      trigger: reactionTriggerText(item, activity)
        || (item.type === "spell" ? SPELL_TRIGGERS.get(slugify(item.system?.identifier ?? item.name)) ?? "" : plain(item.system?.description?.value)),
      traits: [],
      acBonus: reactionAcBonus(item, activity, actor),
    });
  }
  if (dnd5eMeleeAttacks(actor).length) {
    reactions.push({
      id: OPPORTUNITY_ATTACK_ID, slug: "opportunity-attack", name: t("Dnd5e.OpportunityAttack", "Opportunity Attack"),
      item: null, activityId: null, trigger: "", traits: [], acBonus: 0,
    });
  }
  return reactions;
}

/** What `bonus` AC would do to the attack that just hit (Shield, Parry). */
export function dnd5eAcNote(event, bonus) {
  if (!(bonus > 0) || event.total === null || event.dc === null) return null;
  if (event.outcome === "criticalSuccess") return { note: t("Reactions.NoteCriticalStays", "A critical hit lands whatever your AC."), wasted: true };
  return event.total < event.dc + bonus
    ? { note: t("Reactions.NoteHitToMiss", "+{bonus} AC turns this hit into a miss.", { bonus }) }
    : { note: t("Reactions.NoteStillHits", "+{bonus} AC would not change this result.", { bonus }), wasted: true };
}

// --- Using one from its card -----------------------------------------------------------------------

/** Rolls the reaction's attack or uses its activity. Resolves to whether anything was used. */
export async function useDnd5eReaction({ actor, option, strikeId = null, event = null } = {}) {
  if (option?.strikes?.length) {
    const wanted = strikeId ?? option.strikes[0]?.id;
    const attack = dnd5eMeleeAttacks(actor).find((entry) => entry.id === wanted)?.activity ?? null;
    if (!attack) throw Error(t("Reactions.StrikeMissing", "That Strike is no longer available."));
    // The attack itself, not the item's usage card: use() returns before its roll dialog is
    // answered, by which time the caller has put the user's targets back and the roll has none.
    const rolls = await attack.rollAttack({ event }, { configure: !event?.shiftKey });
    return Array.isArray(rolls) ? rolls.length > 0 : Boolean(rolls);
  }
  const item = actor?.items?.get?.(option?.reactionId) ?? null;
  // A spell a feature casts is cast through that feature, which carries its uses.
  const activity = castSource(actor, item) ?? reactionActivity(item);
  if (!activity) throw Error(t("Reactions.ReactionMissing", "{name} is no longer on this creature.", { name: option?.name ?? "" }));
  const result = await activity.use({ event }, { configure: !event?.shiftKey });
  return result !== null && result !== undefined && result !== false;
}
