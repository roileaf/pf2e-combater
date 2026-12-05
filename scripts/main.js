import { MODULE_ID } from "./constants.js";
import { pruneStaleSharedDrafts } from "./state/draft-plans.js";
import { registerRechargeTracking } from "./engine/npc-recharge-state.js";
import { registerActionTrackerHooks } from "./state/action-tracker.js";
import { delayedTurn, handleTurnControl, registerTurnControlHooks } from "./state/turn-controls.js";
import { registerDnd5eReactionHooks } from "./systems/dnd5e/reactions.js";
import { registerReactionEngineHooks } from "./reactions/engine.js";
import { handleReactionPromptResolve } from "./reactions/use.js";
import { registerLegendaryHooks } from "./systems/dnd5e/legendary.js";
import { registerDnd5eFlankingHooks } from "./systems/dnd5e/flanking.js";
import { readCombatContext } from "./state/combat-context.js";
import { buildCandidates } from "./engine/candidates.js";
import { registerReadyMarkerHooks } from "./ui/ready-marker.js";
import { registerUpcomingTurnHooks } from "./ui/panel/upcoming-turns.js";
import { componentEnabled, migrateDeprecatedFlankingRule, migrateVisionerCombatSettings, panelComponentsEnabled, playerAccessAllowed, registerSettings, setting, SETTINGS } from "./settings.js";
import { applyCombatStartCharacterActions } from "./combat-start-character-actions.js";
import { registerFlankingSizeRuleWrapper } from "./flanking/flanking-size-rule.js";
import { registerFlankingHighlightOriginHooks } from "./flanking/flanking-highlight-origin.js";
import { mountFlankingSettingsCards, registerFlankingSettingsCardClicks } from "./flanking/flanking-settings-ui.js";
import { collectionValues } from "./foundry-data.js";
import { clearMovementCollisionCache } from "./readers/action/reach.js";
import { promptRetchDc, promptRetchResult } from "./ui/retch-decision.js";
import { MinimalPartsMenu } from "./ui/minimal-parts-menu.js";
import { setSocket } from "./socket.js";
import { t, brandLoadedTranslations } from "./i18n.js";
import { documentRelevantToContext } from "./state/context-relevance.js";
import {
  captureMovementOrigin,
  clearMovementActionSpends,
  consumeTokenRefreshChange,
  markMovementActionSpent,
  MOVEMENT_MAX_WAIT_MS,
  panelRefreshTiming,
  tokensAnimating,
  tokenUpdateAffectsCombatGeometry,
} from "./state/token-refresh.js";
import {
  clearCombatDraftPlans,
  clearDraftPlan,
  clearSharedDraftPlan,
  consumeSharedDraftPlanRefreshSuppression,
  isSharedDraftPlanEcho,
  writeSharedDraftPlanPayload,
} from "./state/draft-plans.js";
import { clearMovementPreview } from "./ui/movement-preview.js";
import {
  clearLockedTurnIntentsForCombat,
  openPanelForCurrentCombatant,
  togglePanelForCurrentCombatant,
} from "./ui/CombaterPanel.js";
import { refreshCombatTrackerIntel, registerCombatTrackerIntel } from "./ui/combat-tracker-intel.js";
import { openKnownCreaturesWindow } from "./ui/intel-window.js";
import { openRecallKnowledgeIntelWindow } from "./ui/recall-knowledge.js";
import { isNpcIntelTarget } from "./rules/intel-ledger.js";
import { registerCombatTrackerActions } from "./ui/combat-tracker-actions.js";
import { autoFillOnTurnStart } from "./ui/panel/turn-start-auto-fill.js";
import { autoOpenSkipsTurn } from "./ui/panel/auto-open.js";
import { cancelDestinationPicker } from "./ui/destination-picker.js";
import { promptUnsustainedSpellCleanup } from "./engine/sustained-spells.js";
import { expiredAreaRegionsForScene } from "./engine/area/duration.js";
import { INTEL_LEDGER_FLAG, INTEL_REVEAL_MODE_FLAG } from "./rules/intel-ledger.js";
import { registerRecallKnowledgeChatHooks, resolveRecallKnowledgeRequest } from "./ui/recall-knowledge.js";
import { promptAidDc } from "./ui/aid.js";
import { endPersistentDamageRequest, promptRecoveryDc } from "./ui/assisted-recovery.js";
import { applyAidEffect } from "./engine/execution/prepare-to-aid.js";
import { registerObservedIntelHooks } from "./rules/observed-intel.js";
import { registerSuppressingFireHooks } from "./rules/suppressing-fire.js";
import { registerLeadByExampleHooks } from "./engine/execution/get-em.js";
import { registerSpellstrikeHooks } from "./rules/spellstrike-state.js";
import { initCommandererIntegration } from "./integrations/commanderer.js";
import { tokenUpdateChangesHazarderState } from "./integrations/hazarder.js";
import { registerWorkbenchMystifierHooks } from "./integrations/workbench-mystifier.js";
import { registerPf2eHudKnowledgeHooks, showKnowledgeReveal } from "./integrations/pf2e-hud-knowledge.js";
import { initAnimaterIntegration } from "./integrations/animater.js";
import { isPlannableActor, isPlannableCombatant } from "./rules/actor-eligibility.js";
import { respondLiveEngineMatrixPing, runLiveEngineMatrix } from "./runtime/live-engine-matrix.js";

let activePanel = null;
let refreshTimer = null;
let autoOpenSuppressed = false;
// Whether the open panel was opened by a turn change rather than by the user, so the GM's
// "auto-open only on NPC turns" mode may put it away again on a player-owned turn.
let panelAutoOpened = false;

function tokenIdentityValues(value) {
  const document = value?.document ?? value;
  return [
    value?.id,
    value?.uuid,
    value?.tokenId,
    value?.tokenUuid,
    document?.id,
    document?.uuid,
    value?.object?.id,
    value?.object?.uuid,
    value?.object?.document?.id,
    value?.object?.document?.uuid,
  ]
    .filter((entry) => entry !== null && entry !== undefined)
    .map((entry) => String(entry));
}

function tokenActor(token) {
  return token?.actor ?? token?.document?.actor ?? null;
}

function actorIdentityValues(value) {
  const actor = tokenActor(value) ?? value?.actor ?? value?.document?.actor ?? value;
  return [
    actor?.id,
    actor?.uuid,
    actor?.document?.id,
    actor?.document?.uuid,
  ]
    .filter((entry) => entry !== null && entry !== undefined)
    .map((entry) => String(entry));
}

// Hazards and loot aren't plannable actors — selecting one shouldn't switch the panel to them.
function isNonPlannableActorToken(token) {
  return !isPlannableActor(tokenActor(token));
}

function tokenMatchesCombatant(token, combatant) {
  const tokenIds = new Set(tokenIdentityValues(token));
  if (!tokenIds.size) return false;

  const references = [
    combatant?.token?.object,
    combatant?.token,
    combatant?.tokenDocument,
    combatant?.document?.token,
    { id: combatant?.tokenId, uuid: combatant?.tokenUuid },
  ];
  return references.some((value) =>
    tokenIdentityValues(value).some((id) => tokenIds.has(id)),
  );
}

function combatantMatchesActor(token, combatant) {
  const actorIds = new Set(actorIdentityValues(token));
  if (!actorIds.size) return false;
  return [
    combatant?.actor,
    combatant?.token?.actor,
    combatant?.token?.object?.actor,
    combatant?.tokenDocument?.actor,
    combatant?.document?.actor,
  ].some((actor) => actorIdentityValues(actor).some((id) => actorIds.has(id)));
}

function combatantForSelectedToken(token, combat = game.combat) {
  const combatants = collectionValues(combat?.combatants);
  const exact = combatants.find((combatant) => tokenMatchesCombatant(token, combatant));
  if (exact) return exact;

  const actorMatches = combatants.filter((combatant) => combatantMatchesActor(token, combatant));
  return actorMatches.length === 1 ? actorMatches[0] : null;
}

function inlineTurnCombatant(combat = game.combat) {
  const turnIndex = Number(combat?.turn);
  const turns = collectionValues(combat?.turns);
  if (Number.isInteger(turnIndex) && turnIndex >= 0 && turnIndex < turns.length) {
    const combatant = turns[turnIndex] ?? null;
    return isPlannableCombatant(combatant) ? combatant : null;
  }
  return isPlannableCombatant(combat?.combatant) ? combat.combatant : null;
}

function previousTurnCombatant(combat = game.combat) {
  const previous = combat?.combatants?.get?.(combat.previous?.combatantId);
  if (previous) return previous;
  const turns = collectionValues(combat?.turns);
  if (!turns.length) return null;
  const turnIndex = Number(combat?.turn);
  if (!Number.isInteger(turnIndex)) return null;
  const previousIndex = turnIndex > 0 ? turnIndex - 1 : turns.length - 1;
  return turns[previousIndex] ?? null;
}

function ownershipLevelValue(level) {
  if (Number.isFinite(Number(level))) return Number(level);
  const levels = globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS ?? {};
  return Number(levels[String(level ?? "").toUpperCase()] ?? 0) || 0;
}

function actorOwnedByUser(actor, user = game.user) {
  if (!actor || !user) return false;
  if (actor.isOwner === true) return true;

  const ownerPermission = globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3;
  if (typeof actor.testUserPermission === "function") {
    return actor.testUserPermission(user, ownerPermission);
  }

  const ownership = actor.ownership ?? {};
  const ownerLevel = ownershipLevelValue(ownerPermission);
  return ownershipLevelValue(ownership[user.id]) >= ownerLevel;
}

function combatantOwnedByUser(combatant, user = game.user) {
  return actorOwnedByUser(combatant?.actor, user)
    || actorOwnedByUser(combatant?.token?.actor, user)
    || actorOwnedByUser(combatant?.tokenDocument?.actor, user);
}

function nextOwnedCombatant(combat = game.combat, user = game.user) {
  const turns = collectionValues(combat?.turns);
  if (!turns.length) return null;

  const turnIndex = Number(combat?.turn);
  const start = Number.isInteger(turnIndex) && turnIndex >= 0 && turnIndex < turns.length ? turnIndex : 0;
  for (let offset = 0; offset < turns.length; offset += 1) {
    const combatant = turns[(start + offset) % turns.length];
    if (isPlannableCombatant(combatant) && combatantOwnedByUser(combatant, user)) return combatant;
  }
  return null;
}

function panelCombatantForAutomaticOpen() {
  if (game.user?.isGM === true) return selectedTokenCombatant() ?? inlineTurnCombatant(game.combat);
  // Players follow their selected token too; fall back to their own combatant, then the active one.
  return selectedTokenCombatant() ?? nextOwnedCombatant(game.combat, game.user) ?? inlineTurnCombatant(game.combat);
}

function panelCombatantForTokenTool() {
  if (game.user?.isGM !== true) return panelCombatantForAutomaticOpen();
  return selectedTokenCombatant() ?? panelCombatantForAutomaticOpen();
}

function selectedTokenCombatant() {
  const selectedToken = canvas?.tokens?.controlled?.[0] ?? null;
  if (!selectedToken || isNonPlannableActorToken(selectedToken)) return null;
  return combatantForSelectedToken(selectedToken);
}

function refreshSceneControls() {
  try {
    // Scene controls keep their built tool objects across renders (getSceneControlButtons only
    // runs on a reset), so the toggle's active state has to be synced on the live tool.
    const tools = currentTokenControl()?.tools;
    const name = `${MODULE_ID}-toggle-panel`;
    const tool = Array.isArray(tools) ? tools.find((entry) => entry?.name === name) : tools?.[name];
    if (tool) tool.active = Boolean(activePanel);
    ui?.controls?.render?.({ force: true });
  } catch (_error) {
    // Toolbar active state is cosmetic; ignore render failures.
  }
}

function activeContext() {
  return activePanel?.context ?? activePanel?._context ?? null;
}

function handlePanelClosed(panel) {
  if (activePanel === panel) {
    activePanel = null;
    panelAutoOpened = false;
  }
  refreshSceneControls();
}

function resetMovementPreview() {
  cancelDestinationPicker();
  clearMovementPreview();
}

async function openCurrent(source) {
  const wasOpen = Boolean(activePanel);
  activePanel = await openPanelForCurrentCombatant(activePanel, source, {
    onClose: handlePanelClosed,
    combatant: panelCombatantForAutomaticOpen(),
  });
  if (!wasOpen && activePanel) panelAutoOpened = true;
  refreshSceneControls();
}

// "Auto-open only on NPC turns" (GM) and "only on my turns" (player): the panel stays out of the
// way on everyone else's turn.
function skipAutoOpenForTurn(combat) {
  return autoOpenSkipsTurn(combat, game.user, {
    npcTurnsOnly: Boolean(setting(SETTINGS.autoOpenNpcTurnsOnly)),
    ownTurnsOnly: Boolean(setting(SETTINGS.autoOpenOwnTurnsOnly)),
  });
}

async function promptPreviousTurnSustainedCleanup(combat) {
  const context = activeContext();
  if (!context || context.combat?.id !== combat?.id) return;
  const previous = previousTurnCombatant(combat);
  const next = inlineTurnCombatant(combat);
  const contextCombatantId = context.combatant?.id ?? null;
  if (!contextCombatantId || contextCombatantId !== (previous?.id ?? null)) return;
  if (contextCombatantId === (next?.id ?? null)) return;
  try {
    await promptUnsustainedSpellCleanup(context);
  } catch (error) {
    console.warn(`${MODULE_ID} | Sustained spell cleanup failed`, error);
  }
}

async function openSelectedOrCurrent(source) {
  panelAutoOpened = false;
  activePanel = await openPanelForCurrentCombatant(activePanel, source, {
    onClose: handlePanelClosed,
    combatant: panelCombatantForTokenTool(),
  });
  refreshSceneControls();
}

async function closeActivePanel() {
  if (!activePanel?.close) return;
  autoOpenSuppressed = true;
  const panel = activePanel;
  activePanel = null;
  await panel.close();
  refreshSceneControls();
}

const REFRESH_DELAY_MS = 150;
// Token movement fires updateToken/refreshToken once per committed grid step. Coalesce those into a
// single rebuild AFTER movement settles (each step re-arms the timer) so a multi-square move costs
// one ~end-of-move refresh instead of one per square.
const MOVEMENT_REFRESH_SOURCES = new Set(["token-movement", "token-update", "token-refresh"]);
const MOVEMENT_REFRESH_DELAY_MS = 350;

let movementSettleUntil = 0;
let refreshPendingSince = null;
const animatingTokens = () => tokensAnimating(globalThis.canvas?.tokens?.placeables);

function scheduleRefresh(source) {
  if (!activePanel) return;
  clearTimeout(refreshTimer);
  refreshPendingSince ??= Date.now();
  const timing = panelRefreshTiming(source, {
    settleUntil: movementSettleUntil,
    animating: animatingTokens(),
    movementSources: MOVEMENT_REFRESH_SOURCES,
    movementDelay: MOVEMENT_REFRESH_DELAY_MS,
    delay: REFRESH_DELAY_MS,
  });
  movementSettleUntil = timing.settleUntil;
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    // A token still sliding along its move: rebuild once it lands (not past the max wait).
    if (animatingTokens() && Date.now() - refreshPendingSince < MOVEMENT_MAX_WAIT_MS) {
      scheduleRefresh(source);
      return;
    }
    refreshPendingSince = null;
    const panel = activePanel;
    if (!panel) return;
    panel.refresh?.(source).catch((error) => {
      console.warn(`${MODULE_ID} | Refresh failed`, error);
    });
  }, timing.delay);
}

function scheduleDocumentRefresh(document, source) {
  if (!documentRelevantToContext(document, activeContext())) return;
  scheduleRefresh(source);
}

registerActionTrackerHooks(scheduleRefresh);
registerTurnControlHooks(scheduleRefresh);
registerDnd5eReactionHooks(scheduleRefresh);
registerDnd5eFlankingHooks();
registerLegendaryHooks({
  readContext: (combatant) => readCombatContext("legendary", { combatant }),
  buildCandidates,
});
registerReadyMarkerHooks();
registerUpcomingTurnHooks(scheduleRefresh);

function tokenUpdateChangesTacticOverride(changed) {
  const flags = changed?.flags?.[MODULE_ID];
  return Boolean(flags && (
    Object.hasOwn(flags, "tacticPersonalityOverride")
    || Object.hasOwn(flags, "-=tacticPersonalityOverride")
  ));
}

function actorUpdateChangesIntelLedger(changed) {
  const flags = changed?.flags?.[MODULE_ID];
  return Boolean(flags && (
    Object.hasOwn(flags, INTEL_LEDGER_FLAG)
    || Object.hasOwn(flags, `-=${INTEL_LEDGER_FLAG}`)
    || Object.hasOwn(flags, INTEL_REVEAL_MODE_FLAG)
    || Object.hasOwn(flags, `-=${INTEL_REVEAL_MODE_FLAG}`)
  ));
}

// D&D 5e worlds call the module "Combater" (the package keeps its PF2e Combater title).
Hooks.once("i18nInit", () => brandLoadedTranslations());

Hooks.once("init", () => {
  const module = game.modules?.get?.(MODULE_ID);
  if (module) {
    module.api = Object.freeze({
      ...(module.api ?? {}),
      runLiveEngineMatrix,
    });
  }
  registerSettings({ decorateFlankingFormGroup: mountFlankingSettingsCards, minimalPartsMenu: MinimalPartsMenu });
  registerFlankingSettingsCardClicks();
  Hooks.on("renderSettingsConfig", (_app, html) => mountFlankingSettingsCards(html));
  registerFlankingHighlightOriginHooks();
  registerCombatTrackerIntel();
  registerCombatTrackerActions();
  registerRecallKnowledgeChatHooks();
  registerPf2eHudKnowledgeHooks();
  registerObservedIntelHooks();
  registerSuppressingFireHooks();
  registerLeadByExampleHooks();
  registerWorkbenchMystifierHooks();
  registerSpellstrikeHooks();
  registerReactionEngineHooks();

  game.keybindings.register(MODULE_ID, "knownCreatures", {
    name: t("Keybind.KnownCreaturesName", "Open Known creatures"),
    hint: t("Keybind.KnownCreaturesHint", "Open the journal of everything your characters know about creatures."),
    editable: [{ key: "KeyK", modifiers: ["Alt", "Shift"] }],
    onDown: () => {
      if (!playerAccessAllowed() || !componentEnabled("intel")) return false;
      openIntelForSelection().catch((error) => console.warn(`${MODULE_ID} | Known creatures failed`, error));
      return true;
    },
  });

  game.keybindings.register(MODULE_ID, "togglePanel", {
    name: t("Keybind.ToggleName", "Toggle PF2e Combater"),
    hint: t("Keybind.ToggleHint", "Open or close the PF2e Combater tactical advisor panel."),
    editable: [{ key: "KeyC", modifiers: ["Alt", "Shift"] }],
    onDown: async () => {
      if (!panelComponentsEnabled()) return false;
      panelAutoOpened = false;
      activePanel = await togglePanelForCurrentCombatant(activePanel, "keybinding", {
        onClose: handlePanelClosed,
        combatant: panelCombatantForAutomaticOpen(),
      });
      refreshSceneControls();
      return true;
    },
  });
});

function addTool(toolsContainer, tool) {
  if (!toolsContainer || !tool?.name) return;
  if (Array.isArray(toolsContainer)) {
    if (!toolsContainer.some((entry) => entry?.name === tool.name)) toolsContainer.push(tool);
    return;
  }
  if (typeof toolsContainer === "object") toolsContainer[tool.name] = tool;
}

function removeTool(toolsContainer, name) {
  if (Array.isArray(toolsContainer)) {
    const index = toolsContainer.findIndex((entry) => entry?.name === name);
    if (index >= 0) toolsContainer.splice(index, 1);
  } else if (toolsContainer && typeof toolsContainer === "object") delete toolsContainer[name];
}

function panelSceneControlTool() {
  return {
    name: `${MODULE_ID}-toggle-panel`,
    title: t("Keybind.ToggleName", "Toggle PF2e Combater"),
    icon: "fa-solid fa-crosshairs",
    toggle: true,
    active: Boolean(activePanel),
    onChange: async (_event, toggled) => {
      try {
        if (toggled) {
          autoOpenSuppressed = false;
          await openSelectedOrCurrent("token-tool");
        } else await closeActivePanel();
      } catch (error) {
        console.warn(`${MODULE_ID} | Token tool toggle failed`, error);
      } finally {
        refreshSceneControls();
      }
    },
  };
}

// The brain button and its keybinding: with a creature selected, the GM gets that creature's intel
// editor; otherwise (and for players) the Known creatures journal.
async function openIntelForSelection() {
  if (game.user?.isGM === true) {
    const actor = (canvas?.tokens?.controlled ?? []).map((token) => token?.actor).find((entry) => isNpcIntelTarget({ actor: entry }));
    if (actor && await openRecallKnowledgeIntelWindow(actor, { preselectIdentity: false })) return;
  }
  await openKnownCreaturesWindow();
}

// The Known creatures journal: everything your characters know, in or out of combat.
function knownCreaturesSceneControlTool() {
  return {
    name: `${MODULE_ID}-known-creatures`,
    title: game.user?.isGM === true
      ? t("Intel.JournalToolGm", "Intel: the selected creature, or all known creatures")
      : t("Intel.JournalTitle", "Known creatures"),
    icon: "fa-solid fa-brain",
    button: true,
    onChange: () => {
      openIntelForSelection().catch((error) => console.warn(`${MODULE_ID} | Known creatures failed`, error));
    },
  };
}

function currentTokenControl() {
  const controls = ui?.controls?.controls;
  const groups = Array.isArray(controls) ? controls : Object.values(controls ?? {});
  return groups.find((control) => control?.name === "tokens" || control?.name === "token") ?? null;
}

Hooks.on("getSceneControlButtons", (controls) => {
  if (!playerAccessAllowed()) return;
  const groups = Array.isArray(controls) ? controls : Object.values(controls ?? {});
  const tokenControl = groups.find((control) => control?.name === "tokens" || control?.name === "token");
  if (!tokenControl?.tools) return;

  if (panelComponentsEnabled()) addTool(tokenControl.tools, panelSceneControlTool());
  if (componentEnabled("intel")) addTool(tokenControl.tools, knownCreaturesSceneControlTool());
});

// The GM switched a component (tracker, planner, intel) on or off: tools, trackers, token markers and
// the open window follow at once.
Hooks.on("pf2e-combater.componentsChanged", () => {
  const tokenControl = currentTokenControl();
  if (tokenControl?.tools && playerAccessAllowed()) {
    if (panelComponentsEnabled()) addTool(tokenControl.tools, panelSceneControlTool());
    else removeTool(tokenControl.tools, `${MODULE_ID}-toggle-panel`);
    if (componentEnabled("intel")) addTool(tokenControl.tools, knownCreaturesSceneControlTool());
    else removeTool(tokenControl.tools, `${MODULE_ID}-known-creatures`);
  }
  refreshSceneControls();
  ui?.controls?.render?.({ reset: true });
  ui?.combat?.render?.(true);
  refreshCombatTrackerIntel();
  Hooks.callAll("pf2e-combater.reactionMarkerChanged");
  if (!activePanel) return;
  if (!panelComponentsEnabled()) {
    closeActivePanel().catch((error) => console.warn(`${MODULE_ID} | Component-change close failed`, error));
    return;
  }
  Hooks.callAll("pf2e-combater.panelModeChanged");
});

// GM-side handler for a player's shared draft plan (runs on each GM via socketlib.executeForAllGMs).
function receiveSharedDraft(payload) {
  if (game.user?.isGM !== true) return;
  writeSharedDraftPlanPayload(payload);
  scheduleRefresh("shared-draft");
  if (!payload?.silent) {
    ui?.notifications?.info?.(t("Notify.PlanSharedBy", "PF2e Combater: {user} shared {actor} plan.", { user: payload?.userName ?? "Player", actor: payload?.actorName ?? "a" }));
  }
}

// socketlib owns the player↔GM transport (Retch adjudication, shared-plan sync). Register our
// handlers as soon as it's ready; the typed callers in scripts/socket.js use this instance.
Hooks.once("socketlib.ready", () => {
  const socket = globalThis.socketlib?.registerModule?.(MODULE_ID);
  if (!socket) {
    console.warn("PF2e Combater | socketlib unavailable — GM round-trips will fall back to local prompts");
    return;
  }
  socket.register("promptRetchDc", promptRetchDc);
  socket.register("promptRetchResult", promptRetchResult);
  socket.register("resolveRecallKnowledge", resolveRecallKnowledgeRequest);
  socket.register("applyAidEffect", applyAidEffect);
  socket.register("promptAidDc", promptAidDc);
  socket.register("promptRecoveryDc", promptRecoveryDc);
  socket.register("endPersistentDamage", endPersistentDamageRequest);
  socket.register("receiveSharedDraft", receiveSharedDraft);
  socket.register("liveEngineMatrixPing", respondLiveEngineMatrixPing);
  socket.register("turnControl", handleTurnControl);
  socket.register("showKnowledgeReveal", showKnowledgeReveal);
  socket.register("reactionPromptResolve", handleReactionPromptResolve);
  setSocket(socket);
});

// The GM can lock players out of the panel mid-session; each player's own client reacts by
// closing whatever's open and dropping the toolbar toggle immediately, without a reload.
Hooks.on("pf2e-combater.playerAccessChanged", () => {
  const tokenControl = currentTokenControl();
  if (tokenControl?.tools) {
    if (playerAccessAllowed()) {
      if (panelComponentsEnabled()) addTool(tokenControl.tools, panelSceneControlTool());
      if (componentEnabled("intel")) addTool(tokenControl.tools, knownCreaturesSceneControlTool());
    } else {
      removeTool(tokenControl.tools, `${MODULE_ID}-toggle-panel`);
      removeTool(tokenControl.tools, `${MODULE_ID}-known-creatures`);
    }
  }
  refreshSceneControls();
  ui?.combat?.render?.(true);
  if (playerAccessAllowed() || !activePanel) return;
  closeActivePanel().catch((error) => console.warn(`${MODULE_ID} | Access-change close failed`, error));
});

Hooks.on("pf2e-combater.minimalPartsChanged", () => {
  activePanel?.render?.({ force: true });
});

// Tracker only / Full planner applies to the open window right away, without a reload.
Hooks.on("pf2e-combater.panelModeChanged", () => {
  activePanel?._applyPanelMode?.();
});

Hooks.on("pf2e-combater.preflightSettingChanged", () => {
  scheduleRefresh("preflight-setting");
});

Hooks.once("ready", async () => {
  console.log("PF2e Combater | Ready");
  await migrateVisionerCombatSettings();
  await migrateDeprecatedFlankingRule();
  registerFlankingSizeRuleWrapper();
  registerRechargeTracking();
  await initCommandererIntegration();
  initAnimaterIntegration(() => activePanel?.render?.({ force: true })?.catch?.((error) => console.warn(`${MODULE_ID} | Finisher refresh failed`, error)));
  pruneStaleSharedDrafts().catch((error) => console.warn(`${MODULE_ID} | Plan cleanup failed`, error));
  await sweepExpiredAreaTemplates();
  if (!setting(SETTINGS.autoOpen) || !panelComponentsEnabled()) return;
  if (!game.combat?.started) return;
  if (skipAutoOpenForTurn(game.combat)) return;
  await openCurrent("ready");
});

Hooks.on("combatStart", (combat) => {
  applyCombatStartCharacterActions(combat)
    .catch((error) => console.warn(`${MODULE_ID} | Combat start actions failed`, error));
});

// --- Auto-expiring area templates (GM authority) ---------------------------------------

// True only when an embedded document is positively confirmed gone from its collection.
// Returns false when we cannot check, so a real deletion is still attempted.
function confirmedRemoved(collection, id) {
  return Boolean(collection?.get) && id != null && !collection.get(id);
}

async function deleteAreaRegions(entries) {
  for (const entry of entries ?? []) {
    if (entry?.effectUuid && typeof fromUuid === "function") {
      try {
        const effect = await fromUuid(entry.effectUuid);
        if (typeof effect?.delete === "function" && !confirmedRemoved(effect.parent?.items, effect.id)) {
          await effect.delete();
        }
      } catch (error) {
        console.warn(`${MODULE_ID} | Area effect removal failed`, error);
      }
    }
    try {
      const scene = (entry?.sceneId && game.scenes?.get?.(entry.sceneId)) ?? canvas?.scene ?? null;
      if (typeof scene?.deleteEmbeddedDocuments === "function" && !confirmedRemoved(scene.regions, entry?.regionId)) {
        await scene.deleteEmbeddedDocuments("Region", [entry.regionId]);
      }
    } catch (error) {
      console.warn(`${MODULE_ID} | Area region removal failed`, error);
    }
  }
}

// Remove placed area templates whose duration has elapsed. Runs on the GM client, which is
// the single authority allowed to delete scene-embedded documents.
async function sweepExpiredAreaTemplates() {
  if (game.user?.isGM !== true) return;
  const scene = canvas?.scene ?? null;
  if (!scene) return;
  const worldTime = Number(game.time?.worldTime);
  const round = Number(game.combat?.round);
  const expired = expiredAreaRegionsForScene(scene, {
    worldTime: Number.isFinite(worldTime) ? worldTime : null,
    round: Number.isFinite(round) ? round : null,
  });
  if (expired.length) await deleteAreaRegions(expired);
}

// When a player dismisses a linked timer effect early, the deletion broadcasts to every
// client; the GM reads the effect's areaRegion flag and clears the matching template.
function removeRegionForDeletedAreaEffect(item) {
  if (game.user?.isGM !== true) return;
  const link = item?.flags?.["pf2e-combater"]?.areaRegion
    ?? item?.getFlag?.("pf2e-combater", "areaRegion");
  if (!link?.regionId) return;
  deleteAreaRegions([{ regionId: link.regionId, sceneId: link.sceneId ?? null, effectUuid: null }])
    .catch((error) => console.warn(`${MODULE_ID} | Area region removal failed`, error));
}

Hooks.on("updateWorldTime", () => {
  sweepExpiredAreaTemplates().catch((error) => console.warn(`${MODULE_ID} | Area sweep failed`, error));
});

Hooks.on("canvasReady", () => {
  // New scene / re-draw: the cached wall-collision results no longer apply.
  clearMovementCollisionCache();
  sweepExpiredAreaTemplates().catch((error) => console.warn(`${MODULE_ID} | Area sweep failed`, error));
});

// The reachable-square sweeps cache wall collisions across rebuilds; any wall edit invalidates them.
for (const wallHook of ["createWall", "updateWall", "deleteWall"]) {
  Hooks.on(wallHook, () => clearMovementCollisionCache());
}

Hooks.on("deleteCombat", (combat) => {
  // A deleted combat's plans are dead weight: drop every draft (local + shared + actor flag) tied
  // to it, independent of whether its panel is open, so nothing lingers in storage.
  clearCombatDraftPlans(combat).catch((error) => console.warn(`${MODULE_ID} | Combat draft cleanup failed`, error));
  clearLockedTurnIntentsForCombat(combat);
  activePanel?.resetTurnIntent(combat);
  const activeCombatId = activeContext()?.combat?.id;
  const isActiveCombat = activeCombatId && activeCombatId === combat.id;
  const isCurrentCombat = game.combat && combat === game.combat;
  if (!isActiveCombat && !isCurrentCombat) return;
  clearMovementActionSpends();
  resetMovementPreview();
  if (activePanel) {
    const panel = activePanel;
    activePanel = null;
    panel.close().catch((error) => {
      console.warn(`${MODULE_ID} | Close failed`, error);
    });
  }
});

// When a combatant's turn ends, clear its execution plan (local + shared) so the plan
// persists through the whole turn and resets only afterward — not at the start of each round.
function clearEndedTurnDraft(combat) {
  const ended = previousTurnCombatant(combat);
  if (!ended || delayedTurn(ended)) return;
  const context = { combat, combatant: ended };
  clearDraftPlan(context);
  clearSharedDraftPlan(context).catch((error) => console.warn(`${MODULE_ID} | Shared draft cleanup failed`, error));
}

Hooks.on("updateCombat", async (combat, changed, options = {}) => {
  if (combat !== game.combat) return;
  if (options.turnEvents === false) {
    if (activePanel) await activePanel.refresh("combat-order");
    return;
  }
  if (!combat.started) {
    clearLockedTurnIntentsForCombat(combat);
    activePanel?.resetTurnIntent(combat);
    if (activePanel) await activePanel.refresh("combat-end");
    return;
  }
  if (!("turn" in changed) && !("round" in changed)) return;
  await sweepExpiredAreaTemplates();
  // Read the ended turn's plan for sustained cleanup BEFORE clearing it.
  await promptPreviousTurnSustainedCleanup(combat);
  clearEndedTurnDraft(combat);
  resetMovementPreview();
  if (skipAutoOpenForTurn(combat)) {
    if (activePanel && panelAutoOpened) {
      // Put away the panel this mode opened; one the user opened themselves stays.
      const panel = activePanel;
      activePanel = null;
      panelAutoOpened = false;
      await panel.close();
      refreshSceneControls();
    } else if (activePanel) {
      await activePanel.refresh("combat-turn");
    }
    return;
  }
  if (!setting(SETTINGS.autoOpen) && !activePanel) return;
  if (!panelComponentsEnabled() && !activePanel) return;
  if (autoOpenSuppressed && !activePanel) return;
  // The window follows the selected token (GM and players), so a turn change just refreshes the
  // open panel rather than jumping to the new active combatant. Only open fresh (to the selected
  // token, then the user's own combatant) when no panel is up yet.
  if (activePanel) {
    await activePanel.refresh("combat-turn");
  } else {
    await openCurrent("combat-turn");
  }
  // "Auto-fill at turn start": plan the turn that just started, when it is this user's to plan.
  await autoFillOnTurnStart(activePanel, combat);
});

Hooks.on("preUpdateToken", (token, changed) => {
  captureMovementOrigin(token, { changed });
});

Hooks.on("updateToken", (token, changed, options) => {
  const movementSpent = markMovementActionSpent(token, { changed, options });
  if (tokenUpdateChangesTacticOverride(changed)) scheduleRefresh("tactic-update");
  // A Hazarder hazard's progress or status moved: its disable steps change.
  if (tokenUpdateChangesHazarderState(changed)) scheduleRefresh("hazard-update");
  if (!tokenUpdateAffectsCombatGeometry(changed) && !("_movementHistory" in changed)) return;
  scheduleRefresh(movementSpent ? "token-movement" : "token-update");
});

Hooks.on("refreshToken", (token) => {
  if (!activePanel) return;
  // Ignore drag previews / clones: while you hold-and-drag (before committing) Foundry animates a
  // preview whose position changes every frame, which would rebuild the plan mid-drag. Only the
  // real, committed move matters — that arrives via updateToken on drop.
  if (token?.isPreview === true || token?.document?.isPreview === true || token?._original) return;
  if (!consumeTokenRefreshChange(token)) return;
  scheduleRefresh("token-refresh");
});

Hooks.on("targetToken", (user) => {
  if (user !== game.user) return;
  scheduleRefresh("target-change");
});

// The Combater window follows the selected token instead of tracking the active combatant — for
// both the GM and players, including owned tokens outside the encounter tracker.
Hooks.on("controlToken", (token, controlled) => {
  if (!controlled || !activePanel) return;
  if (isNonPlannableActorToken(token)) return;
  if (game.user?.isGM !== true && !actorOwnedByUser(token?.actor ?? token?.document?.actor)) return;
  // Grabbing a token to drag selects it, firing this hook. Rebuilding the panel for the token it
  // already shows is the hitch felt at drag-start — skip it. Only a genuine switch to a different
  // combatant's token needs the rebuild.
  if (token?.id && token.id === activePanel._context?.token?.id) return;
  const combatant = combatantForSelectedToken(token);
  // Switch the planned combatant cheaply, then rebuild on the debounce. Rebuilding synchronously
  // inside this canvas-thread hook is what makes selecting a token feel laggy.
  activePanel.selectCombatant?.(combatant ?? null);
  scheduleRefresh("token-control");
});

Hooks.on("updateActor", (actor, changes) => {
  // A player's own shared-draft sync (writeSharedDraftPlanActorFlag) also fires this hook on their
  // own client. Treating that self-inflicted echo as an ordinary actor-update would immediately
  // reset their just-chosen pinned Auto-fill plan back to the default -- refresh under a source
  // that isn't in CombaterPanel.js's RESET_PIN_REFRESH_SOURCES instead.
  const sharedDraftEcho = isSharedDraftPlanEcho(changes);
  if (sharedDraftEcho && consumeSharedDraftPlanRefreshSuppression(actor)) return;
  scheduleDocumentRefresh(actor, sharedDraftEcho ? "shared-draft-sync" : "actor-update");
  if (actorUpdateChangesIntelLedger(changes)) refreshCombatTrackerIntel();
});

Hooks.on("createItem", (item) => {
  scheduleDocumentRefresh(item, "item-create");
});

Hooks.on("UpdateBestiary", () => {
  if (game.modules.get("pf2e-bestiary-tracking")?.active) scheduleRefresh("bestiary-update");
});

Hooks.on("updateSetting", (setting) => {
  if (String(setting?.key ?? "").startsWith("pf2e-bestiary-tracking.")) scheduleRefresh("bestiary-update");
});

for (const event of ["createJournalEntryPage", "updateJournalEntryPage", "deleteJournalEntryPage"]) {
  Hooks.on(event, (page) => {
    if (String(page?.type ?? "").startsWith("pf2e-bestiary-tracking.")) scheduleRefresh("bestiary-update");
  });
}

Hooks.on("updateItem", (item) => {
  scheduleDocumentRefresh(item, "item-update");
});

Hooks.on("deleteItem", (item) => {
  removeRegionForDeletedAreaEffect(item);
  scheduleDocumentRefresh(item, "item-delete");
});

Hooks.on("createActiveEffect", (effect) => {
  scheduleDocumentRefresh(effect, "effect-create");
});

Hooks.on("updateActiveEffect", (effect) => {
  scheduleDocumentRefresh(effect, "effect-update");
});

Hooks.on("deleteActiveEffect", (effect) => {
  scheduleDocumentRefresh(effect, "effect-delete");
});
