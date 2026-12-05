import { MODULE_ID } from "../../constants.js";
import { runBrowserPicks } from "../../settings.js";
import { autoFillHiddenFromPlayers } from "./auto-fill-access.js";
import { executionReadinessForStep } from "../../engine/execution/state.js";
import { centerFlanksTarget } from "../../readers/positional/flank-reader.js";
import {
  actionBuilderKey,
  builderAtomicActionsForStep,
  computeAreaMarker,
  isUnreachableStrikeStep,
  projectContextForDraftDestination,
  resolveBuilderAction,
} from "../../engine/action/builder/index.js";
import { requiresDestinationForAction, requiresTargetForAction } from "../../engine/action/requirements.js";
import { currentTargetSelection, executeDraftStep, plannedTargetSelection, setTokenTargets } from "../../engine/action/executor.js";
import { revertDraftStep } from "../../engine/action/revert.js";
import { executionPatch } from "../../engine/execution/results.js";
import { buildCandidates } from "../../engine/candidates.js";
import { bestTurnPlan, buildTurnPlans } from "../../engine/planner.js";
import { withTurnIntent } from "../../engine/planner/turn-intent.js";
import { swapDraftSteps } from "../../engine/draft-reorder.js";
import { reorderActionFavorite, toggleActionFavorite } from "../../state/action-favorites.js";
import { readCombatContext } from "../../state/combat-context.js";
import { trackedActionContext } from "../../state/action-tracker.js";
import {
  hasSharedDraftPlan,
  readDraftPlan,
  readSharedDraftPlan,
  sharedDraftPlanKey,
  writeDraftPlan,
  writeSharedDraftPlan,
  upsertDraftStep,
  draftListForInstance,
  writeSharedDraftPlanActorFlag,
  sharedDraftPlanUnchanged,
} from "../../state/draft-plans.js";
import { actorStrikeOptions, bestReadyStrike } from "../../readers/action/reader.js";
import { nextAmp } from "../../readers/psi-cantrips.js";
import { actorMovementOptions, readActorSpeed } from "../../readers/actor-profile.js";
import { shareDraftPlan } from "../../socket.js";
import { clearActionPreview, showActionPreview } from "../action/preview.js";
import { showHoverGhost, showMovementPreview, recommendedMovementOptionsForStep } from "../movement-preview.js";
import { chooseDestination } from "../destination-picker.js";
import { bestAutoFillPlan, nextAutoFillPlan, previousAutoFillPlan, selectDisplayPlan } from "../plan-selection.js";
import { contextWithCurrentAutoFillTargets, currentAutoFillTargetKey } from "./auto-fill-context.js";
import { cancelPanelPickers } from "./picker-workflow.js";
import { recordPreferenceEdit } from "../../state/preference-profile.js";
import {
  autoFillAppliesProne,
  autoFillStrideOverSpeed,
  autoFillTargetCenter,
  draftForAutoFillGap,
  draftStepId,
  findProjectedDraftAction,
  hasLockedDraftSteps,
  isBasicAutoFillMove,
  isRedundantAutoFillMove,
  strideImprovesPosition,
  strideStepTowardPlannedTarget,
} from "./draft-helpers.js";
import {
  executionStatus,
  markManualDraft,
  stepMovementAction,
  sustainedSpellDraftFields,
} from "./view-model.js";
import {
  mergeMovementOptions,
  minionStepKey,
  minionStepName,
  normalizeMovementOptions,
  uniqueMinionStepNames,
} from "./minion-step-helpers.js";
import { t } from "../../i18n.js";
import { nextTacticalRouteMode, tacticalRouteModeForStep } from "../../rules/tactical-routes.js";
import { withResourceHorizon } from "../../rules/resource-horizon.js";

// Reads/writes route to the shared draft when the GM is editing or executing a player plan;
// otherwise they use the local per-user draft.
export function readPanelActiveDraftPlan(panel) {
  if (panel._gmExecuteMode !== true) return readDraftPlan(panel._context);
  const sharedDraft = readSharedDraftPlan(panel._context);
  return hasSharedDraftPlan(sharedDraft) ? sharedDraft : (panel._sharedDraftSeed ?? sharedDraft);
}

export async function persistPanelActiveDraftStep(panel, step, listKey) {
  const targetList = listKey ?? draftListForInstance(panel._readActiveDraftPlan(), step.instanceId);
  if (panel._gmExecuteMode === true) {
    const draft = panel._readActiveDraftPlan();
    const list = [...(draft[targetList] ?? [])];
    const index = list.findIndex((entry) => entry.instanceId === step.instanceId);
    if (index >= 0) list[index] = step;
    else list.push(step);
    await panel._writeActiveSharedDraft({ ...draft, [targetList]: list });
    return;
  }
  upsertDraftStep(panel._context, step, targetList);
  await panel._syncDraftToGM();
}

export async function writePanelActiveDraftPlan(panel, draft) {
  if (panel._gmExecuteMode === true) {
    await panel._writeActiveSharedDraft(draft);
    return;
  }
  writeDraftPlan(panel._context, draft);
  await panel._syncDraftToGM();
}

// Preserve the player's ownership fields; only the steps / execution state changes.
export async function writePanelActiveSharedDraft(panel, draft) {
  const sharedDraft = writeSharedDraftPlan(panel._context, draft);
  panel._sharedDraftSeed = sharedDraft;
  await writeSharedDraftPlanActorFlag(panel._context, sharedDraft, { suppressRefresh: true });
}

function minionPlanDraftFields(action) {
  return action?.activityProfile?.minionPlan
    ? { activityProfile: { minionPlan: action.activityProfile.minionPlan } }
    : {};
}

function isMinionBrowseAction(action) {
  return action?.source === "minion-action" || action?.activityProfile?.minionBrowseAction === true;
}


function fallbackMinionActionOptions() {
  return [
    t("MinionPlan.Stride", "Stride"),
    t("MinionPlan.Seek", "Seek"),
    t("MinionPlan.Stand", "Stand"),
    t("MinionPlan.Leap", "Leap"),
    t("MinionPlan.DropProne", "Drop Prone"),
  ];
}

export function minionPlanActionOptions(plan) {
  return uniqueMinionStepNames([
    ...(Array.isArray(plan?.actionOptions) ? plan.actionOptions : []),
    ...(Array.isArray(plan?.steps) ? plan.steps : []),
    ...fallbackMinionActionOptions(),
  ]);
}

function minionPlanLabel(plan, steps) {
  const minion = String(plan?.minionName ?? t("MinionPlan.Minion", "Companion")).trim()
    || t("MinionPlan.Minion", "Companion");
  const stepText = steps.join(" -> ");
  const target = String(plan?.targetName ?? "").trim();
  return target
    ? t("MinionPlan.Label", "{minion}: {steps} vs {target}", { minion, steps: stepText, target })
    : t("MinionPlan.LabelNoTarget", "{minion}: {steps}", { minion, steps: stepText });
}

function minionBrowseActionName(action) {
  return String(action?.minionActionName ?? action?.activityProfile?.minionActionName ?? "").trim();
}

function minionBrowseActionBudget(action, plan = action?.activityProfile?.minionPlan) {
  const value = Number(plan?.actionBudget ?? action?.minionActionBudget ?? action?.activityProfile?.minionActionBudget ?? 2);
  return Math.max(1, Math.min(3, Number.isFinite(value) ? Math.round(value) : 2));
}

function sameMinionPlan(left, right) {
  const leftId = String(left?.minionId ?? "");
  const rightId = String(right?.minionId ?? "");
  if (leftId && rightId) return leftId === rightId;
  const leftName = String(left?.minionName ?? "").trim().toLowerCase();
  const rightName = String(right?.minionName ?? "").trim().toLowerCase();
  return Boolean(leftName && rightName && leftName === rightName);
}

function findMinionCommandDraftStep(draft, action) {
  const plan = action?.activityProfile?.minionPlan;
  if (!plan) return null;
  const steps = Array.isArray(draft?.steps) ? draft.steps : [];
  for (let index = 0; index < steps.length; index += 1) {
    const step = steps[index];
    const stepPlan = minionPlanFromStep(step);
    if (sameMinionPlan(stepPlan, plan)) return { index, step, plan: stepPlan };
  }
  return null;
}

function minionPlanWithAddedAction(plan, actionName, actionBudget) {
  const steps = [
    ...(Array.isArray(plan?.steps) ? plan.steps.map((step) => minionStepName(step)).filter(Boolean) : []),
    actionName,
  ];
  const existingStates = Array.isArray(plan?.stepStates) ? plan.stepStates : [];
  const stepStates = steps.map((_step, index) => existingStates[index] ?? {});
  const next = {
    ...(plan ?? {}),
    actionBudget,
    steps,
    stepStates,
    actionOptions: minionPlanActionOptions({ ...(plan ?? {}), steps }),
  };
  return {
    ...next,
    label: minionPlanLabel(next, steps),
  };
}

function commandActionForMinionBrowse(action) {
  const command = action?.minionCommandAction ?? action;
  return {
    ...command,
    key: action?.minionCommandKey ?? command?.key ?? actionBuilderKey(command),
    baseKey: action?.minionCommandKey ?? command?.baseKey ?? actionBuilderKey(command),
    name: command?.name ?? t("MinionPlan.CommandAction", "Command Companion"),
    slug: "command-an-animal",
    source: command?.source === "minion-action" ? "generic" : command?.source,
    actionCost: command?.actionCost ?? 1,
    cost: command?.cost ?? 1,
  };
}

async function addPanelMinionBrowseAction(panel, action) {
  const actionName = minionBrowseActionName(action);
  const plan = action?.activityProfile?.minionPlan;
  if (!actionName || !plan) return;
  const draft = panel._readActiveDraftPlan();
  const existing = findMinionCommandDraftStep(draft, action);
  if (existing) {
    const actionBudget = minionBrowseActionBudget(action, existing.plan);
    if ((existing.plan?.steps?.length ?? 0) >= actionBudget) {
      globalThis.ui?.notifications?.warn?.(t("MinionPlan.NoActionsLeft", "Companion has no actions left."));
      return;
    }
    const nextSteps = [...(draft.steps ?? [])];
    nextSteps[existing.index] = stepWithMinionPlan(
      existing.step,
      minionPlanWithAddedAction(existing.plan, actionName, actionBudget),
    );
    await panel._writeActiveDraftPlan(markManualDraft({ ...draft, steps: nextSteps }));
    clearActionPreview();
    await panel.render({ force: true });
    return;
  }

  if (action.overBudget) {
    globalThis.ui?.notifications?.warn?.(action.disabledReason || t("Notify.NotEnoughActions", "Not enough actions remaining."));
    return;
  }

  const commandAction = commandActionForMinionBrowse(action);
  const actionBudget = minionBrowseActionBudget(action, plan);
  const minionPlan = minionPlanWithAddedAction({ ...plan, steps: [] }, actionName, actionBudget);
  await panel._writeActiveDraftPlan(markManualDraft({
    ...draft,
    steps: [
      ...(draft.steps ?? []),
      {
        instanceId: draftStepId(),
        actionKey: commandAction.key,
        name: commandAction.name,
        actionCost: commandAction.actionCost ?? commandAction.cost ?? 1,
        requiresDestination: false,
        activityProfile: { minionPlan },
      },
    ],
  }));
  clearActionPreview();
  await panel.render({ force: true });
}

export function cycleMinionPlanStep(plan, stepIndex, direction = 1) {
  if (!plan || !Array.isArray(plan.steps) || !plan.steps.length) return plan;
  const index = Number(stepIndex);
  if (!Number.isInteger(index) || index < 0 || index >= plan.steps.length) return plan;
  const options = minionPlanActionOptions(plan);
  if (options.length <= 1) return plan;
  const steps = plan.steps.map((step) => minionStepName(step));
  const current = minionStepKey(plan.steps[index], steps[index]);
  const currentIndex = Math.max(0, options.findIndex((option) => minionStepKey(option, option) === current));
  const offset = direction < 0 ? -1 : 1;
  const nextIndex = (currentIndex + offset + options.length) % options.length;
  const nextSteps = [...steps];
  nextSteps[index] = options[nextIndex];
  const stepStates = [...minionPlanStepStates(plan)];
  stepStates[index] = {};
  return {
    ...plan,
    steps: nextSteps,
    stepStates,
    label: minionPlanLabel(plan, nextSteps),
  };
}

function stepWithMinionPlan(step, minionPlan) {
  const activityProfile = { ...(step?.activityProfile ?? {}), minionPlan };
  return {
    ...step,
    activityProfile,
    action: step?.action
      ? {
        ...step.action,
        activityProfile: { ...(step.action.activityProfile ?? {}), minionPlan },
      }
      : step?.action,
  };
}

function numeric(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function minionPlanFromStep(step) {
  return step?.activityProfile?.minionPlan ?? step?.action?.activityProfile?.minionPlan ?? null;
}

function targetNameFromLabel(label) {
  return String(label ?? "").replace(/^Target:\s*/i, "").trim();
}

function minionPlanWithTarget(plan, selection) {
  const targetTokenIds = Array.from(new Set(selection.targetTokenIds ?? [])).filter(Boolean);
  const targetName = targetNameFromLabel(selection.targetLabel);
  const next = {
    ...plan,
    targetId: targetTokenIds[0] ?? null,
    targetTokenIds,
    targetName,
  };
  return {
    ...next,
    label: minionPlanLabel(next, next.steps ?? []),
  };
}

function minionPlanStepStates(plan) {
  return Array.isArray(plan?.stepStates) ? plan.stepStates : [];
}

function minionPlanStepState(plan, index) {
  return minionPlanStepStates(plan)[index] ?? {};
}

function minionPlanWithStepState(plan, index, patch) {
  if (!plan || !Number.isInteger(index) || index < 0) return plan;
  const stepStates = [...minionPlanStepStates(plan)];
  stepStates[index] = { ...(stepStates[index] ?? {}), ...(patch ?? {}) };
  return { ...plan, stepStates };
}

function minionStepInstanceId(plan, index) {
  return `${plan?.minionId ?? "minion"}-${index}`;
}

async function persistMinionPlanStepState(panel, step, plan, index, patch) {
  const nextPlan = minionPlanWithStepState(plan, index, patch);
  await panel._persistActiveDraftStep(stepWithMinionPlan(step, nextPlan));
  return nextPlan;
}

export async function choosePanelMinionTarget(panel, instanceId) {
  if (!panel._canExecuteDraft()) return;
  if (!panel._context || !instanceId) return;
  const step = panel._findActiveStep(instanceId) ?? panel._findDraftStep(instanceId);
  const minionPlan = minionPlanFromStep(step);
  if (!step || !minionPlan) return;
  const selection = currentTargetSelection();
  if (!selection.targetTokenIds.length) {
    globalThis.ui?.notifications?.warn?.(t("Notify.TargetFirst", "Target a token in Foundry first."));
    return;
  }
  await panel._persistActiveDraftStep(stepWithMinionPlan(step, minionPlanWithTarget(minionPlan, selection)));
  await panel.render({ force: true });
}

function canvasTokens() {
  return Array.from(globalThis.canvas?.tokens?.placeables ?? []).filter(Boolean);
}

function tokenDocument(token) {
  return token?.document ?? token;
}

function tokenIdMatches(token, id) {
  const document = tokenDocument(token);
  const wanted = String(id ?? "");
  return Boolean(wanted) && [token?.id, token?.uuid, document?.id, document?.uuid].some((value) => String(value ?? "") === wanted);
}

function tokenForId(id) {
  return canvasTokens().find((token) => tokenIdMatches(token, id)) ?? null;
}

function minionTokenForPlan(plan) {
  return tokenForId(plan?.minionId);
}

function targetTokenForPlan(plan) {
  const ids = [
    ...(Array.isArray(plan?.targetTokenIds) ? plan.targetTokenIds : []),
    plan?.targetId,
  ].filter(Boolean);
  for (const id of ids) {
    const token = tokenForId(id);
    if (token) return token;
  }
  return null;
}

function actorSpeed(actor) {
  return readActorSpeed(actor);
}

function minionMovementOptions(plan, actor) {
  const planned = normalizeMovementOptions(plan?.movementOptions);
  const live = normalizeMovementOptions(actorMovementOptions(actor));
  return mergeMovementOptions(planned, live);
}

function movementSpeed(options, action) {
  const speed = Number(options.find((option) => option.action === action)?.speed);
  return Number.isFinite(speed) && speed > 0 ? speed : null;
}

function minionStepMovementAction(plan, index, actor) {
  const options = minionMovementOptions(plan, actor);
  const state = minionPlanStepState(plan, index);
  const requested = String(state?.movementAction ?? "").trim().toLowerCase();
  if (requested && options.some((option) => option.action === requested)) return requested;
  return options.find((option) => option.action === "walk")?.action ?? options[0]?.action ?? "walk";
}

function minionMovementFeet(actionName, actor, movementAction = "walk", movementOptions = []) {
  const action = String(actionName ?? "").trim().toLowerCase();
  if (action === "step") return 5;
  if (action === "leap") return 10;
  if (action === "stride") return movementSpeed(movementOptions, movementAction) ?? actorSpeed(actor);
  return 0;
}

function minionMovementAction(stepName, actor, movementAction = null, movementOptions = null) {
  const action = String(stepName ?? "").trim();
  const slug = action.toLowerCase();
  const options = minionMovementOptions({ movementOptions }, actor);
  const selectedMovement = slug === "stride"
    ? (options.some((option) => option.action === movementAction) ? movementAction : options[0]?.action ?? "walk")
    : null;
  const movementDistance = minionMovementFeet(action, actor, selectedMovement ?? "walk", options);
  if (movementDistance <= 0) return null;
  return {
    id: `minion-${slug}`,
    name: action,
    slug,
    source: "movement",
    role: "movement",
    actionCost: 1,
    requiresDestination: true,
    movementDistance,
    ...(selectedMovement ? { movementAction: selectedMovement } : {}),
    activityProfile: { includes: [slug], minionSubAction: true },
  };
}

function minionExecutionContext(panel, plan, token, actor) {
  return {
    ...(panel._context ?? {}),
    actor,
    token: { ...(tokenDocument(token) ?? {}), id: tokenDocument(token)?.id ?? token?.id },
    combat: false,
    combatant: null,
  };
}

export function minionPlanStepPreview(panel, instanceId, stepIndex) {
  const index = Number(stepIndex);
  const ownerStep = panel?._findActiveStep?.(instanceId) ?? panel?._findDraftStep?.(instanceId);
  const minionPlan = minionPlanFromStep(ownerStep);
  const stepName = Array.isArray(minionPlan?.steps) && Number.isInteger(index) ? minionPlan.steps[index] : null;
  const minion = minionTokenForPlan(minionPlan);
  const actor = minion?.actor ?? tokenDocument(minion)?.actor;
  const movementOptions = minionMovementOptions(minionPlan, actor);
  const movementAction = minionStepMovementAction(minionPlan, index, actor);
  const action = minionMovementAction(stepName, actor, movementAction, movementOptions);
  if (!ownerStep || !minionPlan || !stepName || !minion || !actor || !action) return null;

  const state = minionPlanStepState(minionPlan, index);
  const previewStep = {
    ...action,
    destination: state.destination,
    movementPlan: state.movementPlan,
    ...(Number.isFinite(Number(state.elevation)) ? { plannedElevation: Number(state.elevation) } : {}),
    requiresDestination: true,
  };
  return {
    context: minionExecutionContext(panel, minionPlan, minion, actor),
    step: previewStep,
    skipMovement: state.execution?.status === "done",
  };
}

export function showPanelMinionActionPreview(panel, instanceId, stepIndex) {
  if (panel?._destinationPicker || panel?._areaPicker) return null;
  const preview = minionPlanStepPreview(panel, instanceId, stepIndex);
  if (!preview) return null;
  return showActionPreview(preview.context, preview.step, { skipMovement: preview.skipMovement });
}

function normalizedMinionActionName(value) {
  return String(value ?? "").trim().toLowerCase();
}

function isFamiliarAttackRollAction(stepName) {
  const name = normalizedMinionActionName(stepName);
  return name === normalizedMinionActionName(t("MinionPlan.AttackRoll", "Attack Roll"))
    || name === "familiar attack roll";
}

function isRelevantRollEvent(event) {
  return !!event && typeof event === "object"
    && "ctrlKey" in event && "metaKey" in event && "shiftKey" in event;
}

function familiarAttackRollParams(event) {
  const skipDefault = !globalThis.game?.user?.settings?.showCheckDialogs;
  if (!isRelevantRollEvent(event)) return { skipDialog: skipDefault };
  const params = { skipDialog: event.shiftKey ? !skipDefault : skipDefault };
  if (event.ctrlKey || event.metaKey) params.messageMode = globalThis.game?.user?.isGM ? "gm" : "blind";
  return params;
}

async function callRoller(owner, fn, params) {
  if (typeof fn !== "function") return false;
  await fn.call(owner, params);
  return true;
}

async function rollFamiliarAttack(actor, event = null) {
  if (String(actor?.type ?? "").toLowerCase() !== "familiar") return false;
  const params = familiarAttackRollParams(event);
  const statistic = actor?.attackStatistic ?? actor?.system?.attackStatistic ?? actor?.system?.attack ?? null;
  return await callRoller(statistic, statistic?.roll, params)
    || await callRoller(statistic?.check, statistic?.check?.roll, params)
    || await callRoller(actor, actor?.rollAttack, params);
}

async function executeMinionMovement(panel, plan, stepName, stepIndex, event = null) {
  const minion = minionTokenForPlan(plan);
  const actor = minion?.actor ?? tokenDocument(minion)?.actor;
  if (!minion || !actor) return false;
  const state = minionPlanStepState(plan, Number(stepIndex));
  const movementOptions = minionMovementOptions(plan, actor);
  const movementAction = minionStepMovementAction(plan, Number(stepIndex), actor);
  const action = minionMovementAction(stepName, actor, movementAction, movementOptions);
  if (!action) return false;
  const result = await executeDraftStep({
    context: minionExecutionContext(panel, plan, minion, actor),
    step: {
      ...state,
      instanceId: minionStepInstanceId(plan, Number(stepIndex)),
      action,
      actionCost: 1,
      requiresDestination: true,
    },
    action,
    event,
  });
  return { handled: true, result };
}

async function executeMinionStrike(panel, plan, stepName, event = null) {
  const minion = minionTokenForPlan(plan);
  const target = targetTokenForPlan(plan);
  const actor = minion?.actor ?? tokenDocument(minion)?.actor;
  if (!minion || !target || !actor) return false;
  const context = minionExecutionContext(panel, plan, minion, actor);
  const strike = actorStrikeOptions(actor, {
    ...context,
    actor,
    token: minion,
  }).find((option) => String(option?.name ?? "").trim().toLowerCase() === String(stepName ?? "").trim().toLowerCase());
  const targetId = tokenDocument(target)?.id ?? target?.id;
  if (!strike) {
    if (!isFamiliarAttackRollAction(stepName)) return false;
    setTokenTargets([target]);
    const rolled = await rollFamiliarAttack(actor, event);
    return rolled
      ? { handled: true, result: { status: "done", patch: executionPatch({}, "done") } }
      : false;
  }
  const result = await executeDraftStep({
    context,
    step: {
      targetTokenIds: [targetId].filter(Boolean),
      targetLabel: target?.name ? t("Label.Target", "Target: {name}", { name: target.name }) : "",
      targetSelection: "manual",
    },
    action: strike,
    event,
  });
  return { handled: true, result };
}

async function applyMinionPlanStepResult(panel, step, plan, stepIndex, execution, event = null) {
  if (!execution?.handled) return false;
  const result = execution.result;
  if (result?.status === "needs-choice") {
    if (result.choices?.includes("destination")) {
      choosePanelMinionDestination(panel, step.instanceId, stepIndex);
      return true;
    }
    if (result.choices?.includes("target")) {
      await choosePanelMinionTarget(panel, step.instanceId);
      return true;
    }
  }
  if (!result || result.status === "cancelled") return true;
  await persistMinionPlanStepState(panel, step, plan, stepIndex, result.patch ?? {});
  clearActionPreview();
  if (result.status === "failed" && result.error) globalThis.ui?.notifications?.warn?.(result.error);
  await panel.render({ force: true });
  return true;
}

export async function executePanelMinionPlanStep(panel, instanceId, stepIndex, event = null) {
  if (!panel._canExecuteDraft()) return;
  if (!panel._context || !instanceId) return;
  const step = panel._findActiveStep(instanceId) ?? panel._findDraftStep(instanceId);
  const minionPlan = minionPlanFromStep(step);
  const index = Number(stepIndex);
  const stepName = Array.isArray(minionPlan?.steps) && Number.isInteger(index) ? minionPlan.steps[index] : null;
  if (!step || !minionPlan || !stepName) return;
  if (minionPlanStepState(minionPlan, index)?.execution?.status === "done") return;
  const moved = await executeMinionMovement(panel, minionPlan, stepName, index, event);
  if (await applyMinionPlanStepResult(panel, step, minionPlan, index, moved, event)) return;
  const struck = await executeMinionStrike(panel, minionPlan, stepName, event);
  if (await applyMinionPlanStepResult(panel, step, minionPlan, index, struck, event)) return;
  globalThis.ui?.notifications?.warn?.(t("MinionPlan.UnsupportedExecute", "This minion action still needs manual handling."));
}

export function choosePanelMinionDestination(panel, instanceId, stepIndex) {
  if (!panel._canExecuteDraft()) return;
  if (!panel._context || !instanceId) return;
  const index = Number(stepIndex);
  const step = panel._findActiveStep(instanceId) ?? panel._findDraftStep(instanceId);
  const minionPlan = minionPlanFromStep(step);
  const stepName = Array.isArray(minionPlan?.steps) && Number.isInteger(index) ? minionPlan.steps[index] : null;
  const minion = minionTokenForPlan(minionPlan);
  const actor = minion?.actor ?? tokenDocument(minion)?.actor;
  const movementOptions = minionMovementOptions(minionPlan, actor);
  const movementAction = minionStepMovementAction(minionPlan, index, actor);
  const action = minionMovementAction(stepName, actor, movementAction, movementOptions);
  if (!step || !minionPlan || !action || !minion || !actor) return;
  const pickerId = `${instanceId}:minion:${index}`;
  if (panel._destinationPicker?.instanceId === pickerId) {
    cancelPanelPickers(panel);
    clearActionPreview();
    return;
  }
  cancelPanelPickers(panel);
  const context = minionExecutionContext(panel, minionPlan, minion, actor);
  const previewStep = (preview = {}) => ({
    ...action,
    ...(preview.destination ? { destination: preview.destination } : {}),
    ...(preview.movementPlan ? { movementPlan: preview.movementPlan } : {}),
    ...(Number.isFinite(preview.elevation) ? { plannedElevation: preview.elevation } : {}),
    requiresDestination: true,
  });
  panel._destinationPicker = { instanceId: pickerId, native: false, minion: true, context, action };
  const picker = chooseDestination({
    context,
    action,
    enableWaypoints: true,
    onPreview: (destination, metadata = {}) => {
      if (metadata.hoverOnly) {
        showHoverGhost(context, {
          ...action,
          ...(metadata.movementPlan ? { movementPlan: metadata.movementPlan } : {}),
          requiresDestination: true,
        }, destination);
        return;
      }
      const preview = {
        destination,
        movementPlan: metadata.movementPlan ?? null,
        elevation: metadata.elevation,
      };
      panel._destinationPicker = {
        ...(panel._destinationPicker ?? {}),
        instanceId: pickerId,
        native: false,
        minion: true,
        context,
        action,
        preview,
      };
      showMovementPreview(context, previewStep(preview));
    },
    onCancel: () => {
      panel._destinationPicker = null;
      clearActionPreview();
    },
    onChoose: async (destination, metadata = {}) => {
      const current = panel._findActiveStep(instanceId) ?? step;
      const currentPlan = minionPlanFromStep(current) ?? minionPlan;
      const state = minionPlanStepState(currentPlan, index);
      await persistMinionPlanStepState(panel, current, currentPlan, index, {
        ...state,
        destination,
        ...(metadata.movementPlan ? { movementPlan: metadata.movementPlan } : {}),
        execution: state.execution?.status === "failed" ? { status: "pending" } : state.execution,
      });
      panel._destinationPicker = null;
      clearActionPreview();
      await panel.render({ force: true });
    },
  });
  if (!picker) {
    panel._destinationPicker = null;
    clearActionPreview();
    globalThis.ui?.notifications?.warn?.(t("Notify.NoDestinationPicker", "Canvas destination picker is not available."));
    return;
  }
  panel._destinationPicker = { instanceId: pickerId, native: picker.native === true, minion: true, context, action };
  if (!picker.native) showMovementPreview(context, previewStep());
}

export async function cyclePanelMinionPlanMovement(panel, instanceId, stepIndex) {
  if (!panel._canExecuteDraft()) return;
  if (!panel._context || !instanceId) return;
  const index = Number(stepIndex);
  if (!Number.isInteger(index) || index < 0) return;
  const step = panel._findActiveStep(instanceId) ?? panel._findDraftStep(instanceId);
  const minionPlan = minionPlanFromStep(step);
  const minion = minionTokenForPlan(minionPlan);
  const actor = minion?.actor ?? tokenDocument(minion)?.actor;
  if (!step || !minionPlan || !actor) return;
  const movementOptions = minionMovementOptions(minionPlan, actor);
  if (movementOptions.length <= 1) return;
  const state = minionPlanStepState(minionPlan, index);
  const current = minionStepMovementAction(minionPlan, index, actor);
  const currentIndex = Math.max(0, movementOptions.findIndex((option) => option.action === current));
  const nextMovement = movementOptions[(currentIndex + 1) % movementOptions.length]?.action ?? "walk";
  await persistMinionPlanStepState(panel, step, minionPlan, index, {
    ...state,
    movementAction: nextMovement,
    destination: null,
    movementPlan: null,
    execution: state.execution?.status === "failed" ? { status: "pending" } : state.execution,
  });
  await panel._syncDraftToGM();
  clearActionPreview();
  await panel.render({ force: true });
}

export async function revertPanelMinionPlanStep(panel, instanceId, stepIndex) {
  if (!panel._canExecuteDraft()) return;
  if (!panel._context || !instanceId) return;
  const index = Number(stepIndex);
  const step = panel._findActiveStep(instanceId) ?? panel._findDraftStep(instanceId);
  const minionPlan = minionPlanFromStep(step);
  const state = minionPlanStepState(minionPlan, index);
  if (!step || !minionPlan || state?.execution?.status !== "done") return;
  const minion = minionTokenForPlan(minionPlan);
  const actor = minion?.actor ?? tokenDocument(minion)?.actor;
  const result = await revertDraftStep({
    context: minionExecutionContext(panel, minionPlan, minion, actor),
    step: {
      ...state,
      instanceId: minionStepInstanceId(minionPlan, index),
    },
  });
  await persistMinionPlanStepState(panel, step, minionPlan, index, result.patch ?? { execution: { status: "pending" } });
  clearActionPreview();
  for (const warning of result.warnings ?? []) globalThis.ui?.notifications?.warn?.(warning);
  await panel.render({ force: true });
}

export async function removePanelMinionPlanStep(panel, instanceId, stepIndex) {
  if (!panel._canEditDraft()) return;
  if (!panel._context || !instanceId) return;
  const index = Number(stepIndex);
  if (!Number.isInteger(index) || index < 0) return;

  const draft = panel._readActiveDraftPlan();
  const listKey = draftListForInstance(draft, instanceId);
  const list = Array.isArray(draft?.[listKey]) ? [...draft[listKey]] : [];
  const ownerIndex = list.findIndex((entry) => entry.instanceId === instanceId);
  const step = list[ownerIndex];
  const minionPlan = minionPlanFromStep(step);
  if (ownerIndex < 0 || !minionPlan || !Array.isArray(minionPlan.steps) || index >= minionPlan.steps.length) return;
  if (minionPlanStepState(minionPlan, index)?.execution?.status === "done") return;

  const nextSteps = minionPlan.steps.filter((_entry, entryIndex) => entryIndex !== index);
  if (!nextSteps.length) {
    list.splice(ownerIndex, 1);
    await panel._writeActiveDraftPlan(markManualDraft({ ...draft, [listKey]: list }));
    clearActionPreview();
    await panel.render({ force: true });
    return;
  }

  const nextStates = minionPlanStepStates(minionPlan).filter((_entry, entryIndex) => entryIndex !== index);
  const nextPlan = {
    ...minionPlan,
    steps: nextSteps,
    stepStates: nextStates,
    label: minionPlanLabel(minionPlan, nextSteps),
  };
  list[ownerIndex] = stepWithMinionPlan(step, nextPlan);
  await panel._writeActiveDraftPlan(markManualDraft({ ...draft, [listKey]: list }));
  clearActionPreview();
  await panel.render({ force: true });
}

export async function cyclePanelMinionPlanStep(panel, instanceId, stepIndex, direction = 1) {
  if (!panel._canExecuteDraft()) return;
  if (!panel._context || !instanceId) return;
  const step = panel._findActiveStep(instanceId) ?? panel._findDraftStep(instanceId);
  const minionPlan = minionPlanFromStep(step);
  const nextPlan = cycleMinionPlanStep(minionPlan, stepIndex, direction);
  if (!step || !minionPlan || nextPlan === minionPlan) return;
  await panel._persistActiveDraftStep(stepWithMinionPlan(step, nextPlan));
  await panel.render({ force: true });
}

export async function addPanelAction(panel, actionKey) {
  return appendAtomizedActionToDraft(panel, actionKey, {
    listKey: "steps",
    canEdit: (activePanel) => activePanel._canEditDraft(),
    checkBudgetAndMinion: true,
  });
}

export async function addPanelLoadoutAdvice(panel, advice) {
  if (!panel._canEditDraft() || !panel._context || !advice) return false;
  const action = panel._findBuilderAction(advice.actionKey ?? "swap-items");
  if (!action) {
    globalThis.ui?.notifications?.warn?.(t("Loadout.SwapUnavailable", "Swap Items is no longer available."));
    return false;
  }
  if (action.overBudget) {
    globalThis.ui?.notifications?.warn?.(action.disabledReason || t("Notify.NotEnoughActions", "Not enough actions remaining."));
    return false;
  }

  const heldIds = new Set((action?.activityProfile?.heldItemIds ?? []).map(String));
  const drawIds = new Set((action?.activityProfile?.drawableItemIds ?? []).map(String));
  if (!heldIds.has(String(advice.heldItemId)) || !drawIds.has(String(advice.drawItemId))) {
    globalThis.ui?.notifications?.warn?.(t("Loadout.ItemsChanged", "Loadout changed; refresh advisor recommendations."));
    return false;
  }

  const draft = panel._readActiveDraftPlan();
  await panel._writeActiveDraftPlan(markManualDraft({
    ...draft,
    steps: [
      ...(draft.steps ?? []),
      {
        instanceId: draftStepId(),
        actionKey: action.key,
        name: action.name,
        actionCost: action.actionCost ?? action.cost ?? 1,
        requiresDestination: false,
        requiresTarget: false,
        swapHeldItemId: advice.heldItemId,
        swapDrawItemId: advice.drawItemId,
        swapHeldItemName: advice.heldItemName,
        swapDrawItemName: advice.drawItemName,
        loadoutAdviceScore: advice.score,
        loadoutAdviceReasons: advice.reasons,
      },
    ],
  }));
  clearActionPreview();
  await panel.render({ force: true });
  return true;
}

// Uncounted adds run alongside the plan but off-budget. Allowed for the plan owner and
// for a GM running an AFK player's shared plan (hence _canExecuteDraft, not _canEditDraft).
// plannedTarget: the add comes from a suggestion (held reaction, legendary action) that already
// names its target, so the step keeps it instead of waiting for the player's own Foundry target.
export async function addPanelUncountedAction(panel, actionKey, { plannedTarget = false } = {}) {
  return appendAtomizedActionToDraft(panel, actionKey, {
    listKey: "uncounted",
    canEdit: (activePanel) => activePanel._canExecuteDraft(),
    checkBudgetAndMinion: false,
    plannedTarget,
  });
}

// Shared by addPanelAction/addPanelUncountedAction, which differ only in which draft list they
// append to, which permission gate applies, and whether a plan add can be refused/redirected
// (budget check, minion-browse delegation) -- off-budget uncounted adds skip both by design.
async function appendAtomizedActionToDraft(panel, actionKey, { listKey, canEdit, checkBudgetAndMinion, plannedTarget = false }) {
  if (!canEdit(panel)) return;
  const action = panel._findBuilderAction(actionKey);
  if (!panel._context || !action || (action.userExcluded && globalThis.game?.user?.isGM !== true)) return;

  if (checkBudgetAndMinion) {
    if (isMinionBrowseAction(action)) {
      await addPanelMinionBrowseAction(panel, action);
      return;
    }
    // The normal plan respects the turn's action economy; only uncounted actions
    // run off-budget. Refuse a plan add that would exceed the budget.
    if (action.overBudget) {
      globalThis.ui?.notifications?.warn?.(action.disabledReason || t("Notify.NotEnoughActions", "Not enough actions remaining."));
      return;
    }
  }

  const draft = panel._readActiveDraftPlan();
  // Adding your own action to an Auto-filled plan is a soft "I wanted this" for it.
  if (listKey === "steps" && (draft.steps ?? []).some((step) => step?.suggestedByAutoFill)) {
    recordPreferenceEdit(panel._context, action, 1);
  }
  // A composite (e.g. Rush, Sudden Charge) atomizes into its Stride/Strike parts, mirroring
  // Auto-fill (_autoFillDraft) -- a raw single-step push would leave the whole ability un-split
  // and unexecutable. A plain action passes straight through unchanged (same array, same
  // reference), so action.key is kept for that common case instead of re-deriving it.
  const atoms = builderAtomicActionsForStep(action);
  const newSteps = atoms.length === 1 && atoms[0] === action
    ? [action]
    : atoms;
  const added = newSteps.map((atom) => ({ atom, instanceId: draftStepId() }));
  await panel._writeActiveDraftPlan(markManualDraft({
    ...draft,
    [listKey]: [
      ...(draft[listKey] ?? []),
      ...added.map(({ atom, instanceId }) => {
        // A self-centered area (e.g. an emanation) needs no manual placement -- it's always
        // centered on the caster, so pre-fill it here the same way Auto-fill already does,
        // instead of forcing a "Place template" prompt for something with only one possible
        // location.
        const presetAreaMarker = !atom?.areaMarker ? computeAreaMarker(panel._context, atom) : null;
        return {
          instanceId,
          actionKey: atom === action ? action.key : panel._actionKeyForStep(atom),
          // Persist a display name so the step still reads correctly if its action stops being
          // generated after execution (e.g. a drawn weapon no longer offers its Draw action).
          name: atom?.name ?? atom?.action?.name,
          actionCost: atom?.actionCost ?? atom?.cost,
          ...(atom?.movementAction ? { movementAction: atom.movementAction } : {}),
          requiresDestination: requiresDestinationForAction(atom),
          requiresTarget: requiresTargetForAction(atom),
          // Only Auto-fill (and the suggestion cards) pick targets: an action you add yourself runs
          // on your own Foundry target.
          ownTarget: !plannedTarget,
          ...(atom?.groupId
            ? { groupId: atom.groupId, groupLabel: atom.groupLabel, ...(Number.isFinite(atom?.atomIndex) ? { atomIndex: atom.atomIndex } : {}) }
            : atom?.activityProfile?.requiresDistinctTargets
              ? { groupId: atom.id, groupLabel: String(atom?.name ?? "").split(" -> ")[0] }
              : {}),
          ...minionPlanDraftFields(atom),
          ...(presetAreaMarker ? { areaMarker: presetAreaMarker } : {}),
        };
      }),
    ],
  }));
  clearActionPreview();
  await panel.render({ force: true });
  // A Stride you just added needs its square: go straight to picking it on the map.
  const move = added.find(({ atom }) => requiresDestinationForAction(atom) && !atom?.destination);
  if (move && listKey === "steps") await panel._chooseDestination(move.instanceId);
  else if (listKey === "steps" && added.length === 1) await runBrowserPickNow(panel, added[0].instanceId, draft);
}

// On the creature's own turn, a single action picked from the browser runs at once when it's next
// in the plan and needs nothing more. A target, if needed, must be the player's own Foundry target:
// it never runs on a Best-target guess. Anything else leaves it planned, as before.
export async function runBrowserPickNow(panel, instanceId, draftBefore) {
  if (!runBrowserPicks() || !panel._canExecuteDraft?.()) return false;
  const context = panel._context;
  // context.combat is only a snapshot ({ id, round, turn, started }): whose turn it is lives on the Combat.
  const combat = globalThis.game?.combats?.get?.(context?.combat?.id) ?? globalThis.game?.combat;
  if (!combat?.started || !context?.combatant?.id || combat.combatant?.id !== context.combatant.id) return false;
  if ((draftBefore?.steps ?? []).some((step) => !step?.stale && step?.execution?.status !== "done")) return false;
  const step = panel._findDraftStep(instanceId);
  if (!step) return false;
  const action = step.action ?? step;
  if (requiresTargetForAction(action)) {
    if (!currentTargetSelection().targetTokenIds.length) return false;
    await panel._chooseTarget(instanceId, { runAfter: true });
    return true;
  }
  if (executionReadinessForStep(step, action).choices.length) return false;
  await panel._executeDraftStep(instanceId, null);
  return true;
}

export async function addPanelSustainSpell(panel, spellId) {
  if (!panel._canEditDraft()) return false;
  const spell = panel._findSustainedSpell(spellId);
  const action = panel._findSustainAction();
  if (!panel._context || !spell || !action || action.disabled) {
    globalThis.ui?.notifications?.warn?.(action?.disabledReason ?? t("Notify.SustainUnavailable", "Sustain a Spell is not available."));
    return false;
  }

  const draft = panel._readActiveDraftPlan();
  await panel._writeActiveDraftPlan(markManualDraft({
    ...draft,
    steps: [
      ...(draft.steps ?? []),
      {
        instanceId: draftStepId(),
        actionKey: action.key,
        actionCost: action.actionCost ?? action.cost ?? 1,
        requiresDestination: requiresDestinationForAction(action),
        requiresTarget: requiresTargetForAction(action),
        sustainedSpell: sustainedSpellDraftFields(spell),
      },
    ],
  }));
  clearActionPreview();
  await panel.render({ force: true });
  return true;
}

export async function removePanelDraftStep(panel, instanceId) {
  if (!panel._canEditDraft()) return;
  if (!panel._context || !instanceId) return;
  const draft = panel._readActiveDraftPlan();
  const listKey = draftListForInstance(draft, instanceId);
  const list = Array.isArray(draft[listKey]) ? draft[listKey] : [];
  const removed = list.find((step) => step.instanceId === instanceId);
  // Removing a step Auto-fill suggested (before it ran) is a soft "not this" for that action.
  if (removed?.suggestedByAutoFill && executionStatus(removed) === "pending") {
    recordPreferenceEdit(panel._context, panel._findBuilderAction(removed.actionKey) ?? removed, -1);
  }
  await panel._writeActiveDraftPlan(markManualDraft({
    ...draft,
    [listKey]: list.filter((step) => step.instanceId !== instanceId),
  }));
  clearActionPreview();
  await panel.render({ force: true });
}

// Clear the plan: drop every step that hasn't run (executed ones are the turn's record). The
// previous draft is kept so the next render can offer Undo until anything else changes.
function draftStepIds(draft) {
  return [...(draft?.steps ?? []), ...(draft?.uncounted ?? [])].map((step) => step?.instanceId).join("|");
}

export function canUndoPanelDraftClear(panel, draft) {
  const cleared = panel?._clearedDraft;
  return Boolean(cleared && draft && draftStepIds(draft) === cleared.afterIds);
}

export async function clearPanelDraft(panel) {
  if (!panel._canEditDraft()) return;
  if (!panel._context) return;
  const draft = panel._readActiveDraftPlan();
  const keep = (step) => executionStatus(step) !== "pending";
  const steps = (draft.steps ?? []).filter(keep);
  const uncounted = (draft.uncounted ?? []).filter(keep);
  if (steps.length === (draft.steps ?? []).length && uncounted.length === (draft.uncounted ?? []).length) return;
  const cleared = markManualDraft({ ...draft, steps, uncounted });
  panel._clearedDraft = { previous: draft, afterIds: draftStepIds(cleared) };
  await panel._writeActiveDraftPlan(cleared);
  clearActionPreview();
  await panel.render({ force: true });
}

export async function undoPanelDraftClear(panel) {
  if (!panel._canEditDraft()) return;
  const draft = panel._readActiveDraftPlan();
  if (!canUndoPanelDraftClear(panel, draft)) return;
  const previous = panel._clearedDraft.previous;
  panel._clearedDraft = null;
  await panel._writeActiveDraftPlan(previous);
  clearActionPreview();
  await panel.render({ force: true });
}

// Drop the listed steps (those that can't be done any more) in one write.
export async function removePanelDraftSteps(panel, instanceIds) {
  if (!panel._canEditDraft() || !panel._context) return;
  const ids = new Set((instanceIds ?? []).filter(Boolean));
  if (!ids.size) return;
  const draft = panel._readActiveDraftPlan();
  const keep = (step) => !ids.has(step?.instanceId) || executionStatus(step) !== "pending";
  await panel._writeActiveDraftPlan(markManualDraft({
    ...draft,
    steps: (draft.steps ?? []).filter(keep),
    uncounted: (draft.uncounted ?? []).filter(keep),
  }));
  clearActionPreview();
  await panel.render({ force: true });
}

export async function duplicatePanelDraftStep(panel, instanceId) {
  if (!panel._canEditDraft()) return;
  if (!panel._context || !instanceId) return;
  const draft = panel._readActiveDraftPlan();
  const listKey = draftListForInstance(draft, instanceId);
  const list = Array.isArray(draft[listKey]) ? draft[listKey] : [];
  const index = list.findIndex((step) => step.instanceId === instanceId);
  if (index < 0) return;
  const clone = { ...list[index], instanceId: draftStepId() };
  const nextList = [...list.slice(0, index + 1), clone, ...list.slice(index + 1)];
  await panel._writeActiveDraftPlan(markManualDraft({ ...draft, [listKey]: nextList }));
  clearActionPreview();
  await panel.render({ force: true });
}

export async function reorderPanelDraftStep(panel, instanceId, targetInstanceId) {
  if (!panel._canEditDraft()) return;
  if (!panel._context || !instanceId || !targetInstanceId || instanceId === targetInstanceId) return;
  const draft = panel._readActiveDraftPlan();
  const listKey = draftListForInstance(draft, instanceId);
  if (listKey !== draftListForInstance(draft, targetInstanceId)) return;
  if ((draft[listKey] ?? []).some((step) => executionStatus(step) !== "pending")) {
    globalThis.ui?.notifications?.warn?.(t("Notify.RevertBeforeReorder", "Revert executed steps before reordering."));
    return;
  }
  const steps = Array.isArray(draft[listKey]) ? draft[listKey] : [];
  const swapped = swapDraftSteps(steps, instanceId, targetInstanceId);
  if (swapped === steps) return;
  await panel._writeActiveDraftPlan(markManualDraft({ ...draft, [listKey]: swapped }));
  clearActionPreview();
  await panel.render({ force: true });
}

// Cycle a strike's multiple-attack-penalty level: auto -> MAP 0 -> -5 -> -10 -> auto. The chosen
// level is pinned on the step (mapOverride) and overrides the position-derived default, for
// abilities that keep MAP flat across consecutive attacks.
export async function cyclePanelStepMap(panel, instanceId) {
  if (!panel._canExecuteDraft()) return;
  if (!panel._context || !instanceId) return;
  const step = panel._findActiveStep(instanceId) ?? panel._findDraftStep(instanceId);
  if (!step) return;
  const current = Number.isFinite(step.mapOverride) ? step.mapOverride : null;
  const next = current == null ? 0 : current >= 2 ? null : current + 1;
  await panel._persistActiveDraftStep({ ...step, mapOverride: next });
  await panel.render({ force: true });
}

// The live PF2e actor for the planning combatant, used to read its movement speeds. Prefers the
// canvas token's actor (freshest derived data) and falls back to the context summary's document.
export function actorForPanelMovement(panel, context) {
  const ids = [
    context?.token?.id,
    context?.token?.uuid,
    context?.combatant?.tokenId,
    context?.combatant?.token?.id,
  ].filter(Boolean);
  // Scan placeables (canvas.tokens.get isn't reliable across versions) for the live token's actor,
  // which carries the prepared movement speeds; fall back to the context summary's actor document.
  for (const token of globalThis.canvas?.tokens?.placeables ?? []) {
    const document = token?.document ?? token;
    const matches = ids.some((id) => token?.id === id || token?.uuid === id || document?.id === id || document?.uuid === id);
    if (matches && token?.actor) return token.actor;
  }
  return context?.actor?.document ?? context?.actor ?? null;
}

// Cycle a Stride's movement type through the actor's available speeds (walk -> fly -> burrow ->
// ...-> walk). The chosen movement-action is pinned on the step (and its action) so the executor
// travels on that speed and the destination picker sizes the reachable range to it.
export async function cyclePanelStepMovement(panel, instanceId) {
  if (!panel._canExecuteDraft()) return;
  if (!panel._context || !instanceId) return;
  const options = Array.isArray(panel._movementOptions) ? panel._movementOptions : [];
  if (options.length <= 1) return;
  const step = panel._findActiveStep(instanceId) ?? panel._findDraftStep(instanceId);
  if (!step) return;
  const current = stepMovementAction(step);
  const index = Math.max(0, options.findIndex((option) => option.action === current));
  const next = options[(index + 1) % options.length].action;
  let updated = {
    ...step,
    movementAction: next,
    action: step.action ? { ...step.action, movementAction: next } : step.action,
  };
  if (Array.isArray(step.movementAlternatives) && step.movementAlternatives.length) {
    updated = recommendedMovementStep(panel, instanceId, updated);
  }
  await panel._persistActiveDraftStep(updated);
  await panel.render({ force: true });
}

function movementStepWithAlternatives(step, alternatives, index = 0) {
  const available = (Array.isArray(alternatives) ? alternatives : [])
    .filter((option) => option?.destination)
    .slice(0, 3);
  if (!available.length) {
    return {
      ...step,
      destination: undefined,
      movementPlan: undefined,
      movementAlternatives: [],
      movementAlternativeIndex: null,
    };
  }
  const selectedIndex = Math.max(0, Math.min(Math.trunc(index), available.length - 1));
  const selected = available[selectedIndex];
  return {
    ...step,
    destination: selected.destination,
    movementPlan: {
      native: false,
      routeMode: tacticalRouteModeForStep(step),
      waypoints: selected.waypoints?.length ? selected.waypoints : [selected.destination],
    },
    movementAlternatives: available,
    movementAlternativeIndex: selectedIndex,
  };
}

function recommendedMovementStep(panel, instanceId, step) {
  const query = {
    ...step,
    destination: undefined,
    movementPlan: undefined,
    movementAlternatives: undefined,
    movementAlternativeIndex: undefined,
  };
  const movementContext = panel._contextForDraftStep?.(instanceId) ?? panel._context;
  return movementStepWithAlternatives(step, recommendedMovementOptionsForStep(movementContext, query));
}

export async function cyclePanelStepDestination(panel, instanceId, direction = 1) {
  if (!panel._canExecuteDraft()) return;
  if (!panel._context || !instanceId) return;
  const step = panel._findActiveStep(instanceId) ?? panel._findDraftStep(instanceId);
  if (!step) return;
  const alternatives = Array.isArray(step.movementAlternatives)
    ? step.movementAlternatives.filter((option) => option?.destination).slice(0, 3)
    : [];
  if (alternatives.length <= 1) return;
  const current = Number.isFinite(step.movementAlternativeIndex)
    ? Math.trunc(step.movementAlternativeIndex)
    : 0;
  const delta = direction < 0 ? -1 : 1;
  const next = (current + delta + alternatives.length) % alternatives.length;
  await panel._persistActiveDraftStep(movementStepWithAlternatives(step, alternatives, next));
  await panel.render({ force: true });
}

export async function cyclePanelStepRoute(panel, instanceId) {
  if (!panel._canExecuteDraft()) return;
  if (!panel._context || !instanceId) return;
  const step = panel._findActiveStep(instanceId) ?? panel._findDraftStep(instanceId);
  if (!step) return;
  const routeMode = nextTacticalRouteMode(panel._context, step);
  let updated = {
    ...step,
    routeMode,
    action: step.action ? { ...step.action, routeMode } : step.action,
  };
  updated = recommendedMovementStep(panel, instanceId, updated);
  await panel._persistActiveDraftStep(updated);
  await panel.render({ force: true });
}

// Cycle which of the actor's ready Strikes backs one atom of a distinct-target multiattack
// (e.g. Arm -> Tentacle -> Arm for a Kraken's Double Attack). Unlike movement, this doesn't
// need a manual step.action merge -- findProjectedDraftAction re-derives the atom (and applies
// this same weaponId) fresh on every render, so persisting the id alone is enough.
export async function cyclePanelStepWeapon(panel, instanceId) {
  if (!panel._canExecuteDraft()) return;
  if (!panel._context || !instanceId) return;
  const options = Array.isArray(panel._weaponOptions) ? panel._weaponOptions : [];
  if (options.length <= 1) return;
  const step = panel._findActiveStep(instanceId) ?? panel._findDraftStep(instanceId);
  if (!step || !step.groupId) return;
  const defaultId = bestReadyStrike(panel._actorForMovement(panel._context), panel._context)?.id ?? null;
  const current = step.weaponId ?? defaultId;
  const index = Math.max(0, options.findIndex((option) => option.id === current));
  const next = options[(index + 1) % options.length];
  await panel._persistActiveDraftStep({
    ...step,
    weaponId: next.id,
  });
  await panel.render({ force: true });
}

// Off -> Amp -> each alternate amp -> Off on a psi cantrip step. An amp the Focus Points left after
// the plan's other amped steps can't pay for is skipped.
export async function cyclePanelStepAmp(panel, instanceId) {
  if (!panel._canExecuteDraft()) return;
  if (!panel._context || !instanceId) return;
  const step = panel._findActiveStep(instanceId) ?? panel._findDraftStep(instanceId);
  if (!step || String(step?.execution?.status ?? "") === "done") return;
  const action = panel._findBuilderAction(step.actionKey) ?? step.action ?? null;
  const options = Array.isArray(action?.ampOptions) ? action.ampOptions : [];
  if (!options.length) return;
  const draft = panel._readActiveDraftPlan() ?? {};
  const otherAmped = Object.values(draft).filter(Array.isArray).flat()
    .filter((entry) => entry?.instanceId !== instanceId && entry?.psiAmp && String(entry?.execution?.status ?? "") !== "done").length;
  const remaining = Number(action?.ampResource?.remaining);
  const affordable = !Number.isFinite(remaining) || remaining - otherAmped > 0;
  const next = affordable ? nextAmp(step.psiAmp ?? null, options) : null;
  if (!affordable && !step.psiAmp) {
    globalThis.ui?.notifications?.warn?.(t("Psi.NoFocusForAmp", "No Focus Points left to amp this cantrip."));
    return;
  }
  await panel._persistActiveDraftStep({
    ...step,
    psiAmp: next,
    ampResource: action?.ampResource ?? null,
  });
  await panel.render({ force: true });
}

export async function togglePanelFavorite(panel, actionKey) {
  if (!panel._canEditDraft()) return;
  if (!panel._context || !actionKey) return;
  toggleActionFavorite(panel._context, actionKey);
  await panel.render({ force: true });
}

export async function reorderPanelFavorite(panel, key, targetKey) {
  if (!panel._canEditDraft()) return;
  if (!panel._context || !key || !targetKey || key === targetKey) return;
  const changed = reorderActionFavorite(panel._context, key, targetKey);
  if (!changed) return;
  await panel.render({ force: true });
}

export function actionKeyForPanelStep(panel, step) {
  const key = actionBuilderKey(step);
  const direct = panel._findBuilderAction(key);
  if (direct) return direct.key;

  // Planner-generated Reload atoms deliberately share their backing Strike's item. The generic
  // item-UUID fallback below would therefore turn Reload into another Strike when Auto-fill writes
  // the draft. Keep the canonical Reload key so the hidden loaded-weapon candidate can resolve it
  // on the next render.
  if (step?.executable === "reload-weapon") return key;

  // Out-of-range Strikes are absent from Browse, but their canonical keys still
  // resolve from rejected candidates. A shared item UUID can otherwise alias
  // them to Draw/Sheathe, which disappears once Ready Weapon executes.
  // The Strike atom of a Stride -> Strike combo keeps the combo's source, so check the slug too.
  if ((step?.source === "strike" || step?.slug === "strike") && !step?.activityProfile?.requiresDistinctTargets) {
    return resolveBuilderAction(key, (lookupKey) => panel._findBuilderAction(lookupKey))?.key ?? key;
  }

  // A distinct-target atom (e.g. a Kraken's Double Attack) borrows its backing weapon's real
  // item reference so Execute can actually roll it (see double-attack-backing-strike plan) --
  // which makes step.item.uuid collide with that weapon's OWN standalone candidate below. The
  // atom's slug is deliberately the original ability's own, unique slug, so it must be checked
  // on its own first, or the item.uuid fallback below wins the race and mislabels the step as
  // the borrowed weapon instead of the ability that actually produced it.
  if (step?.activityProfile?.requiresDistinctTargets) {
    for (const tab of Object.values(panel._builder?.tabs ?? {})) {
      const action = tab.all.find((candidate) => candidate.slug === step?.slug);
      if (action) return action.key;
    }
  }

  for (const tab of Object.values(panel._builder?.tabs ?? {})) {
    const action = tab.all.find((candidate) =>
      candidate.baseKey === key
      || candidate.slug === step?.slug
      || candidate.id === step?.id
      // Both sides omit item.uuid for any generic, item-less action (Stride, Demoralize, Drop
      // Prone, Raise a Shield, ...), so an unguarded === here matched undefined against undefined
      // -- silently mis-keying a step to whichever OTHER item-less candidate happened to sort
      // first that pass, e.g. a Stride step re-resolving to Drop Prone's own (false) "Actor is
      // Prone" availability warning. Only compare when the step actually carries a real uuid.
      || (step?.item?.uuid && candidate.item?.uuid === step.item.uuid && sameItemUse(candidate, step)));
    if (action) return action.key;
  }
  return key;
}

// Sharing a weapon's item doesn't make a Strike a Sheathe or a Draw.
// Nor does it make a 1-action attack the reaction Opportunity Attack made with the same weapon.
function sameItemUse(candidate, step) {
  const candidateCost = candidate?.actionCost;
  const stepCost = step?.actionCost;
  if (candidateCost !== undefined && stepCost !== undefined && String(candidateCost) !== String(stepCost)) return false;
  const use = (action) => action?.activityProfile?.sheathesWeapon === true ? "sheathe"
    : action?.activityProfile?.drawsWeapon === true && !action?.activityProfile?.includesStrike ? "draw"
      : "use";
  return use(candidate) === use(step);
}

function rebuildPanelAutoFillContext(panel, draft = null, targetKey = "") {
  const context = trackedActionContext(withResourceHorizon(
    readCombatContext(panel.refreshSource, { combatant: panel._selectedCombatant }),
    panel.resourceHorizon,
  ));
  if (!context) return null;
  panel._syncTurnIntentContext?.(context);
  const intentContext = withTurnIntent(context, panel._turnIntent);
  const focusedContext = contextWithCurrentAutoFillTargets(intentContext, panel._turnIntent?.lockedTargetIds ?? []);

  panel._context = focusedContext;
  panel._planningContext = draft ? projectContextForDraftDestination(focusedContext, draft) : focusedContext;
  panel._autoFillPreparationCache = null;
  panel._fillGapPlanCache = null;
  panel._fillGapPlanCacheKey = null;
  panel._autoFillTargetKey = targetKey;
  const candidateBuild = buildCandidates(focusedContext);
  const plans = buildTurnPlans(focusedContext, candidateBuild.candidates, {
    includeCoverage: false,
    approachCandidates: candidateBuild.approachable ?? [],
  });
  panel._autoFillPlans = plans;
  return { context: focusedContext, candidateBuild, plans };
}

// Target hooks normally render before a button can be pressed, but a very fast target-then-click
// can beat that render. Preserve that race correctly without rebuilding plans on every click:
// comparing a few ids is cheap; the planner runs only when the live target snapshot changed.
function syncPanelAutoFillTargets(panel, draft = null) {
  const targetKey = currentAutoFillTargetKey(panel._turnIntent?.lockedTargetIds ?? []);
  if (targetKey === panel._autoFillTargetKey) return null;
  return rebuildPanelAutoFillContext(panel, draft, targetKey);
}

function planStepSignature(plan) {
  return (plan?.steps ?? [])
    .map((step) => step?.id ?? step?.slug ?? step?.name)
    .map((value) => String(value ?? "").trim())
    .filter(Boolean)
    .join("+");
}

function normalizedAutoFillReasons(source) {
  const reasons = [];
  const push = (value) => {
    const reason = String(value ?? "").trim();
    if (!reason || reasons.includes(reason)) return;
    reasons.push(reason);
  };
  for (const reason of Array.isArray(source?.autoFillReasons) ? source.autoFillReasons : []) push(reason);
  push(source?.autoFillReason);
  for (const reason of Array.isArray(source?.reasons) ? source.reasons : []) push(reason);
  push(source?.reason);
  return reasons;
}

function autoFillExplanationFields(source) {
  const reasons = normalizedAutoFillReasons(source);
  const score = Number(source?.autoFillScore ?? source?.score);
  return {
    ...(Number.isFinite(score) ? { autoFillScore: score } : {}),
    ...(reasons[0] ? { autoFillReason: reasons[0], autoFillReasons: reasons } : {}),
  };
}

function explicitAutoFillExplanationFields(source) {
  const reasons = [];
  const push = (value) => {
    const reason = String(value ?? "").trim();
    if (!reason || reasons.includes(reason)) return;
    reasons.push(reason);
  };
  for (const reason of Array.isArray(source?.autoFillReasons) ? source.autoFillReasons : []) push(reason);
  push(source?.autoFillReason);
  const score = Number(source?.autoFillScore);
  return {
    ...(Number.isFinite(score) ? { autoFillScore: score } : {}),
    ...(reasons[0] ? { autoFillReason: reasons[0], autoFillReasons: reasons } : {}),
  };
}

function inheritAutoFillExplanation(atom, source) {
  return {
    ...atom,
    ...autoFillExplanationFields(source),
    ...explicitAutoFillExplanationFields(atom),
  };
}

function refreshedPlanForStaleSelection(plan, plans) {
  if (!plan || !Array.isArray(plans) || !plans.length) return null;
  const id = String(plan.id ?? "").trim();
  if (id) {
    const match = plans.find((candidate) => String(candidate?.id ?? "").trim() === id);
    if (match) return match;
  }

  const signature = planStepSignature(plan);
  if (!signature) return null;
  return plans.find((candidate) => planStepSignature(candidate) === signature) ?? null;
}

export async function autoFillPanelDraft(panel, { plan = null, forceFull = false, preparedPlans = null, gapOnly = false } = {}) {
  // A fast double-click fired two overlapping runs of this function, and their interleaved
  // async steps (each racing on panel._context/panel._autoFillPlans as they awaited in turn)
  // produced a corrupted draft -- e.g. a Stride warning "Actor is Prone" for an actor who was
  // never prone, or an atom losing its groupId. A single in-flight guard makes a second
  // invocation while one is still running a no-op instead of a second overlapping run.
  if (panel._autoFillInFlight) return;
  panel._autoFillInFlight = true;
  try {
    if (!panel._canEditDraft()) return;
    // Respect the GM's "hide Auto-fill from players" setting regardless of how this was triggered.
    if (autoFillHiddenFromPlayers(game?.user)) return;
    if (!panel._context) return;
    const draft = panel._readActiveDraftPlan();
    const replacingDraft = (draft.steps?.length ?? 0) > 0;
    const replacingManualDraft = !forceFull && replacingDraft && (gapOnly || draft.source !== "auto-fill") && hasLockedDraftSteps(draft);
    const targetRefresh = syncPanelAutoFillTargets(
      panel,
      replacingManualDraft ? draftForAutoFillGap(draft) : (forceFull ? null : draft),
    );
    // The visible panel already prepared the exact plan list for its current actor, targets,
    // intent, and draft budget. Rebuilding that same list here made every click pay another full
    // planner search before doing any work; Shuffle paid it twice. A normal context-changing hook
    // renders the panel first, so these plans are the authoritative click snapshot.
    const currentPlans = Array.isArray(preparedPlans) && !targetRefresh
      ? preparedPlans
      : replacingManualDraft
        ? panel._activeAutoFillPlans()
        : targetRefresh?.plans ?? panel._autoFillPlans;
    // Manual steps are already in the draft -- fill the remaining budget around them instead of
    // discarding what the player chose (see _fillDraftGap).
    if (replacingManualDraft) {
      await panel._fillDraftGap({ plan, draft, plans: currentPlans });
      return;
    }
    const fallbackAutoFill = () => {
      const candidateBuild = buildCandidates(panel._context);
      return bestTurnPlan(panel._context, candidateBuild.candidates);
    };
    if (forceFull) panel._pinnedFillPlanId = null;
    if (!plan) panel._pinnedPlanId = null;
    const contextualPlan = refreshedPlanForStaleSelection(plan, currentPlans);
    const autoFill = plan
      ? (contextualPlan ?? bestAutoFillPlan(currentPlans) ?? plan)
      : bestAutoFillPlan(currentPlans)
      ?? panel._builder?.autoFill
      ?? panel._plan
      ?? fallbackAutoFill();
    if (!autoFill?.steps?.length) return;

    // A plan can atomize to nothing (its only move a Step to where the actor already stands is
    // redundant): writing that leaves an empty draft and still syncs it to the GM. Take the next
    // ranked plan that keeps a step; a plan the player picked is not swapped for another.
    let chosen = autoFill;
    let reachableSteps = panel._atomizeAutoFillSteps(autoFill, panel._context);
    if (!reachableSteps.length && !plan) {
      for (const candidate of currentPlans ?? []) {
        if (candidate === autoFill || !candidate?.steps?.length) continue;
        const steps = panel._atomizeAutoFillSteps(candidate, panel._context);
        if (steps.length) {
          chosen = candidate;
          reachableSteps = steps;
          break;
        }
      }
    }
    if (!reachableSteps.length) {
      globalThis.ui?.notifications?.info?.(t("Notify.AutoFillNothing", "Auto-fill found nothing worth doing from here."));
      return;
    }
    if (plan) panel._pinnedPlanId = chosen.id ?? null;

    await panel._writeActiveDraftPlan({
      ...draft,
      source: "auto-fill",
      autoFillPlanId: chosen.id ?? null,
      autoFillPlanSummary: chosen.summary ?? "",
      // Remembered through later edits, so removing a suggestion still teaches preferences.
      steps: reachableSteps.map((step) => ({ ...step, suggestedByAutoFill: true })),
    });
    clearActionPreview();
    await panel.render({ force: true });
  } finally {
    panel._autoFillInFlight = false;
  }
}

// Appends a fill plan's steps after the draft's existing (manual) steps rather than replacing
// the draft -- the manual steps are never touched, so there is nothing to confirm/undo here.
export async function fillPanelDraftGap(panel, { plan, draft, plans = null }) {
  const fillPlans = Array.isArray(plans) ? plans : panel._fillGapPlans();
  if (!fillPlans.length) return;
  if (!plan) panel._pinnedFillPlanId = null;
  const lockedDraft = draftForAutoFillGap(draft);
  // A cycled plan id is scoped to the remaining-budget search that produced it -- if the draft
  // changed since (a step was added/removed) it may no longer appear, so fall back to best.
  const fillPlan = refreshedPlanForStaleSelection(plan, fillPlans) ?? bestAutoFillPlan(fillPlans);
  if (!fillPlan?.steps?.length) return;
  if (plan) panel._pinnedFillPlanId = fillPlan.id ?? null;
  const movementContext = panel._planningContext ?? panel._context;
  const addedSteps = panel._atomizeAutoFillSteps(fillPlan, movementContext, lockedDraft.steps)
    .map((step) => ({ ...step, autoFillGenerated: true, suggestedByAutoFill: true }));
  if (!addedSteps.length) return;
  await panel._writeActiveDraftPlan({
    ...lockedDraft,
    steps: [...lockedDraft.steps, ...addedSteps],
  });
  clearActionPreview();
  await panel.render({ force: true });
}

// Converts a plan's steps into draft steps, chaining movement destinations from movementContext
// (turn-start position for a fresh Auto-fill, or the draft-projected position for a gap fill) and
// checking reach against prefixSteps (the draft steps that will already precede these, if any).
export function atomizePanelAutoFillSteps(panel, autoFill, movementContext, prefixSteps = []) {
  if (autoFill.steps.some((step) => step.quickenedNextTurn)) {
    const current = atomizePanelAutoFillSteps(panel, {
      ...autoFill, steps: autoFill.steps.filter((step) => !step.quickenedNextTurn),
    }, movementContext, prefixSteps);
    const preview = atomizePanelAutoFillSteps(panel, {
      ...autoFill, steps: autoFill.steps.filter((step) => step.quickenedNextTurn)
        .map((step) => ({ ...step, quickenedNextTurn: false })),
    }, panel._context);
    return [...current, ...preview.map((step) => ({ ...step, quickenedNextTurn: true }))];
  }
  // Auto-fill's whole point is a ready-to-execute plan: the recommendation already chose a
  // target and (for movement) a destination, so pre-fill both regardless of who's using it or
  // what kind of actor it is -- a GM who doesn't want players pre-filled can already turn off
  // Auto-fill for players entirely via the hideAutoFillFromPlayers setting checked above. The
  // projected origin advances so a chained stride starts where the prior one lands.
  let mc = movementContext;
  // Hard guard: "Drop Prone -> Stride" is illegal (can't Stride while prone). If the plan applies
  // prone, drop any Stride/Step from the draft regardless of what the planner produced. Crawl is
  // legal while prone, so it is not a basic auto-fill move and survives.
  const planAppliesProne = autoFill.steps.some(autoFillAppliesProne);
  const atomicSteps = autoFill.steps
    .filter((step) => !isRedundantAutoFillMove(step))
    .flatMap((step) => builderAtomicActionsForStep(step).map((atom) => inheritAutoFillExplanation(atom, step)))
    // Filter AFTER expansion: a move-and-strike composite (e.g. "stride-away-strike-dart") expands
    // into a bare Stride, which is illegal while prone. Drop those Stride/Step atoms.
    .filter((step) => !(planAppliesProne && isBasicAutoFillMove(step)));
  const steps = atomicSteps.map((step, index) => {
    const slug = String(step?.slug ?? "").toLowerCase();
    const isBasicMove = isBasicAutoFillMove(slug);
    // Origin for THIS step = where the prior committed strides left the actor (real position for
    // the first). Computed before any chaining update below so over-Speed checks use the true origin.
    const moveOrigin = mc.token?.plannedCenter ?? mc.token?.center;
    // A Stride to Flank after an earlier move that already ends flanking its target spends an
    // action to stand still: drop it (the earlier Stride prefers a flanking square).
    if (step?.activityProfile?.setsUpFlank && moveOrigin
      && centerFlanksTarget(mc, moveOrigin, step.preferredTarget ?? step.suggestedTarget)) {
      return null;
    }
    // Keep a pre-set destination (e.g. a composite's attack square) only if the actor can actually
    // reach it this move — Foundry's ruler is the authority, so an over-Speed square is dropped
    // rather than auto-committed as an impossible stride.
    const presetDestination = step?.destination
      && !(isBasicMove && autoFillStrideOverSpeed(moveOrigin, step.destination, panel._context?.profile))
      ? step.destination
      : null;
    const presetAreaMarker = !step?.areaMarker ? computeAreaMarker(panel._context, step) : null;
    let draftStep = {
      instanceId: draftStepId(),
      actionKey: panel._actionKeyForStep(step),
      // Persist a display name so the step still reads correctly if its action stops being
      // generated after execution (e.g. a drawn weapon no longer offers its Draw action).
      name: step?.name ?? step?.action?.name,
      actionCost: step?.actionCost ?? step?.cost,
      ...(step?.movementAction ? { movementAction: step.movementAction } : {}),
      ...(step?.spellVariant?.id ? { spellVariant: step.spellVariant } : {}),
      requiresDestination: requiresDestinationForAction(step),
      requiresTarget: requiresTargetForAction(step),
      // A distinct-target ability's atoms all share the same id (compositeStrikeActionKey is
      // computed from the original, un-atomized action) -- reused here as the group id so the
      // panel can visually nest them under one header instead of showing N identical-looking rows.
      // A backed move-and-strike composite's atoms (e.g. Sudden Charge's two Strides and one
      // Strike) arrive with this identity already stamped by builderAtomicActionsForStep, since
      // its Stride and Strike atoms come from two different builder functions that share nothing
      // else -- prefer that pre-stamped identity when present, over re-deriving it here.
      ...(step?.groupId
        ? { groupId: step.groupId, groupLabel: step.groupLabel, ...(Number.isFinite(step?.atomIndex) ? { atomIndex: step.atomIndex } : {}) }
        : step?.activityProfile?.requiresDistinctTargets
          ? { groupId: step.id, groupLabel: String(step?.name ?? "").split(" -> ")[0] }
          : {}),
      ...(step?.activityProfile?.minionPlan
        ? { activityProfile: { minionPlan: step.activityProfile.minionPlan } }
        : {}),
      ...(presetDestination ? { destination: presetDestination } : {}),
      ...(presetAreaMarker ? { areaMarker: presetAreaMarker } : {}),
      ...autoFillExplanationFields(step),
    };

    // The plan's own target (ids and their aliases), kept as a planned pick: it resolves leniently,
    // so an alias that no longer matches a token doesn't stop the step from running.
    const target = plannedTargetSelection(step);
    if (target.targetTokenIds.length) {
      draftStep = {
        ...draftStep,
        targetTokenIds: target.targetTokenIds,
        targetLabel: target.targetLabel,
        targetSelection: "recommended",
      };
    }

    if (draftStep.requiresDestination && !draftStep.destination) {
      const movementStep = strideStepTowardPlannedTarget(step, atomicSteps, index);
      const movementAlternatives = recommendedMovementOptionsForStep(mc, movementStep);
      const movement = movementAlternatives[0] ?? null;
      // Drop a target-aimed basic Stride/Step that can't improve position toward the planned
      // target (blocked path = the "Stride to the same place" the GM sees). A real closing move is
      // kept. Deliberate kiting (melee, then Stride away, then ranged) is a manual play.
      // A grouped Stride (e.g. Rush, Sudden Charge) is a mandatory component of a fixed-cost
      // composite, not a discretionary reposition -- its own actionCost carries the whole
      // ability's cost (see builderAtomicActionsForStep), so dropping it here would silently
      // lose that cost and leave its sibling Strike atom looking free with no group to correct it.
      if (isBasicMove && !step?.groupId && movement?.destination
        && !strideImprovesPosition(moveOrigin, movement.destination, autoFillTargetCenter(movementStep))) {
        return null;
      }
      // Commit (and chain the planned origin) only for a destination within Speed; otherwise leave
      // it unset so the GM places a legal one instead of an over-range auto-stride.
      if (movement?.destination
        && !(isBasicMove && autoFillStrideOverSpeed(moveOrigin, movement.destination, panel._context?.profile))) {
        draftStep = {
          ...draftStep,
          destination: movement.destination,
          // A direct path (no corner routing) has no waypoints of its own -- fall back to the
          // destination as a one-point path so the distance label still renders, the same fix
          // as the interactive destination picker's single-click case.
          movementPlan: { native: false, waypoints: movement.waypoints?.length ? movement.waypoints : [movement.destination] },
          movementAlternatives,
          movementAlternativeIndex: 0,
        };
        mc = {
          ...mc,
          token: { ...(mc.token ?? {}), plannedCenter: movement.destination },
        };
      }
    }

    return draftStep;
  }).filter(Boolean);
  // Drop a Strike that can never connect: out of range from where it executes with no earlier
  // move to close the gap (e.g. a move-and-strike whose Stride was pruned, or an aggro target
  // left out of melee reach). Resolve each step from its projected origin, as the warnings do.
  // prefixSteps (any manual steps the fill is appended after) is included so both the reachability
  // projection and "did an earlier move already happen" check see the full sequence, not just
  // the new steps in isolation.
  const reachDraft = { steps: [...prefixSteps, ...steps] };
  return steps.filter((step, index) => {
    if (!isStrikeLikeAutoFillStep(panel, step)) return true;
    const hasEarlierMove = [...prefixSteps, ...steps.slice(0, index)]
      .some((earlier) => earlier.requiresDestination === true);
    const projected = findProjectedDraftAction(panel._context, reachDraft, step);
    return !isUnreachableStrikeStep(projected, hasEarlierMove);
  });
}

function isStrikeLikeAutoFillStep(panel, step) {
  const action = panel._findBuilderAction?.(step?.actionKey) ?? step?.action ?? step;
  return action?.source === "strike"
    || action?.attackTrait === true
    || action?.activityProfile?.includesStrike === true;
}

export async function cyclePanelAutoFillDraft(panel, direction = 1) {
  const draft = panel._readActiveDraftPlan?.() ?? null;
  const useFillGap = draft?.source !== "auto-fill" && hasLockedDraftSteps(draft);
  syncPanelAutoFillTargets(panel, useFillGap ? draftForAutoFillGap(draft) : draft);
  const plans = panel._activeAutoFillPlans();
  const pinnedId = panel._activePinnedPlanId();
  const current = selectDisplayPlan(plans, pinnedId);
  const currentId = current?.id ?? pinnedId;
  const next = direction < 0
    ? previousAutoFillPlan(plans, currentId)
    : nextAutoFillPlan(plans, currentId);
  if (!next) return;
  if (panel._hasManualDraftContent()) panel._pinnedFillPlanId = next.id ?? null;
  else panel._pinnedPlanId = next.id ?? null;
  await panel._autoFillDraft({ plan: next, preparedPlans: plans });
}

export async function syncPanelDraftToGM(panel, { notify = false } = {}) {
  if (!panel._context || globalThis.game?.user?.isGM === true) return false;
  const draft = readDraftPlan(panel._context);
  // The GM already has this exact plan (on the actor): a silent re-sync would only re-render
  // every other client's combat tracker. An explicit share still goes through.
  if (!notify && sharedDraftPlanUnchanged(panel._context, {
    ...draft,
    userId: globalThis.game?.user?.id ?? null,
    userName: globalThis.game?.user?.name ?? "",
  })) return true;

  try {
    const sharedDraft = writeSharedDraftPlan(panel._context, {
      ...draft,
      userId: globalThis.game?.user?.id ?? null,
      userName: globalThis.game?.user?.name ?? "",
    });
    try {
      await writeSharedDraftPlanActorFlag(panel._context, sharedDraft, { suppressRefresh: true });
    } catch (error) {
      console.warn(`${MODULE_ID} | Actor-flag plan sync failed`, error);
    }
    const payload = {
      type: "shareDraft",
      key: sharedDraftPlanKey(panel._context),
      combatId: panel._context.combat?.id ?? null,
      round: panel._context.combat?.round ?? null,
      combatantId: panel._context.combatant?.id ?? null,
      actorName: panel._context.actor?.name ?? panel._context.combatant?.name ?? "",
      silent: !notify,
      ...sharedDraft,
    };

    if (!shareDraftPlan(payload)) {
      console.warn(`${MODULE_ID} | Cannot sync plan: socketlib is not available.`);
      if (notify) globalThis.ui?.notifications?.warn?.(t("Notify.SyncNoSocket", "Cannot sync plan with GM: Foundry socket is not available."));
      return false;
    }
    if (notify) globalThis.ui?.notifications?.info?.(t("Notify.PlanShared", "Plan shared with GM."));
    return true;
  } catch (error) {
    console.warn(`${MODULE_ID} | Plan sync failed`, error);
    if (notify) globalThis.ui?.notifications?.warn?.(t("Notify.SyncFailed", "Could not sync plan with GM."));
    return false;
  }
}
