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
    itemUses: item?.system?.uses?.spent ?? null,
    activityUses: activity?.uses?.spent ?? null,
    quantity: item?.system?.quantity ?? null,
  };
}

function changedResources(before, after) {
  const spells = Object.fromEntries(Object.entries(before.spells).filter(([key, value]) => after.spells[key] !== value));
  return {
    spells,
    itemUses: before.itemUses !== after.itemUses ? before.itemUses : null,
    activityUses: before.activityUses !== after.activityUses ? before.activityUses : null,
    quantity: before.quantity !== after.quantity ? before.quantity : null,
  };
}

export function resourceRevertOp(before, after) {
  const changed = changedResources(before, after);
  const any = Object.keys(changed.spells).length || changed.itemUses !== null || changed.activityUses !== null || changed.quantity !== null;
  if (!any) return null;
  return { kind: "dnd5e-resources", actorUuid: before.actorUuid, itemId: before.itemId, activityId: before.activityId, ...changed };
}

export async function revertDnd5eResources(op, { actor: scopeActor = null } = {}) {
  const actor = (op.actorUuid && typeof fromUuid === "function" ? await fromUuid(op.actorUuid) : null) ?? scopeActor;
  if (!actor) return;
  const actorUpdate = {};
  for (const [key, value] of Object.entries(op.spells ?? {})) actorUpdate[`system.spells.${key}.value`] = value;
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

export async function executeDnd5eActivity({ actor, step, action, event = null, choices = {}, patch = {} }) {
  const { item, activity } = findActivity(actor, action);
  if (!activity || typeof activity.use !== "function") {
    const error = t("Dnd5e.NoActivity", "{name} can't be used from here any more.", { name: action?.name ?? "" });
    return { status: "failed", patch: executionPatch(patch, "failed", { error }), error };
  }
  const target = action?.targetingProfile?.enemy || action?.targetingProfile?.ally ? resolveTarget(step, action, choices) : null;
  if (target?.tokens?.length > 1) setTokenTargets(target.tokens);
  else if (target?.token) setTarget(target.token);

  const before = resourceSnapshot(actor, item, activity);
  let usage;
  try {
    // The plan already chose the spell and its slot: cast without the usage dialog. Shift-click
    // opens it, to upcast or change what is consumed.
    const slot = spellSlotFor(actor, item);
    const configure = event?.shiftKey === true;
    usage = await activity.use({ event, ...(slot ? { spell: { slot } } : {}) }, { configure }, {});
  } catch (error) {
    return { status: "failed", patch: executionPatch(patch, "failed", { error: error.message }), error: error.message };
  }
  // A cancelled usage dialog returns nothing.
  if (!usage) {
    const error = t("Dnd5e.Cancelled", "{name} was cancelled.", { name: action?.name ?? "" });
    return { status: "failed", patch: executionPatch(patch, "failed", { error }), error };
  }
  const after = resourceSnapshot(actor, item, activity);
  const message = usage.message ?? null;
  const targetPatch = target ? { targetTokenIds: target.ids ?? [target.id], targetLabel: target.label } : {};
  const execution = {
    status: "done",
    patch: executionPatch({ ...patch, ...targetPatch }, "done", {
      result: t("Dnd5e.Used", "{name} used.", { name: action?.name ?? item?.name ?? "" }),
      revert: chatActionRevert({ message }, action, { target }),
    }),
    nativeResult: usage,
  };
  return attachRevertOp(execution, resourceRevertOp(before, after));
}
