// Which reaction answers which event.
//
// Curated rules are exact: each is a small test over the event and where the creatures stand, keyed
// by the reaction's slug. A rule returns false, true, or { note } with one line that helps decide.
// Adding a reaction is adding an entry here; nothing else changes.
//
// Reactions without a rule are offered as "may apply" from their own Trigger text, parsed into who
// does what to whom and how near (see trigger-text.js and possibleMatch).

import { t } from "../i18n.js";
import { EVENT_KIND } from "./events.js";
import { TRIGGER, parseTrigger } from "./trigger-text.js";
import { dnd5eAcNote } from "../systems/dnd5e/reaction-prompts.js";

const HIT = new Set(["success", "criticalSuccess"]);
const PHYSICAL = new Set(["bludgeoning", "piercing", "slashing", "bleed"]);
const CHAMPION_RANGE = 15;

function has(event, trait) {
  return event.traits.includes(trait);
}

function stepNote(event) {
  return event.maybeStep ? { note: t("Reactions.NoteMaybeStep", "Not if that was a Step.") } : true;
}

// An enemy in reach does something that lets its guard down, or leaves a square in reach.
function provokes(event, ctx, { moveOnly = false } = {}) {
  if (!ctx.sourceIsEnemy) return false;
  if (event.kind === EVENT_KIND.MOVE) return ctx.pathPassed(ctx.reachFeet) ? stepNote(event) : false;
  if (!(ctx.distanceFeet <= ctx.reachFeet)) return false;
  if (event.kind === EVENT_KIND.ACTION_USED || event.kind === EVENT_KIND.SPELL_CAST) {
    if (has(event, "move")) return true;
    return !moveOnly && has(event, "manipulate");
  }
  return !moveOnly && event.kind === EVENT_KIND.STRIKE && event.ranged === true;
}

// What +bonus AC would do to this attack, when the numbers are on the card.
function acNote(event, bonus) {
  if (event.total === null || event.dc === null) return true;
  const margin = event.total - event.dc;
  if (event.outcome === "criticalSuccess" && margin >= 10 && margin - bonus < 10) {
    return { note: t("Reactions.NoteCritToHit", "+{bonus} AC turns this critical hit into a hit.", { bonus }) };
  }
  if (event.outcome === "success" && margin >= 0 && margin - bonus < 0) {
    return { note: t("Reactions.NoteHitToMiss", "+{bonus} AC turns this hit into a miss.", { bonus }) };
  }
  return { note: t("Reactions.NoteStillHits", "+{bonus} AC would not change this result.", { bonus }), wasted: true };
}

function shieldOf(actor) {
  return actor?.attributes?.shield ?? actor?.system?.attributes?.shield ?? null;
}

function shieldRaised(actor) {
  const shield = shieldOf(actor);
  if (shield?.broken === true || shield?.destroyed === true) return false;
  return shield?.raised === true || actor?.heldShield?.isRaised === true;
}

function hitsReactor(event, ctx) {
  return event.kind === EVENT_KIND.STRIKE && ctx.targetIsReactor && HIT.has(event.outcome) && ctx.sourceIsEnemy;
}

const FAILED = new Set(["failure", "criticalFailure"]);
const GUIDANCE_CHECKS = new Set([EVENT_KIND.STRIKE, EVENT_KIND.SAVE, EVENT_KIND.SKILL_CHECK, EVENT_KIND.PERCEPTION]);
// A psi guidance reaches 120 feet.
const PSI_GUIDANCE_RANGE = 120;

function actorLevel(actor) {
  const level = Number(actor?.level ?? actor?.system?.details?.level?.value);
  return Number.isFinite(level) ? level : 1;
}

function focusLeft(actor) {
  const value = Number(actor?.system?.resources?.focus?.value?.value ?? actor?.system?.resources?.focus?.value);
  return Number.isFinite(value) ? value : 0;
}

// Amped guidance: an ally within 120 feet fails a check and the bonus (+1, +2 from 6th rank) would
// turn the failure into a success or the critical failure into a failure.
function ampedGuidance(event, ctx) {
  if (!GUIDANCE_CHECKS.has(event.kind) || !ctx.sourceIsAlly || !FAILED.has(event.outcome)) return false;
  if (!(ctx.distanceFeet <= PSI_GUIDANCE_RANGE) || focusLeft(ctx.reactor.actor) < 1) return false;
  const bonus = Math.ceil(actorLevel(ctx.reactor.actor) / 2) >= 6 ? 2 : 1;
  if (event.total === null || event.dc === null) {
    return { note: t("Reactions.NoteGuidanceUnknown", "Only if +{bonus} would change the result.", { bonus }) };
  }
  const needed = event.outcome === "criticalFailure" ? event.dc - 9 - event.total : event.dc - event.total;
  if (needed > bonus) return false;
  return {
    note: event.outcome === "criticalFailure"
      ? t("Reactions.NoteGuidanceCritFail", "+{bonus} turns this critical failure into a failure.", { bonus })
      : t("Reactions.NoteGuidanceFail", "+{bonus} turns this failure into a success.", { bonus }),
  };
}

// The champion's aura: 15 feet, or whatever the sheet's aura says (Expand Aura, a larger NPC aura).
export function championAuraFeet(actor) {
  const auras = actor?.auras;
  const aura = auras?.get?.("champions-aura") ?? auras?.["champions-aura"] ?? null;
  const radius = Number(aura?.radius);
  return Number.isFinite(radius) && radius > 0 ? radius : CHAMPION_RANGE;
}

// Damage a champion answers: the roll, or (an area spell's roll names no target) the damage landing.
function championDamage(event) {
  if (event.kind === EVENT_KIND.DAMAGE_ROLL) return true;
  if (event.kind !== EVENT_KIND.DAMAGE_TAKEN) return false;
  return { note: t("Reactions.NoteDamageApplied", "This damage was already applied.") };
}

// A champion's reaction: an enemy damages an ally, both inside the champion's aura.
function championAlly(event, ctx, { conditions = null } = {}) {
  const held = event.kind === EVENT_KIND.CONDITION && event.lost !== true && Boolean(conditions?.some((slug) => event.conditions?.includes(slug)));
  const result = held || championDamage(event);
  if (!result || !ctx.sourceIsEnemy || ctx.targetIsReactor) return false;
  const aura = championAuraFeet(ctx.reactor.actor);
  if (!(ctx.distanceFeet <= aura)) return false;
  return ctx.targets.some((target) => ctx.isAlly(target.actor, target.token) && ctx.feetTo(target.token) <= aura) ? result : false;
}

function championSelf(event, ctx) {
  const result = championDamage(event);
  if (!result || !ctx.sourceIsEnemy || !ctx.targetIsReactor) return false;
  return ctx.distanceFeet <= championAuraFeet(ctx.reactor.actor) ? result : false;
}

function riposte(event, ctx) {
  return event.kind === EVENT_KIND.STRIKE && ctx.targetIsReactor && event.outcome === "criticalFailure"
    && ctx.sourceIsEnemy && ctx.distanceFeet <= ctx.reachFeet;
}

const REACTIVE_STRIKE = { strike: true, match: (event, ctx) => provokes(event, ctx) };

export const REACTION_RULES = Object.freeze({
  "reactive-strike": REACTIVE_STRIKE,
  "attack-of-opportunity": REACTIVE_STRIKE,
  "stand-still": { strike: true, match: (event, ctx) => provokes(event, ctx, { moveOnly: true }) },

  "shield-block": {
    match(event, ctx) {
      if (event.kind !== EVENT_KIND.DAMAGE_ROLL || !ctx.targetIsReactor || !shieldRaised(ctx.reactor.actor)) return false;
      if (event.damageTypes.length && !event.damageTypes.some((type) => PHYSICAL.has(type))) return false;
      const hardness = Number(shieldOf(ctx.reactor.actor)?.hardness);
      if (!Number.isFinite(hardness) || hardness <= 0 || event.amount === null) return true;
      return { note: t("Reactions.NoteShieldBlock", "Hardness {hardness} against {amount} damage (before resistances).", { hardness, amount: event.amount }) };
    },
  },
  "reactive-shield": {
    match: (event, ctx) => hitsReactor(event, ctx) && !event.ranged && Boolean(shieldOf(ctx.reactor.actor)?.itemId)
      && !shieldRaised(ctx.reactor.actor),
  },
  "nimble-dodge": { match: (event, ctx) => (hitsReactor(event, ctx) ? acNote(event, 2) : false) },
  ferocity: {
    whenDown: true,
    match: (event, ctx) => event.kind === EVENT_KIND.DAMAGE_TAKEN && ctx.targetIsReactor
      && Number(ctx.reactor.actor?.system?.attributes?.hp?.value ?? ctx.reactor.actor?.hitPoints?.value) === 0,
  },

  "retributive-strike": { match: championAlly },
  "glimpse-of-redemption": { match: championAlly },
  // Liberating Step also answers an enemy grabbing or restraining the ally.
  "liberating-step": { match: (event, ctx) => championAlly(event, ctx, { conditions: ["grabbed", "restrained"] }) },
  "flash-of-grandeur": { match: championAlly },
  "iron-command": { match: championSelf },
  "selfish-shield": { match: championSelf },
  "destructive-vengeance": { match: championSelf },

  "dueling-riposte": { strike: true, match: riposte },
  "twin-riposte": { strike: true, match: riposte },
  "opportune-riposte": { strike: true, match: riposte },

  "opportune-backstab": {
    strike: true,
    strikeTarget: "target",
    match: (event, ctx) => event.kind === EVENT_KIND.STRIKE && HIT.has(event.outcome) && !event.ranged && ctx.sourceIsAlly
      && ctx.targets.some((target) => ctx.isEnemy(target.actor, target.token) && ctx.feetTo(target.token) <= ctx.reachFeet),
  },
  // Monster abilities whose trigger lives in the rules glossary, not on the item.
  buck: { match: (event, ctx) => event.slug === "mount" && !ctx.sourceIsReactor && ctx.distanceFeet <= ctx.reachFeet },
  "catch-rock": {
    match: (event, ctx) => event.kind === EVENT_KIND.STRIKE && ctx.targetIsReactor && event.ranged === true
      && /\b(?:rock|boulder)/i.test(String(event.itemName ?? "") + " " + String(event.slug ?? "")),
  },
  // An ally ends a move action adjacent to the goblin.
  "goblin-scuttle": { match: (event, ctx) => event.kind === EVENT_KIND.MOVE && ctx.sourceIsAlly && ctx.moveEndFeet <= 5 },

  // D&D 5e class features: the activation text only says what is needed ("Attacker must be visible").
  "uncanny-dodge": { match: (event, ctx) => event.kind === EVENT_KIND.STRIKE && ctx.targetIsReactor && ctx.sourceIsEnemy && HIT.has(event.outcome) },
  protection: {
    match: (event, ctx) => event.kind === EVENT_KIND.STRIKE && ctx.sourceIsEnemy && !ctx.targetIsReactor
      && ctx.targets.some((target) => ctx.isAlly(target.actor, target.token) && ctx.feetTo(target.token) <= 5),
  },
  "cutting-words": {
    match: (event, ctx) => [EVENT_KIND.STRIKE, EVENT_KIND.SKILL_CHECK, EVENT_KIND.DAMAGE_ROLL].includes(event.kind)
      && ctx.sourceIsEnemy && ctx.distanceFeet <= 60,
  },
  "giant-killer": { match: (event, ctx) => event.kind === EVENT_KIND.STRIKE && ctx.targetIsReactor && ctx.sourceIsEnemy && ctx.distanceFeet <= 5 },

  // D&D 5e: a hostile creature you can reach moves out of your reach (every creature has this one).
  // Walking past counts: in reach at some point of the move, out of it later.
  "opportunity-attack": {
    strike: true,
    leavesReach: true,
    match: (event, ctx) => event.kind === EVENT_KIND.MOVE && ctx.sourceIsEnemy && ctx.pathLeft(ctx.reachFeet),
  },
  // Psi cantrip amp, not an item of its own: see catalog.js. Cast on the ally who rolled.
  "amped-guidance": { castOnSource: true, match: ampedGuidance },
  "guardians-deflection": {
    match(event, ctx) {
      if (event.kind !== EVENT_KIND.STRIKE || !HIT.has(event.outcome) || !ctx.sourceIsEnemy || ctx.targetIsReactor) return false;
      if (!ctx.targets.some((target) => ctx.isAlly(target.actor, target.token) && ctx.feetTo(target.token) <= ctx.reachFeet)) return false;
      const note = acNote(event, 2);
      // The feat only triggers when the +2 changes the result.
      return note?.wasted ? false : note;
    },
  },
});

const VARIANT = /^(.*\S)\s*\([^()]*\)\s*$/;

const nameKey = (name) => String(name ?? "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/**
 * The curated rule for a reaction. "Attack of Opportunity (Jaws Only)" and "Guardian's Deflection
 * (Fighter)" follow the rule of the name before the parentheses, and a deific champion's "Exalted
 * Retributive Strike" the rule of the reaction it exalts; "Reactive Shield Arm" is its own ability
 * and does not follow Reactive Shield.
 */
export function ruleFor(slug, name = "") {
  const key = String(slug ?? "");
  if (REACTION_RULES[key]) return REACTION_RULES[key];
  const exalted = /^exalted-(.+)$/.exec(key)?.[1] ?? /^exalted-(.+)$/.exec(nameKey(name))?.[1];
  if (exalted && REACTION_RULES[exalted]) return REACTION_RULES[exalted];
  const base = VARIANT.exec(String(name ?? ""))?.[1];
  if (!base) return null;
  return REACTION_RULES[nameKey(base)] ?? null;
}

// --- Reactions without a curated rule: read from their Trigger text --------------------------------

function sourceRole(ctx) {
  if (!ctx.source) return null;
  if (ctx.sourceIsReactor) return "self";
  if (ctx.sourceIsAlly) return "ally";
  return ctx.sourceIsEnemy ? "enemy" : "other";
}

function targetRole(target, ctx) {
  if (target.combatant?.id === ctx.reactor.combatant?.id) return "self";
  if (ctx.isAlly(target.actor, target.token)) return "ally";
  return ctx.isEnemy(target.actor, target.token) ? "enemy" : "other";
}

/**
 * Whether a creature in `actual` role is one the trigger names. "any" (a creature) excludes the
 * reactor itself, and for the one doing something hostile (attacking, casting, moving past) also
 * its allies: a reaction that answers an ally's action says "an ally".
 */
function roleOk(roles, actual, { hostile = false } = {}) {
  if (!roles) return true;
  if (actual === null) return roles.includes("any") || roles.includes("enemy");
  if (actual === "self") return roles.includes("self");
  if (actual === "ally") return roles.includes("ally") || (roles.includes("any") && !hostile);
  if (actual === "enemy") return roles.includes("enemy") || roles.includes("any");
  return roles.includes("any");
}

// The event's targets the trigger's patient names; null when the event names no targets at all.
function patients(roles, ctx, options) {
  if (!ctx.targets.length) return null;
  return ctx.targets.filter((target) => roleOk(roles, targetRole(target, ctx), options));
}

function outcomeOk(clause, event) {
  return !clause.outcomes?.length || clause.outcomes.includes(event.outcome);
}

function modeOk(clause, event) {
  if (!clause.mode) return true;
  return clause.mode === "ranged" ? event.ranged === true : event.ranged !== true;
}

function clauseMatch(clause, parsed, event, ctx) {
  const feet = parsed.reach ? ctx.reachFeet : parsed.rangeFeet;
  // A range is about the creature it is written next to: "an ally within 15 feet is hit" measures
  // the ally, not the attacker. With no creature named beside it, everyone involved must be near.
  const rangeRole = parsed.reach ? null : parsed.rangeRole ?? null;
  const names = (roles) => Boolean(rangeRole && roles?.includes(rangeRole));
  const onAgent = names(clause.agent);
  const onPatient = names(clause.patient);
  const near = (limit = feet) => limit === null || limit === undefined || !ctx.source || ctx.sourceIsReactor
    || (limit === feet && onPatient && !onAgent) || ctx.distanceFeet <= limit;
  const nearTargets = (list) => {
    if (feet === null || feet === undefined || !list || (onAgent && !onPatient)) return true;
    if (!onPatient) return list.some((target) => targetRole(target, ctx) === "self" || ctx.feetTo(target.token) <= feet);
    const scoped = list.filter((target) => {
      const role = targetRole(target, ctx);
      return role === rangeRole || (rangeRole === "any" && role !== "self");
    });
    return !scoped.length || scoped.some((target) => ctx.feetTo(target.token) <= feet);
  };
  const agent = (options) => roleOk(clause.agent, sourceRole(ctx), options);
  const hostile = { hostile: true };
  // "You are hit": by whom is unsaid, and an ally's stray attack is not what the trigger means.
  const attacker = () => roleOk(clause.agent ?? ["any"], sourceRole(ctx), hostile);

  switch (clause.type) {
    case TRIGGER.HIT:
    case TRIGGER.MISS: {
      if (event.kind !== EVENT_KIND.STRIKE || !outcomeOk(clause, event) || !modeOk(clause, event) || !attacker()) return false;
      const hit = patients(clause.patient, ctx);
      if (clause.patient && !hit?.length) return false;
      return near() && nearTargets(hit);
    }
    case TRIGGER.TARGETED: {
      if (!attacker()) return false;
      if (event.kind === EVENT_KIND.STRIKE && clause.attack) {
        if (!modeOk(clause, event)) return false;
        const hit = patients(clause.patient, ctx);
        if (clause.patient && !hit?.length) return false;
        return near() && nearTargets(hit);
      }
      // A spell card names no targets: whoever the trigger protects may be one of them.
      return event.kind === EVENT_KIND.SPELL_CAST && clause.spell === true && !ctx.sourceIsReactor && near();
    }
    case TRIGGER.DAMAGE: {
      if (event.kind !== EVENT_KIND.DAMAGE_ROLL && event.kind !== EVENT_KIND.DAMAGE_TAKEN) return false;
      if (!agent(hostile)) return false;
      const hurt = patients(clause.patient, ctx);
      if (!hurt?.length) return false;
      if (clause.damageTypes?.length && event.damageTypes.length && !event.damageTypes.some((type) => clause.damageTypes.includes(type))) return false;
      return near() && nearTargets(hurt);
    }
    case TRIGGER.DOWNED: {
      if (event.kind !== EVENT_KIND.DAMAGE_TAKEN || !agent()) return false;
      const fallen = patients(clause.patient, ctx)?.filter((target) => target.hp === 0);
      return Boolean(fallen?.length) && near() && nearTargets(fallen);
    }
    case TRIGGER.SPELL:
      return event.kind === EVENT_KIND.SPELL_CAST && (clause.agent ? agent(hostile) : attacker()) && near();
    case TRIGGER.PROVOKE: {
      if (!agent(hostile)) return false;
      const limit = feet ?? (ctx.sourceIsReactor ? null : ctx.reachFeet);
      if (event.kind === EVENT_KIND.MOVE) {
        if (!clause.traits.includes("move")) return false;
        return ctx.sourceIsReactor || ctx.pathPassed(limit) ? stepNote(event) : false;
      }
      const acted = event.kind === EVENT_KIND.ACTION_USED || event.kind === EVENT_KIND.SPELL_CAST
        ? clause.traits.some((trait) => has(event, trait))
        : event.kind === EVENT_KIND.STRIKE && clause.traits.includes("attack");
      return acted && near(limit);
    }
    case TRIGGER.LEAVE: {
      if (event.kind !== EVENT_KIND.MOVE || !agent(hostile)) return false;
      if (ctx.sourceIsReactor) return true;
      return ctx.moveStartFeet <= (feet ?? ctx.reachFeet) ? stepNote(event) : false;
    }
    case TRIGGER.ENTER: {
      // "Enters the room" names a place only the GM knows; a distance from the reactor can be checked.
      if (event.kind !== EVENT_KIND.MOVE || !agent(hostile)) return false;
      // The reactor's own move ("you end your movement adjacent to an enemy"): it knows where it stopped.
      if (ctx.sourceIsReactor) return true;
      if (feet === null || feet === undefined) return false;
      return ctx.moveEndFeet <= feet && (clause.endOnly === true || ctx.moveStartFeet > feet);
    }
    case TRIGGER.SAVE:
      return event.kind === EVENT_KIND.SAVE && agent() && outcomeOk(clause, event) && near();
    case TRIGGER.CHECK:
      return event.kind === EVENT_KIND.SKILL_CHECK && agent() && outcomeOk(clause, event) && near();
    case TRIGGER.CONDITION: {
      if (event.kind !== EVENT_KIND.CONDITION || !agent()) return false;
      if ((clause.lost === true) !== (event.lost === true)) return false;
      if (clause.conditions?.length && !clause.conditions.some((slug) => event.conditions?.includes(slug))) return false;
      const afflicted = patients(clause.patient ?? ["self"], ctx);
      return Boolean(afflicted?.length) && near() && nearTargets(afflicted);
    }
    case TRIGGER.ACTION: {
      // A named action shows up as its skill check (Trip, Escape) or as its card (Raise a Shield).
      if (event.kind !== EVENT_KIND.SKILL_CHECK && event.kind !== EVENT_KIND.ACTION_USED && event.kind !== EVENT_KIND.STRIKE) return false;
      if (!clause.slugs.includes(event.slug) || !agent() || !outcomeOk(clause, event)) return false;
      const aimed = patients(clause.patient, ctx);
      if (clause.patient && aimed && !aimed.length) return false;
      return near() && nearTargets(aimed);
    }
    case TRIGGER.INITIATIVE:
      return event.kind === EVENT_KIND.INITIATIVE && agent() && near();
    case TRIGGER.TURN_START:
      return event.kind === EVENT_KIND.TURN_START && agent(hostile) && near();
    case TRIGGER.TURN_END:
      return event.kind === EVENT_KIND.TURN_END && agent(hostile) && near();
    default:
      return false;
  }
}

/**
 * A reaction with no curated rule, judged from its Trigger text (see trigger-text.js). The text is
 * read for who does what to whom and how near; a trigger that reads as nothing recognisable, or
 * names a place rather than a creature, is never offered. A creature at 0 HP only answers its own
 * fall ("is reduced to 0 Hit Points").
 */
export function possibleMatch(reaction, event, ctx) {
  const parsed = parseTrigger(reaction?.trigger);
  for (const clause of parsed.clauses) {
    if (ctx.reactorDown && !(clause.type === TRIGGER.DOWNED && clause.patient?.includes("self"))) continue;
    const result = clauseMatch(clause, parsed, event, ctx);
    if (!result) continue;
    // Shield, Parry: say what the AC bonus would do to the attack that hit.
    const armor = clause.type === TRIGGER.HIT && reaction.acBonus > 0 ? dnd5eAcNote(event, reaction.acBonus) : null;
    return armor ?? result;
  }
  return false;
}
