// D&D 5e action tracking. A dnd5e activity usage card names its activity; its activation type says
// what it spent (action, bonus action, reaction). Movement spends feet, read from the token's
// recorded movement history, and each Dash adds one more speed's worth of feet.

import { activationCost, BONUS_COST, REACTION_COST } from "./economy.js";
import { isActionSurgeItem, isMultiattackItem, multiattackSequence } from "./multiattack.js";

function slugify(value) {
  return String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function messageActivity(uuid) {
  if (!uuid) return null;
  try {
    return globalThis.fromUuidSync?.(uuid) ?? null;
  } catch (_error) {
    return null;
  }
}

// What a dnd5e message says was used: dnd5e 5+ posts a "usage" ChatMessage subtype carrying the
// activation, activity and item in message.system; dnd5e 4 kept them in flags.dnd5e.
function usageData(message) {
  const system = message?.system ?? {};
  if (message?.type === "usage" || system.activity?.uuid) {
    return { activation: system.activation?.type, activityUuid: system.activity?.uuid, activityType: system.activity?.type, item: system.item ?? null, usage: true };
  }
  const flags = message?.flags?.dnd5e ?? {};
  if (!flags.activity) return null;
  return {
    activation: flags.activation?.type,
    activityUuid: flags.activity.uuid,
    activityType: flags.activity.type,
    item: flags.item ?? null,
    usage: !flags.messageType || flags.messageType === "usage",
  };
}

// The spend a dnd5e chat message records, or null. Only the usage card counts; the attack, damage
// and save rolls that follow it belong to the same use.
export function readDnd5eChatAction(message) {
  const data = usageData(message);
  if (!data?.usage) return null;
  const activity = data.activation ? null : messageActivity(data.activityUuid);
  // Action Surge spends nothing and gives the turn one more action.
  const surgeName = data.item?.name ?? activity?.item?.name ?? messageActivity(data.item?.uuid)?.name ?? "";
  if (isActionSurgeItem({ name: surgeName, system: { identifier: data.item?.identifier ?? activity?.item?.system?.identifier } })) {
    return { cost: 0, actionSurge: true, slug: slugify(surgeName || "action-surge"), label: surgeName, origin: data.item?.uuid ?? null, phase: "card", spell: false, movement: false };
  }
  const cost = activationCost(data.activation ?? activity?.activation?.type ?? null);
  if (cost === null || cost === 0) return null;
  const itemName = data.item?.name ?? activity?.item?.name ?? "";
  const activityType = data.activityType ?? activity?.type ?? null;
  // A Multiattack card opens one Attack action for the attacks it lists; the weapon cards that
  // follow are those attacks, not more actions.
  const multiattackItem = isMultiattackItem({ type: "feat", name: itemName }) ? messageActivity(data.item?.uuid) : null;
  const multiattack = multiattackItem ? multiattackSequence(multiattackItem.actor ?? multiattackItem.parent, multiattackItem).length : 0;
  const properties = data.item?.properties ?? activity?.item?.system?.properties ?? [];
  const light = typeof properties?.has === "function" ? properties.has("lgt") : Array.isArray(properties) && properties.includes("lgt");
  return {
    ...(activityType === "attack" && data.item?.type !== "spell" ? { weaponAttack: true } : {}),
    ...(activityType === "attack" && light ? { light: true, itemId: data.item?.id ?? activity?.item?.id ?? null } : {}),
    ...(multiattack > 1 ? { multiattack } : isMultiattackItem({ type: "feat", name: itemName }) ? { multiattack: 1 } : {}),
    cost,
    slug: slugify(itemName || "action"),
    label: itemName,
    origin: data.item?.uuid ?? null,
    phase: "card",
    spell: data.item?.type === "spell",
    movement: false,
  };
}

// Feet moved this turn from the token's recorded movement, skipping teleports and moves Combater
// already counted.
export function canvasMovementFeet(combatant, excludedMovementIds = []) {
  const token = combatant?.token?.document ?? combatant?.token ?? combatant?.tokenDocument;
  const history = token?.movementHistory ?? token?._source?._movementHistory;
  if (!Array.isArray(history)) return 0;
  const excluded = new Set(excludedMovementIds);
  let feet = 0;
  for (const waypoint of history) {
    const action = waypoint.action ?? "walk";
    if (excluded.has(waypoint.movementId) || ["displace", "blink", "teleport"].includes(action)
      || globalThis.CONFIG?.Token?.movement?.actions?.[action]?.teleport) continue;
    const cost = Number(waypoint.cost);
    if (Number.isFinite(cost) && cost > 0) feet += cost;
  }
  return feet;
}

// Turns the turn's spend entries into the 5e spend record the budget reads.
// attacksPerAction: Extra Attack's attacks per Attack action. Weapon attack cards posted from the
// sheet are grouped: the first opens an Attack action, the rest of its attacks are free. A
// Multiattack card opens one for the attacks it lists. An off-hand light weapon attack after a light
// weapon's Attack action is the bonus action.
export function dnd5eSpent(entries, { canvasFeet = 0, adjustments = {}, attacksPerAction = 1 } = {}) {
  const spent = { normal: 0, bonus: 0, reaction: 0, feet: Math.max(0, Number(canvasFeet) || 0), dashes: 0, extraActions: 0 };
  let openAttacks = 0;
  let lightAttack = false;
  for (const entry of entries ?? []) {
    // Action Surge: one more action (only one surge a turn counts).
    if (entry?.actionSurge) { spent.extraActions = 1; continue; }
    if (entry?.multiattack && Number(entry?.cost) > 0) {
      spent.normal += Number(entry.cost);
      openAttacks = Math.max(0, Number(entry.multiattack) || 0);
      continue;
    }
    if (entry?.weaponAttack && Number(entry?.cost) === 1) {
      if (openAttacks > 0) { openAttacks -= 1; if (entry.light) lightAttack = true; continue; }
      // Two-weapon fighting: after an Attack action with a light weapon, another light weapon's
      // attack is the bonus action (unless Action Surge left an action to spend on it).
      const actionLeft = spent.normal < 1 + spent.extraActions;
      if (entry.light && lightAttack && spent.bonus === 0 && !actionLeft) { spent.bonus += 1; continue; }
      spent.normal += 1;
      if (entry.light) lightAttack = true;
      openAttacks = Math.max(0, (Number(attacksPerAction) || 1) - 1);
      continue;
    }
    if (entry?.light && !entry?.offHand) lightAttack = true;
    if (entry?.cost === BONUS_COST) spent.bonus += 1;
    else if (entry?.cost === REACTION_COST) spent.reaction += 1;
    else if (Number(entry?.cost) > 0) spent.normal += Number(entry.cost);
    if (entry?.dash) spent.dashes += 1;
  }
  spent.normal = Math.max(0, spent.normal + (Number(adjustments.normal) || 0));
  spent.bonus = Math.max(0, spent.bonus + (Number(adjustments.bonus) || 0));
  spent.reaction = Math.max(0, spent.reaction + (Number(adjustments.reaction) || 0));
  spent.total = spent.normal;
  return spent;
}
