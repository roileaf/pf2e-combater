// Event -> the creatures whose reaction answers it.

import { collectionValues } from "../foundry-data.js";
import { actorStrikeOptions } from "../readers/action/reader.js";
import { awaitingFirstTurn as awaitingFirstTurnDefault, reactionBlock as reactionBlockDefault } from "../rules/reaction-block.js";
import { reactionsBeforeFirstTurn as reactionsBeforeFirstTurnSetting } from "../settings.js";
import { reactionUsed as reactionUsedDefault } from "../state/turn-controls.js";
import { actorReactions as actorReactionsDefault } from "./catalog.js";
import { EVENT_KIND } from "./events.js";
import { feetBetween, pathLeavesReach, pathPassesWithin } from "./geometry.js";
import { possibleMatch, ruleFor } from "./rules.js";
import { isDnd5e } from "../system.js";
import { dnd5eMeleeAttacks, dnd5eMeleeReach } from "../systems/dnd5e/reaction-prompts.js";

function tokenOf(combatant) {
  return combatant?.token ?? combatant?.tokenDocument ?? null;
}

function allianceOf(actor, token) {
  const alliance = actor?.alliance ?? actor?.system?.details?.alliance ?? null;
  if (alliance) return alliance;
  const disposition = Number(token?.disposition);
  if (disposition > 0) return "party";
  if (disposition < 0) return "opposition";
  return null;
}

function hitPoints(actor) {
  const value = Number(actor?.system?.attributes?.hp?.value ?? actor?.hitPoints?.value);
  return Number.isFinite(value) ? value : null;
}

function meleeReach(actor, weapon = null) {
  if (isDnd5e()) return dnd5eMeleeReach(actor);
  try {
    const reach = Number(actor?.getReach?.(weapon ? { action: "attack", weapon } : { action: "attack" }));
    if (Number.isFinite(reach) && reach > 0) return reach;
  } catch (_error) {
    // Fall through to the default reach.
  }
  return 5;
}

// The melee Strikes a reaction could be made with, best first. `reaches(feet)` says whether a
// weapon of that reach gets there.
export function reactionStrikes(actor, reaches) {
  if (isDnd5e()) return dnd5eMeleeAttacks(actor).filter((attack) => reaches(attack.reach)).map((attack) => ({ id: attack.id, label: attack.label }));
  let options;
  try {
    options = actorStrikeOptions(actor);
  } catch (_error) {
    return [];
  }
  return options
    .filter((option) => !option.isRanged && option.altUsage !== "thrown" && reaches(meleeReach(actor, option.item)))
    .toSorted((left, right) => (Number(right.averageDamage) || 0) - (Number(left.averageDamage) || 0))
    .map((option) => ({ id: option.id, label: option.name }));
}

function findCombatant(combat, ref) {
  if (!ref) return null;
  const combatants = collectionValues(combat?.combatants);
  return (ref.tokenId && combatants.find((entry) => entry.tokenId === ref.tokenId))
    || (!ref.tokenId && ref.actorId && combatants.find((entry) => entry.actorId === ref.actorId))
    || null;
}

/**
 * Who can answer `event`, and with what.
 * Returns [{ combatantId, actorId, tokenId, reactionId, slug, name, confidence, note, triggerText,
 * strikes, strikeTargetTokenId }]. `deps` swaps the module's own state readers for tests.
 */
export function matchReactions(event, combat, deps = {}) {
  if (!event || !combat) return [];
  const reactionUsed = deps.reactionUsed ?? reactionUsedDefault;
  const reactionBlock = deps.reactionBlock ?? reactionBlockDefault;
  const awaitingFirstTurn = deps.awaitingFirstTurn ?? awaitingFirstTurnDefault;
  const beforeFirstTurn = deps.reactionsBeforeFirstTurn ?? reactionsBeforeFirstTurnSetting();
  const actorReactions = deps.actorReactions ?? actorReactionsDefault;
  const strikesFor = deps.strikesFor ?? reactionStrikes;
  const includePossible = deps.includePossible !== false;

  const targetRefs = event.targets.map((ref) => findCombatant(combat, ref)).filter(Boolean);
  // A "damage taken" card does not say who dealt it: nearly always the creature whose turn it is.
  const current = combat.combatant ?? null;
  const unsourced = event.kind === EVENT_KIND.DAMAGE_TAKEN || event.kind === EVENT_KIND.CONDITION;
  const presumed = unsourced && current && !targetRefs.some((entry) => entry.id === current.id) ? current : null;
  const sourceCombatant = findCombatant(combat, event.source) ?? presumed;
  const sourceToken = tokenOf(sourceCombatant);
  const sourceActor = sourceCombatant?.actor ?? null;
  const sourceAlliance = allianceOf(sourceActor, sourceToken);
  const targets = targetRefs.map((combatant) => ({ combatant, token: tokenOf(combatant), actor: combatant.actor, hp: hitPoints(combatant.actor) }));
  const moved = event.kind === EVENT_KIND.MOVE && sourceToken && event.path.length > 1;

  const matches = [];
  for (const combatant of collectionValues(combat.combatants)) {
    const actor = combatant?.actor;
    const token = tokenOf(combatant);
    if (!actor || !token) continue;
    const reactions = actorReactions(actor);
    if (!reactions.length) continue;
    if (reactionUsed(combatant)) continue;
    // By the time its "damage taken" card arrives, a creature that just dropped is already dying
    // and unconscious: that must not silence the reaction that answers dropping (Orc Ferocity).
    const block = reactionBlock(actor);
    const justFell = event.kind === EVENT_KIND.DAMAGE_TAKEN && hitPoints(actor) === 0
      && targets.some((target) => target.combatant.id === combatant.id);
    // Likewise the condition that would stop it reacting is the very thing it answers ("you would become paralyzed").
    const justGained = event.kind === EVENT_KIND.CONDITION && event.conditions?.includes(block?.slug)
      && targets.some((target) => target.combatant.id === combatant.id);
    if (block && !justGained && !(justFell && ["dying", "unconscious"].includes(block.slug))) continue;
    // A reaction to rolling initiative is by its nature taken before the first turn.
    if (event.kind !== EVENT_KIND.INITIATIVE && awaitingFirstTurn(combatant, combat, { reactionsBeforeFirstTurn: beforeFirstTurn })) continue;

    const alliance = allianceOf(actor, token);
    const sourceIsReactor = Boolean(sourceCombatant) && sourceCombatant.id === combatant.id;
    const opposed = (other) => Boolean(alliance && other && alliance !== other);
    const down = combatant.defeated === true || combatant.isDefeated === true || hitPoints(actor) === 0;
    const reachFeet = meleeReach(actor);
    const ctx = {
      reactor: { combatant, actor, token },
      source: sourceCombatant ? { combatant: sourceCombatant, actor: sourceActor, token: sourceToken } : null,
      sourceIsReactor,
      sourceIsEnemy: !sourceIsReactor && opposed(sourceAlliance),
      sourceIsAlly: !sourceIsReactor && Boolean(alliance && sourceAlliance && alliance === sourceAlliance),
      targetIsReactor: targets.some((target) => target.combatant.id === combatant.id),
      targets,
      reachFeet,
      distanceFeet: sourceToken && !sourceIsReactor ? feetBetween(sourceToken, token) : Infinity,
      feetTo: (other) => feetBetween(other, token),
      // The token decides where the actor carries no alliance of its own (D&D 5e dispositions).
      isAlly: (other, otherToken = null) => Boolean(other && other !== actor && alliance && allianceOf(other, otherToken) === alliance),
      isEnemy: (other, otherToken = null) => opposed(allianceOf(other, otherToken)),
      pathPassed: (feet) => event.kind === EVENT_KIND.MOVE && Boolean(sourceToken) && pathPassesWithin(sourceToken, event.path, token, feet),
      // D&D 5e: the mover was inside that reach and then beyond it.
      pathLeft: (feet) => event.kind === EVENT_KIND.MOVE && Boolean(sourceToken) && pathLeavesReach(sourceToken, event.path, token, feet),
      // Where a move began and ended, measured from this creature.
      moveStartFeet: moved ? feetBetween(sourceToken, token, { positionA: event.path[0] }) : Infinity,
      moveEndFeet: moved ? feetBetween(sourceToken, token, { positionA: event.path.at(-1) }) : Infinity,
      reactorDown: down,
    };

    for (const reaction of reactions) {
      const rule = ruleFor(reaction.slug, reaction.name);
      if (down && rule && !rule.whenDown) continue;
      let result = false;
      let confidence = "certain";
      if (rule) {
        result = rule.match(event, ctx);
      } else if (includePossible) {
        result = possibleMatch(reaction, event, ctx);
        confidence = "possible";
      }
      if (!result) continue;

      // A Strike reaction hits whoever provoked it, or the creature an ally just hit.
      const strikeTarget = rule?.strikeTarget === "target"
        ? targets.find((target) => ctx.isEnemy(target.actor, target.token))?.token ?? null
        : sourceToken;
      let strikes = [];
      if (rule?.strike) {
        const reaches = (feet) => (event.kind === EVENT_KIND.MOVE && rule.strikeTarget !== "target"
          ? (rule.leavesReach ? ctx.pathLeft(feet) : ctx.pathPassed(feet))
          : Boolean(strikeTarget) && feetBetween(strikeTarget, token) <= feet);
        strikes = strikesFor(actor, reaches);
        // Its reach said yes but no weapon in hand gets there: nothing to strike with.
        if (!strikes.length) continue;
      }
      matches.push({
        combatantId: combatant.id,
        actorId: actor.id ?? null,
        tokenId: token.id ?? combatant.tokenId ?? null,
        reactionId: reaction.id,
        slug: reaction.slug,
        name: reaction.name,
        confidence,
        note: typeof result === "object" && result.note ? result.note : "",
        triggerText: confidence === "possible" ? reaction.trigger : "",
        strikes,
        strikeTargetTokenId: rule?.strike ? strikeTarget?.id ?? null : null,
        castTargetTokenId: rule?.castOnSource ? sourceToken?.id ?? null : null,
        psiAmp: reaction.psiAmp ?? null,
      });
    }
  }
  return matches;
}
