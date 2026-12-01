// D&D 5e flanking (optional rule, DMG): a creature and an ally that can act, on opposite sides of an
// enemy, get advantage on melee attacks against it. Tables that use the +2 variant can pick it.
//
// Attacks are priced with it from where the creature stands (the planner re-prices them from where
// a planned move ends), and a "Move to flank" step offers the flanking square itself, so Auto-fill
// can plan "Move to flank, then attack with advantage".

import { contextAllies, contextEnemies, canAttackTarget } from "../../engine/target-pool.js";
import {
  allyThreatensTarget,
  centerPoint,
  movementGridMetrics,
  reachableAttackCenters,
  tokenPlacementForCenter,
} from "../../readers/action/reach.js";
import { flanksTarget } from "../../readers/positional/flank-reader.js";
import { movementFootprintForToken } from "../../rules/token-geometry.js";
import { compareTacticalCenters } from "../../rules/battlefield-analysis.js";
import { SETTINGS, settingOrDefault } from "../../settings.js";
import { t } from "../../i18n.js";
import { isDnd5e } from "../../system.js";

// 5e: an incapacitated ally (stunned, paralyzed, unconscious...) can't flank.
const CANT_FLANK = ["incapacitated", "stunned", "paralyzed", "unconscious", "petrified", "dead"];

function canFlank(ally) {
  const slugs = ally?.conditions?.slugs ?? [];
  return !CANT_FLANK.some((slug) => slugs.includes(slug));
}

export const FLANKING_MODES = Object.freeze(["off", "advantage", "bonus"]);

export function dnd5eFlankingMode() {
  const mode = settingOrDefault(SETTINGS.dnd5eFlanking, "off");
  return FLANKING_MODES.includes(mode) ? mode : "off";
}

// The ally that flanks `enemy` with a creature standing at `center`, or null.
export function flankingAlly(context, enemy, center = centerPoint(context?.token)) {
  const targetCenter = centerPoint(enemy);
  if (!center || !targetCenter) return null;
  const metrics = movementGridMetrics();
  const targetRectangle = tokenPlacementForCenter(targetCenter, enemy, metrics);
  const here = tokenPlacementForCenter(center, movementFootprintForToken(context?.token), metrics);
  return contextAllies(context)
    .filter((ally) => centerPoint(ally) && canFlank(ally) && allyThreatensTarget(ally, enemy, metrics))
    .find((ally) => flanksTarget(here, tokenPlacementForCenter(centerPoint(ally), ally, metrics), targetRectangle)) ?? null;
}

// Chance to hit with the flanking edge, from the plain chance `chance`.
export function flankedHitChance(chance, mode) {
  if (mode === "advantage") return 1 - (1 - chance) ** 2;
  if (mode === "bonus") return Math.min(0.95, chance + 0.1);
  return chance;
}

// Chance of a critical hit (a natural 20): advantage rolls two dice.
export function flankedCritChance(mode) {
  return mode === "advantage" ? 1 - 0.95 ** 2 : 0.05;
}

export function flankingReason(enemy, ally, mode) {
  return mode === "bonus"
    ? t("Dnd5e.FlankingBonus", "Flanking {name} with {ally}: +2 to hit.", { name: enemy.name, ally: ally.name })
    : t("Dnd5e.FlankingAdvantage", "Flanking {name} with {ally}: advantage.", { name: enemy.name, ally: ally.name });
}

// "Move to flank": a move into a square within `reach` of an enemy that an ally flanks it from.
// One per enemy not already flanked from here. `base` carries the Move's shared fields.
export function flankMoveCandidates(context, { reach, feetLeft, base }) {
  if (dnd5eFlankingMode() === "off" || !(reach > 0) || !(feetLeft > 0)) return [];
  const origin = centerPoint(context?.token);
  if (!origin || !contextAllies(context).length) return [];
  const metrics = movementGridMetrics();
  const footprint = movementFootprintForToken(context?.token);
  return contextEnemies(context).filter(canAttackTarget).filter((enemy) => Number(enemy?.hpPercent ?? 1) > 0).flatMap((enemy) => {
    const targetCenter = centerPoint(enemy);
    if (!targetCenter) return [];
    const flankers = contextAllies(context).filter((ally) => centerPoint(ally) && canFlank(ally) && allyThreatensTarget(ally, enemy, metrics));
    if (!flankers.length) return [];
    // Already flanking it within reach: nothing to move for.
    if (Number(enemy?.distance) <= reach && flankingAlly(context, enemy, origin)) return [];
    const targetRectangle = tokenPlacementForCenter(targetCenter, enemy, metrics);
    const flankFrom = (center) => {
      const here = tokenPlacementForCenter(center, footprint, metrics);
      return flankers.find((ally) => flanksTarget(here, tokenPlacementForCenter(centerPoint(ally), ally, metrics), targetRectangle)) ?? null;
    };
    const center = reachableAttackCenters(context, enemy, feetLeft, reach)
      .filter((point) => flankFrom(point))
      .toSorted((left, right) => compareTacticalCenters(context, left, right, { target: enemy }))[0] ?? null;
    if (!center) return [];
    const ally = flankFrom(center);
    const reason = t("Dnd5e.FlankMoveReason", "Move opposite {ally} to flank {name}.", { ally: ally.name, name: enemy.name });
    return [{
      ...base,
      id: `dnd5e-flank-${enemy.id ?? enemy.token?.id ?? enemy.name}`,
      name: t("Dnd5e.FlankMove", "Move to flank {name}", { name: enemy.name }),
      requiresDestination: true,
      destination: center,
      preferredTarget: { id: enemy.id ?? null, name: enemy.name ?? "", type: "enemy" },
      activityProfile: { ...(base.activityProfile ?? {}), attackCenter: center, setsUpDnd5eFlank: true, flankAllyName: ally.name },
      reason,
      reasons: [reason],
    }];
  });
}

// --- The roll itself ------------------------------------------------------------------------------

function tokenEntry(token) {
  const actor = token?.actor;
  const hp = actor?.system?.attributes?.hp;
  const max = Number(hp?.max) || 0;
  return {
    id: token?.id ?? token?.document?.id,
    name: token?.name ?? token?.document?.name ?? actor?.name ?? "",
    center: token?.center,
    token,
    hpPercent: max > 0 ? Number(hp.value) / max : 1,
    conditions: { slugs: [...(actor?.statuses ?? [])] },
  };
}

function disposition(token) {
  return Number(token?.document?.disposition ?? token?.disposition ?? 0);
}

// The flanking edge for one melee attack roll by `attacker` (a canvas token) at `target`, read
// from the board as it is now: "advantage", "bonus" or null.
export function flankingForRoll(attacker, target, { tokens = globalThis.canvas?.tokens?.placeables ?? [], mode = dnd5eFlankingMode() } = {}) {
  if (mode === "off" || !attacker || !target || attacker === target) return null;
  const side = disposition(attacker);
  if (!side || disposition(target) === side) return null;
  const allies = tokens.filter((token) => token !== attacker && token !== target && token?.actor && disposition(token) === side).map(tokenEntry);
  const context = { token: attacker, allies };
  return flankingAlly(context, tokenEntry(target), centerPoint(attacker)) ? mode : null;
}

// dnd5e asks before every attack roll: a melee attack at a flanked target rolls with advantage
// (or +2), whether it came from Combater, the sheet or the chat card.
export function applyFlankingToAttackRoll(config, { targets = globalThis.game?.user?.targets } = {}) {
  const activity = config?.subject;
  if (activity?.attack?.type?.value !== "melee") return null;
  const target = [...(targets ?? [])][0];
  const attacker = activity.actor?.getActiveTokens?.()?.[0] ?? null;
  const mode = flankingForRoll(attacker, target);
  if (!mode) return null;
  if (mode === "advantage") config.advantage = true;
  else for (const roll of config.rolls ?? []) roll.parts = [...(roll.parts ?? []), "2"];
  return mode;
}

let hooked = false;
export function registerDnd5eFlankingHooks() {
  if (hooked || !globalThis.Hooks) return;
  hooked = true;
  globalThis.Hooks.on("dnd5e.preRollAttackV2", (config) => {
    if (!isDnd5e()) return;
    try {
      applyFlankingToAttackRoll(config);
    } catch (error) {
      console.warn("pf2e-combater | flanking roll check failed", error);
    }
  });
}
