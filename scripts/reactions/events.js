// Reaction trigger events: what just happened in combat, as plain data.
//
// The active GM's client turns PF2e/SF2e chat cards and token moves into these events; the matcher
// then asks which creatures have a reaction that answers one. Everything here is pure so the
// self-test can feed it message fixtures.

import { MODULE_ID } from "../constants.js";
import { systemFlags } from "../system.js";

export const EVENT_KIND = Object.freeze({
  STRIKE: "strike",
  DAMAGE_ROLL: "damage-roll",
  DAMAGE_TAKEN: "damage-taken",
  SPELL_CAST: "spell-cast",
  ACTION_USED: "action-used",
  SAVE: "save",
  SKILL_CHECK: "skill-check",
  PERCEPTION: "perception-check",
  MOVE: "move",
  TURN_START: "turn-start",
  TURN_END: "turn-end",
  CONDITION: "condition",
  INITIATIVE: "initiative",
});

// Rolls that are never anyone's trigger.
const IGNORED_CONTEXTS = new Set(["flat-check", "initiative", "recovery-check", "counteract-check"]);
const CHECK_KINDS = new Map([
  ["attack-roll", EVENT_KIND.STRIKE],
  ["spell-attack-roll", EVENT_KIND.STRIKE],
  ["damage-roll", EVENT_KIND.DAMAGE_ROLL],
  ["damage-taken", EVENT_KIND.DAMAGE_TAKEN],
  ["saving-throw", EVENT_KIND.SAVE],
  ["skill-check", EVENT_KIND.SKILL_CHECK],
  // Only amped guidance answers a Perception check; parsed triggers never name this kind.
  ["perception-check", EVENT_KIND.PERCEPTION],
  ["spell-cast", EVENT_KIND.SPELL_CAST],
]);

function lastId(uuid) {
  return String(uuid ?? "").split(".").at(-1) || null;
}

function list(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if (value instanceof Set) return [...value];
  return typeof value === "string" ? [value] : [];
}

function numeric(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function turnStamp(combat) {
  return combat?.id ? `${combat.id}:${combat.round ?? 0}:${combat.turn ?? 0}` : "";
}

// The turn a card is live in. A fight that has not begun yet is about to open on round 1, turn 0:
// a reaction to rolling initiative stays live until that first turn is over.
export function liveStamp(combat) {
  if (!combat?.id) return "";
  return combat.started ? turnStamp(combat) : `${combat.id}:1:0`;
}

// The origin item, when it still exists: a deleted one makes the getter throw.
function messageItem(message) {
  try {
    return message?.item ?? null;
  } catch (_error) {
    return null;
  }
}

function messageTraits(context, origin, options, item) {
  const traits = new Set(list(context?.traits).map((trait) => String(trait?.name ?? trait).toLowerCase()));
  for (const option of options) {
    const match = /(?:^|:)(?:item|action):trait:([a-z0-9-]+)$/.exec(option) ?? /^trait:([a-z0-9-]+)$/.exec(option);
    if (match) traits.add(match[1]);
  }
  for (const trait of list(item?.system?.traits?.value)) traits.add(String(trait).toLowerCase());
  for (const trait of list(origin?.traits)) traits.add(String(trait).toLowerCase());
  return [...traits];
}

function rollTotal(message) {
  const rolls = list(message?.rolls);
  if (!rolls.length) return null;
  return rolls.reduce((sum, roll) => sum + (numeric(roll?.total) ?? 0), 0);
}

function damageTypes(message) {
  const types = new Set();
  for (const roll of list(message?.rolls)) {
    for (const instance of list(roll?.instances)) if (instance?.type) types.add(String(instance.type));
    if (roll?.options?.type) types.add(String(roll.options.type));
  }
  return [...types];
}

function actionSlug(options) {
  for (const option of options) {
    const match = /^(?:origin:)?action:([a-z0-9-]+)$/.exec(option);
    if (match && match[1] !== "strike") return match[1];
  }
  return null;
}

/**
 * One chat message -> the trigger event it represents, or null when it is nobody's trigger.
 * `combat` is the started combat the message belongs to (see combatForMessage).
 */
export function messageTriggerEvent(message, combat) {
  if (!message || !combat?.started) return null;
  if (message.flags?.[MODULE_ID]?.reactionPrompt) return null;
  const flags = systemFlags(message) ?? {};
  const context = flags.context ?? null;
  const origin = flags.origin ?? context?.origin ?? null;
  const type = context?.type ?? null;
  if (type && IGNORED_CONTEXTS.has(type)) return null;

  const item = messageItem(message);
  const originType = String(origin?.type ?? item?.type ?? "");
  let kind = type ? CHECK_KINDS.get(type) ?? null : null;
  if (!kind && !type) {
    if (flags.casting || originType === "spell") kind = EVENT_KIND.SPELL_CAST;
    else if (["action", "feat", "consumable", "equipment", "weapon", "melee"].includes(originType) && !message.isRoll) kind = EVENT_KIND.ACTION_USED;
  }
  if (!kind && type === "self-effect") kind = EVENT_KIND.ACTION_USED;
  if (!kind) return null;
  // Healing "damage taken" answers nothing.
  if (kind === EVENT_KIND.DAMAGE_TAKEN && flags.appliedDamage?.isHealing === true) return null;

  const options = [...new Set([...list(context?.options), ...list(origin?.rollOptions)].map(String))];
  const traits = messageTraits(context, origin, options, item);
  const speaker = message.speaker ?? {};
  const actor = { tokenId: speaker.token ?? lastId(context?.token) ?? null, actorId: speaker.actor ?? lastId(context?.actor) ?? null, name: speaker.alias ?? message.alias ?? "" };
  if (!actor.tokenId && !actor.actorId) return null;

  const target = context?.target ?? flags.target ?? null;
  const targets = target && (target.token || target.actor)
    ? [{ tokenId: lastId(target.token), actorId: lastId(target.actor) }]
    : [];
  // A "damage taken" card is spoken by the creature that took it; whoever dealt it is not on the card.
  const damageTaken = kind === EVENT_KIND.DAMAGE_TAKEN;
  const total = numeric(list(message.rolls)[0]?.total);
  const isDamage = kind === EVENT_KIND.DAMAGE_ROLL || damageTaken;

  return {
    id: String(message.id ?? message._id ?? ""),
    kind,
    combatId: combat.id,
    stamp: turnStamp(combat),
    source: damageTaken ? { tokenId: null, actorId: null, name: "" } : actor,
    targets: damageTaken ? [{ tokenId: actor.tokenId, actorId: actor.actorId }] : targets,
    outcome: context?.outcome ?? null,
    total: isDamage ? null : total,
    dc: numeric(context?.dc?.value),
    traits,
    options,
    ranged: options.some((option) => option === "item:ranged" || option === "ranged"),
    amount: isDamage ? rollTotal(message) : null,
    damageTypes: isDamage ? damageTypes(message) : [],
    path: [],
    maybeStep: false,
    originUuid: origin?.uuid ?? item?.uuid ?? null,
    originActorId: lastId(origin?.actor),
    itemName: item?.name ?? null,
    slug: actionSlug(options) ?? item?.slug ?? item?.system?.slug ?? null,
    messageId: String(message.id ?? message._id ?? ""),
    messagePublic: !message.blind && !list(message.whisper).length,
    // Who the roll was whispered to; a blind roll is seen by nobody but the GM.
    seenBy: message.blind ? [] : list(message.whisper).map((entry) => String(entry?.id ?? entry)),
    isReroll: context?.isReroll === true || message.isReroll === true,
  };
}

let moveCounter = 0;

/**
 * A finished token move -> a move event. `path` is the token's top-left positions in order,
 * starting where it stood. Only the creature whose turn it is provokes by moving (off-turn movement
 * is nearly always forced), unless Combater ran the move itself (`tagged`).
 */
export function moveTriggerEvent({ token, path, combat, tagged = false, gridSize = 100 } = {}) {
  if (!token?.id || !combat?.started || !Array.isArray(path) || path.length < 2) return null;
  const current = combat.combatant?.tokenId ?? combat.turns?.[combat.turn]?.tokenId ?? null;
  if (!tagged && current !== token.id) return null;
  const length = path.slice(1).reduce((sum, point, index) =>
    sum + Math.max(Math.abs(point.x - path[index].x), Math.abs(point.y - path[index].y)), 0);
  if (!(length > 0)) return null;
  const stamp = turnStamp(combat);
  moveCounter += 1;
  return {
    id: `move:${token.id}:${stamp}:${moveCounter}`,
    kind: EVENT_KIND.MOVE,
    combatId: combat.id,
    stamp,
    source: { tokenId: token.id, actorId: token.actorId ?? token.actor?.id ?? null, name: token.name ?? "" },
    targets: [],
    outcome: null,
    total: null,
    dc: null,
    traits: ["move"],
    options: [],
    ranged: false,
    amount: null,
    damageTypes: [],
    path: path.map((point) => ({ x: Number(point.x), y: Number(point.y) })),
    // One square: a Step looks exactly like this, and a Step provokes nothing.
    maybeStep: length <= gridSize * 1.01,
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

/** A creature's turn starting or ending. `stamp` is the turn the combat is on now. */
export function turnTriggerEvent({ combat, combatant, kind } = {}) {
  if (!combat?.started || !combatant || (kind !== EVENT_KIND.TURN_START && kind !== EVENT_KIND.TURN_END)) return null;
  const tokenId = combatant.tokenId ?? combatant.token?.id ?? null;
  const actorId = combatant.actorId ?? combatant.actor?.id ?? null;
  if (!tokenId && !actorId) return null;
  const stamp = turnStamp(combat);
  return {
    id: `${kind}:${combatant.id}:${stamp}`,
    kind,
    combatId: combat.id,
    stamp,
    source: { tokenId, actorId, name: combatant.name ?? combatant.token?.name ?? "" },
    targets: [],
    outcome: null,
    total: null,
    dc: null,
    traits: [],
    options: [],
    ranged: false,
    amount: null,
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

function plainEvent({ id, kind, combat, stamp, source = null, targets = [], extra = {} }) {
  return {
    id,
    kind,
    combatId: combat.id,
    stamp,
    source: source ?? { tokenId: null, actorId: null, name: "" },
    targets,
    outcome: null,
    total: null,
    dc: null,
    traits: [],
    options: [],
    ranged: false,
    amount: null,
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
    ...extra,
  };
}

/**
 * A creature gaining a condition (PF2e condition item, D&D 5e status). Like applied damage, nothing
 * says who caused it: the matcher presumes the creature whose turn it is.
 */
export function conditionTriggerEvent({ combat, combatant, conditions, name = "", id = "", lost = false } = {}) {
  const slugs = [...new Set(list(conditions).map((slug) => String(slug).toLowerCase()).filter(Boolean))];
  if (!combat?.started || !combatant || !slugs.length) return null;
  const tokenId = combatant.tokenId ?? combatant.token?.id ?? null;
  const actorId = combatant.actorId ?? combatant.actor?.id ?? null;
  if (!tokenId && !actorId) return null;
  const stamp = turnStamp(combat);
  return plainEvent({
    id: `condition${lost ? "-lost" : ""}:${id || slugs.join("+")}:${combatant.id}:${stamp}`,
    kind: EVENT_KIND.CONDITION,
    combat,
    stamp,
    targets: [{ tokenId, actorId }],
    extra: { conditions: slugs, lost: lost === true, itemName: name || slugs[0], originUuid: `condition${lost ? "-lost" : ""}:${slugs.join("+")}` },
  });
}

/** A creature's initiative being rolled or set, before the fight begins or when it joins one. */
export function initiativeTriggerEvent({ combat, combatant } = {}) {
  if (!combat?.id || !combatant) return null;
  const tokenId = combatant.tokenId ?? combatant.token?.id ?? null;
  const actorId = combatant.actorId ?? combatant.actor?.id ?? null;
  if (!tokenId && !actorId) return null;
  const stamp = liveStamp(combat);
  return plainEvent({
    id: `initiative:${combatant.id}:${stamp}`,
    kind: EVENT_KIND.INITIATIVE,
    combat,
    stamp,
    source: { tokenId, actorId, name: combatant.name ?? combatant.token?.name ?? "" },
  });
}

// Events from one action share a key: a Strike and its damage roll, a spell card and its attack.
// A reactor is asked once per action, not once per chat card.
export function actionKey(event) {
  if (!event) return "";
  const what = event.originUuid ?? (event.kind === EVENT_KIND.MOVE ? event.id : event.kind);
  const sequence = Number.isFinite(event.actionSeq) ? `#${event.actionSeq}` : "";
  return `${event.stamp}|${event.source?.tokenId ?? event.source?.actorId ?? event.targets?.[0]?.tokenId ?? ""}|${what}${sequence}`;
}
