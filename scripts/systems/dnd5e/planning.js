// D&D 5e turn planning on top of the shared planner. The shared search plans the action and free
// movement (numeric costs); a 5e turn also has one bonus action, which can't trade against the
// action, so the best useful bonus action is added to each plan afterwards.

import { isBonusCost } from "./economy.js";

function key(step) {
  return step?.id ?? step?.slug ?? step?.name;
}

export function bestBonusActions(candidates, count = 1) {
  return (candidates ?? [])
    .filter((candidate) => isBonusCost(candidate?.actionCost) && candidate?.available !== false && Number(candidate?.score) > 0)
    .toSorted((left, right) => Number(right.score) - Number(left.score))
    .slice(0, Math.max(0, count));
}

export function withDnd5eBonusActions(plans, candidates, { bonusActions = 1, reservedSteps = [] } = {}) {
  const reservedBonus = reservedSteps.filter((step) => isBonusCost(step?.actionCost ?? step?.action?.actionCost)).length;
  const open = Math.max(0, bonusActions - reservedBonus);
  if (!open) return plans;
  const bonus = bestBonusActions(candidates, open);
  if (!bonus.length) return plans;
  return plans.map((plan) => {
    const used = new Set((plan.steps ?? []).map(key));
    const added = bonus.filter((candidate) => !used.has(key(candidate)));
    if (!added.length) return plan;
    const gained = added.reduce((sum, candidate) => sum + Number(candidate.score), 0);
    return {
      ...plan,
      steps: [...(plan.steps ?? []), ...added],
      score: Number(plan.score ?? 0) + gained,
      summary: [plan.summary, ...added.map((candidate) => candidate.name)].filter(Boolean).join(", "),
    };
  });
}
