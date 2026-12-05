// D&D 5e reactions: what a reaction answers, what it's worth right now, and the live trigger.
//
// A reaction is worth something only when its trigger happens, so each one is scored twice over:
// - with a live trigger (an attack that just hit you, damage you just took, a spell an enemy is
//   casting), read from this turn's chat cards: Shield is worth a lot when the attack total sits
//   inside its +5, nothing when the attack missed or beats it anyway;
// - held, before anything has happened: how likely the trigger is (who can reach you, who casts)
//   and what the reaction would be worth when it comes.
// Off-turn melee attacks are Opportunity Attacks, offered with the creature's best melee weapon.

import { collectionValues } from "../../foundry-data.js";
import { canAttackTarget, contextEnemies } from "../../engine/target-pool.js";
import { t } from "../../i18n.js";
import { isDnd5e } from "../../system.js";
import { hitChance } from "./actions.js";
import { REACTION_COST } from "./economy.js";
import { enemyThreat } from "./planning.js";

const POINTS_PER_HP = 10;
const DEFAULT_HIT = 7;
const COUNTERSPELL_RANGE = 60;
const ELEMENTS = ["acid", "cold", "fire", "lightning", "thunder"];

export const REACTION_KIND = Object.freeze({
  AC: "ac",
  HALVE: "halve",
  RETALIATE: "retaliate",
  COUNTER: "counter",
  ABSORB: "absorb",
  OPPORTUNITY: "opportunity",
  OTHER: "other",
});

function numeric(value, fallback = null) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function plain(html) {
  return String(html ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

function lastId(uuid) {
  return String(uuid ?? "").split(".").at(-1) || null;
}

// --- What a reaction answers ----------------------------------------------------------------------

export function reactionTriggerText(item, activity) {
  return plain(activity?.activation?.condition ?? item?.system?.activation?.condition ?? "");
}

// The AC a reaction adds against the triggering attack: Shield's +5, Parry's "adds 2 to its AC",
// Defensive Duelist's proficiency bonus. 0 when it adds none.
export function reactionAcBonus(item, activity, actor = null) {
  const name = String(item?.name ?? "").toLowerCase();
  if (/^shield$/.test(name)) return 5;
  const text = `${reactionTriggerText(item, activity)} ${plain(item?.system?.description?.value)}`;
  const match = /\badds?\s+(\d+)\s+to\s+(?:its|your|his|her|their)\s+AC\b/i.exec(text)
    ?? /\+(\d+)\s+(?:bonus\s+)?to\s+(?:its|your|his|her|their|the)\s+AC\b/i.exec(text);
  if (match) return Number(match[1]);
  // 2024 monsters write the number as a lookup of the activity's own roll (Parry: "adds
  // [[lookup @roll.formula activity=...]] to its AC").
  if (/\badds?\s+\[\[lookup @roll\.formula[^\]]*\]\]\s+to\s+(?:its|your|his|her|their)\s+AC\b/i.test(text)) {
    const bonus = Number(activity?.roll?.formula);
    if (Number.isFinite(bonus) && bonus > 0) return bonus;
  }
  if (/defensive duelist/.test(name) || /\badd your proficiency bonus to your AC\b/i.test(text)) {
    return numeric(actor?.system?.attributes?.prof, 2);
  }
  return 0;
}

export function reactionKind(item, activity, role = null) {
  const name = String(item?.name ?? "").toLowerCase();
  const trigger = reactionTriggerText(item, activity).toLowerCase();
  const text = plain(item?.system?.description?.value).toLowerCase();
  if (/counterspell/.test(name) || /\bcasting a spell\b|\bcasts a spell\b/.test(trigger)) return REACTION_KIND.COUNTER;
  if (/absorb elements/.test(name) || /\b(?:acid|cold|fire|lightning|or thunder) damage\b/.test(trigger)) return REACTION_KIND.ABSORB;
  if (reactionAcBonus(item, activity) > 0) return REACTION_KIND.AC;
  if (/uncanny dodge/.test(name) || /\bhalves? the (?:attack's )?damage\b/.test(text)) return REACTION_KIND.HALVE;
  if (["damage", "save-damage"].includes(role) && /\bdamage[sd]?\b|\bhits? you\b|\bhit by\b/.test(trigger)) return REACTION_KIND.RETALIATE;
  return REACTION_KIND.OTHER;
}

// --- Live triggers --------------------------------------------------------------------------------

// Trigger events of the current combat turn, by the token they happened to ("@spells" for spells
// cast, which any creature in range can answer). Each client keeps its own; chat is the source.
const events = new Map();
const SPELLS_KEY = "@spells";

function turnStamp(combat) {
  return combat ? `${combat.id}:${combat.round}:${combat.turn}` : "";
}

function pushEvent(keyName, event) {
  const list = events.get(keyName) ?? [];
  list.unshift(event);
  events.set(keyName, list.slice(0, 6));
}

function messageSystem(message) {
  return message?.system ?? {};
}

function rollTotal(message) {
  return (message?.rolls ?? []).reduce((sum, roll) => sum + (numeric(roll?.total, 0) ?? 0), 0);
}

function attackNatural(message) {
  const roll = message?.rolls?.[0];
  const d20 = roll?.dice?.[0] ?? roll?.terms?.find?.((term) => term?.faces === 20);
  const result = d20?.results?.find?.((entry) => entry?.active !== false)?.result ?? d20?.total;
  return numeric(result, null);
}

function damageTypes(message) {
  const types = new Set();
  for (const roll of message?.rolls ?? []) {
    const type = roll?.options?.type ?? roll?.options?.types?.[0];
    if (type) types.add(String(type));
  }
  return [...types];
}

// One chat card -> trigger events. Returns the events recorded (for tests and the panel refresh).
export function recordDnd5eReactionTrigger(message, combat = globalThis.game?.combat) {
  if (!combat?.started || !message) return [];
  const stamp = turnStamp(combat);
  const type = message.type;
  const system = messageSystem(message);
  const by = { tokenId: message.speaker?.token ?? null, actorId: message.speaker?.actor ?? null, name: message.speaker?.alias ?? message.alias ?? "" };
  const recorded = [];
  const targets = Array.isArray(system.targets) ? system.targets : [];
  if (type === "attack") {
    const total = numeric(message.rolls?.[0]?.total, null);
    if (total === null) return [];
    const natural = attackNatural(message);
    for (const target of targets) {
      const ac = numeric(target?.ac, null);
      const event = { kind: "attacked", stamp, by, total, natural, ac, critical: natural === 20, hit: ac === null ? null : total >= ac && natural !== 1 };
      pushEvent(lastId(target?.token) ?? lastId(target?.actor), event);
      recorded.push(event);
    }
  } else if (type === "damage") {
    const amount = rollTotal(message);
    const types = damageTypes(message);
    for (const target of targets) {
      const event = { kind: "damaged", stamp, by, amount, types };
      pushEvent(lastId(target?.token) ?? lastId(target?.actor), event);
      recorded.push(event);
    }
  } else if (type === "usage" && String(system.item?.type ?? message.item?.type ?? "") === "spell") {
    const level = numeric(system.level ?? message.item?.system?.level, 0);
    const event = { kind: "spell", stamp, by, level, name: message.item?.name ?? "" };
    pushEvent(SPELLS_KEY, event);
    recorded.push(event);
  }
  return recorded;
}

export function clearDnd5eReactionTriggers() {
  events.clear();
}

function contextTokenIds(context) {
  return [
    context?.token?.id, context?.token?.document?.id, context?.combatant?.tokenId,
    context?.actor?.token?.id, context?.actor?.id, context?.combatant?.actorId,
  ].filter(Boolean);
}

// This turn's triggers for the creature: attacks on it and damage to it, newest first, plus spells
// enemies within 60 feet are casting.
export function dnd5eReactionTriggers(context, combat = globalThis.game?.combat) {
  const stamp = turnStamp(combat);
  if (!stamp) return { attacked: [], damaged: [], spells: [] };
  const own = new Set(contextTokenIds(context));
  const mine = [...own].flatMap((id) => events.get(id) ?? []).filter((event) => event.stamp === stamp);
  // A creature can't react to its own turn's attacks on itself, nor counter its own spells.
  const enemies = contextEnemies(context);
  const enemyNear = (by) => enemies.find((enemy) => (enemy.id === by.tokenId || enemy.token?.id === by.tokenId || enemy.actorId === by.actorId)
    && numeric(enemy.distance, Infinity) <= COUNTERSPELL_RANGE);
  const spells = (events.get(SPELLS_KEY) ?? []).filter((event) => event.stamp === stamp && !own.has(event.by.tokenId) && enemyNear(event.by));
  return {
    attacked: mine.filter((event) => event.kind === "attacked"),
    damaged: mine.filter((event) => event.kind === "damaged"),
    spells,
  };
}

let hooked = false;
export function registerDnd5eReactionHooks(refresh = () => {}) {
  if (hooked || !globalThis.Hooks) return;
  hooked = true;
  globalThis.Hooks.on("createChatMessage", (message) => {
    if (!isDnd5e()) return;
    try {
      if (recordDnd5eReactionTrigger(message).length) refresh("reaction-trigger");
    } catch (error) {
      console.warn("pf2e-combater | 5e reaction trigger read failed", error);
    }
  });
}

// --- Threat before anything happens ---------------------------------------------------------------

function attackBonusOfActivity(activity) {
  const label = String(activity?.labels?.toHit ?? "").replace(/\s+/g, "").replace(/^\+/, "");
  return numeric(label, null);
}

function enemyActor(enemy) {
  return enemy?.actor?.document ?? enemy?.actor ?? null;
}

// Each enemy that could attack the creature on its next turn: within its reach plus a move, or with
// a ranged attack. bonus/average describe its best attack; both fall back when unreadable.
export function incomingThreats(context, { threat = enemyThreat } = {}) {
  const ac = numeric(context?.profile?.defenses?.ac, 12);
  return contextEnemies(context).filter((enemy) => canAttackTarget(enemy) && !enemy?.reactionBlocked && numeric(enemy?.hpPercent, 1) > 0)
    .flatMap((enemy) => {
      const { reach, expected } = threat(enemy, ac);
      const actor = enemyActor(enemy);
      const attacks = collectionValues(actor?.items).flatMap((item) => collectionValues(item?.system?.activities)
        .filter((activity) => activity?.type === "attack")
        .map((activity) => ({ bonus: attackBonusOfActivity(activity), ranged: activity.attack?.type?.value === "ranged" })));
      const ranged = attacks.some((attack) => attack.ranged);
      const speed = numeric(actor?.system?.attributes?.movement?.walk, 30);
      const distance = numeric(enemy?.distance, Infinity);
      if (!ranged && distance > reach + speed) return [];
      const bonus = Math.max(...attacks.map((attack) => attack.bonus ?? 0), attacks.length ? -Infinity : 4);
      const chance = hitChance(bonus, ac);
      const average = chance > 0 && expected > 0 ? expected / chance : DEFAULT_HIT;
      return [{ id: enemy.id, name: enemy.name, bonus, average, chance, expected: expected || average * chance }];
    });
}

function enemyCastsSpells(enemy) {
  return collectionValues(enemyActor(enemy)?.items).some((item) => item?.type === "spell" && numeric(item.system?.level, 0) > 0);
}

// --- Scoring --------------------------------------------------------------------------------------

function names(list) {
  return list.map((entry) => entry.name).filter(Boolean).slice(0, 3).join(", ");
}

function spellCost(candidate) {
  const level = candidate?.dnd5e?.spellLevel;
  return numeric(level, 0) > 0 ? 6 * level : 0;
}

function liveResult(score, reason, trigger) {
  return { score, reasons: [reason], live: trigger ?? null };
}

function scoreAc(context, candidate, triggers) {
  const bonus = candidate.dnd5e?.acBonus ?? 0;
  const latest = triggers.attacked[0];
  if (latest) {
    const ac = latest.ac ?? numeric(context?.profile?.defenses?.ac, 12);
    const name = latest.by.name;
    if (latest.critical) return liveResult(-20, t("Dnd5e.ReactionCritical", "{name} rolled a critical hit: AC won't stop it.", { name }));
    if (latest.total < ac) return liveResult(-20, t("Dnd5e.ReactionMissed", "{name}'s attack ({total}) already misses AC {ac}.", { name, total: latest.total, ac }));
    if (latest.total >= ac + bonus) return liveResult(-15, t("Dnd5e.ReactionStillHits", "{name}'s {total} still beats AC {ac}.", { name, total: latest.total, ac: ac + bonus }));
    const threat = incomingThreats(context).find((entry) => entry.id === latest.by.tokenId);
    const damage = threat?.average ?? DEFAULT_HIT;
    return liveResult(30 + damage * POINTS_PER_HP - spellCost(candidate),
      t("Dnd5e.ReactionTurnsHit", "Turns {name}'s hit ({total} vs AC {ac}) into a miss.", { name, total: latest.total, ac }), latest);
  }
  const threats = incomingThreats(context);
  if (!threats.length) return { score: 0, reasons: [t("Dnd5e.ReactionNoThreat", "No enemy can reach you yet.")] };
  const ac = numeric(context?.profile?.defenses?.ac, 12);
  // Each attacker's chance to hit drops by the bonus; the held value is the damage that saves.
  const saved = threats.reduce((sum, threat) => sum + Math.max(0, threat.chance - hitChance(threat.bonus, ac + bonus)) * threat.average, 0);
  return {
    score: Math.round(saved * POINTS_PER_HP) - spellCost(candidate),
    reasons: [t("Dnd5e.ReactionHoldAc", "Hold it: +{bonus} AC when an attack hits ({names} can reach you).", { bonus, names: names(threats) })],
  };
}

function scoreHalve(context, candidate, triggers) {
  const damaged = triggers.damaged[0];
  const hit = triggers.attacked.find((event) => event.hit);
  if (damaged && damaged.amount > 0) {
    return liveResult(Math.round(damaged.amount / 2) * POINTS_PER_HP,
      t("Dnd5e.ReactionHalves", "Halves {name}'s {amount} damage.", { name: damaged.by.name, amount: damaged.amount }), damaged);
  }
  if (hit) {
    const threat = incomingThreats(context).find((entry) => entry.id === hit.by.tokenId);
    const damage = (threat?.average ?? DEFAULT_HIT) * (hit.critical ? 2 : 1);
    return liveResult(Math.round(damage / 2) * POINTS_PER_HP,
      t("Dnd5e.ReactionHalvesHit", "{name} hit you: halve the damage (about {amount}).", { name: hit.by.name, amount: Math.round(damage) }), hit);
  }
  const threats = incomingThreats(context);
  if (!threats.length) return { score: 0, reasons: [t("Dnd5e.ReactionNoThreat", "No enemy can reach you yet.")] };
  const biggest = Math.max(...threats.map((threat) => threat.average));
  return {
    score: Math.round((biggest / 2) * POINTS_PER_HP * 0.6),
    reasons: [t("Dnd5e.ReactionHoldHalve", "Hold it: halve the next hit ({names} can reach you).", { names: names(threats) })],
  };
}

function scoreRetaliate(context, candidate, triggers, base) {
  const damaged = triggers.damaged[0];
  if (damaged) {
    const attacker = contextEnemies(context).find((enemy) => enemy.id === damaged.by.tokenId || enemy.token?.id === damaged.by.tokenId);
    if (!attacker) return liveResult(-10, t("Dnd5e.ReactionAttackerGone", "Can't see who damaged you."));
    const answer = base(attacker);
    return liveResult(answer.score, t("Dnd5e.ReactionStrikeBack", "{name} just damaged you: {reason}", { name: damaged.by.name, reason: answer.reason ?? "" }), damaged);
  }
  const threats = incomingThreats(context);
  if (!threats.length) return { score: 0, reasons: [t("Dnd5e.ReactionNoThreat", "No enemy can reach you yet.")] };
  const best = base(null);
  return {
    score: Math.round(Math.max(0, best.score) * 0.5),
    reasons: [t("Dnd5e.ReactionHoldRetaliate", "Hold it for when {names} damages you.", { names: names(threats) })],
  };
}

function scoreCounter(context, candidate, triggers) {
  const spell = triggers.spells[0];
  if (spell) {
    const level = Math.max(1, spell.level || 1);
    return liveResult(30 + 15 * level - spellCost(candidate),
      t("Dnd5e.ReactionCounter", "{name} is casting {spell} (level {level}).", { name: spell.by.name, spell: spell.name || t("Dnd5e.ASpell", "a spell"), level }), spell);
  }
  const casters = contextEnemies(context).filter((enemy) => numeric(enemy?.distance, Infinity) <= COUNTERSPELL_RANGE && enemyCastsSpells(enemy));
  if (!casters.length) return { score: -10, reasons: [t("Dnd5e.ReactionNoCaster", "No enemy spellcaster within 60 feet.")] };
  return { score: 8, reasons: [t("Dnd5e.ReactionHoldCounter", "Hold it: {names} can cast spells.", { names: names(casters) })] };
}

function scoreAbsorb(context, candidate, triggers) {
  const damaged = triggers.damaged.find((event) => event.types.some((type) => ELEMENTS.includes(type)));
  if (damaged) {
    return liveResult(Math.round(damaged.amount / 2) * POINTS_PER_HP - spellCost(candidate),
      t("Dnd5e.ReactionAbsorb", "Halves {name}'s {amount} {type} damage.", { name: damaged.by.name, amount: damaged.amount, type: damaged.types.find((type) => ELEMENTS.includes(type)) }), damaged);
  }
  return { score: 0, reasons: [t("Dnd5e.ReactionHoldAbsorb", "Hold it for acid, cold, fire, lightning or thunder damage.")] };
}

function scoreOpportunity(context, candidate, base) {
  const inReach = contextEnemies(context).filter((enemy) => canAttackTarget(enemy) && numeric(enemy?.distance, Infinity) <= (candidate.targetingProfile?.maxRange ?? 5));
  if (!inReach.length) return { score: 0, reasons: [t("Dnd5e.ReactionNoneInReach", "No enemy in reach to provoke.")] };
  const best = base(null);
  return {
    score: Math.round(Math.max(0, best.score) * 0.5),
    reasons: [t("Dnd5e.ReactionHoldOpportunity", "Hold it: attack {names} if it leaves your reach.", { names: names(inReach) })],
  };
}

// A reaction candidate's score from its kind and this turn's triggers. `base(target)` is the
// candidate's ordinary score, against `target` alone when given.
export function scoreDnd5eReaction(context, candidate, base, triggers = dnd5eReactionTriggers(context)) {
  const kind = candidate.dnd5e?.reactionKind ?? REACTION_KIND.OTHER;
  let result;
  switch (kind) {
    case REACTION_KIND.AC: result = scoreAc(context, candidate, triggers); break;
    case REACTION_KIND.HALVE: result = scoreHalve(context, candidate, triggers); break;
    case REACTION_KIND.RETALIATE: result = scoreRetaliate(context, candidate, triggers, base); break;
    case REACTION_KIND.COUNTER: result = scoreCounter(context, candidate, triggers); break;
    case REACTION_KIND.ABSORB: result = scoreAbsorb(context, candidate, triggers); break;
    case REACTION_KIND.OPPORTUNITY: result = scoreOpportunity(context, candidate, base); break;
    default: {
      const answer = base(null);
      const trigger = candidate.dnd5e?.reactionTrigger;
      result = {
        score: Math.min(Number(answer.score) || 0, 5),
        reasons: [trigger ? t("Dnd5e.ReactionWhen", "When: {trigger}", { trigger }) : (answer.reason || t("Dnd5e.ReactionGeneric", "A reaction for its trigger."))],
      };
    }
  }
  return {
    score: result.score,
    reason: result.reasons[0] ?? "",
    reasons: result.reasons,
    liveTrigger: Boolean(result.live),
  };
}

// --- Opportunity Attack ---------------------------------------------------------------------------

// The creature's Opportunity Attack: one attack with its best melee weapon, as a reaction.
export function opportunityAttackCandidate(candidates) {
  const melee = (candidates ?? []).filter((candidate) => candidate?.activityType === "attack" && candidate.category === "strike"
    && !candidate.isRanged && candidate.actionCost === 1 && candidate.dnd5e?.attackBonus !== null
    // An unequipped weapon can't make the attack; the best one in hand does.
    && candidate.available !== false);
  if (!melee.length) return null;
  const best = melee.toSorted((left, right) => (right.averageDamage * hitChance(right.dnd5e.attackBonus, 14))
    - (left.averageDamage * hitChance(left.dnd5e.attackBonus, 14)))[0];
  const { countedStrikes: _counted, ...activityProfile } = best.activityProfile ?? {};
  return {
    ...best,
    id: `dnd5e-oa-${best.item?.id ?? best.id}-${best.activityId}`,
    name: t("Dnd5e.OpportunityAttackOf", "Opportunity Attack ({weapon})", { weapon: best.item?.name ?? best.name }),
    slug: "opportunity-attack",
    actionCost: REACTION_COST,
    actionType: "reaction",
    activityProfile,
    dnd5e: {
      ...best.dnd5e,
      attacksPerAction: 1,
      attackProfile: [{ bonus: best.dnd5e.attackBonus, average: best.averageDamage }],
      sequence: null,
      reactionKind: REACTION_KIND.OPPORTUNITY,
      reactionTrigger: t("Dnd5e.OpportunityTrigger", "A hostile creature you can see moves out of your reach."),
    },
  };
}

// --- Suggestion ------------------------------------------------------------------------------------

// The reaction worth holding (or using now): the best available one with a positive score.
export function bestDnd5eReaction(actions) {
  return (actions ?? [])
    .filter((action) => action?.actionCost === REACTION_COST && action.available !== false && !action.disabled && Number(action.score) > 0)
    .toSorted((left, right) => Number(right.liveTrigger) - Number(left.liveTrigger) || Number(right.score) - Number(left.score))[0] ?? null;
}

