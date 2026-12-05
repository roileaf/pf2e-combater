import { isDnd5e } from "../system.js";
import { systemId } from "../system.js";
import { MODULE_ID } from "../constants.js";
import { collectionValues } from "../foundry-data.js";
import { t } from "../i18n.js";
import { actionBudget } from "../engine/action/budget.js";
import { currentActionTurn, resumesDelayedTurn, trackedActionContext } from "./action-tracker.js";
import { isSocketReady, requestTurnControl } from "../socket.js";
import { awaitingFirstTurn } from "../rules/reaction-block.js";
import { guarderReactionPool, guarderReactionsLeft } from "../integrations/guarder.js";
import { reactionsBeforeFirstTurn } from "../settings.js";
import { readDnd5eChatAction } from "../systems/dnd5e/tracker.js";
import { REACTION_COST } from "../systems/dnd5e/economy.js";

export const DELAY_FLAG = "delayedTurn";
export const READY_FLAG = "readiedAction";
export const READY_COST = 2;

// Ready is a 2-action activity in PF2e and a single action in D&D 5e.
export function readyCost() {
  return isDnd5e() ? 1 : READY_COST;
}
export const REACTION_FLAG = "reactionUsed";
export const REACTION_CHECKER_ID = "pf2e-reaction";
export const SUNDRY_ID = "sundry";
export const REACTION_USED_EFFECT_SLUG = "effect-reaction-used";
const queues = new Map();

export function delayedTurn(combatant) {
  return combatant?.flags?.[MODULE_ID]?.[DELAY_FLAG] ?? null;
}

export function readiedAction(combatant) {
  return combatant?.flags?.[MODULE_ID]?.[READY_FLAG] ?? null;
}

function hasReactionUsedEffect(actor) {
  return collectionValues(actor?.itemTypes?.effect)
    .some((item) => (item.slug ?? item.system?.slug) === REACTION_USED_EFFECT_SLUG && !item.isExpired && !item.system?.expired);
}

// Our own marker, PF2e Reaction Checker reporting the reaction spent, or Sundry's
// "Reaction Used" effect — the other two reset at the creature's turn start, so
// reactions used outside Combater count too.
export function reactionUsed(combatant) {
  // A guardian's reactions are PF2e Guarder's to count (general plus guardian-only).
  const guardian = guarderReactionPool(combatant?.actor);
  if (guardian) return guarderReactionsLeft(guardian) === 0;
  if (combatant?.flags?.[MODULE_ID]?.[REACTION_FLAG]) return true;
  const checker = globalThis.game?.modules?.get?.(REACTION_CHECKER_ID);
  if (checker?.active && combatant?.flags?.[REACTION_CHECKER_ID]?.state === false) return true;
  return hasReactionUsedEffect(combatant?.actor);
}

// Sundry's reaction tracking setting ("all" / "reaction-only" / "off"); its API adds the effect
// regardless, so we only call it when the GM turned that tracking on.
function sundryTracksReactions() {
  try {
    return globalThis.game?.settings?.get?.(SUNDRY_ID, "track.reaction-usage") !== "off";
  } catch {
    return false;
  }
}

// Sundry counts any attack roll made off the attacker's own turn as a Reactive Strike when that
// option is on. A readied Strike is such a roll, so Sundry has already counted it: reporting it too
// races Sundry's unawaited create and leaves two "Reaction Used" effects.
function sundryCountsOffTurnStrikes() {
  try {
    return sundryTracksReactions()
      && globalThis.game?.settings?.get?.(SUNDRY_ID, "track.reaction-usage.reactive-strike") === true;
  } catch {
    return false;
  }
}

// Whether Sundry counts this use by itself: a reaction's chat card when it tracks reactions, an
// off-turn Strike when that option is on. Asking it again would add a second use.
export function sundryCountsReactionUse({ strike = false } = {}) {
  if (!globalThis.game?.modules?.get?.(SUNDRY_ID)?.active) return false;
  return strike ? sundryCountsOffTurnStrikes() : sundryTracksReactions();
}

// Sundry tracks reactions as an actor effect with a use counter; ask it to count ours.
async function notifySundryReaction(actor) {
  if (!actor || !globalThis.game?.modules?.get?.(SUNDRY_ID)?.active || !sundryTracksReactions()) return;
  try {
    await globalThis.sundry?.api?.reactionUsed?.([actor]);
  } catch (error) {
    console.warn(`${MODULE_ID} | Sundry reaction tracking failed`, error);
  }
}

// PF2e Reaction Checker and Sundry count reaction cards themselves, and reactionUsed() reads both.
function externalReactionTracking() {
  const modules = globalThis.game?.modules;
  return Boolean(modules?.get?.(REACTION_CHECKER_ID)?.active)
    || Boolean(modules?.get?.(SUNDRY_ID)?.active && sundryTracksReactions());
}

// A reaction posted to chat (Shield Block from the sheet, or one Combater ran) spends that
// creature's reaction, on or off its turn. Item cards are left to Reaction Checker or Sundry when
// either tracks reactions; Combater's own reaction notes are invisible to them, so always count.
export function reactionCardSpend(message, combat = globalThis.game?.combat) {
  if (!combat?.started || !message) return null;
  const ownNote = message.flags?.[MODULE_ID]?.reactionUse === true;
  if (!ownNote && isDnd5e()) {
    if (!dnd5eReactionCard(message, combat)) return null;
  } else if (!ownNote) {
    if (message.isRoll || externalReactionTracking()) return null;
    let item;
    try { item = message.item; } catch (_error) { /* A deleted origin is not a reaction. */ }
    if ((item?.actionCost?.type ?? item?.system?.actionType?.value) !== "reaction") return null;
  }
  const tokenId = message.speaker?.token ?? null;
  const actorId = message.speaker?.actor ?? message.actor?.id ?? null;
  const combatant = collectionValues(combat.combatants).find((entry) =>
    (tokenId && entry.tokenId === tokenId) || (!tokenId && actorId && entry.actorId === actorId));
  if (!combatant || reactionUsed(combatant)) return null;
  // PF2e Guarder already counts a guardian's reaction cards.
  if (guarderReactionPool(combatant.actor)) return null;
  // No reaction yet before its first turn (when the GM runs it that way): nothing to spend.
  if (awaitingFirstTurn(combatant, combat, { reactionsBeforeFirstTurn: reactionsBeforeFirstTurn() })) return null;
  return { combat, combatant };
}

// D&D 5e: a usage card for a reaction spends it; so does an action used outside the creature's own
// turn (an Opportunity Attack, or the action it readied).
// A legendary action's card, by speaker: the attack or spell it makes posts its own "action" card
// right after, which is part of the legendary action, not a reaction.
const legendaryCards = new Map();
const LEGENDARY_FOLLOW_UP_MS = 15000;

function speakerKey(message) {
  return message?.speaker?.token ?? message?.speaker?.actor ?? null;
}

function dnd5eReactionCard(message, combat) {
  if (message?.system?.activation?.type === "legendary") {
    const key = speakerKey(message);
    if (key) legendaryCards.set(key, Date.now());
    return false;
  }
  const spend = readDnd5eChatAction(message);
  if (!spend) return false;
  const legendaryAt = legendaryCards.get(speakerKey(message));
  if (spend.cost === 1 && legendaryAt && Date.now() - legendaryAt < LEGENDARY_FOLLOW_UP_MS) {
    legendaryCards.delete(speakerKey(message));
    return false;
  }
  if (spend.cost === REACTION_COST) return true;
  if (spend.cost !== 1) return false;
  const active = combat?.combatant;
  const tokenId = message.speaker?.token ?? null;
  const actorId = message.speaker?.actor ?? null;
  return Boolean(active) && !((tokenId && active.tokenId === tokenId) || (!tokenId && actorId && active.actorId === actorId));
}

// Spends the creature's reaction: our own marker, plus PF2e Reaction Checker's
// availability flag when that module is active so both agree.
function reactionSpendChanges(combatant, round) {
  const changes = { [`flags.${MODULE_ID}.${REACTION_FLAG}`]: { round } };
  const checker = globalThis.game?.modules?.get?.(REACTION_CHECKER_ID);
  if (checker?.active && combatant?.flags?.[REACTION_CHECKER_ID]?.state === true) {
    changes[`flags.${REACTION_CHECKER_ID}.state`] = false;
  }
  return changes;
}

// Gives the reaction back: clears our marker, PF2e Reaction Checker's flag, and Sundry's
// "Reaction Used" effect, so a mis-click on the glyph is fully undone.
async function refundReaction(combatant) {
  const changes = { [`flags.${MODULE_ID}.-=${REACTION_FLAG}`]: null };
  const checker = globalThis.game?.modules?.get?.(REACTION_CHECKER_ID);
  if (checker?.active && combatant?.flags?.[REACTION_CHECKER_ID]?.state === false) {
    changes[`flags.${REACTION_CHECKER_ID}.state`] = true;
  }
  await combatant.update(changes, { turnEvents: false });
  const actor = combatant.actor;
  const effects = collectionValues(actor?.itemTypes?.effect)
    .filter((item) => (item.slug ?? item.system?.slug) === REACTION_USED_EFFECT_SLUG)
    .map((item) => item.id);
  if (effects.length) await actor.deleteEmbeddedDocuments("Item", effects);
}

export function ownsTurn(combatant, user = globalThis.game?.user) {
  return Boolean(user?.isGM || combatant?.actor?.testUserPermission?.(user, "OWNER"));
}

export function turnIdentity(combat = globalThis.game?.combat) {
  return { combatId: combat?.id, round: combat?.round, combatantId: combat?.combatant?.id,
    turnKey: currentActionTurn(combat)?.key ?? null };
}

export function turnCombatantName(combatant, user = globalThis.game?.user) {
  if (!user?.isGM && (combatant?.hidden || combatant?.visible === false
    || (globalThis.game?.pf2e?.settings?.tokens?.nameVisibility && combatant?.playersCanSeeName === false))) {
    return t("TurnControls.Unknown", "Unknown creature");
  }
  return combatant?.name ?? combatant?.actor?.name ?? t("TurnControls.Unknown", "Unknown creature");
}

export function delayTargets(combat, user = globalThis.game?.user) {
  const index = combat?.turn ?? -1;
  const turns = combat?.turns ?? [];
  return [...turns.slice(index + 1), ...turns.slice(0, index)]
    .filter((entry) => Number.isFinite(entry.initiative) && !entry.isDefeated && !delayedTurn(entry)
      && (user?.isGM || (!entry.hidden && entry.visible !== false)))
    .map((entry) => ({
      id: entry.id, name: turnCombatantName(entry, user),
      img: entry.img || entry.token?.texture?.src || entry.actor?.img || "icons/svg/mystery-man.svg",
      initiative: entry.initiative, order: turns.indexOf(entry) + 1,
      nextRound: turns.indexOf(entry) < index,
    }));
}

// Fleeing and Confused forbid Delay and Ready: the blocking condition's name, or "".
function turnBlockingCondition(combatant) {
  const blocker = collectionValues(combatant?.actor?.itemTypes?.condition)
    .find((item) => item.active !== false && !item.system?.expired && ["fleeing", "confused"].includes(item.slug ?? item.system?.slug));
  return blocker ? blocker.name ?? blocker.slug ?? blocker.system?.slug : "";
}

export function delayUnavailableReason(combat) {
  const active = combat?.combatant;
  if (!combat?.started || !active || delayedTurn(active)) return t("TurnControls.NotCurrent", "This turn is no longer active.");
  const blocker = turnBlockingCondition(active);
  if (blocker) return t("TurnControls.CannotDelay", "{condition} prevents Delay.", { condition: blocker });
  const context = trackedActionContext({ combat, combatant: active, actor: active.actor }, { combat });
  if (!context.actionTracker) return t("TurnControls.TrackerRequired", "Wait for the turn's action tracker to initialize.");
  if (context.actionTracker.entries.length || context.actionsSpent.total > 0) {
    return t("TurnControls.DelayAtStart", "Delay is available at turn start, before spending actions.");
  }
  return "";
}

// Ready (Player Core): 2 actions, concentrate, then the turn ends. Fleeing and
// Confused forbid it, as they do Delay.
export function readyUnavailableReason(combat) {
  const active = combat?.combatant;
  if (!combat?.started || !active || delayedTurn(active)) return t("TurnControls.NotCurrent", "This turn is no longer active.");
  const blocker = turnBlockingCondition(active);
  if (blocker) return t("TurnControls.CannotReady", "{condition} prevents Ready.", { condition: blocker });
  const context = trackedActionContext({ combat, combatant: active, actor: active.actor }, { combat });
  if (!context.actionTracker) return t("TurnControls.TrackerRequired", "Wait for the turn's action tracker to initialize.");
  if (actionBudget(context).normalActions < readyCost()) {
    return isDnd5e()
      ? t("Dnd5e.ReadyNeedsAction", "Ready needs your action.")
      : t("TurnControls.ReadyNeedsActions", "Ready needs 2 actions remaining.");
  }
  return "";
}

// Attacks already made this turn. A readied attack keeps the MAP it had when readied.
export function attacksThisTurn(combat) {
  const active = combat?.combatant;
  const context = trackedActionContext({ combat, combatant: active, actor: active?.actor }, { combat });
  return (context?.actionTracker?.entries ?? []).filter((entry) => entry.slug === "strike").length;
}

const READY_MOVEMENT_SLUGS = new Set(["stride", "step"]);

function readyMovement(value) {
  if (!value || typeof value !== "object" || !READY_MOVEMENT_SLUGS.has(value.slug)) return null;
  const x = Number(value.destination?.x);
  const y = Number(value.destination?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const elevation = Number(value.destination?.elevation);
  let movementPlan = null;
  try {
    movementPlan = value.movementPlan ? JSON.parse(JSON.stringify(value.movementPlan)) : null;
  } catch (_error) {
    movementPlan = null;
  }
  return { slug: value.slug, destination: { x, y, ...(Number.isFinite(elevation) ? { elevation } : {}) }, movementPlan };
}

function readyPayload(request) {
  const text = (value, max) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
  const label = text(request.label, 80);
  if (!label) throw Error(t("TurnControls.ReadyIncomplete", "Choose an action to ready."));
  const mapIndex = Math.max(0, Math.min(2, Math.trunc(Number(request.mapIndex)) || 0));
  return {
    label,
    strike: text(request.strike, 80) || null,
    skillAction: text(request.skillAction, 60) || null,
    mapIndex,
    movement: readyMovement(request.movement),
  };
}

// Move a waiting creature together with anyone waiting after it. Native PF2e
// initiative priorities resolve ties without renumbering everyone else's rolls.
export function orderAfter(combat, moverId, afterId) {
  const turns = combat.turns;
  const movingIds = new Set([moverId]);
  for (let pass = 0; pass < turns.length; pass += 1) {
    for (const entry of turns) if (movingIds.has(delayedTurn(entry)?.afterId)) movingIds.add(entry.id);
  }
  if (movingIds.has(afterId)) throw Error(t("TurnControls.InvalidTarget", "Choose another creature to return after."));
  const anchor = turns.find((entry) => entry.id === afterId);
  if (!anchor || !Number.isFinite(anchor.initiative)) throw Error(t("TurnControls.InvalidTarget", "Choose another creature to return after."));
  const block = [turns.find((entry) => entry.id === moverId), ...turns.filter((entry) => entry.id !== moverId && movingIds.has(entry.id))].filter(Boolean);
  const ordered = turns.filter((entry) => !movingIds.has(entry.id));
  ordered.splice(ordered.indexOf(anchor) + 1, 0, ...block);
  if (ordered.every((entry, index) => entry.id === turns[index].id)) return { ordered, updates: [], movingIds };
  const tied = ordered.filter((entry) => movingIds.has(entry.id) || entry.initiative === anchor.initiative);
  const updates = tied.map((entry, priority) => ({
    _id: entry.id, initiative: anchor.initiative,
    flags: { [systemId()]: { overridePriority: { [anchor.initiative]: priority } } },
  }));
  return { ordered, updates, movingIds };
}

async function moveAndAdvance(combat, mover, afterId, nextId, round, delay = null) {
  // An open-ended Delay keeps its slot until the creature picks where to jump in.
  const { ordered, updates } = afterId ? orderAfter(combat, mover.id, afterId) : { ordered: [...combat.turns], updates: [] };
  if (delay) {
    let update = updates.find((entry) => entry._id === mover.id);
    if (!update) updates.push(update = { _id: mover.id, flags: {} });
    update.flags[MODULE_ID] = { [DELAY_FLAG]: delay };
  }
  const turn = ordered.findIndex((entry) => entry.id === nextId);
  if (turn < 0) throw Error(t("TurnControls.NotCurrent", "This turn is no longer active."));
  // A single update avoids a transient current combatant while initiative is sorted.
  await combat.update({ ...(updates.length ? { combatants: updates } : {}), round, turn }, {
    diff: false, direction: 1, combaterNextCombatantId: nextId,
    worldTime: { delta: combat.getTimeDelta?.(combat.round, combat.turn, round, round > combat.round ? 0 : combat.turn + 1) ?? 0 },
  });
}

async function performTurnControl(request, senderId) {
  const combat = globalThis.game?.combats?.get?.(request.combatId) ?? globalThis.game?.combat;
  const user = globalThis.game?.users?.get?.(senderId);
  const activeGM = globalThis.game?.users?.activeGM;
  if (!globalThis.game?.user?.isGM || (activeGM && activeGM.id !== globalThis.game.user.id)
    || !user?.active || !combat?.started || combat.id !== request.combatId) {
    throw Error(t("TurnControls.Unavailable", "An active GM is required for turn controls."));
  }
  if (request.action === "ready-move") {
    const holder = combat.combatants.get(request.readiedId);
    const ready = readiedAction(holder);
    if (!ready?.movement) throw Error(t("TurnControls.NotReadied", "This creature has no readied action."));
    if (!ownsTurn(holder, user)) throw Error(t("TurnControls.NotOwner", "You can only control your own turn."));
    const movement = readyMovement({ ...request.movement, slug: ready.movement.slug });
    if (!movement) throw Error(t("TurnControls.ReadyMoveInvalid", "Choose a destination on the canvas."));
    // Replace the route outright: a document update would merge into the old plan's keys.
    await holder.update({ [`flags.${MODULE_ID}.${READY_FLAG}.-=movement`]: null }, { turnEvents: false });
    await holder.update({ [`flags.${MODULE_ID}.${READY_FLAG}.movement`]: movement }, { turnEvents: false });
    return true;
  }
  if (request.action === "ready-clear") {
    const holder = combat.combatants.get(request.readiedId);
    const ready = readiedAction(holder);
    if (!ready) throw Error(t("TurnControls.NotReadied", "This creature has no readied action."));
    if (!ownsTurn(holder, user)) throw Error(t("TurnControls.NotOwner", "You can only control your own turn."));
    // Using a readied action is a reaction; discarding it spends nothing.
    const spent = request.used === true ? reactionSpendChanges(holder, combat.round) : {};
    await holder.update({ [`flags.${MODULE_ID}.-=${READY_FLAG}`]: null, ...spent }, { turnEvents: false });
    if (request.used === true && !(ready.strike && sundryCountsOffTurnStrikes())) await notifySundryReaction(holder.actor);
    return true;
  }
  if (request.action === "prepare-aid") {
    // Prepare to Aid is spent on the creature's own turn and leaves the Aid reaction waiting, like a
    // readied action: it shares the readied slot, so it gets the same Use button and expiry.
    const holder = combat.combatants.get(request.readiedId);
    if (!holder) throw Error(t("TurnControls.NotCurrent", "This turn is no longer active."));
    if (!ownsTurn(holder, user)) throw Error(t("TurnControls.NotOwner", "You can only control your own turn."));
    const text = (value, max) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
    const aid = { allyUuid: text(request.allyUuid, 200), allyName: text(request.allyName, 80) };
    const label = t("Action.PrepareToAid", "Prepare to Aid");
    await holder.update({ [`flags.${MODULE_ID}.${READY_FLAG}`]: { label, aid, round: combat.round } }, { turnEvents: false });
    return true;
  }
  if (request.action === "reaction") {
    const holder = combat.combatants.get(request.reactionId);
    if (!holder) throw Error(t("TurnControls.NotCurrent", "This turn is no longer active."));
    if (!ownsTurn(holder, user)) throw Error(t("TurnControls.NotOwner", "You can only control your own turn."));
    if (request.used === true) {
      if (reactionUsed(holder)) return true;
      await holder.update(reactionSpendChanges(holder, combat.round), { turnEvents: false });
      if (request.sundryCounted !== true) await notifySundryReaction(holder.actor);
    } else if (reactionUsed(holder)) {
      await refundReaction(holder);
    }
    return true;
  }
  const expected = turnIdentity(combat);
  if (expected.round !== request.round || expected.combatantId !== request.combatantId || expected.turnKey !== request.turnKey) {
    throw Error(t("TurnControls.NotCurrent", "This turn is no longer active."));
  }
  const active = combat.combatant;
  if (request.action === "rejoin") {
    // Delay (Player Core): return at the end of any other creature's turn. The
    // waiting creature queues behind the current turn, which then ends normally.
    const mover = combat.turns.find((entry) => entry.id === request.delayedId && delayedTurn(entry));
    if (!mover || mover.id === active.id) throw Error(t("TurnControls.NotDelayed", "This creature is no longer delaying."));
    if (!ownsTurn(mover, user)) throw Error(t("TurnControls.NotOwner", "You can only control your own turn."));
    const { ordered, updates } = orderAfter(combat, mover.id, active.id);
    let update = updates.find((entry) => entry._id === mover.id);
    if (!update) updates.push(update = { _id: mover.id, flags: {} });
    update.flags[MODULE_ID] = { [DELAY_FLAG]: { ...delayedTurn(mover), afterId: active.id } };
    await combat.update({ combatants: updates, turn: ordered.findIndex((entry) => entry.id === active.id) }, {
      turnEvents: false, diff: false, combaterNextCombatantId: active.id,
    });
    return true;
  }
  if (!ownsTurn(active, user)) throw Error(t("TurnControls.NotOwner", "You can only control your own turn."));
  if (request.action === "end") {
    await combat.nextTurn();
    return true;
  }
  if (request.action === "ready") {
    const reason = readyUnavailableReason(combat);
    if (reason) throw Error(reason);
    const readied = { ...readyPayload(request), round: combat.round, turnKey: expected.turnKey };
    await active.update({ [`flags.${MODULE_ID}.${READY_FLAG}`]: readied }, { turnEvents: false });
    await combat.nextTurn();
    return true;
  }
  if (request.action !== "delay") throw Error(t("TurnControls.InvalidRequest", "Unknown turn control."));
  const reason = delayUnavailableReason(combat);
  if (reason) throw Error(reason);
  const afterId = request.afterId || null;
  if (afterId && !delayTargets(combat, user).some((target) => target.id === afterId)) {
    throw Error(t("TurnControls.InvalidTarget", "Choose another creature to return after."));
  }
  const index = combat.turns.indexOf(active);
  const next = [...combat.turns.slice(index + 1), ...combat.turns.slice(0, index)]
    .find((entry) => !delayedTurn(entry) && (!combat.settings?.skipDefeated || !entry.isDefeated));
  if (!next) throw Error(t("TurnControls.NoNext", "No other creature can take a turn."));
  const tracked = trackedActionContext({ combat, combatant: active, actor: active.actor }, { combat });
  const delay = {
    afterId, round: combat.round, originalInitiative: active.initiative,
    originalPreviousId: combat.turns[(index + combat.turns.length - 1) % combat.turns.length]?.id,
    pool: tracked.actionTracker.pool, quickenedAllowed: tracked.quickenedAllowed,
  };
  const nextRound = combat.round + Number(combat.turns.indexOf(next) < index);
  await moveAndAdvance(combat, active, afterId, next.id, nextRound, delay);
  return true;
}

// The active GM runs turn controls; anyone else asks it over the socket.
export function sendTurnControlRequest(request) {
  const user = globalThis.game?.user;
  const activeGM = globalThis.game?.users?.activeGM;
  return user?.isGM && (!activeGM || activeGM.id === user.id)
    ? handleTurnControl.call({ socketdata: { userId: user.id } }, request)
    : requestTurnControl(request);
}

// socketlib supplies the sender on `this`; never accept an actor/user identity
// from the request as permission to mutate the encounter. Serialize double-clicks.
export function handleTurnControl(request = {}) {
  const senderId = this?.socketdata?.userId ?? globalThis.game?.user?.id;
  const key = request.combatId;
  const run = (queues.get(key) ?? Promise.resolve()).catch(() => {}).then(() => performTurnControl(request, senderId));
  queues.set(key, run);
  return run.finally(() => { if (queues.get(key) === run) queues.delete(key); });
}

// A player's own End turn (Foundry's tracker, PF2e's, or another module's) can't carry the
// bookkeeping a turn change needs, and Foundry rejects any extra data from a player. With a GM
// online, run it there instead: cancel the player's update and ask the GM to end the turn.
function forwardPlayerTurnChange(combat, changed) {
  const round = Object.hasOwn(changed, "round") ? Number(changed.round) : combat.round;
  const turn = Object.hasOwn(changed, "turn") ? Number(changed.turn) : combat.turn;
  const advancing = round > combat.round || (round === combat.round && turn > combat.turn);
  if (!advancing || !globalThis.game?.users?.activeGM || !isSocketReady()) return undefined;
  requestTurnControl({ ...turnIdentity(combat), action: "end" })
    .catch((error) => globalThis.ui?.notifications?.warn?.(error?.message ?? String(error)));
  return false;
}

export function registerTurnControlHooks(refresh) {
  // Runs after the tracker hook, replacing only a resumed turn's pool. The PF2e
  // round markers prevent a delayed turn crossing a round boundary from running
  // its start/end effects a second time.
  Hooks.on("preUpdateCombat", (combat, changed, options = {}) => {
    if (options.turnEvents === false || !("turn" in changed || "round" in changed)) return undefined;
    if (globalThis.game?.user?.isGM !== true) return forwardPlayerTurnChange(combat, changed);
    const next = combat.combatants.get(options.combaterNextCombatantId)
      ?? combat.turns[changed.turn ?? combat.turn];
    const delay = delayedTurn(next);
    const round = changed.round ?? combat.round;
    if (!delay) return;
    if (resumesDelayedTurn(delay, round)) {
      const snapshot = changed[`flags.${MODULE_ID}.actionTurn`];
      if (snapshot) Object.assign(snapshot, { pool: delay.pool, quickenedAllowed: delay.quickenedAllowed });
      const updates = changed.combatants ??= [];
      let update = updates.find((entry) => entry._id === next.id);
      if (!update) updates.push(update = { _id: next.id });
      update.flags ??= {};
      const scope = systemId();
      update.flags[scope] = { ...update.flags[scope], roundOfLastTurn: round, roundOfLastTurnEnd: round };
    }
  });
  Hooks.on("updateCombat", (combat, changed, options = {}) => {
    refresh("turn-controls");
    if (options.turnEvents === false || !globalThis.game?.user?.isActiveGM) return;
    const active = combat.combatant;
    const changes = {};
    if (delayedTurn(active)) changes[`flags.${MODULE_ID}.-=${DELAY_FLAG}`] = null;
    // A readied action lasts until the start of its owner's next turn.
    if (("turn" in changed || "round" in changed) && readiedAction(active)) changes[`flags.${MODULE_ID}.-=${READY_FLAG}`] = null;
    // A creature regains its reaction at the start of its turn.
    if (("turn" in changed || "round" in changed) && reactionUsed(active)) changes[`flags.${MODULE_ID}.-=${REACTION_FLAG}`] = null;
    if (!Object.keys(changes).length) return;
    active.update(changes, { turnEvents: false })
      .catch((error) => console.warn(`${MODULE_ID} | Turn flag cleanup failed`, error));
  });
  Hooks.on("updateCombatant", () => refresh("turn-controls"));
  // Only the client that posted the reaction asks; the GM applies it like the tracker's glyph.
  Hooks.on("createChatMessage", (message, _options, userId) => {
    const user = globalThis.game?.user;
    if (userId !== user?.id) return;
    const spend = reactionCardSpend(message);
    if (!spend) return;
    const request = { ...turnIdentity(spend.combat), action: "reaction", reactionId: spend.combatant.id, used: true };
    const activeGM = globalThis.game?.users?.activeGM;
    const sent = user.isGM && (!activeGM || activeGM.id === user.id)
      ? handleTurnControl.call({ socketdata: { userId: user.id } }, request)
      : requestTurnControl(request);
    Promise.resolve(sent).catch((error) => console.warn(`${MODULE_ID} | Reaction tracking failed`, error));
  });
}
