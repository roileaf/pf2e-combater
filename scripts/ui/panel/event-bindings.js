import { SETTINGS, settingOrDefault } from "../../settings.js";
import { recordPanelTurn } from "./record-turn.js";
import { activateActionTrackerBindings } from "./action-tracker.js";
import { activateTurnControlBindings } from "./turn-controls.js";
import { activateUpcomingTurnBindings } from "./upcoming-turns.js";
import { activatePanelUtilityBindings } from "./utility-menu.js";
import { activatePlanLayoutBindings } from "./plan-layout.js";

export function activatePanelRenderBindings(panel, element) {
  if (!element) return;
  activateActionTrackerBindings(panel, element);
  activateTurnControlBindings(panel, element);
  activateUpcomingTurnBindings(panel, element);
  activatePanelUtilityBindings(element);
  activatePlanLayoutBindings(panel, element);

  panel._activateDrag(element);
  panel._activateActionListScrollPerformance(element);

  for (const button of element.querySelectorAll("[data-action='toggle-browser']")) {
    button.addEventListener("click", () => panel._toggleBrowser());
  }
  element.querySelector("[data-empty-browse]")
    ?.addEventListener("click", () => panel._toggleBrowser());
  element.querySelector("[data-empty-auto-fill]")
    ?.addEventListener("click", (event) => panel._autoFillDraft({ forceFull: event.shiftKey }));
  for (const button of element.querySelectorAll("[data-action='toggle-compact']")) {
    button.addEventListener("click", () => panel._setExpanded(!panel.expanded));
  }
  element.querySelector("[data-action='refresh']")
    ?.addEventListener("click", () => panel.refresh("button"));
  // The plan-setup buttons exist twice: the full window's menu and the minimal bar's.
  const onEach = (selector, handler) => {
    for (const button of element.querySelectorAll(selector)) button.addEventListener("click", handler);
  };
  onEach("[data-configure-tactic]", () => panel._configureTacticPersonality());
  onEach("[data-configure-intel]", () => panel._configureIntelLedger());
  onEach("[data-configure-turn-intent]", () => panel._configureTurnIntent());
  onEach("[data-open-loadout-advisor]", () => panel._openLoadoutAdvisor());
  element.querySelector("[data-open-effect-clock]")
    ?.addEventListener("click", () => panel._openEffectClock());
  for (const resourceHorizon of element.querySelectorAll("[data-cycle-resource-horizon]")) {
    resourceHorizon.addEventListener("click", () => panel._cycleResourceHorizon());
    resourceHorizon.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      panel._cycleResourceHorizon(-1);
    });
  }
  activateMinionPlanStepBindings(panel, element);

  // Cost tabs, search, and the action add/favorite/open controls live in the detached
  // browser window now (see CombaterBrowser); the panel only wires plan-side controls.
  for (const button of element.querySelectorAll("[data-add-held-reaction]")) {
    button.addEventListener("click", () => panel._addUncountedAction(button.dataset.addHeldReaction, { plannedTarget: true }));
  }
  for (const button of element.querySelectorAll("[data-add-sustain-spell]")) {
    button.addEventListener("click", () => panel._addSustainSpell(button.dataset.addSustainSpell));
  }
  for (const button of element.querySelectorAll("[data-open-sustained-spell]")) {
    button.addEventListener("click", () => panel._openSustainedSpellDetails(button.dataset.openSustainedSpell));
  }

  for (const button of element.querySelectorAll("[data-remove-draft-step]")) {
    button.addEventListener("click", () => panel._removeDraftStep(button.dataset.removeDraftStep));
  }

  // Clear and Undo clear exist twice: the full window's footer and the minimal bar.
  for (const button of element.querySelectorAll("[data-clear-plan]")) button.addEventListener("click", () => panel._clearDraft());
  element.querySelector("[data-remove-stale-steps]")?.addEventListener("click", (event) =>
    panel._removeDraftSteps(String(event.currentTarget.dataset.removeStaleSteps ?? "").split(",")));
  element.querySelector("[data-stale-refill]")?.addEventListener("click", async () => {
    const ids = element.querySelector("[data-remove-stale-steps]")?.dataset.removeStaleSteps ?? "";
    await panel._removeDraftSteps(ids.split(","));
    await panel._autoFillDraft();
  });
  for (const button of element.querySelectorAll("[data-undo-clear-plan]")) button.addEventListener("click", () => panel._undoDraftClear());

  for (const button of element.querySelectorAll("[data-duplicate-draft-step]")) {
    button.addEventListener("click", () => panel._duplicateDraftStep(button.dataset.duplicateDraftStep));
  }

  for (const button of element.querySelectorAll("[data-cycle-map]")) {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      panel._cycleStepMap(button.dataset.cycleMap);
    });
  }

  for (const button of element.querySelectorAll("[data-cycle-movement]")) {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      panel._cycleStepMovement(button.dataset.cycleMovement);
    });
  }
  for (const button of element.querySelectorAll("[data-cycle-route]")) {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      panel._cycleStepRoute(button.dataset.cycleRoute);
    });
  }
  for (const button of element.querySelectorAll("[data-cycle-destination]")) {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      panel._cycleStepDestination(button.dataset.cycleDestination, 1);
    });
    button.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      panel._cycleStepDestination(button.dataset.cycleDestination, -1);
    });
  }
  for (const button of element.querySelectorAll("[data-cycle-weapon]")) {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      panel._cycleStepWeapon(button.dataset.cycleWeapon);
    });
  }
  for (const button of element.querySelectorAll("[data-cycle-amp]")) {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      panel._cycleStepAmp(button.dataset.cycleAmp);
    });
  }
  for (const button of element.querySelectorAll("[data-choose-swap-items]")) {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      panel._chooseSwapItems(button.dataset.chooseSwapItems);
    });
  }
  for (const button of element.querySelectorAll("[data-choose-summon]")) {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      panel._chooseSummon(button.dataset.chooseSummon);
    });
  }
  activateDraftDragBindings(panel, element);

  for (const button of element.querySelectorAll("[data-auto-fill]")) {
    button.addEventListener("click", (event) => panel._autoFillDraft({ forceFull: event.shiftKey }));
  }

  for (const button of element.querySelectorAll("[data-cycle-auto-fill]")) {
    button.addEventListener("click", () => panel._cycleAutoFillDraft());
    button.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      panel._cycleAutoFillDraft(-1);
    });
  }

  for (const button of element.querySelectorAll("[data-plan-preference]")) {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      panel._setPlanPreferenceFeedback(Number(button.dataset.planPreference));
    });
  }

  for (const button of element.querySelectorAll("[data-record-turn]")) {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      recordPanelTurn(panel);
    });
  }

  for (const button of element.querySelectorAll("[data-reset-execution]")) {
    button.addEventListener("click", () => panel._resetExecution());
  }

  for (const button of element.querySelectorAll("[data-revert-step]")) {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      panel._revertDraftStep(button.dataset.revertStep);
    });
  }

  for (const button of element.querySelectorAll("[data-execute-draft-step]")) {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      panel._executeDraftStep(button.dataset.executeDraftStep, event);
    });
  }

  for (const button of element.querySelectorAll("[data-choose-destination]")) {
    button.addEventListener("click", () => panel._chooseDestination(button.dataset.chooseDestination));
  }

  for (const button of element.querySelectorAll("[data-choose-target]")) {
    // The minimal bar's step chip runs the step once its target is taken; the explicit target tools don't.
    const runAfter = button.hasAttribute("data-quick-step");
    button.addEventListener("click", (event) => panel._chooseTarget(button.dataset.chooseTarget, {
      useBestTarget: event.shiftKey, runAfter, event,
    }));
  }

  for (const button of element.querySelectorAll("[data-choose-minion-target]")) {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      panel._chooseMinionTarget(button.dataset.chooseMinionTarget);
    });
  }

  for (const button of element.querySelectorAll("[data-choose-minion-destination]")) {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      panel._chooseMinionDestination(
        button.dataset.chooseMinionDestination,
        Number(button.dataset.minionStepIndex),
      );
    });
  }

  for (const button of element.querySelectorAll("[data-cycle-minion-movement]")) {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      panel._cycleMinionPlanMovement(
        button.dataset.cycleMinionMovement,
        Number(button.dataset.minionStepIndex),
      );
    });
  }

  for (const button of element.querySelectorAll("[data-execute-minion-step]")) {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      panel._executeMinionPlanStep(
        button.dataset.executeMinionStep,
        Number(button.dataset.minionStepIndex),
        event,
      );
    });
  }

  for (const button of element.querySelectorAll("[data-revert-minion-step]")) {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      panel._revertMinionPlanStep(
        button.dataset.revertMinionStep,
        Number(button.dataset.minionStepIndex),
      );
    });
  }

  for (const button of element.querySelectorAll("[data-remove-minion-step]")) {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      panel._removeMinionPlanStep(
        button.dataset.removeMinionStep,
        Number(button.dataset.minionStepIndex),
      );
    });
  }

  for (const target of element.querySelectorAll("[data-open-target-intel]")) {
    target.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      panel._openTargetIntel(target.dataset.openTargetIntel);
    });
    target.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      event.stopPropagation();
      panel._openTargetIntel(target.dataset.openTargetIntel);
    });
  }

  for (const button of element.querySelectorAll("[data-choose-area]")) {
    button.addEventListener("click", () => panel._chooseArea(button.dataset.chooseArea));
  }

  for (const button of element.querySelectorAll("[data-choose-recommended-area]")) {
    button.addEventListener("click", () => panel._chooseRecommendedArea(button.dataset.chooseRecommendedArea));
  }

  for (const button of element.querySelectorAll("[data-remove-area]")) {
    button.addEventListener("click", () => panel._removeAreaTemplate(button.dataset.removeArea));
  }

  for (const button of element.querySelectorAll("[data-open-draft-step]")) {
    button.addEventListener("click", (event) => {
      if (event.defaultPrevented || event.target?.closest?.("[data-cycle-minion-step]")) return;
      panel._openDraftStep(button.dataset.openDraftStep);
    });
  }

  for (const button of element.querySelectorAll("[data-open-draft-group]")) {
    button.addEventListener("click", () => panel._openDraftGroup(button.dataset.openDraftGroup));
  }

  for (const button of element.querySelectorAll("[data-execute-step]")) {
    button.addEventListener("click", () => panel.executeStep(Number(button.dataset.executeStep)));
  }

  for (const previewElement of element.querySelectorAll("[data-preview-step]")) {
    previewElement.addEventListener("pointerenter", () => panel._showActionPreview(previewElement));
    previewElement.addEventListener("pointerleave", (event) => panel._clearActionPreviewUnlessPicking(event));
    previewElement.addEventListener("pointercancel", (event) => panel._clearActionPreviewUnlessPicking(event));
  }

  for (const previewElement of element.querySelectorAll("[data-preview-draft-step]")) {
    previewElement.addEventListener("pointerenter", () => panel._showDraftActionPreview(previewElement));
    previewElement.addEventListener("pointerleave", (event) => panel._clearActionPreviewUnlessPicking(event));
    previewElement.addEventListener("pointercancel", (event) => panel._clearActionPreviewUnlessPicking(event));
  }

  for (const previewElement of element.querySelectorAll("[data-preview-minion-step]")) {
    previewElement.addEventListener("pointerenter", () => {
      panel._showMinionActionPreview(
        previewElement.dataset.previewMinionStep,
        Number(previewElement.dataset.minionStepIndex),
      );
    });
    previewElement.addEventListener("pointerleave", (event) => panel._clearActionPreviewUnlessPicking(event));
    previewElement.addEventListener("pointercancel", (event) => panel._clearActionPreviewUnlessPicking(event));
  }

  if (settingOrDefault(SETTINGS.rememberPanelPosition, true)) {
    element.addEventListener("pointerup", () => panel._savePosition(), { passive: true });
  }
}

function activateMinionPlanStepBindings(panel, element) {
  const cycle = (event, direction) => {
    const control = event.target?.closest?.("[data-cycle-minion-step]");
    if (!control || !element.contains(control)) return false;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation?.();
    panel._cycleMinionPlanStep(
      control.dataset.cycleMinionStep,
      Number(control.dataset.minionStepIndex),
      direction,
    );
    return true;
  };

  // Capture phase wins over the enclosing row button (`data-open-draft-step`), so clicking a
  // sub-action edits that sub-action instead of opening Command an Animal details.
  element.addEventListener("click", (event) => cycle(event, event.shiftKey ? -1 : 1), { capture: true });
  element.addEventListener("contextmenu", (event) => cycle(event, -1), { capture: true });
  element.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    cycle(event, event.shiftKey ? -1 : 1);
  }, { capture: true });
}

function activateDraftDragBindings(panel, element) {
  for (const container of element.querySelectorAll("[data-drag-list]")) {
    let draggingId = null;
    for (const handle of container.querySelectorAll("[data-drag-draft-step]")) {
      handle.addEventListener("dragstart", (event) => {
        draggingId = handle.dataset.dragDraftStep;
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", draggingId);
        handle.closest("[data-drag-row]")?.classList.add("is-dragging");
      });
      handle.addEventListener("dragend", () => {
        draggingId = null;
        for (const row of container.querySelectorAll(".is-dragging, .drop-target")) {
          row.classList.remove("is-dragging", "drop-target");
        }
      });
    }
    for (const row of container.querySelectorAll("[data-drag-row]")) {
      row.addEventListener("dragover", (event) => {
        if (!draggingId) return;
        event.preventDefault();
        event.stopPropagation();
        row.classList.add("drop-target");
      });
      row.addEventListener("dragleave", (event) => {
        event.stopPropagation();
        row.classList.remove("drop-target");
      });
      row.addEventListener("drop", (event) => {
        event.preventDefault();
        event.stopPropagation();
        row.classList.remove("drop-target");
        if (draggingId) panel._reorderDraftStep(draggingId, row.dataset.dragRow);
      });
    }
  }
}
