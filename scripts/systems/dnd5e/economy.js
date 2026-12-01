// D&D 5e turn economy: one action, one bonus action, one reaction and movement up to speed.
//
// Combater's shared pool shape stays the same ({ normalActions, quickenedActions, totalActions }) so
// the panel, builder and planner keep working; 5e adds bonusActions and reactions. A step's cost is
// a number of actions (1), "bonus", "reaction", or 0 (free: moving, a free object interaction).

export const BONUS_COST = "bonus";
export const REACTION_COST = "reaction";

// Conditions that leave a creature unable to take actions or reactions (5e "Incapacitated" and the
// conditions that include it).
const INCAPACITATING = new Set(["incapacitated", "stunned", "paralyzed", "unconscious", "petrified", "dead"]);
// Conditions that drop speed to 0.
const IMMOBILIZING = new Set(["grappled", "restrained", ...INCAPACITATING]);

function slugs(profile) {
  const list = profile?.conditions?.slugs;
  return new Set(Array.isArray(list) ? list.map((slug) => String(slug).toLowerCase()) : []);
}

export function isIncapacitated(profile) {
  const active = slugs(profile);
  return [...INCAPACITATING].some((slug) => active.has(slug));
}

export function isImmobilized(profile) {
  const active = slugs(profile);
  return [...IMMOBILIZING].some((slug) => active.has(slug));
}

// Activity activation type -> Combater step cost. null: not usable in a combat turn (minutes, rests,
// passive triggers).
export function activationCost(type) {
  switch (String(type ?? "").toLowerCase()) {
    case "action": return 1;
    case "bonus": return BONUS_COST;
    case "reaction": return REACTION_COST;
    case "special":
    case "none":
    case "": return 0;
    // Legendary and lair actions are taken outside the creature's own turn.
    default: return null;
  }
}

export function isBonusCost(cost) {
  return cost === BONUS_COST;
}

// Pool at turn start. Action Surge and similar extra actions arrive as `extraActions`.
export function dnd5eTurnPool(profile = {}, { extraActions = 0 } = {}) {
  const incapacitated = isIncapacitated(profile);
  const normalActions = incapacitated ? 0 : 1 + Math.max(0, Number(extraActions) || 0);
  const bonusActions = incapacitated ? 0 : 1;
  const reactions = incapacitated ? 0 : 1;
  const speed = isImmobilized(profile) ? 0 : Math.max(0, Number(profile?.speed ?? profile?.landSpeed) || 0);
  return {
    economy: "dnd5e",
    normalActions,
    quickenedActions: 0,
    bonusActions,
    reactions,
    movementFeet: speed,
    totalActions: normalActions,
    slowed: 0,
    stunned: incapacitated ? 1 : 0,
    stunnedDuration: false,
    quickened: 0,
  };
}

// What is left after the spends recorded so far this turn.
export function dnd5eBudget(pool, spent = {}) {
  const normalSpent = Math.max(0, Number(spent.normal ?? spent.total) || 0);
  const bonusSpent = Math.max(0, Number(spent.bonus) || 0);
  const reactionSpent = Math.max(0, Number(spent.reaction) || 0);
  const feetSpent = Math.max(0, Number(spent.feet) || 0);
  // Each Dash adds another speed's worth of movement.
  const dashes = Math.max(0, Number(spent.dashes) || 0);
  const normalActions = Math.max(0, pool.normalActions - normalSpent);
  return {
    ...pool,
    normalActions,
    quickenedActions: 0,
    bonusActions: Math.max(0, (pool.bonusActions ?? 0) - bonusSpent),
    reactions: Math.max(0, (pool.reactions ?? 0) - reactionSpent),
    movementFeet: Math.max(0, (pool.movementFeet ?? 0) * (1 + dashes) - feetSpent),
    totalActions: normalActions,
    spent: normalSpent,
  };
}
