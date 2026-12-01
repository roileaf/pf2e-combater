import { executeDraftStep } from "../../engine/action/executor.js";
import { contextActorDocument } from "../../engine/actor-context.js";
import { rollRecallKnowledge } from "../../engine/execution/recall-knowledge.js";
import { executionReadinessForStep } from "../../engine/execution/state.js";
import { resolveTarget } from "../../engine/execution/targets.js";
import { revertDraftExecution, revertDraftStep } from "../../engine/action/revert.js";
import { readSustainedSpellEntries } from "../../engine/sustained-spells.js";
import { promptRetchDc, promptRetchResult } from "../retch-decision.js";
import { chooseRecovery } from "../assisted-recovery.js";
import { recallKnowledgeAttemptState } from "../../rules/recall-knowledge.js";
import { requestRecallKnowledgeResolution, requestRetchDc, requestRetchResult } from "../../socket.js";
import { clearActionPreview } from "../action/preview.js";
import {
  promptRecallKnowledgeQuestion,
  resolveRecallKnowledgeRequest,
} from "../recall-knowledge.js";
import { isSustainAction, sustainedSpellDraftFields } from "./view-model.js";
import { t } from "../../i18n.js";
import { drawableSwapItems, heldSwapItems, swapItemById } from "../../engine/equipment-items.js";
import { promptSwapSelection } from "../../engine/execution/equipment.js";
import { recordTrackedExecution } from "../../state/action-tracker.js";
import { CARD_DIALOG_CLASS, cardPickerHtml, checkedValue } from "../card-picker.js";

function escapeHtml(value) {
  return foundry?.utils?.escapeHTML
    ? foundry.utils.escapeHTML(String(value ?? ""))
    : String(value ?? "");
}

export async function chooseSustainedSpellForStep(panel, step) {
  if (!panel._context || !step?.instanceId) return null;
  const entries = readSustainedSpellEntries(panel._context, undefined, panel._readActiveDraftPlan())
    .filter((entry) => entry.planned !== true && entry.sustained !== true);
  if (!entries.length) {
    globalThis.ui?.notifications?.warn?.(t("Notify.NoSustainNeeded", "No sustained spells need sustaining."));
    return null;
  }

  let selected = entries[0];
  if (entries.length > 1) {
    const dialog = globalThis.foundry?.applications?.api?.DialogV2;
    if (typeof dialog?.wait !== "function") {
      globalThis.ui?.notifications?.warn?.(t("Notify.ChooseSustainFirst", "Choose a spell from the Sustained spells section first."));
      return null;
    }
    const options = entries.map((entry, index) => ({
      value: entry.id, label: entry.name, img: entry.img ?? "", icon: "fa-wand-sparkles", tone: "blue", checked: index === 0,
      detail: entry.templateRefs?.length
        ? t("Dialog.SustainSpell.WithTemplate", "Sustained · area on the map")
        : t("Dialog.SustainSpell.Effect", "Sustained effect"),
    }));
    const choice = await dialog.wait({
      classes: [CARD_DIALOG_CLASS],
      position: { width: 440, height: "auto" },
      window: { title: t("Dialog.SustainSpell.Title", "Sustain a Spell"), icon: "fa-solid fa-hourglass-half" },
      content: `<div class="combater-card-dialog-body"><p>${escapeHtml(t("Dialog.SustainSpell.Content", "Choose which sustained spell to sustain."))}</p>${cardPickerHtml({ name: "sustainSpell", options })}</div>`,
      buttons: [
        { action: "ok", label: t("Dialog.SustainSpell.Confirm", "Sustain"), icon: "fa-solid fa-check", default: true, callback: (_event, button) => checkedValue(button.form, "sustainSpell") || "cancel" },
        { action: "cancel", label: t("Dialog.Cancel", "Cancel") },
      ],
      rejectClose: false,
    }).catch(() => "cancel");
    if (!choice || choice === "cancel") return null;
    selected = entries.find((entry) => entry.id === choice) ?? null;
    if (!selected) return null;
  }

  const current = panel._findActiveStep(step.instanceId) ?? step;
  const nextStep = panel._stepWithRetryReset(current, { sustainedSpell: sustainedSpellDraftFields(selected) });
  await panel._persistActiveDraftStep(nextStep);
  return {
    ...step,
    sustainedSpell: sustainedSpellDraftFields(selected),
  };
}

export async function choosePanelSwapItems(panel, instanceId) {
  if (!panel._context || !instanceId || !panel._canExecuteDraft()) return null;
  const step = panel._findActiveStep(instanceId) ?? panel._findDraftStep(instanceId);
  if (!step) return null;
  const context = panel._contextForDraftStep(instanceId) ?? panel._context;
  const actor = contextActorDocument(context, { allowActorFallback: true });
  const heldItems = heldSwapItems(actor);
  const drawableItems = drawableSwapItems(actor);
  if (!heldItems.length || !drawableItems.length) {
    globalThis.ui?.notifications?.warn?.(t("Exec.NoSwapItems", "Swap requires one held item and one worn item."));
    return null;
  }
  const selected = await promptSwapSelection(heldItems, drawableItems, step);
  if (!selected) return null;
  const heldItem = swapItemById(heldItems, selected.swapHeldItemId);
  const drawItem = swapItemById(drawableItems, selected.swapDrawItemId);
  if (!heldItem || !drawItem) return null;
  const current = panel._findActiveStep(instanceId) ?? step;
  const nextStep = panel._stepWithRetryReset(current, {
    swapHeldItemId: heldItem.id ?? heldItem._id ?? heldItem.uuid,
    swapDrawItemId: drawItem.id ?? drawItem._id ?? drawItem.uuid,
    swapHeldItemName: heldItem.name ?? "",
    swapDrawItemName: drawItem.name ?? "",
  });
  await panel._persistActiveDraftStep(nextStep);
  await panel.render({ force: true });
  return nextStep;
}

export async function executePanelDraftStep(panel, instanceId, event) {
  try {
    if (!panel._canExecuteDraft()) return;
    let step = panel._findDraftStep(instanceId);
    if (!panel._context || !step || step.executionStatus === "done") return;

    const action = step.action ?? step;
    if (isSustainAction(action) && !step.sustainedSpell) {
      step = await chooseSustainedSpellForStep(panel, step);
      if (!step) return;
    }

    const readiness = executionReadinessForStep(step, action);
    if (readiness.choices.length) {
      globalThis.ui?.notifications?.warn?.(readiness.warning || t("Notify.ResolveChoices", "Resolve required choices before executing."));
      return;
    }

    if (String(action?.slug ?? action?.id ?? "") === "recall-knowledge") {
      await resolvePanelRecallKnowledge(panel, step, action);
      return;
    }

    clearActionPreview();
    const result = await executeDraftStep({
      context: panel._contextForDraftStep(step.instanceId) ?? panel._context,
      step,
      action,
      event,
      choices: {
        swapHeldItemId: step.swapHeldItemId,
        swapDrawItemId: step.swapDrawItemId,
      },
    });
    await applyPanelExecutionResult(panel, step, result, event);
  } catch (error) {
    globalThis.console?.error?.("pf2e-combater | Execute step failed", error);
    globalThis.ui?.notifications?.error?.(t("Notify.ExecuteFailed", "Could not execute the step; see the console."));
  }
}

function recallKnowledgePayload(actor, target, question, messageId) {
  const targetActor = target?.token?.actor ?? target?.token?.document?.actor ?? null;
  return {
    actorUuid: actor?.uuid ?? null,
    actorName: actor?.name ?? "",
    targetActorUuid: targetActor?.uuid ?? null,
    targetName: targetActor?.name ?? target?.label ?? "",
    question: question?.id ?? "",
    ...(question?.bonus ? { bonusQuestion: question.bonus } : {}),
    messageId,
  };
}

export async function resolvePanelRecallKnowledge(panel, step, action) {
  const context = panel._contextForDraftStep(step.instanceId) ?? panel._context;
  const actor = contextActorDocument(context, { allowActorFallback: true });
  const target = resolveTarget(step, action, {});
  if (!actor || !target?.token) {
    globalThis.ui?.notifications?.warn?.(t(
      "RecallKnowledge.TargetRequired",
      "Choose a creature target before using Recall Knowledge.",
    ));
    return;
  }

  const targetActor = target.token?.actor ?? target.token?.document?.actor ?? null;
  const attemptState = recallKnowledgeAttemptState(actor, targetActor);
  if (attemptState.blocked) {
    globalThis.ui?.notifications?.warn?.(t(
      "RecallKnowledge.Blocked",
      "A failed Recall Knowledge check prevents further attempts against this creature.",
    ));
    return;
  }
  if (globalThis.game?.user?.isGM !== true && !globalThis.game?.users?.activeGM) {
    globalThis.ui?.notifications?.warn?.(t(
      "RecallKnowledge.GMUnavailable",
      "Recall Knowledge requires an active GM and socketlib.",
    ));
    return;
  }
  const question = await promptRecallKnowledgeQuestion({
    targetName: target.name ?? target.token?.name ?? "",
    targetActor,
    rollerActor: actor,
    attempt: (Number(attemptState.attempts) || 0) + 1,
  });
  if (!question) return;
  clearActionPreview();
  const rollResult = await rollRecallKnowledge({ actor, target: target.token, question: question.id });
  if (rollResult.status !== "done") {
    await applyPanelExecutionResult(panel, step, rollResult);
    return;
  }
  const payload = recallKnowledgePayload(actor, target, question, rollResult.messageId);
  if (!payload.actorUuid || !payload.targetActorUuid) {
    globalThis.ui?.notifications?.warn?.(t(
      "RecallKnowledge.DocumentsUnavailable",
      "Recall Knowledge actor or target is unavailable.",
    ));
    return;
  }

  let result;
  if (globalThis.game?.user?.isGM === true) {
    result = await resolveRecallKnowledgeRequest(payload);
  } else {
    globalThis.ui?.notifications?.info?.(t(
      "RecallKnowledge.WaitingGM",
      "Roll sent. Waiting for the GM to adjudicate Recall Knowledge.",
    ));
    await setPanelAwaitingGm(panel, step.instanceId, true);
    try {
      result = await requestRecallKnowledgeResolution(payload);
    } finally {
      await setPanelAwaitingGm(panel, step.instanceId, false);
    }
  }

  if (!result?.completed) {
    globalThis.ui?.notifications?.warn?.(result?.reason ?? t(
      "RecallKnowledge.GMUnavailable",
      "Recall Knowledge requires an active GM and socketlib.",
    ));
    return;
  }
  if (result.revealed > 0) {
    globalThis.ui?.notifications?.info?.(t(
      "RecallKnowledge.IntelRevealed",
      "GM added {count} Recall Knowledge fact(s) to Intel.",
      { count: result.revealed },
    ));
  }
  await applyPanelExecutionResult(panel, step, rollResult);
}

export function handlePanelExecutionChoice(panel, step, choice, event, result = null) {
  if (choice === "destination") {
    panel._chooseDestination(step.instanceId);
    return true;
  }
  if (choice === "target") {
    // Why a target is needed (its planned target is down) beats "Target a token first".
    panel._chooseTarget(step.instanceId, result?.reason ? { reason: result.reason } : {});
    return true;
  }
  if (choice === "area") {
    panel._chooseArea(step.instanceId);
    return true;
  }
  if (choice === "retch-dc") {
    providePanelRetchDc(panel, step, event);
    return true;
  }
  if (choice === "retch-result") {
    confirmPanelRetchResult(panel, step, event, result?.rolled ?? null);
    return true;
  }
  if (choice === "recovery-dc") {
    providePanelRecovery(panel, step, event, result?.recovery ?? null);
    return true;
  }
  return false;
}

// Assisted recovery: the helper picks the persistent damage, the GM sets the DC, then the step runs.
export async function providePanelRecovery(panel, step, event, recovery) {
  if (!recovery) return;
  try {
    const choice = await chooseRecovery({
      actorName: retchActorName(panel),
      recovery,
      onWaiting: (on) => setPanelAwaitingGm(panel, step.instanceId, on),
    });
    if (!choice) return;
    const result = await executeDraftStep({
      context: panel._contextForDraftStep(step.instanceId) ?? panel._context,
      step,
      action: step.action ?? step,
      event,
      choices: choice,
    });
    await applyPanelExecutionResult(panel, step, result, event);
  } catch (error) {
    globalThis.console?.error?.("pf2e-combater | Assisted recovery step failed", error);
    globalThis.ui?.notifications?.error?.(t("Notify.RecoveryFailed", "Assisted recovery could not be resolved; see the console."));
  }
}

export function retchActorName(panel) {
  return panel._context?.actor?.name ?? panel._context?.combatant?.name ?? null;
}

export async function setPanelAwaitingGm(panel, instanceId, on) {
  if (!instanceId) return;
  const before = panel._awaitingGm.has(instanceId);
  if (on) panel._awaitingGm.add(instanceId);
  else panel._awaitingGm.delete(instanceId);
  if (panel._awaitingGm.has(instanceId) !== before) await panel.render({ force: true });
}

export async function providePanelRetchDc(panel, step, event) {
  try {
    const actorName = retchActorName(panel);
    let dc;
    if (game?.user?.isGM === true) {
      dc = await promptRetchDc({ actorName });
    } else {
      globalThis.ui?.notifications?.info?.(t("Notify.WaitingRetchDcGM", "Waiting for the GM to set the Retch save DC."));
      await setPanelAwaitingGm(panel, step.instanceId, true);
      try {
        dc = await requestRetchDc({ actorName });
      } finally {
        await setPanelAwaitingGm(panel, step.instanceId, false);
      }
      if (dc == null) dc = await promptRetchDc({ actorName });
    }
    if (!Number.isFinite(dc)) return;
    const result = await executeDraftStep({
      context: panel._contextForDraftStep(step.instanceId) ?? panel._context,
      step,
      action: step.action ?? step,
      event,
      choices: { dc },
    });
    await applyPanelExecutionResult(panel, step, result, event);
  } catch (error) {
    globalThis.console?.error?.("pf2e-combater | Retch DC step failed", error);
    globalThis.ui?.notifications?.error?.(t("Notify.RetchFailed", "Retch could not be resolved; see the console."));
  }
}

export async function confirmPanelRetchResult(panel, step, event, rolled) {
  try {
    const actorName = retchActorName(panel);
    let decision;
    if (game?.user?.isGM === true) {
      decision = await promptRetchResult({ actorName, rolled });
    } else {
      globalThis.ui?.notifications?.info?.(t("Notify.WaitingRetchGM", "Waiting for the GM to judge your Retch save."));
      await setPanelAwaitingGm(panel, step.instanceId, true);
      try {
        decision = await requestRetchResult({ actorName, rolled });
      } finally {
        await setPanelAwaitingGm(panel, step.instanceId, false);
      }
      if (decision === null) decision = await promptRetchResult({ actorName, rolled });
    }
    if (!decision) return;
    const result = await executeDraftStep({
      context: panel._contextForDraftStep(step.instanceId) ?? panel._context,
      step,
      action: step.action ?? step,
      event,
      choices: { retchSucceeded: decision.succeeded === true, retchCritical: decision.critical === true },
    });
    await applyPanelExecutionResult(panel, step, result, event);
  } catch (error) {
    globalThis.console?.error?.("pf2e-combater | Retch result step failed", error);
    globalThis.ui?.notifications?.error?.(t("Notify.RetchFailed", "Retch could not be resolved; see the console."));
  }
}

export async function applyPanelExecutionResult(panel, step, result, event) {
  if (result?.status === "needs-choice") {
    handlePanelExecutionChoice(panel, step, result.choices?.[0], event, result);
    return;
  }
  if (!result || result.status === "cancelled") return;
  if (!panel._context || !step?.instanceId) return;

  const current = panel._findActiveStep(step.instanceId) ?? step;
  await recordTrackedExecution(panel._contextForDraftStep?.(step.instanceId) ?? panel._context, step, result);
  await panel._persistActiveDraftStep({ ...current, ...(result.patch ?? {}) });
  clearActionPreview();
  if (result.status === "failed" && result.error) globalThis.ui?.notifications?.warn?.(result.error);
  await panel.refresh("action-execution");
}

export async function revertPanelDraftStep(panel, instanceId) {
  if (!panel._canExecuteDraft() || !panel._context) return;
  const current = panel._findActiveStep(instanceId);
  if (!current || current?.execution?.status !== "done") return;
  const result = await revertDraftStep({
    context: panel._contextForDraftStep(instanceId) ?? panel._context,
    step: current,
  });
  await panel._persistActiveDraftStep({ ...current, ...(result.patch ?? {}) });
  clearActionPreview();
  for (const warning of result.warnings ?? []) globalThis.ui?.notifications?.warn?.(warning);
  await panel.refresh("action-execution");
}

export async function resetPanelExecution(panel) {
  if (!panel._canExecuteDraft() || !panel._context) return;
  const { draft, warnings } = await revertDraftExecution({
    context: panel._context,
    draft: panel._readActiveDraftPlan(),
    contextForStep: (step) => panel._contextForDraftStep(step?.instanceId) ?? panel._context,
  });
  await panel._writeActiveDraftPlan(draft);
  for (const warning of warnings ?? []) globalThis.ui?.notifications?.warn?.(warning);
  await panel.refresh("action-execution");
}
