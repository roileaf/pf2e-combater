// D&D 5e step execution: runs an item activity through the system's own activity.use(), so slot,
// uses and ammunition consumption, templates and chat cards (and midi-qol automation, when active)
// behave exactly as when the sheet is clicked. Undo restores the resources it spent and deletes the
// card it posted.

import { chatActionRevert } from "../../engine/execution/chat-revert.js";
import { executionPatch, attachRevertOp } from "../../engine/execution/results.js";
import { resolveTarget, setTarget, setTokenTargets } from "../../engine/execution/targets.js";
import { t } from "../../i18n.js";
import { collectionValues } from "../../foundry-data.js";

function findActivity(actor, action) {
  const item = actor?.items?.get?.(action?.item?.id) ?? action?.item ?? null;
  const activity = item?.system?.activities?.get?.(action?.activityId) ?? null;
  return { item, activity };
}

// Resources an activity can spend: spell slots and pact slots on the actor, uses on the item and
// on the activity, and the item's quantity (potions, ammunition-free consumables). Its consumption
// targets reach further: another item's uses or quantity (Ki/Focus points, Channel Divinity,
// ammunition), an actor attribute (resources.primary.value) and hit dice on the class items. The
// item itself is kept whole so a last potion that deletes itself on use can come back, and the
// concentration effects too, since a cast adds its own (and ends any older one).

function readPath(source, path) {
  return String(path ?? "").split(".").filter(Boolean).reduce((value, key) => (value === null || value === undefined ? undefined : value[key]), source);
}

function itemSource(item) {
  try {
    return typeof item?.toObject === "function" ? item.toObject() : null;
  } catch (_error) {
    return null;
  }
}

function itemState(item) {
  const activities = {};
  for (const entry of collectionValues(item?.system?.activities)) {
    if (entry?.id && entry?.uses && "spent" in entry.uses) activities[entry.id] = entry.uses.spent;
  }
  return {
    uses: item?.system?.uses?.spent ?? null,
    quantity: item?.system?.quantity ?? null,
    hitDice: item?.system?.hd?.spent ?? null,
    activities,
  };
}

function actorItem(actor, reference) {
  if (!reference) return null;
  const items = actor?.items;
  const byId = items?.get?.(reference) ?? null;
  if (byId) return byId;
  // A compendium uuid: the actor's item copied from it.
  const sourced = actor?.sourcedItems?.get?.(reference);
  const fromSource = sourced?.first?.() ?? (sourced instanceof Set ? [...sourced][0] : null);
  if (fromSource) return fromSource;
  // A relative or full uuid ("Item.abc", "Actor.x.Item.abc"): the last id.
  const id = String(reference).split(".").at(-1);
  return items?.get?.(id) ?? collectionValues(items).find((entry) => entry?.uuid === reference) ?? null;
}

// The other items (and attribute paths) an activity's consumption targets may change.
function consumptionReach(actor, item, activity) {
  const items = new Map();
  const attributes = new Set();
  for (const target of collectionValues(activity?.consumption?.targets)) {
    const type = String(target?.type ?? "");
    if (type === "itemUses" || type === "material") {
      const other = target?.target ? actorItem(actor, target.target) : item;
      if (other?.id && other.id !== item?.id) items.set(other.id, other);
    } else if (type === "hitDice") {
      for (const entry of collectionValues(actor?.items)) if (entry?.type === "class" && entry?.id) items.set(entry.id, entry);
    } else if (type === "attribute" && target?.target) {
      attributes.add(String(target.target));
    }
  }
  return { items: [...items.values()], attributes: [...attributes] };
}

function concentrationEffects(actor) {
  const effects = collectionValues(actor?.concentration?.effects);
  return effects.filter((effect) => effect?.id).map((effect) => ({ id: effect.id, source: typeof effect.toObject === "function" ? effect.toObject() : null }));
}

export function resourceSnapshot(actor, item, activity) {
  const spells = {};
  for (const [key, slot] of Object.entries(actor?.system?.spells ?? {})) {
    if (slot && typeof slot === "object" && "value" in slot) spells[key] = slot.value;
  }
  const reach = consumptionReach(actor, item, activity);
  const otherItems = {};
  for (const other of reach.items) otherItems[other.id] = { ...itemState(other), source: itemSource(other) };
  const attributes = {};
  for (const path of reach.attributes) attributes[path] = readPath(actor?.system, path) ?? null;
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
    itemSource: itemSource(item),
    itemPresent: Boolean(item?.id && actor?.items?.get?.(item.id)),
    otherItems,
    attributes,
    concentration: concentrationEffects(actor),
  };
}

// The same snapshot after the use: what is there now, looked up again (an item may be gone).
export function resourceSnapshotAfter(actor, before, item, activity) {
  const after = resourceSnapshot(actor, item, activity);
  const otherItems = {};
  for (const id of Object.keys(before.otherItems ?? {})) {
    const other = actor?.items?.get?.(id) ?? null;
    otherItems[id] = other ? itemState(other) : { gone: true };
  }
  const attributes = {};
  for (const path of Object.keys(before.attributes ?? {})) attributes[path] = readPath(actor?.system, path) ?? null;
  return {
    ...after,
    itemPresent: Boolean(before.itemId && actor?.items?.get?.(before.itemId)),
    otherItems,
    attributes,
  };
}

function itemChanges(before, after) {
  if (!before) return null;
  if (after?.gone) return { gone: true, source: before.source ?? null };
  const changes = {};
  for (const key of ["uses", "quantity", "hitDice"]) if (before[key] !== after?.[key]) changes[key] = before[key];
  const activities = Object.fromEntries(Object.entries(before.activities ?? {}).filter(([id, spent]) => after?.activities?.[id] !== spent));
  if (Object.keys(activities).length) changes.activities = activities;
  return Object.keys(changes).length ? changes : null;
}

function changedResources(before, after) {
  const spells = Object.fromEntries(Object.entries(before.spells).filter(([key, value]) => after.spells[key] !== value));
  const otherItems = {};
  for (const [id, state] of Object.entries(before.otherItems ?? {})) {
    const changed = itemChanges(state, after.otherItems?.[id]);
    if (changed) otherItems[id] = changed;
  }
  const attributes = Object.fromEntries(Object.entries(before.attributes ?? {}).filter(([path, value]) => after.attributes?.[path] !== value));
  const beforeConcentration = new Set((before.concentration ?? []).map((effect) => effect.id));
  const afterConcentration = new Set((after.concentration ?? []).map((effect) => effect.id));
  return {
    spells,
    legendarySpent: before.legendarySpent !== after.legendarySpent ? before.legendarySpent : null,
    itemUses: before.itemUses !== after.itemUses ? before.itemUses : null,
    activityUses: before.activityUses !== after.activityUses ? before.activityUses : null,
    quantity: before.quantity !== after.quantity ? before.quantity : null,
    // The used item deleted itself (the last potion): recreate it as it was.
    recreateItem: before.itemPresent && after.itemPresent === false && before.itemSource ? before.itemSource : null,
    otherItems,
    attributes,
    // A cast that started concentrating made a new effect; one it ended is restored.
    removeEffects: [...afterConcentration].filter((id) => !beforeConcentration.has(id)),
    restoreEffects: (before.concentration ?? []).filter((effect) => !afterConcentration.has(effect.id) && effect.source).map((effect) => effect.source),
  };
}

export function resourceRevertOp(before, after) {
  const changed = changedResources(before, after);
  const any = Object.keys(changed.spells).length || changed.itemUses !== null || changed.activityUses !== null
    || changed.quantity !== null || changed.legendarySpent !== null || changed.recreateItem
    || Object.keys(changed.otherItems).length || Object.keys(changed.attributes).length
    || changed.removeEffects.length || changed.restoreEffects.length;
  if (!any) return null;
  return { kind: "dnd5e-resources", actorUuid: before.actorUuid, itemId: before.itemId, activityId: before.activityId, ...changed };
}

function itemUpdateFor(id, changes) {
  const update = { _id: id };
  if (changes.uses !== undefined && changes.uses !== null) update["system.uses.spent"] = changes.uses;
  if (changes.quantity !== undefined && changes.quantity !== null) update["system.quantity"] = changes.quantity;
  if (changes.hitDice !== undefined && changes.hitDice !== null) update["system.hd.spent"] = changes.hitDice;
  for (const [activityId, spent] of Object.entries(changes.activities ?? {})) update[`system.activities.${activityId}.uses.spent`] = spent;
  return Object.keys(update).length > 1 ? update : null;
}

export async function revertDnd5eResources(op, { actor: scopeActor = null } = {}) {
  const actor = (op.actorUuid && typeof fromUuid === "function" ? await fromUuid(op.actorUuid) : null) ?? scopeActor;
  if (!actor) return;
  // The concentration the cast started ends first (dnd5e may tidy up what depends on it), then
  // the one it replaced comes back.
  const removeEffects = (op.removeEffects ?? []).filter((id) => actor.effects?.get?.(id));
  if (removeEffects.length) await actor.deleteEmbeddedDocuments("ActiveEffect", removeEffects);
  const restoreEffects = (op.restoreEffects ?? []).filter((source) => source?._id && !actor.effects?.get?.(source._id));
  if (restoreEffects.length) await actor.createEmbeddedDocuments("ActiveEffect", restoreEffects, { keepId: true });
  const actorUpdate = {};
  for (const [key, value] of Object.entries(op.spells ?? {})) actorUpdate[`system.spells.${key}.value`] = value;
  if (op.legendarySpent !== null && op.legendarySpent !== undefined) actorUpdate["system.resources.legact.spent"] = op.legendarySpent;
  for (const [path, value] of Object.entries(op.attributes ?? {})) if (value !== null && value !== undefined) actorUpdate[`system.${path}`] = value;
  if (Object.keys(actorUpdate).length) await actor.update(actorUpdate);
  // Items the use deleted come back as they were (with their ids, so the plan still finds them).
  const recreate = [
    ...(op.recreateItem && !actor.items?.get?.(op.recreateItem._id) ? [op.recreateItem] : []),
    ...Object.values(op.otherItems ?? {}).filter((changes) => changes.gone && changes.source && !actor.items?.get?.(changes.source._id)).map((changes) => changes.source),
  ];
  if (recreate.length) await actor.createEmbeddedDocuments("Item", recreate, { keepId: true });
  const updates = Object.entries(op.otherItems ?? {}).filter(([, changes]) => !changes.gone)
    .map(([id, changes]) => (actor.items?.get?.(id) ? itemUpdateFor(id, changes) : null)).filter(Boolean);
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
  // A recreated item already has its values from before the use.
  if (op.recreateItem) return;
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

// The attack mode dnd5e rolls a weapon attack with comes from the item's "last used" flag. An
// off-hand step sets "offhand" (no ability modifier on damage); any other attack clears a left-over
// off-hand mode so the main-hand attack isn't rolled as one.
export async function prepareAttackMode(item, activity, { offHand = false } = {}) {
  if (item?.type !== "weapon" || activity?.type !== "attack" || !activity?.id) return;
  const path = `last.${activity.id}.attackMode`;
  const current = item.flags?.dnd5e?.last?.[activity.id]?.attackMode ?? null;
  try {
    if (offHand && !String(current ?? "").endsWith("offhand")) await item.setFlag?.("dnd5e", path, "offhand");
    else if (!offHand && String(current ?? "").endsWith("offhand")) await item.unsetFlag?.("dnd5e", path);
  } catch (_error) {
    // The attack still rolls; the player can pick the mode in the roll dialog.
  }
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
      await prepareAttackMode(item, activity, { offHand: action?.dnd5e?.offHand === true });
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
    const op = resourceRevertOp(before, resourceSnapshotAfter(actor, before, item, activity));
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
