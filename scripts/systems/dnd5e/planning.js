// D&D 5e turn planning on top of the shared planner. The shared search plans the action and free
// movement (numeric costs). Two 5e passes follow:
// - opportunity attacks: a Move that leaves an enemy's reach (anywhere along its path) provokes it (unless the creature
//   Disengaged first). The plan pays the expected damage, the step says who provokes, and a bonus
//   action Disengage (Cunning Action, Nimble Escape) is slotted in front when one is available.
// - Action Surge: a plan that spends its action can surge for one more, when that one is worth the use.
// - the bonus action: the best useful one is added to each plan (it can't trade against the action).

import { canAttackTarget, contextEnemies } from "../../engine/target-pool.js";
import { canvasTokenById } from "../../rules/canvas-geometry.js";
import { centerPoint, distanceFromCenterToTarget } from "../../readers/action/reach.js";
import { t } from "../../i18n.js";
import { isBonusCost } from "./economy.js";
import { activityRange, averageActivityAmount, hitChance } from "./actions.js";
import { attackWeapons } from "./multiattack.js";

const POINTS_PER_HP = 10;
const DEFAULT_REACH = 5;
const INCAPACITATING = ["incapacitated", "stunned", "paralyzed", "unconscious", "petrified", "dead"];

function key(step) {
  return step?.id ?? step?.slug ?? step?.name;
}

function attackBonusOf(activity) {
  const label = String(activity?.labels?.toHit ?? "").replace(/\s+/g, "").replace(/^\+/, "");
  const value = Number(label);
  return Number.isFinite(value) ? value : 0;
}

// --- Opportunity attacks ------------------------------------------------------------------------

export function isMoveStep(step) {
  return ["dnd5e-move", "dnd5e-dash"].includes(step?.id) || (step?.source === "dnd5e-generic" && step?.slug === "stride");
}

export function isDisengageStep(step) {
  return step?.id === "dnd5e-disengage" || /\bdisengage\b/i.test(String(step?.name ?? ""));
}

// An enemy's opportunity attack: its longest melee reach and the damage its best melee attack is
// expected to deal against `ac`. Players without the actor's sheet fall back to 5 feet / no estimate.
export function enemyThreat(enemy, ac) {
  const actor = enemy?.actor?.document ?? canvasTokenById(enemy?.token?.id ?? enemy?.id)?.actor ?? null;
  const melee = attackWeapons(actor).filter((weapon) => !weapon.ranged);
  if (!melee.length) {
    const reach = Number(enemy?.meleeReach);
    return { reach: Number.isFinite(reach) && reach > 0 ? reach : DEFAULT_REACH, expected: 0 };
  }
  const reach = Math.max(...melee.map((weapon) => activityRange(weapon.item, weapon.activity) || DEFAULT_REACH));
  const expected = Math.max(...melee.map((weapon) => averageActivityAmount(weapon.activity) * hitChance(attackBonusOf(weapon.activity), ac)));
  return { reach, expected };
}

function canReact(enemy) {
  if (!canAttackTarget(enemy) || enemy?.reactionBlocked) return false;
  if (Number(enemy?.hpPercent) <= 0) return false;
  const slugs = enemy?.conditions?.slugs ?? [];
  return !INCAPACITATING.some((slug) => slugs.includes(slug));
}

// The squares a move passes through: its waypoints (when the step has them) joined by straight
// runs, one point per grid square.
export function movePathPoints(origin, destination, waypoints = [], spacing = Number(globalThis.canvas?.grid?.size) || 100) {
  if (!origin || !destination) return [];
  const corners = [origin, ...(waypoints ?? []).filter((point) => Number.isFinite(point?.x) && Number.isFinite(point?.y)), destination];
  const points = [origin];
  const axis = (point, key) => Number(point?.[key]) || 0;
  for (let index = 1; index < corners.length; index += 1) {
    const from = corners[index - 1];
    const to = corners[index];
    const dx = axis(to, "x") - axis(from, "x");
    const dy = axis(to, "y") - axis(from, "y");
    const runs = Math.max(1, Math.ceil(Math.hypot(dx, dy) / Math.max(1, spacing)));
    for (let run = 1; run < runs; run += 1) points.push({ x: axis(from, "x") + (dx * run) / runs, y: axis(from, "y") + (dy * run) / runs });
    points.push(to);
  }
  return points;
}

// Enemies whose reach the move from `origin` to `destination` leaves, anywhere along the way: walking
// past a guard (into its reach and out again) provokes it as surely as stepping away from it.
export function opportunityProvokers(context, origin, destination, {
  enemies = contextEnemies(context),
  distance = (center, enemy) => distanceFromCenterToTarget(context, center, enemy),
  threat = enemyThreat,
  waypoints = [],
  spacing,
} = {}) {
  if (!origin || !destination) return [];
  const ac = Number(context?.profile?.defenses?.ac) || 12;
  const path = movePathPoints(origin, destination, waypoints, spacing);
  return enemies.filter(canReact).flatMap((enemy) => {
    const { reach, expected } = threat(enemy, ac);
    let inside = false;
    for (const point of path) {
      const near = distance(point, enemy) <= reach;
      if (inside && !near) return [{ id: enemy.id, name: enemy.name, expected }];
      inside = near;
    }
    return [];
  });
}

function bonusDisengage(candidates) {
  return (candidates ?? []).find((candidate) => isBonusCost(candidate?.actionCost) && candidate?.available !== false && isDisengageStep(candidate)) ?? null;
}

// Prices each plan's moves for the opportunity attacks they provoke.
export function withDnd5eOpportunityAttacks(plans, context, candidates, {
  bonusActions = 1,
  provokers = (origin, destination, step) => opportunityProvokers(context, origin, destination, { waypoints: step?.movementPlan?.waypoints ?? [] }),
} = {}) {
  const start = centerPoint(context?.token);
  const disengageBonus = bonusActions > 0 ? bonusDisengage(candidates) : null;
  return plans.map((plan) => {
    let origin = start;
    let disengaged = false;
    let penalty = 0;
    let firstProvoking = -1;
    const steps = (plan.steps ?? []).map((step, index) => {
      if (isDisengageStep(step)) disengaged = true;
      if (!isMoveStep(step) || !step?.destination) return step;
      const destination = step.destination;
      const provoking = disengaged ? [] : provokers(origin, destination, step);
      origin = destination;
      if (!provoking.length) return step;
      if (firstProvoking < 0) firstProvoking = index;
      const expected = provoking.reduce((sum, entry) => sum + (Number(entry.expected) || 0), 0);
      // At least a token cost per provoker, even when its damage can't be read.
      penalty += Math.max(expected * POINTS_PER_HP, 8 * provoking.length);
      const reason = t("Dnd5e.ProvokesReason", "Leaving reach provokes an opportunity attack from {names}.", { names: provoking.map((entry) => entry.name).join(", ") });
      return { ...step, provokes: provoking, reason, reasons: [reason, ...(step.reasons ?? [])] };
    });
    if (!penalty) return plan;
    const hasBonus = steps.some((step) => isBonusCost(step?.actionCost));
    // A bonus action Disengage costs only the bonus action: worth it when the opportunity attacks
    // would cost more than the best other bonus action it gives up.
    const bestOtherBonus = Math.max(0, ...bestBonusActions((candidates ?? []).filter((candidate) => !isDisengageStep(candidate)), 1).map((candidate) => Number(candidate.score)));
    if (disengageBonus && !hasBonus && penalty > bestOtherBonus) {
      const reason = t("Dnd5e.DisengageFirst", "Disengage first: moving away won't provoke.");
      const cleaned = steps.map(({ provokes: _provokes, ...step }) => (isMoveStep(step) ? { ...step, reason: t("Dnd5e.MoveReason", "Move up to your speed."), reasons: [] } : step));
      cleaned.splice(firstProvoking, 0, { ...disengageBonus, reason, reasons: [reason] });
      return { ...plan, steps: cleaned, score: Number(plan.score ?? 0) };
    }
    return { ...plan, steps, score: Number(plan.score ?? 0) - penalty, opportunityAttackPenalty: penalty };
  });
}

// --- Action Surge ---------------------------------------------------------------------------------

// What spending Action Surge's use (once per short rest) costs a plan, in score points.
export const ACTION_SURGE_COST = 40;

export function isActionSurgeStep(step) {
  return Boolean(step?.dnd5e?.actionSurge ?? step?.action?.dnd5e?.actionSurge);
}

function actionCount(steps) {
  return steps.reduce((sum, step) => {
    const cost = Number(step?.actionCost);
    return sum + (Number.isFinite(cost) && cost > 0 ? cost : 0);
  }, 0);
}

// A plan that already spends its actions can Action Surge for one more: the best action that works
// from where the creature stands (an attack can be repeated). Added only when that action is worth
// more than the use. The shared search never plans the surge itself.
export function withDnd5eActionSurge(plans, candidates, { normalActions = 1 } = {}) {
  const surge = (candidates ?? []).find((candidate) => isActionSurgeStep(candidate) && candidate.available !== false) ?? null;
  const extra = surge ? (candidates ?? [])
    .filter((candidate) => Number(candidate?.actionCost) === 1 && candidate?.available !== false && !candidate?.needsApproach
      && Number(candidate?.score) > 0 && !isMoveStep(candidate))
    .toSorted((left, right) => Number(right.score) - Number(left.score))[0] ?? null : null;
  return plans.map((plan) => {
    const removed = (plan.steps ?? []).filter(isActionSurgeStep);
    const steps = (plan.steps ?? []).filter((step) => !isActionSurgeStep(step));
    const base = Number(plan.score ?? 0) - removed.reduce((sum, step) => sum + (Number(step.score) || 0), 0);
    const cleaned = removed.length ? { ...plan, steps, score: base } : plan;
    if (!surge || !extra || actionCount(steps) < normalActions) return cleaned;
    const gain = Number(extra.score) - ACTION_SURGE_COST;
    if (gain <= 0) return cleaned;
    const reason = t("Dnd5e.SurgeFor", "Action Surge for one more action: {name}.", { name: extra.name });
    // Right after the last action, before any move or bonus action that follows it.
    const lastAction = steps.findLastIndex((step) => Number(step?.actionCost) > 0);
    const at = lastAction + 1;
    return {
      ...plan,
      steps: [...steps.slice(0, at), { ...surge, reason, reasons: [reason] }, { ...extra }, ...steps.slice(at)],
      score: base + gain,
      actionSurge: true,
      summary: [plan.summary, surge.name, extra.name].filter(Boolean).join(", "),
    };
  });
}

// --- Bonus action ---------------------------------------------------------------------------------

export function bestBonusActions(candidates, count = 1) {
  return (candidates ?? [])
    .filter((candidate) => isBonusCost(candidate?.actionCost) && candidate?.available !== false && Number(candidate?.score) > 0)
    .toSorted((left, right) => Number(right.score) - Number(left.score))
    .slice(0, Math.max(0, count));
}

// A spell cast with a spell slot (level 1+).
function leveledSpell(step) {
  const level = Number(step?.dnd5e?.spellLevel ?? step?.action?.dnd5e?.spellLevel);
  return Number.isFinite(level) && level > 0;
}

// An off-hand attack needs an Attack action with a light melee weapon this turn, made with a
// different light weapon (or the other of a pair).
function lightAttackItems(steps) {
  return steps.filter((step) => (step?.dnd5e ?? step?.action?.dnd5e)?.lightMelee)
    .map((step) => step?.item?.id ?? step?.action?.item?.id ?? null);
}

export function offHandAllowed(candidate, steps, { lightAttackTaken = false } = {}) {
  if (!candidate?.dnd5e?.offHand) return true;
  const attacks = lightAttackItems(steps ?? []);
  if (!attacks.length) return lightAttackTaken;
  return candidate.dnd5e.offHandStack || attacks.some((itemId) => itemId !== candidate.dnd5e.offHandOf);
}

export function withDnd5eBonusActions(plans, candidates, { bonusActions = 1, reservedSteps = [], lightAttackTaken = false } = {}) {
  const reservedBonus = reservedSteps.filter((step) => isBonusCost(step?.actionCost ?? step?.action?.actionCost)).length;
  const open = Math.max(0, bonusActions - reservedBonus);
  if (!open) return plans;
  return plans.map((plan) => {
    // A plan that already spends its bonus action (a Disengage before a move) has none left.
    const spent = (plan.steps ?? []).filter((step) => isBonusCost(step?.actionCost)).length;
    const left = Math.max(0, open - spent);
    if (!left) return plan;
    const used = new Set((plan.steps ?? []).map(key));
    // One leveled spell a turn: a slot spell as the action rules out a slot spell as the bonus
    // action (2014: only a cantrip goes with a bonus action spell; 2024: one spell slot per turn).
    const slotSpellPlanned = [...(plan.steps ?? []), ...reservedSteps].some(leveledSpell);
    const added = bestBonusActions(candidates.filter((candidate) => !used.has(key(candidate))
      && !(slotSpellPlanned && leveledSpell(candidate))
      && offHandAllowed(candidate, [...(plan.steps ?? []), ...reservedSteps], { lightAttackTaken })), left);
    if (!added.length) return plan;
    const gained = added.reduce((sum, candidate) => sum + Number(candidate.score), 0);
    return {
      ...plan,
      // Rage and marks go before the attacks they boost; other bonus actions follow the action.
      steps: [...added.filter((candidate) => candidate.bonusFirst), ...(plan.steps ?? []), ...added.filter((candidate) => !candidate.bonusFirst)],
      score: Number(plan.score ?? 0) + gained,
      summary: [plan.summary, ...added.map((candidate) => candidate.name)].filter(Boolean).join(", "),
    };
  });
}

// Both passes, best plan first.
export function withDnd5eTurnPasses(plans, context, candidates, { bonusActions = 1, normalActions = 1, reservedSteps = [], provokers } = {}) {
  const priced = withDnd5eOpportunityAttacks(plans, context, candidates, { bonusActions, ...(provokers ? { provokers } : {}) });
  const reservedActions = actionCount(reservedSteps);
  const surged = withDnd5eActionSurge(priced, candidates, { normalActions: Math.max(0, normalActions - reservedActions) });
  // An Attack with a light weapon already made this turn (from the sheet, or a step that ran).
  const lightAttackTaken = (context?.actionTracker?.entries ?? []).some((entry) => entry?.light && !entry?.offHand);
  return withDnd5eBonusActions(surged, candidates, { bonusActions, reservedSteps, lightAttackTaken })
    .toSorted((left, right) => Number(right.score ?? 0) - Number(left.score ?? 0));
}
