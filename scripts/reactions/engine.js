// Reaction trigger engine: the hooks that tie detection, matching and the prompt cards together.
//
// Detection runs on the active GM's client only: one detector means one prompt, the GM sees hidden
// tokens and private rolls, and every document write happens where it is allowed. Every client
// draws the cards and wires their buttons.

import { MODULE_ID } from "../constants.js";
import { collectionValues } from "../foundry-data.js";
import { isVisionerActive, readVisionerDetectionState } from "../integrations/visioner.js";
import { combatForMessage } from "../rules/observed-intel.js";
import { reactionPromptMode, reactionPromptsPossible } from "../settings.js";
import { REACTION_CHECKER_ID, turnCombatantName } from "../state/turn-controls.js";
import { isDnd5e, isPf2eFamily } from "../system.js";
import { dnd5eMessageEvent, hpDropEvent } from "../systems/dnd5e/reaction-prompts.js";
import { decorateCard, promptFlag, refreshVisibleReactionCards, setCardHandlers } from "./card.js";
import { clearReactionCache } from "./catalog.js";
import { EVENT_KIND, actionKey, conditionTriggerEvent, initiativeTriggerEvent, messageTriggerEvent, moveTriggerEvent, turnTriggerEvent } from "./events.js";
import { sceneMetrics } from "./geometry.js";
import { matchReactions } from "./matcher.js";
import { PERCEIVE, createPromptMessages, promptSpecs } from "./prompt.js";
import { skipReactionFromCard, useReactionFromCard } from "./use.js";

const UNSEEN = new Set(["undetected", "unnoticed"]);
const VIDEO = /\.(?:webm|mp4|m4v|ogv)(?:\?|$)/i;

/** Whether this client should be detecting triggers at all. */
export function reactionEngineEnabled({ mode, reactionModuleActive, isActiveGM, supportedSystem } = {}) {
  return supportedSystem === true && isActiveGM === true && reactionModuleActive !== true && mode !== "off";
}

// --- Asked already? -------------------------------------------------------------------------------

export function createPromptStore() {
  return { prompted: new Set(), targets: new Map(), cards: new Map(), actions: new Map() };
}

const OPENERS = new Set([EVENT_KIND.SPELL_CAST, EVENT_KIND.ACTION_USED]);

/**
 * Numbers the source's actions with one item, so a second Strike with the same weapon in a turn is
 * a new action while the damage roll of the first still belongs to it. A spell or action card
 * opens an action; the attack roll right after it is part of that action, and any later attack
 * roll starts the next one. Everything else (damage, saves, rerolls) joins the current action.
 */
export function sequenceAction(store, event) {
  if (event.kind === EVENT_KIND.MOVE) return event;
  const base = actionKey({ ...event, actionSeq: undefined });
  const state = store.actions.get(base) ?? { seq: 0, last: null };
  if (!event.isReroll) {
    if (OPENERS.has(event.kind)) {
      state.seq += 1;
      state.last = "opener";
    } else if (event.kind === EVENT_KIND.STRIKE || event.kind === EVENT_KIND.SKILL_CHECK) {
      if (state.last !== "opener") state.seq += 1;
      state.last = "roll";
    }
  }
  store.actions.set(base, state);
  event.actionSeq = state.seq;
  return event;
}

function promptKeys(event, match) {
  const who = `${match.combatantId}|${match.reactionId}`;
  const keys = [`${actionKey(event)}|${who}`];
  // A guess is offered once a turn, not once per action.
  if (match.confidence !== "certain") keys.push(`${event.stamp}|possible|${who}`);
  return keys;
}

// One key per creature a damage event lands on, for a reaction Combater is sure about.
function damageKeys(event, match) {
  if (match.confidence !== "certain") return [];
  return event.targets.map((target) => `${event.stamp}|damage|${match.combatantId}|${match.reactionId}|${target.tokenId ?? target.actorId ?? ""}`);
}

/**
 * A damage roll that named its target was already asked about: the "damage taken" card that
 * follows it is the same damage and asks nothing. Each roll covers one such card.
 */
export function damageAlreadyAsked(store, event, match) {
  if (event.kind !== EVENT_KIND.DAMAGE_TAKEN) return false;
  const asked = damageKeys(event, match).filter((key) => store.damageAsked?.has(key));
  for (const key of asked) store.damageAsked.delete(key);
  return asked.length > 0;
}

export function rememberDamageAsked(store, event, match) {
  if (event.kind !== EVENT_KIND.DAMAGE_ROLL) return;
  store.damageAsked ??= new Set();
  for (const key of damageKeys(event, match)) store.damageAsked.add(key);
}

/** A reactor is asked about a reaction once per action (a Strike and its damage are one action). */
export function shouldPrompt(store, event, match) {
  return !promptKeys(event, match).some((key) => store.prompted.has(key));
}

export function rememberPrompt(store, event, match) {
  for (const key of promptKeys(event, match)) store.prompted.add(key);
}

// A reroll replaces the roll: forget what was asked about that action so it is asked afresh.
export function forgetAction(store, event) {
  const prefix = `${actionKey(event)}|`;
  for (const key of [...store.prompted]) if (key.startsWith(prefix)) store.prompted.delete(key);
}

// --- Detection (active GM) ------------------------------------------------------------------------

const stores = new Map();
let queue = Promise.resolve();

function storeFor(combatId) {
  if (!stores.has(combatId)) stores.set(combatId, createPromptStore());
  return stores.get(combatId);
}

function enabled() {
  const game = globalThis.game;
  return reactionEngineEnabled({
    mode: reactionPromptMode(),
    reactionModuleActive: game?.modules?.get?.(REACTION_CHECKER_ID)?.active === true,
    isActiveGM: game?.user?.isActiveGM === true,
    supportedSystem: isPf2eFamily() || isDnd5e(),
  });
}

function combatantFor(combat, ref) {
  if (!ref) return null;
  return collectionValues(combat?.combatants).find((entry) =>
    (ref.tokenId && entry.tokenId === ref.tokenId) || (!ref.tokenId && ref.actorId && entry.actorId === ref.actorId)) ?? null;
}

// What one player could perceive of the event (see prompt.js).
function perceiveFor(event, combat, userId) {
  const user = globalThis.game?.users?.get?.(userId);
  if (!user || user.isGM) return PERCEIVE.FULL;
  const source = combatantFor(combat, event.source);
  const sourceToken = source?.token ?? null;
  if (sourceToken) {
    if (sourceToken.hidden === true || source.hidden === true) return PERCEIVE.NONE;
    if (isVisionerActive()) {
      const mine = collectionValues(combat.combatants)
        .filter((entry) => entry.token && entry.actor?.testUserPermission?.(user, "OWNER"));
      const states = mine.map((entry) => {
        try {
          return readVisionerDetectionState(entry.token, sourceToken);
        } catch (_error) {
          return null;
        }
      });
      if (states.length && states.every((state) => UNSEEN.has(String(state)))) return PERCEIVE.NONE;
    }
  }
  if (event.messagePublic || event.seenBy.includes(userId)) return PERCEIVE.FULL;
  return PERCEIVE.REDACTED;
}

function portrait(combatant) {
  const candidates = [combatant?.actor?.img, combatant?.token?.texture?.src, combatant?.img];
  return candidates.find((src) => typeof src === "string" && src && !VIDEO.test(src)) ?? "";
}

function promptDeps(event, combat) {
  const game = globalThis.game;
  const users = collectionValues(game?.users).filter((user) => user?.active);
  return {
    mode: reactionPromptMode(),
    round: combat.round ?? null,
    gmIds: users.filter((user) => user.isGM).map((user) => user.id),
    ownersOf: (combatantId) => {
      const actor = combat.combatants.get(combatantId)?.actor;
      return users.filter((user) => !user.isGM && actor?.testUserPermission?.(user, "OWNER")).map((user) => user.id);
    },
    perceive: (userId) => perceiveFor(event, combat, userId),
    nameFor: (ref, userId) => {
      const combatant = combatantFor(combat, ref);
      return combatant ? turnCombatantName(combatant, game.users.get(userId)) : "";
    },
    rowInfo: (combatantId) => {
      const combatant = combat.combatants.get(combatantId);
      return { name: combatant?.name ?? combatant?.actor?.name ?? "", img: portrait(combatant) };
    },
  };
}

async function supersede(store, event) {
  const key = actionKey(event);
  for (const id of store.cards.get(key) ?? []) {
    const message = globalThis.game?.messages?.get?.(id);
    if (promptFlag(message) && !promptFlag(message).superseded) {
      await message.update({ [`flags.${MODULE_ID}.reactionPrompt.superseded`]: true });
    }
  }
  store.cards.delete(key);
  forgetAction(store, event);
}

async function processEvent(event, combat) {
  const store = storeFor(combat.id);
  sequenceAction(store, event);
  const key = actionKey(event);
  if (event.isReroll) await supersede(store, event);
  // A damage roll does not always name its target; the Strike of the same action did.
  if (event.kind === EVENT_KIND.STRIKE && event.targets.length) store.targets.set(key, event.targets);
  if (event.kind === EVENT_KIND.DAMAGE_ROLL && !event.targets.length && store.targets.has(key)) event.targets = store.targets.get(key);
  carryDamageTypes(store, event);

  const matches = matchReactions(event, combat, { includePossible: reactionPromptsPossible() })
    .filter((match) => shouldPrompt(store, event, match) && !damageAlreadyAsked(store, event, match));
  if (!matches.length) return;
  // Only a curated rule knows the mover left someone's reach; a read trigger may be about arriving.
  if (event.kind === EVENT_KIND.MOVE && !matches.some((match) => match.confidence === "certain")) event.moveNear = true;
  for (const match of matches) {
    rememberPrompt(store, event, match);
    rememberDamageAsked(store, event, match);
  }
  const messages = await createPromptMessages(promptSpecs(event, matches, promptDeps(event, combat)));
  if (messages.length) store.cards.set(key, [...(store.cards.get(key) ?? []), ...messages.map((message) => message.id)]);
}

/**
 * Applied damage ("damage taken" card, hit points dropping) does not say what kind it was; the
 * damage roll just before it, in the same turn, did. Without this "takes fire damage" answered cold.
 */
export function carryDamageTypes(store, event) {
  if (event.kind === EVENT_KIND.DAMAGE_ROLL && event.damageTypes.length) {
    store.lastDamage = { stamp: event.stamp, damageTypes: [...event.damageTypes] };
  } else if (event.kind === EVENT_KIND.DAMAGE_TAKEN && !event.damageTypes.length && store.lastDamage?.stamp === event.stamp) {
    event.damageTypes = [...store.lastDamage.damageTypes];
  }
  return event;
}

function enqueue(event, combat) {
  if (!event || !combat) return;
  queue = queue.then(() => processEvent(event, combat))
    .catch((error) => console.warn(`${MODULE_ID} | reaction engine`, error));
}

function onChatMessage(message) {
  if (!enabled()) return;
  const combat = combatForMessage(message);
  if (!combat?.started) return;
  enqueue(isDnd5e() ? dnd5eMessageEvent(message, combat) : messageTriggerEvent(message, combat), combat);
}

// D&D 5e posts no card for applied damage: hit points dropping is the event.
function onActorUpdate(actor, changed, options) {
  if (!isDnd5e() || !enabled() || changed?.system?.attributes?.hp === undefined) return;
  const combat = collectionValues(globalThis.game?.combats).find((entry) => entry.started
    && collectionValues(entry.combatants).some((combatant) => (actor.token?.id ? combatant.tokenId === actor.token.id : combatant.actorId === actor.id)));
  if (combat) enqueue(hpDropEvent({ actor, options, combat }), combat);
}

// The started fight an actor is in, and its combatant there.
function fightOf(actor) {
  for (const combat of collectionValues(globalThis.game?.combats)) {
    if (!combat?.started) continue;
    const combatant = collectionValues(combat.combatants)
      .find((entry) => (actor?.token?.id ? entry.tokenId === actor.token.id : entry.actorId === actor?.id));
    if (combatant) return { combat, combatant };
  }
  return null;
}

/** The conditions a new document puts on its actor: a PF2e condition item, or a D&D 5e status effect. */
export function gainedConditions(document) {
  if (document?.type === "condition") {
    const slug = String(document.slug ?? document.system?.slug ?? "").toLowerCase();
    return slug ? { slugs: [slug], name: document.name ?? slug } : null;
  }
  const statuses = [...(document?.statuses ?? [])].map((status) => String(status).toLowerCase()).filter(Boolean);
  return statuses.length ? { slugs: statuses, name: document.name ?? statuses[0] } : null;
}

function onConditionGained(document, wanted, lost = false) {
  if (!wanted() || !enabled()) return;
  const actor = document?.parent;
  const gained = actor ? gainedConditions(document) : null;
  const fight = gained ? fightOf(actor) : null;
  if (!fight) return;
  enqueue(conditionTriggerEvent({ combat: fight.combat, combatant: fight.combatant, conditions: gained.slugs, name: gained.name, id: document.id, lost }), fight.combat);
}

// Each combatant's initiative as last seen here: only the first value is a roll. Later changes are
// the tracker being reordered (Delay, a creature dropping to 0 HP, the GM dragging a row).
const knownInitiative = new Map();

/** Whether this initiative change is the creature's initiative being rolled, not a reordering. */
export function initiativeRolled(known, combatant, changed, started) {
  if (!combatant?.id || changed?.initiative === undefined) return false;
  // Unseen before in a fight already under way (the GM reloaded): it rolled long ago.
  const previous = known.has(combatant.id) ? known.get(combatant.id) : (started ? undefined : null);
  known.set(combatant.id, changed.initiative);
  return previous === null && changed.initiative !== null;
}

function onCombatantUpdate(combatant, changed) {
  const combat = combatant?.parent ?? combatant?.combat ?? null;
  const rolled = initiativeRolled(knownInitiative, combatant, changed, combat?.started === true);
  if (!rolled || !enabled()) return;
  if (combat) enqueue(initiativeTriggerEvent({ combat, combatant }), combat);
}

/** The squares a token passed in one leg of a move, from Foundry's movement record. */
export function movementPath(movement) {
  const points = [];
  const push = (point) => {
    const x = Number(point?.x);
    const y = Number(point?.y);
    const last = points.at(-1);
    if (Number.isFinite(x) && Number.isFinite(y) && !(last && last.x === x && last.y === y)) points.push({ x, y });
  };
  push(movement?.origin);
  for (const waypoint of movement?.passed?.waypoints ?? []) push(waypoint);
  push(movement?.destination);
  return points;
}

// Undone, teleported or shoved: not a move action, so it provokes nothing.
export function movementProvokes(movement, operation = null) {
  if (!movement || operation?.isUndo === true || movement.method === "undo") return false;
  return !(movement.passed?.waypoints ?? []).some((waypoint) => waypoint?.action === "displace");
}

// Foundry's moveToken hook runs on every client with the resolved movement: where it started,
// each waypoint it passed, and an id shared by the legs of one drag.
function onTokenMove(token, movement, operation) {
  if (!enabled() || !movementProvokes(movement, operation)) return;
  const combat = collectionValues(globalThis.game?.combats).find((entry) => entry.started
    && (entry.scene?.id ?? entry.scene) === token.parent?.id && combatantFor(entry, { tokenId: token.id }));
  if (!combat) return;
  const event = moveTriggerEvent({ token, path: movementPath(movement), combat, gridSize: sceneMetrics(token.parent).pixelSize });
  if (!event) return;
  const moveId = movement.chain?.[0] ?? movement.id;
  if (moveId) event.originUuid = `move:${moveId}`;
  enqueue(event, combat);
}

/** The turn events one combat update stands for: the previous creature's turn ending, the next one's starting. */
export function turnEvents(combat, changed) {
  if (!combat?.started || !changed || !("turn" in changed || "round" in changed)) return [];
  const previous = combat.combatants?.get?.(combat.previous?.combatantId) ?? null;
  const current = combat.combatant ?? null;
  return [
    previous && previous.id !== current?.id ? turnTriggerEvent({ combat, combatant: previous, kind: EVENT_KIND.TURN_END }) : null,
    current ? turnTriggerEvent({ combat, combatant: current, kind: EVENT_KIND.TURN_START }) : null,
  ].filter(Boolean);
}

function onCombatUpdate(combat, changed) {
  if (!enabled()) return;
  for (const event of turnEvents(combat, changed)) enqueue(event, combat);
}

// --- Registration ---------------------------------------------------------------------------------

let refreshTimer = null;
function refreshSoon() {
  if (refreshTimer) return;
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    try {
      refreshVisibleReactionCards();
    } catch (error) {
      console.warn(`${MODULE_ID} | reaction cards`, error);
    }
  }, 50);
}

let registered = false;
export function registerReactionEngineHooks() {
  const Hooks = globalThis.Hooks;
  if (registered || !Hooks) return;
  registered = true;
  setCardHandlers({ onUse: useReactionFromCard, onSkip: skipReactionFromCard });

  Hooks.on("createChatMessage", (message) => {
    try {
      onChatMessage(message);
    } catch (error) {
      console.warn(`${MODULE_ID} | reaction engine`, error);
    }
  });
  Hooks.on("moveToken", (token, movement, operation) => {
    try {
      onTokenMove(token, movement, operation);
    } catch (error) {
      console.warn(`${MODULE_ID} | reaction engine`, error);
    }
  });

  Hooks.on("updateActor", (actor, changed, options) => {
    try {
      onActorUpdate(actor, changed, options);
    } catch (error) {
      console.warn(`${MODULE_ID} | reaction engine`, error);
    }
  });
  Hooks.on("createItem", (item) => {
    try {
      onConditionGained(item, () => isPf2eFamily() && item?.type === "condition");
    } catch (error) {
      console.warn(`${MODULE_ID} | reaction engine`, error);
    }
  });
  Hooks.on("deleteItem", (item) => {
    try {
      onConditionGained(item, () => isPf2eFamily() && item?.type === "condition", true);
    } catch (error) {
      console.warn(`${MODULE_ID} | reaction engine`, error);
    }
  });
  Hooks.on("deleteActiveEffect", (effect) => {
    try {
      onConditionGained(effect, () => isDnd5e(), true);
    } catch (error) {
      console.warn(`${MODULE_ID} | reaction engine`, error);
    }
  });
  Hooks.on("createActiveEffect", (effect) => {
    try {
      onConditionGained(effect, () => isDnd5e());
    } catch (error) {
      console.warn(`${MODULE_ID} | reaction engine`, error);
    }
  });
  // A creature joining a fight has no initiative yet: its first one is a roll.
  Hooks.on("createCombatant", (combatant) => {
    if (combatant?.id) knownInitiative.set(combatant.id, combatant.initiative ?? null);
  });
  Hooks.on("deleteCombatant", (combatant) => knownInitiative.delete(combatant?.id));
  Hooks.on("updateCombatant", (combatant, changed) => {
    try {
      onCombatantUpdate(combatant, changed);
    } catch (error) {
      console.warn(`${MODULE_ID} | reaction engine`, error);
    }
  });
  Hooks.on("updateCombat", (combat, changed) => {
    try {
      onCombatUpdate(combat, changed);
    } catch (error) {
      console.warn(`${MODULE_ID} | reaction engine`, error);
    }
  });

  Hooks.on("renderChatMessageHTML", (message, html) => {
    try {
      if (isPf2eFamily() || isDnd5e()) decorateCard(message, html);
    } catch (error) {
      console.warn(`${MODULE_ID} | reaction cards`, error);
    }
  });
  // A card is only live while its trigger is: redraw when the turn, the fight or a reaction changes.
  for (const hook of ["updateCombat", "updateCombatant", "deleteCombatant", "pf2e-combater.reactionMarkerChanged", "pf2e-combater.reactionPromptsChanged"]) {
    Hooks.on(hook, refreshSoon);
  }
  Hooks.on("deleteCombat", (combat) => {
    stores.delete(combat?.id);
    refreshSoon();
  });
  for (const hook of ["createItem", "updateItem", "deleteItem"]) {
    Hooks.on(hook, (item) => {
      if (!item?.parent) return;
      clearReactionCache(item.parent);
      // Sundry marks a spent reaction with an effect item.
      if (item.type === "effect") refreshSoon();
    });
  }
}
