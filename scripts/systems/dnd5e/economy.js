// D&D 5e turn economy: one action, one bonus action, one reaction and movement up to speed.
//
// Combater's shared pool shape stays the same ({ normalActions, quickenedActions, totalActions }) so
// the panel, builder and planner keep working; 5e adds bonusActions and reactions. A step's cost is
// a number of actions (1), "bonus", "reaction", or 0 (free: moving, a free object interaction).

export const BONUS_COST = "bonus";
export const REACTION_COST = "reaction";
// Legendary actions are taken at the end of another creature's turn and spend legendary action
// points (resources.legact), not the creature's own action economy.
export const LEGENDARY_COST = "legendary";

export function isLegendaryCost(cost) {
  return cost === LEGENDARY_COST;
}

// Points a legendary activity costs ("Wing Attack (Costs 2 Actions)").
export function legendaryPoints(activity) {
  return Math.max(1, Number(activity?.activation?.value) || 1);
}

export function legendaryPointsLeft(actor) {
  const legact = actor?.system?.resources?.legact;
  const max = Number(legact?.max) || 0;
  if (!max) return 0;
  const value = Number(legact?.value);
  return Number.isFinite(value) ? Math.max(0, value) : Math.max(0, max - (Number(legact?.spent) || 0));
}

// Conditions that leave a creature unable to take actions or reactions (5e "Incapacitated" and the
// conditions that include it).
const INCAPACITATING = new Set(["incapacitated", "stunned", "paralyzed", "unconscious", "petrified", "dead"]);
// Conditions that drop speed to 0.
const IMMOBILIZING = new Set(["grappled", "restrained", ...INCAPACITATING]);

function slugs(profile) {
  const list = profile?.conditions?.slugs;
  return new Set(Array.isArray(list) ? list.map((slug) => String(slug).toLowerCase()) : []);
}

// At 0 HP: a character is dying (death saves only), whether or not dnd5e applied Unconscious
// (its "autoApplyDowned" setting may leave that to the table).
export function isDying(profile) {
  const percent = Number(profile?.hp?.percent);
  return Number.isFinite(percent) && percent <= 0;
}

export function isIncapacitated(profile) {
  const active = slugs(profile);
  return isDying(profile) || [...INCAPACITATING].some((slug) => active.has(slug));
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
    // "Special" and no activation are passives or out-of-turn features (Legendary Resistance,
    // Arcane Recovery): never a planned step.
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

// The turn's pool once Action Surge (or another extra action) has been taken.
export function dnd5eWithExtraActions(pool, extraActions = 0) {
  const extra = Math.max(0, Number(extraActions) || 0);
  if (!extra || pool?.economy !== "dnd5e" || !(pool.normalActions > 0 || pool.bonusActions > 0)) return pool;
  return { ...pool, normalActions: pool.normalActions + extra, totalActions: pool.totalActions + extra, extraActions: extra };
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

// What the creature is concentrating on, from dnd5e's own record (concentration effects, each
// linked to its item). { active, itemIds, names }.
export function dnd5eConcentration(actor) {
  const items = [...(actor?.concentration?.items ?? [])];
  const effects = [...(actor?.concentration?.effects ?? [])];
  const status = Boolean(actor?.statuses?.has?.("concentrating"));
  return {
    active: items.length > 0 || effects.length > 0 || status,
    itemIds: new Set(items.map((item) => item?.id).filter(Boolean)),
    names: items.map((item) => item?.name).filter(Boolean),
  };
}
