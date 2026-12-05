import { systemFlags } from "../../system.js";
import { systemValue } from "../../foundry-data.js";
import { t } from "../../i18n.js";
import { buildSustainedSpellEffectData, parseSpellDuration } from "../area/duration.js";
import { chatActionRevert, chatMessageFromResult } from "./chat-revert.js";
import { damageWaitsForTrigger, flushPendingChat, rollActionDamageMessages } from "./damage.js";
import { createGuidance } from "./guidance.js";
import { attachRevertOp, executionPatch } from "./results.js";
import { setTarget, setTokenTargets } from "./targets.js";
import { pf2eRuntime } from "../../runtime/pf2e-runtime.js";
import { parseActionText } from "../action/text.js";
import { executeCommanderTactic } from "../../integrations/commanderer.js";
import { summonsAssistantHandlesSpell } from "../../integrations/summons-assistant.js";
import { readDamageProfile } from "../spell/classifier.js";
import { heightenedSpellForRank } from "../spell/heightening.js";
import { applyAmpForCast, isPsiCantrip } from "../../readers/psi-cantrips.js";

function numeric(value, fallback = null) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function slotKeyForRank(rank) {
  const value = numeric(rank, null);
  return value === null || value < 0 ? null : `slot${value}`;
}

function identityValues(...sources) {
  return sources
    .flatMap((source) => [
      source?.id,
      source?._id,
      source?.uuid,
      source?.sourceId,
      source?.slug,
      source?.system?.slug?.value,
      source?.system?.slug,
      source?.itemId,
      source?.spellId,
      source?.spell?.id,
      source?.spell?._id,
      source?.spell?.uuid,
      source?.spell?.sourceId,
      source?.spell?.slug,
      source?.spell?.system?.slug?.value,
      source?.spell?.system?.slug,
    ])
    .filter(Boolean)
    .map((value) => String(value));
}

function slotEntries(entry) {
  const slots = entry?.system?.slots ?? {};
  return Object.entries(slots).filter(([, slot]) => slot && typeof slot === "object");
}

function findPreparedSpellSlot(entry, action) {
  const spellIds = new Set(identityValues(action, action?.item));
  if (!spellIds.size) return null;

  for (const [slotKey, slot] of slotEntries(entry)) {
    const prepared = Array.isArray(slot?.prepared) ? slot.prepared : [];
    const preparedIndex = prepared.findIndex((preparedSpell) =>
      identityValues(preparedSpell).some((id) => spellIds.has(id)),
    );
    if (preparedIndex >= 0) {
      return { slotKey, preparedIndex, preparedSpell: prepared[preparedIndex] };
    }
  }
  return null;
}

function slotSnapshot(slot) {
  if (!slot || typeof slot !== "object") return {};
  const value = numeric(systemValue(slot.value), null);
  const remaining = numeric(systemValue(slot.remaining), null);
  return {
    ...(value !== null ? { valueBefore: value } : {}),
    ...(remaining !== null ? { remainingBefore: remaining } : {}),
  };
}

function preparedExpendedValue(preparedSpell) {
  if (typeof preparedSpell?.expended === "boolean") return preparedSpell.expended;
  if (typeof preparedSpell?.expended?.value === "boolean") return preparedSpell.expended.value;
  if (typeof preparedSpell?.system?.expended === "boolean") return preparedSpell.system.expended;
  if (typeof preparedSpell?.system?.expended?.value === "boolean") return preparedSpell.system.expended.value;
  return false;
}

function expectedSlotSnapshot(entry, op) {
  const expectedAfter = {};
  const slot = op?.slotKey ? entry?.system?.slots?.[op.slotKey] : null;
  const snapshot = slotSnapshot(slot);
  if (snapshot.valueBefore !== undefined) expectedAfter.value = snapshot.valueBefore;
  if (snapshot.remainingBefore !== undefined) expectedAfter.remaining = snapshot.remainingBefore;
  if (Number.isInteger(op?.preparedIndex)) {
    const preparedSpell = slot?.prepared?.[op.preparedIndex];
    if (preparedSpell) {
      expectedAfter.preparedExpended = preparedExpendedValue(preparedSpell);
    }
  }
  return expectedAfter;
}

export function findSpellcastingEntry(actor, action) {
  const id = action?.spellcastingEntryId;
  const uuid = action?.spellcastingEntryUuid;
  if (!id && !uuid) return null;
  return pf2eRuntime.readActor(actor).spellcasting.find((entry) =>
    entry?.id === id
    || entry?._id === id
    || entry?.uuid === uuid,
  ) ?? null;
}

export function spellSlotRevertOp(actor, action) {
  if (!action?.item) return null;
  const entry = findSpellcastingEntry(actor, action);
  if (!entry) return null;

  const rank = numeric(action.castRank ?? action.rank, null);
  const rankSlotKey = slotKeyForRank(rank);
  const preparedMatch = findPreparedSpellSlot(entry, action);
  const slotKey = preparedMatch?.slotKey ?? rankSlotKey;
  const slot = slotKey ? entry?.system?.slots?.[slotKey] : null;
  const slotIdExplicit = action.slotId !== undefined && action.slotId !== null;
  const op = {
    kind: "slot",
    entryId: action.spellcastingEntryId ?? entry?.id ?? entry?._id ?? null,
    entryUuid: action.spellcastingEntryUuid ?? entry?.uuid ?? null,
    entryType: action.spellcastingEntryType ?? systemValue(entry?.system?.prepared) ?? null,
    rank,
    slotId: action.slotId ?? action.location ?? null,
    slotIdExplicit,
    slotKey,
    spellId: action.item?.id ?? action.item?._id ?? action.id ?? null,
    spellUuid: action.item?.uuid ?? action.uuid ?? null,
    spellSlug: action.item?.slug ?? action.slug ?? null,
    ...slotSnapshot(slot),
  };

  if (preparedMatch) {
    op.preparedIndex = preparedMatch.preparedIndex;
    op.preparedId = preparedMatch.preparedSpell?.id ?? preparedMatch.preparedSpell?._id ?? null;
    op.preparedUuid = preparedMatch.preparedSpell?.uuid ?? preparedMatch.preparedSpell?.spell?.uuid ?? null;
    op.preparedExpendedBefore = preparedExpendedValue(preparedMatch.preparedSpell);
  }

  return op;
}

export function finalizeSpellSlotRevertOp(actor, op) {
  if (!op) return null;
  const entry = findSpellcastingEntry(actor, {
    spellcastingEntryId: op.entryId,
    spellcastingEntryUuid: op.entryUuid,
  });
  if (!entry) return op;
  const expectedAfter = expectedSlotSnapshot(entry, op);
  return Object.keys(expectedAfter).length ? { ...op, expectedAfter } : op;
}

function isCantripSpell(item) {
  if (item?.isCantrip === true) return true;
  const traits = item?.system?.traits?.value;
  return Array.isArray(traits) && traits.includes("cantrip");
}

function spellOverrideVariants(item, actionCost) {
  const overlays = item?.overlays?.entries?.() ?? Object.entries(item?.system?.overlays ?? {});
  return Array.from(overlays)
    .filter(([, overlay]) => overlay?.overlayType === "override"
      && parseActionText(systemValue(overlay?.system?.time)) === actionCost)
    .map(([id, overlay]) => ({ id, overlay }));
}

function spellVariantFit(overlay, action) {
  const kinds = Object.values(overlay?.system?.damage ?? {})
    .flatMap((damage) => damage?.kinds ?? []);
  const includes = action?.activityProfile?.includes ?? [];
  const healing = action?.role === "healing" || includes.includes("healing");
  const damage = action?.role === "save-damage" || includes.includes("damage");
  const requiredTraits = action?.targetingProfile?.requiresAnyTrait ?? [];
  const targetText = String(systemValue(overlay?.system?.target) ?? "").toLowerCase();
  let fit = 0;
  if (healing && kinds.includes("healing")) fit += 10;
  if (damage && kinds.includes("damage")) fit += 10;
  if (healing && kinds.includes("damage")) fit -= 10;
  if (damage && kinds.includes("healing")) fit -= 10;
  if (requiredTraits.some((trait) => targetText.includes(String(trait).toLowerCase()))) fit += 2;
  if (action?.targetingProfile?.enemy && /\bliving\b/.test(targetText)) fit += 1;
  return fit;
}

function spellForPlannedActions(item, action) {
  if (item?.type !== "spell" || typeof item.loadVariant !== "function") return item;
  // The variant chosen when planning (Ignition (Melee) on an adjacent target).
  const plannedVariant = action?.spellVariant?.id;
  if (plannedVariant && (item.overlays?.has?.(plannedVariant) || item.system?.overlays?.[plannedVariant])) {
    const variant = item.loadVariant({ castRank: action?.castRank ?? action?.rank, overlayIds: [plannedVariant] });
    if (variant) return variant;
  }
  const actionCost = Number(action?.actionCost);
  if (!Number.isInteger(actionCost) || actionCost < 1 || actionCost > 3) return item;
  const variants = spellOverrideVariants(item, actionCost);
  if (!variants.length) return action?.variableActionCost === true && item?.hasVariants === true ? null : item;
  const selected = variants.toSorted((left, right) =>
    spellVariantFit(right.overlay, action) - spellVariantFit(left.overlay, action)
    || Number(left.overlay.sort ?? 0) - Number(right.overlay.sort ?? 0))[0];
  return item.loadVariant({
    castRank: action?.castRank ?? action?.rank,
    overlayIds: [selected.id],
  }) ?? null;
}

function messageMatchesCast(message, actor, item) {
  const actorId = String(actor?.id ?? actor?._id ?? "");
  const messageActorId = String(message?.speaker?.actor ?? "");
  if (actorId && messageActorId && messageActorId !== actorId) return false;

  const itemIds = new Set([
    item?.id,
    item?._id,
    item?.uuid,
  ].filter(Boolean).map(String));
  const origin = systemFlags(message)?.origin ?? {};
  const originIds = [
    origin.uuid,
    origin.item,
    origin.itemId,
    message?.item?.id,
    message?.item?.uuid,
  ].filter(Boolean).map(String);
  // A spell's card always names the spell. Another message posted during the cast (a module's note,
  // an effect) isn't the card: taking it for one rolled Fireball's damage before Fireball's card.
  if (!originIds.length) return item?.type !== "spell";
  if (!itemIds.size) return true;
  return originIds.some((id) => itemIds.has(id));
}

// Whether the spell's casting resource is available before casting. Returns true (castable),
// false (resource confirmed empty), or null (unknown/free; let PF2e judge).
function focusPointsLeft(actor) {
  const points = numeric(systemValue(actor?.system?.resources?.focus?.value), null);
  return Number.isFinite(points) ? points > 0 : null;
}

function spellCastResourceSufficient(actor, entry, item, action) {
  if (action?.psiAmp) return focusPointsLeft(actor);
  if (isCantripSpell(item)) return true;
  const prepared = String(systemValue(entry?.system?.prepared) ?? "").toLowerCase();
  if (prepared === "focus") {
    const points = numeric(systemValue(actor?.system?.resources?.focus?.value), null);
    return Number.isFinite(points) ? points > 0 : null;
  }
  if (prepared === "spontaneous") {
    const slotKey = slotKeyForRank(action?.castRank ?? action?.rank);
    const slot = slotKey ? entry?.system?.slots?.[slotKey] : null;
    if (!slot) return null;
    const remaining = numeric(systemValue(slot.value ?? slot.remaining), null);
    return Number.isFinite(remaining) ? remaining > 0 : null;
  }
  return null;
}

const SPELL_CARD_WAIT_MS = 8000;

async function waitForChatMessage(messagePromise, timeoutMs = 500) {
  const schedule = globalThis.setTimeout;
  if (typeof schedule !== "function") return null;

  let timeoutId = null;
  try {
    return await Promise.race([
      messagePromise,
      new Promise((resolve) => {
        timeoutId = schedule(() => resolve(null), timeoutMs);
      }),
    ]);
  } finally {
    if (timeoutId != null && typeof globalThis.clearTimeout === "function") {
      globalThis.clearTimeout(timeoutId);
    }
  }
}

function consumableUseSnapshot(item) {
  if (!item || item.type !== "consumable" || !item.uuid) return null;
  return {
    itemUuid: item.uuid,
    quantityBefore: numeric(systemValue(item.system?.quantity), null),
    usesValueBefore: numeric(systemValue(item.system?.uses), null),
    sourceData: typeof item.toObject === "function" ? item.toObject() : null,
  };
}

async function consumableRevertOpAfterUse(before, actor) {
  if (!before) return null;
  const stillExists = typeof globalThis.fromUuid === "function" ? await globalThis.fromUuid(before.itemUuid) : null;
  if (!stillExists) {
    return before.sourceData && actor?.uuid
      ? {
        kind: "consumable",
        deleted: true,
        actorUuid: actor.uuid,
        itemUuid: before.itemUuid,
        sourceData: before.sourceData,
        expectedAfter: { deleted: true },
      }
      : null;
  }
  const quantityNow = numeric(systemValue(stillExists.system?.quantity), null);
  const usesNow = numeric(systemValue(stillExists.system?.uses), null);
  if (quantityNow === before.quantityBefore && usesNow === before.usesValueBefore) return null;
  return {
    kind: "consumable",
    itemUuid: before.itemUuid,
    quantityBefore: before.quantityBefore,
    usesValueBefore: before.usesValueBefore,
    expectedAfter: {
      ...(quantityNow === null ? {} : { quantity: quantityNow }),
      ...(usesNow === null ? {} : { uses: usesNow }),
    },
  };
}

function frequencySnapshot(item) {
  const valueBefore = numeric(systemValue(item?.system?.frequency?.value), null);
  return valueBefore === null || !item?.uuid ? null : { itemUuid: item.uuid, valueBefore };
}

async function consumeFrequencyIfUnspent(before) {
  if (!before || typeof globalThis.fromUuid !== "function") return null;
  const item = await globalThis.fromUuid(before.itemUuid);
  const valueNow = numeric(systemValue(item?.system?.frequency?.value), null);
  if (valueNow === null || valueNow !== before.valueBefore || valueNow <= 0 || typeof item?.update !== "function") return null;
  await item.update({ "system.frequency.value": valueNow - 1 });
  return { kind: "frequency", itemUuid: before.itemUuid, valueBefore: before.valueBefore, expectedAfter: { value: valueNow - 1 } };
}

function sustainedSpellDuration(action) {
  const sustained = action?.activityProfile?.sustained === true
    || action?.item?.system?.duration?.sustained === true;
  if (!sustained) return null;
  const raw = action?.activityProfile?.duration ?? action?.item?.system?.duration?.value ?? "";
  return parseSpellDuration(raw, { sustained: true });
}

function sustainReminderHandlesCast(actor, action, message) {
  if (globalThis.game?.modules?.get?.("pf2e-sustain-reminder")?.active !== true) return false;
  // Sustain Reminder creates its effect in an async chat hook. Checking existing
  // effects here races that creation, so delegate only casts its hook can handle.
  const tokenActor = message?.token?.actor;
  return action?.item?.system?.duration?.sustained === true
    && systemFlags(message).origin?.type === "spell"
    && Boolean(tokenActor && (tokenActor === actor || (actor?.uuid && tokenActor.uuid === actor.uuid)));
}

async function createSustainedSpellEffect(actor, action, message) {
  // Assistant owns supported summons through async chat automation, whether or
  // not the draft preselected a creature. Leave their sustain reminders to it.
  if (summonsAssistantHandlesSpell(action) || sustainReminderHandlesCast(actor, action, message)) return null;
  const duration = sustainedSpellDuration(action);
  if (!duration || typeof actor?.createEmbeddedDocuments !== "function") return null;
  const worldTime = numeric(globalThis.game?.time?.worldTime, null);
  const initiative = numeric(globalThis.game?.combat?.combatant?.initiative, null);
  const data = buildSustainedSpellEffectData({ action, duration, worldTime, initiative });
  if (!data) return null;
  try {
    const created = await actor.createEmbeddedDocuments("Item", [data]);
    const effect = Array.isArray(created) ? created[0] : created;
    return effect?.uuid ?? null;
  } catch (_error) {
    return null;
  }
}

async function executeNativeItem({ actor, action, event }) {
  const item = action?.item;
  // A commander tactic goes through PF2e Commanderer when it is active: it picks responders and posts the order.
  const commanderOrder = await executeCommanderTactic(item, actor);
  if (commanderOrder) return commanderOrder;
  const entry = findSpellcastingEntry(actor, action);
  if (typeof entry?.cast === "function" && isPsiCantrip(item)) return castPsiCantrip({ actor, action, event, entry });
  if (typeof entry?.cast === "function") return castSpellFromEntry({ actor, action, event, entry, item });
  return executeNonSpellItem({ actor, action, event, item });
}

// The actor's amp toggles decide whether PF2e amps the cast (and spends the Focus Point), so they are
// set to what the step planned for the cast and put back after.
async function castPsiCantrip({ actor, action, event, entry }) {
  const amp = action?.psiAmp ?? null;
  if (amp && focusPointsLeft(actor) === false) return { spellCast: true, castFailed: true };
  const restore = await applyAmpForCast(actor, amp);
  try {
    // Toggling re-prepares the actor: read the spell again so the cast sees the amp.
    const item = actor?.items?.get?.(action?.item?.id) ?? action?.item;
    return await castSpellFromEntry({ actor, action: { ...action, item }, event, entry, item });
  } finally {
    await restore();
  }
}

async function castSpellFromEntry({ actor, action, event, entry, item }) {
  const spell = spellForPlannedActions(item, action);
  if (!spell) return { spellCast: true, castFailed: true, variantUnavailable: true };
  const resourceOk = spellCastResourceSufficient(actor, entry, item, action);
  let castMessage = null;
  let resolveCastMessage = null;
  const castMessagePromise = new Promise((resolve) => { resolveCastMessage = resolve; });
  const onCreate = (message) => {
    if (castMessage) return;
    if (messageMatchesCast(message, actor, item)) castMessage = message;
    if (castMessage) resolveCastMessage?.(castMessage);
  };
  const hookId = globalThis.Hooks?.on?.("createChatMessage", onCreate) ?? null;
  try {
    const returned = await pf2eRuntime.castSpell(entry, spell, {
      event,
      rank: action?.castRank ?? action?.rank,
      slotId: action?.slotId ?? action?.location,
    });
    if (!castMessage && returned && typeof returned === "object" && messageMatchesCast(returned, actor, item)) castMessage = returned;
    // The card can post well after cast() returns (seen live: 3 seconds, with other modules
    // wrapping the cast). Damage is rolled after it, so wait for it rather than roll first.
    if (!castMessage && hookId != null) castMessage = await waitForChatMessage(castMessagePromise, SPELL_CARD_WAIT_MS) ?? null;
  } finally {
    if (hookId != null) globalThis.Hooks?.off?.("createChatMessage", hookId);
  }
  return { spellCast: true, message: castMessage, castFailed: resourceOk === false, castSpell: spell };
}

async function executeNonSpellItem({ actor, action, event, item }) {
  if (typeof action?.generatedAction?.use === "function") return action.generatedAction.use({ event });
  if (typeof item?.use === "function") {
    const before = consumableUseSnapshot(item);
    const used = await item.use({ event });
    const consumableRevertOp = before ? await consumableRevertOpAfterUse(before, actor) : null;
    return consumableRevertOp ? { ...used, consumableRevertOp } : used;
  }
  if (typeof item?.consume === "function" && item.type === "consumable") {
    const before = consumableUseSnapshot(item);
    await item.consume();
    const consumableRevertOp = before ? await consumableRevertOpAfterUse(before, actor) : null;
    return consumableRevertOp ? { consumableRevertOp } : null;
  }
  if (typeof item?.cast === "function") return item.cast({ event, rank: action?.castRank ?? action?.rank });
  if (item?.isOfType?.("action", "feat") && item.uuid) {
    const macroResult = await pf2eRuntime.rollItem(item, event);
    if (macroResult) return macroResult;
  }
  if (typeof item?.toMessage === "function") return item.toMessage({}, { rollMode: globalThis.game?.settings?.get?.("core", "rollMode") });
  if (typeof item?.sheet?.render === "function") {
    await item.sheet.render(true);
    return { openedSheet: true };
  }
  return null;
}

export async function executeOpenItem({ actor, action, event }) {
  const frequencyBefore = frequencySnapshot(action?.item);
  const result = await executeNativeItem({ actor, action, event });
  if (result) {
    const frequencyRevertOp = await consumeFrequencyIfUnspent(frequencyBefore);
    return frequencyRevertOp ? { ...result, frequencyRevertOp } : result;
  }
  const uuid = action?.uuid ?? action?.sourceId;
  if (uuid && typeof globalThis.fromUuid === "function") {
    try {
      const document = await globalThis.fromUuid(uuid);
      if (typeof document?.sheet?.render === "function") {
        await document.sheet.render(true);
        return { openedSheet: true };
      }
    } catch (_error) {
      // Fall through to guidance if entry can't resolve.
    }
  }
  if (action?.item || uuid) return { opened: true };
  await createGuidance(action, actor);
  return { guidance: true };
}

// A spell that targets AC (Hand of the Apprentice, Ignition): its card only offers Attack buttons.
function isAttackSpell(spell) {
  if (spell?.type !== "spell") return false;
  const traits = spell.system?.traits?.value ?? [];
  return spell.system?.defense?.passive?.statistic === "ac" || (Array.isArray(traits) && traits.includes("attack"));
}

// Roll the attack the cast card offers, as its Attack / MAP buttons do. The card's own spell keeps
// the cast rank and variant. Returns the attack message's id, or null when there is nothing to roll.
async function rollSpellAttack({ action, nativeResult, event, attackNumber = 1 }) {
  const card = chatMessageFromResult(nativeResult);
  let spell = null;
  try { spell = card?.item ?? null; } catch (_error) { /* A deleted origin falls back to the planned spell. */ }
  if (typeof spell?.rollAttack !== "function") spell = action?.item ?? null;
  if (!isAttackSpell(spell) || typeof spell?.rollAttack !== "function") return null;
  const number = Math.max(1, Math.min(3, Number(attackNumber) || 1));
  // PF2e returns the roll, not its message: catch the attack card as it is posted, for undo.
  let attackMessageId = null;
  const hooks = globalThis.Hooks;
  const hookId = hooks?.on?.("createChatMessage", (message) => {
    const type = systemFlags(message)?.context?.type;
    if (!attackMessageId && message?.id !== card?.id && ["spell-attack-roll", "attack-roll"].includes(type)) {
      attackMessageId = message.id;
    }
  }) ?? null;
  try {
    await spell.rollAttack(event, number);
    return attackMessageId;
  } catch (error) {
    globalThis.console?.warn?.("pf2e-combater | Spell attack roll failed", error);
    return attackMessageId;
  } finally {
    if (hookId != null) hooks?.off?.("createChatMessage", hookId);
  }
}

function hasSpellDamage(spell) {
  const damage = spell?.system?.damage;
  return Boolean(damage && typeof damage === "object" && Object.keys(damage).length);
}

// Roll a cast spell's damage as its card's Roll Damage (Roll Healing) button does, so PF2e applies the caster's
// rules (Healing Hands rolls Heal's d8s as d10s). Returns null when PF2e can't roll it, so the
// caller rolls the formula instead; otherwise the damage message's id (null if the dialog was closed).
async function rollSpellDamage({ action, nativeResult, event }) {
  if (nativeResult?.spellCast !== true || damageWaitsForTrigger(action)) return null;
  if (action?.activityProfile?.damageScalesWithActions === true) return null;
  const card = chatMessageFromResult(nativeResult);
  let spell = null;
  try { spell = card?.item ?? null; } catch (_error) { /* A deleted origin falls back to the cast spell. */ }
  if (typeof spell?.rollDamage !== "function") spell = nativeResult?.castSpell ?? null;
  if (typeof spell?.rollDamage !== "function" || !hasSpellDamage(spell)) return null;
  let damageMessageId = null;
  const hooks = globalThis.Hooks;
  const hookId = hooks?.on?.("createChatMessage", (message) => {
    if (!damageMessageId && message?.id !== card?.id && systemFlags(message)?.context?.type === "damage-roll") {
      damageMessageId = message.id;
    }
  }) ?? null;
  try {
    await spell.rollDamage(event ?? {});
    return { messageId: damageMessageId };
  } catch (error) {
    globalThis.console?.warn?.("pf2e-combater | Spell damage roll failed", error);
    return damageMessageId ? { messageId: damageMessageId } : null;
  } finally {
    if (hookId != null) hooks?.off?.("createChatMessage", hookId);
  }
}

// The damage of the variant actually cast: Heal's 2-action version restores 1d8+8, not the base 1d8.
function actionForCastVariant(action, castSpell) {
  if (!castSpell || castSpell === action?.item) return action;
  const damageProfile = readDamageProfile(heightenedSpellForRank(castSpell, numeric(action?.castRank ?? action?.rank)));
  return damageProfile?.formula ? { ...action, damageProfile } : action;
}

export async function executeNativeAction({ actor, action, event, target = null, patch = {}, trackSustainedSpell = true, attackNumber = 1 }) {
  if (target?.tokens) setTokenTargets(target.tokens);
  else if (target?.token) setTarget(target.token);
  const slotBefore = spellSlotRevertOp(actor, action);
  const nativeResult = await executeOpenItem({ actor, action, event });
  const slotOp = finalizeSpellSlotRevertOp(actor, slotBefore);
  if (nativeResult?.spellCast === true && nativeResult?.castFailed === true) {
    const reason = nativeResult?.variantUnavailable
      ? t("Exec.SpellVariantUnavailable", "The planned spell variant is unavailable.")
      : (action?.unavailableReason || t("Exec.SpellNoSlot", "Spell could not be cast (no slot available)."));
    return {
      status: "failed",
      patch: executionPatch(patch, "failed", { error: reason }),
      error: reason,
      nativeResult,
    };
  }

  const sustainedEffectUuid = nativeResult?.spellCast === true && trackSustainedSpell
    ? await createSustainedSpellEffect(actor, action, nativeResult.message)
    : null;

  await flushPendingChat();
  const cardMessage = chatMessageFromResult(nativeResult);
  const cardTimestamp = Number(cardMessage?.timestamp);
  const attackMessageId = nativeResult?.spellCast === true || cardMessage
    ? await rollSpellAttack({ action, nativeResult, event, attackNumber })
    : null;
  // An attack spell's damage depends on the hit: like a Strike, it is rolled from the card after.
  const spellDamage = attackMessageId ? null : await rollSpellDamage({ action, nativeResult, event });
  const damageMessageIds = attackMessageId ? [] : spellDamage ? [spellDamage.messageId].filter(Boolean) : await rollActionDamageMessages({
    actor,
    action: actionForCastVariant(action, nativeResult?.castSpell),
    target,
    after: Number.isFinite(cardTimestamp) ? cardTimestamp : null,
    cardMessage,
  });
  let result = {
    status: "done",
    patch: executionPatch(patch, "done", {
      result: nativeResult?.opened ? t("Exec.OpenedAction", "Opened action.") : t("Exec.ExecutedAction", "Executed action."),
      revert: chatActionRevert(nativeResult, action, { target, slotOp }),
    }),
    nativeResult,
  };
  for (const damageMessageId of [...damageMessageIds].reverse()) {
    result = attachRevertOp(result, { kind: "chat", messageId: damageMessageId });
  }
  if (attackMessageId) result = attachRevertOp(result, { kind: "chat", messageId: attackMessageId });
  return attachRevertOp(result, sustainedEffectUuid ? { kind: "effect", effectUuid: sustainedEffectUuid } : null);
}
