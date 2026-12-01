// D&D 5e step execution: runs an item activity through the system's own activity.use(), so slot,
// uses and ammunition consumption, templates and chat cards (and midi-qol automation, when active)
// behave exactly as when the sheet is clicked. Undo restores the resources it spent and deletes the
// card it posted.

import { chatActionRevert } from "../../engine/execution/chat-revert.js";
import { executionPatch, attachRevertOp } from "../../engine/execution/results.js";
import { resolveTarget, setTarget, setTokenTargets } from "../../engine/execution/targets.js";
import { t } from "../../i18n.js";

function findActivity(actor, action) {
  const item = actor?.items?.get?.(action?.item?.id) ?? action?.item ?? null;
  const activity = item?.system?.activities?.get?.(action?.activityId) ?? null;
  return { item, activity };
}

// Resources an activity can spend: spell slots and pact slots on the actor, uses on the item and
// on the activity, and the item's quantity (potions, ammunition-free consumables).
export function resourceSnapshot(actor, item, activity) {
  const spells = {};
  for (const [key, slot] of Object.entries(actor?.system?.spells ?? {})) {
    if (slot && typeof slot === "object" && "value" in slot) spells[key] = slot.value;
  }
  return {
    actorUuid: actor?.uuid ?? null,
    itemId: item?.id ?? null,
    activityId: activity?.id ?? null,
    spells,
    // Legendary action points spent (dnd5e counts them up on the actor).
    legendarySpent: actor?.system?.resources?.legact?.spent ?? null,
    itemUses: item?.system?.uses?.spent ?? null,
    activityUses: activity?.uses?.spent ?? null,
    quantity: item?.system?.quantity ?? null,
  };
}

function changedResources(before, after) {
  const spells = Object.fromEntries(Object.entries(before.spells).filter(([key, value]) => after.spells[key] !== value));
  return {
    spells,
    legendarySpent: before.legendarySpent !== after.legendarySpent ? before.legendarySpent : null,
    itemUses: before.itemUses !== after.itemUses ? before.itemUses : null,
    activityUses: before.activityUses !== after.activityUses ? before.activityUses : null,
    quantity: before.quantity !== after.quantity ? before.quantity : null,
  };
}

export function resourceRevertOp(before, after) {
  const changed = changedResources(before, after);
  const any = Object.keys(changed.spells).length || changed.itemUses !== null || changed.activityUses !== null
    || changed.quantity !== null || changed.legendarySpent !== null;
  if (!any) return null;
  return { kind: "dnd5e-resources", actorUuid: before.actorUuid, itemId: before.itemId, activityId: before.activityId, ...changed };
}

export async function revertDnd5eResources(op, { actor: scopeActor = null } = {}) {
  const actor = (op.actorUuid && typeof fromUuid === "function" ? await fromUuid(op.actorUuid) : null) ?? scopeActor;
  if (!actor) return;
  const actorUpdate = {};
  for (const [key, value] of Object.entries(op.spells ?? {})) actorUpdate[`system.spells.${key}.value`] = value;
  if (op.legendarySpent !== null && op.legendarySpent !== undefined) actorUpdate["system.resources.legact.spent"] = op.legendarySpent;
  if (Object.keys(actorUpdate).length) await actor.update(actorUpdate);
  const item = actor.items?.get?.(op.itemId);
  if (!item) return;
  const itemUpdate = {};
  if (op.itemUses !== null && op.itemUses !== undefined) itemUpdate["system.uses.spent"] = op.itemUses;
  if (op.quantity !== null && op.quantity !== undefined) itemUpdate["system.quantity"] = op.quantity;
  if (op.activityUses !== null && op.activityUses !== undefined && op.activityId) {
    itemUpdate[`system.activities.${op.activityId}.uses.spent`] = op.activityUses;
  }
  if (Object.keys(itemUpdate).length) await item.update(itemUpdate);
}

// The slot a planned spell is cast from: the lowest spell slot of its level or higher with one
// left, else a pact slot that is high enough.
export function spellSlotFor(actor, item) {
  const level = Number(item?.system?.level) || 0;
  if (item?.type !== "spell" || level === 0) return null;
  const method = String(item.system?.method ?? item.system?.preparation?.mode ?? "spell");
  if (["innate", "atwill", "ritual"].includes(method)) return null;
  const slots = Object.entries(actor?.system?.spells ?? {})
    .filter(([, slot]) => Number(slot?.value) > 0 && Number(slot?.max) > 0 && Number(slot?.level) >= level)
    .toSorted(([, left], [, right]) => Number(left.level) - Number(right.level));
  const pact = slots.find(([key]) => key === "pact");
  if (method === "pact" && pact) return pact[0];
  return slots.find(([key]) => key !== "pact")?.[0] ?? pact?.[0] ?? null;
}

// The activities one step uses, in order: a Multiattack's attacks, a weapon's Extra Attacks, or the
// single activity.
function stepActivities(actor, action) {
  const sequence = action?.dnd5e?.sequence;
  if (Array.isArray(sequence) && sequence.length) {
    return sequence.map((entry) => {
      const item = actor?.items?.get?.(entry.itemId) ?? null;
      return { item, activity: item?.system?.activities?.get?.(entry.activityId) ?? null, name: entry.name ?? item?.name ?? "" };
    });
  }
  const { item, activity } = findActivity(actor, action);
  return [{ item, activity, name: action?.name ?? item?.name ?? "" }];
}

export async function executeDnd5eActivity({ actor, step, action, event = null, choices = {}, patch = {} }) {
  const uses = stepActivities(actor, action);
  if (!uses.length || uses.some(({ activity }) => typeof activity?.use !== "function")) {
    const error = t("Dnd5e.NoActivity", "{name} can't be used from here any more.", { name: action?.name ?? "" });
    return { status: "failed", patch: executionPatch(patch, "failed", { error }), error };
  }
  // An area was placed where the plan aimed it and its creatures are already targeted: keep them,
  // and don't let dnd5e ask for a second template.
  const areaPlaced = Boolean(patch?.areaMarker);
  const target = !areaPlaced && (action?.targetingProfile?.enemy || action?.targetingProfile?.ally) ? resolveTarget(step, action, choices) : null;
  if (target?.tokens?.length > 1) setTokenTargets(target.tokens);
  else if (target?.token) setTarget(target.token);

  // The plan already chose the spell and its slot: cast without the usage dialog. Shift-click
  // opens it, to upcast or change what is consumed.
  const configure = event?.shiftKey === true;
  const messages = [];
  const resourceOps = [];
  const results = [];
  let stoppedAt = null;
  let failure = null;
  for (const [index, { item, activity, name }] of uses.entries()) {
    const before = resourceSnapshot(actor, item, activity);
    let usage;
    try {
      const slot = spellSlotFor(actor, item);
      const hasTemplate = Boolean(activity?.target?.template?.type);
      usage = await activity.use({ event, ...(slot ? { spell: { slot } } : {}), ...(areaPlaced && hasTemplate ? { create: { measuredTemplate: false } } : {}) }, { configure }, {});
    } catch (error) {
      failure = error.message;
    }
    // A cancelled usage dialog returns nothing.
    if (!usage) {
      stoppedAt = index;
      failure ??= t("Dnd5e.Cancelled", "{name} was cancelled.", { name });
      break;
    }
    results.push(usage);
    if (usage.message) messages.push(usage.message);
    const op = resourceRevertOp(before, resourceSnapshot(actor, item, activity));
    if (op) resourceOps.push(op);
  }
  // Nothing happened: the step stays pending.
  if (!results.length) {
    return { status: "failed", patch: executionPatch(patch, "failed", { error: failure }), error: failure };
  }
  const targetPatch = target ? { targetTokenIds: target.ids ?? [target.id], targetLabel: target.label } : {};
  const revert = chatActionRevert({ message: messages[0] ?? null }, action, { target });
  const extraChat = messages.slice(1).map((message) => ({ kind: "chat", messageId: message.id ?? message._id })).filter((op) => op.messageId);
  // Only attack activities count as attacks: a legendary Tail Attack posts its feature, then one attack.
  const isAttack = ({ activity }) => activity?.type === "attack";
  const plannedAttacks = uses.filter(isAttack).length;
  const madeAttacks = uses.slice(0, results.length).filter(isAttack).length;
  const result = plannedAttacks > 1
    ? stoppedAt === null
      ? t("Dnd5e.AttacksMade", "{name}: {count} attacks.", { name: action?.name ?? "", count: madeAttacks })
      : t("Dnd5e.AttacksPartial", "{name}: {made} of {count} attacks, then stopped ({reason}).", { name: action?.name ?? "", made: madeAttacks, count: plannedAttacks, reason: failure })
    : stoppedAt !== null
      ? t("Dnd5e.UsedPartial", "{name}: stopped part way ({reason}).", { name: action?.name ?? uses[0].name, reason: failure })
      : t("Dnd5e.Used", "{name} used.", { name: action?.name ?? uses[0].name });
  let execution = {
    status: "done",
    patch: executionPatch({ ...patch, ...targetPatch }, "done", {
      result,
      revert: revert ? { ...revert, ops: [...revert.ops, ...extraChat] } : (extraChat.length ? { ops: extraChat, manualWarnings: [] } : null),
    }),
    nativeResult: results[0],
  };
  // attachRevertOp prepends, so the last attack's op runs first on undo: an item used by several
  // attacks (ammunition) ends back at its count from before the first one.
  for (const op of resourceOps) execution = attachRevertOp(execution, op);
  return execution;
}
