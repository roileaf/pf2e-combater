// The reaction prompt card: drawn from the message's flag every time it renders, so its state
// (pending, used, skipped, expired) always reflects the combat as it is now.

import { MODULE_ID } from "../constants.js";
import { t } from "../i18n.js";
import { reactionPromptsShown } from "../settings.js";
import { ownsTurn, reactionUsed } from "../state/turn-controls.js";
import { liveStamp } from "./events.js";

export const ROW_STATE = Object.freeze({ PENDING: "pending", USED: "used", SKIPPED: "skipped", EXPIRED: "expired" });

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

/**
 * A row's state right now. What the GM recorded (used, skipped) is final; otherwise the row is
 * live only while the trigger is: same turn, creature still in the fight, reaction still unspent,
 * and the roll not replaced by a reroll.
 */
export function rowState(row, { stamp, currentStamp, reactionSpent = false, inCombat = true, superseded = false } = {}) {
  if (row?.state === ROW_STATE.USED || row?.state === ROW_STATE.SKIPPED) return row.state;
  if (superseded || !inCombat || reactionSpent || !currentStamp || stamp !== currentStamp) return ROW_STATE.EXPIRED;
  return ROW_STATE.PENDING;
}

// Up to this many weapons are one-click chips; more fall back to a dropdown.
const STRIKE_CHIPS = 3;

function strikePicker(strikes) {
  const label = escapeHtml(t("Reactions.StrikeWith", "Strike with"));
  if (strikes.length <= STRIKE_CHIPS) {
    return `<div class="combater-reaction-chips" role="group" aria-label="${label}">`
      + strikes.map((strike, index) => `<button type="button" class="combater-reaction-chip" data-strike-chip="${escapeHtml(strike.id)}" aria-pressed="${index === 0}">${escapeHtml(strike.label)}</button>`).join("")
      + "</div>";
  }
  return `<select class="combater-reaction-strike" data-strike aria-label="${label}">${strikes.map((strike) => `<option value="${escapeHtml(strike.id)}">${escapeHtml(strike.label)}</option>`).join("")}</select>`;
}

// One reaction a creature may use: its name (and who it is aimed at), what it would do, the
// weapon choice, and its buttons. `skip` is the row's Skip button when this is its only reaction.
function optionHtml(option, { live, canUse, target = "", skip = "" }) {
  const possible = option.confidence !== "certain";
  const strikes = Array.isArray(option.strikes) ? option.strikes : [];
  const title = strikes.length === 1 ? `${option.name} · ${strikes[0].label}` : option.name;
  const aim = target
    ? `<span class="combater-reaction-target"><i class="fa-solid fa-arrow-right" inert></i>${escapeHtml(target)}</span>`
    : "";
  const maybe = possible
    ? `<span class="combater-reaction-maybe">${escapeHtml(t("Reactions.MayApply", "May apply"))}</span>`
    : "";
  const note = option.note
    ? `<span class="combater-reaction-note">${escapeHtml(option.note)}</span>`
    : "";
  // A reaction offered from a guess, or listed by hand, says what it waits for.
  const trigger = (possible || option.listed) && option.triggerText
    ? `<span class="combater-reaction-trigger">${escapeHtml(option.triggerText)}</span>`
    : "";
  const usable = live && canUse;
  const picker = usable && strikes.length > 1 ? strikePicker(strikes) : "";
  const actions = usable
    ? `<div class="combater-reaction-actions"><button type="button" class="combater-reaction-use" data-action="use-reaction">${escapeHtml(t("Reactions.Use", "Use"))}</button>${skip}</div>`
    : "";
  return `<div class="combater-reaction-option" data-reaction-id="${escapeHtml(option.reactionId)}" data-confidence="${possible ? "possible" : "certain"}">`
    + `<div class="combater-reaction-text"><span class="combater-reaction-title"><strong>${escapeHtml(title)}</strong>${aim}${maybe}</span>${note}${trigger}</div>`
    + `${picker}${actions}</div>`;
}

// A settled row is one quiet line: who, and what became of the offer.
function statusHtml(state, row) {
  if (state === ROW_STATE.USED) {
    return `<span class="combater-reaction-status"><i class="fa-solid fa-check" inert></i>${escapeHtml(t("Reactions.StateUsed", "Used {name}", { name: row.usedName || t("Reactions.TheReaction", "the reaction") }))}</span>`;
  }
  if (state === ROW_STATE.SKIPPED) return `<span class="combater-reaction-status">${escapeHtml(t("Reactions.StateSkipped", "Skipped"))}</span>`;
  return `<span class="combater-reaction-status">${escapeHtml(t("Reactions.StateExpired", "Expired"))}</span>`;
}

/**
 * The card's HTML. `view.states[combatantId]` is each row's state, `view.canUse[combatantId]`
 * whether the reader owns that creature (both default to a live, usable row), and
 * `view.targetNames[tokenId]` the name of the creature a Strike reaction is aimed at.
 */
export function cardHtml(flag, view = {}) {
  const rows = (flag?.rows ?? []).map((row) => {
    const state = view.states?.[row.combatantId] ?? row.state ?? ROW_STATE.PENDING;
    const live = state === ROW_STATE.PENDING;
    const canUse = view.canUse?.[row.combatantId] !== false;
    const options = row.options ?? [];
    const portrait = row.img
      ? `<img class="combater-reaction-portrait" src="${escapeHtml(row.img)}" alt="" loading="lazy">`
      : `<span class="combater-reaction-portrait is-empty"><i class="fa-solid fa-user" inert></i></span>`;
    const skip = live && canUse
      ? `<button type="button" class="combater-reaction-skip" data-action="skip-reaction">${escapeHtml(t("Reactions.Skip", "Skip"))}</button>`
      : "";
    const alone = options.length === 1;
    const body = live
      ? options.map((option) => optionHtml(option, {
        live, canUse, target: view.targetNames?.[option.strikeTargetTokenId] ?? "", skip: alone ? skip : "",
      })).join("") + (!alone && skip ? `<div class="combater-reaction-actions">${skip}</div>` : "")
      : statusHtml(state, row);
    return `<div class="combater-reaction-row" data-combatant-id="${escapeHtml(row.combatantId)}" data-state="${escapeHtml(state)}">`
      + `${portrait}<div class="combater-reaction-body"><span class="combater-reaction-who">${escapeHtml(row.name)}</span>${body}</div></div>`;
  }).join("");
  const round = Number.isFinite(Number(flag?.round)) && flag?.round !== null
    ? `<span class="combater-reaction-round">${escapeHtml(t("Reactions.Round", "Round {round}", { round: flag.round }))}</span>`
    : "";
  return `<div class="pf2e-combater-reaction-card" data-event-id="${escapeHtml(flag?.eventId)}"${flag?.manual ? " data-manual" : ""}>`
    + `<p class="combater-reaction-sentence"><i class="fa-solid ${flag?.manual ? "fa-list" : "fa-reply"}" inert></i><span>${escapeHtml(flag?.sentence)}</span>${round}</p>${rows}</div>`;
}

export function promptFlag(message) {
  return message?.flags?.[MODULE_ID]?.reactionPrompt ?? null;
}

// The live state of one row on this client.
export function liveRowState(flag, row) {
  const combat = globalThis.game?.combats?.get?.(flag?.combatId) ?? null;
  const combatant = combat?.combatants?.get?.(row?.combatantId) ?? null;
  return rowState(row, {
    stamp: flag?.stamp,
    currentStamp: liveStamp(combat),
    inCombat: Boolean(combatant),
    reactionSpent: combatant ? reactionUsed(combatant) : false,
    superseded: flag?.superseded === true,
  });
}

let handlers = { onUse: null, onSkip: null };
// The Use and Skip handlers live in use.js; the engine hands them over at start-up.
export function setCardHandlers(next) {
  handlers = { ...handlers, ...next };
}

function rootOf(html) {
  return html instanceof globalThis.HTMLElement ? html : html?.[0] ?? null;
}

// Draws the card into a rendered chat message and wires its buttons.
export function decorateCard(message, html) {
  const flag = promptFlag(message);
  const root = rootOf(html);
  if (!flag || !root) return;
  // A list the reader asked for is shown whatever the prompt setting says.
  if (!flag.manual && !reactionPromptsShown()) {
    root.style.display = "none";
    return;
  }
  root.style.display = "";
  const holder = root.querySelector(".message-content") ?? root;
  const combat = globalThis.game?.combats?.get?.(flag.combatId) ?? null;
  const states = {};
  const canUse = {};
  const targetNames = {};
  for (const row of flag.rows ?? []) {
    states[row.combatantId] = liveRowState(flag, row);
    canUse[row.combatantId] = ownsTurn(combat?.combatants?.get?.(row.combatantId));
    for (const option of row.options ?? []) {
      const tokenId = option.strikeTargetTokenId;
      // The name the tracker shows this reader, so a hidden name stays hidden.
      const aimedAt = tokenId ? Array.from(combat?.combatants ?? []).find((entry) => entry.tokenId === tokenId) : null;
      if (aimedAt?.name) targetNames[tokenId] = aimedAt.name;
    }
  }
  holder.innerHTML = cardHtml(flag, { states, canUse, targetNames });
  // Weapon chips: one is always picked.
  for (const chip of holder.querySelectorAll("[data-strike-chip]")) {
    chip.addEventListener("click", (event) => {
      event.preventDefault();
      for (const other of chip.parentElement.querySelectorAll("[data-strike-chip]")) other.setAttribute("aria-pressed", String(other === chip));
    });
  }
  for (const button of holder.querySelectorAll("button[data-action]")) {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      const row = button.closest("[data-combatant-id]");
      const option = button.closest("[data-reaction-id]");
      const combatantId = row?.dataset.combatantId;
      if (!combatantId) return;
      const done = button.dataset.action === "use-reaction"
        ? handlers.onUse?.({ message, combatantId, reactionId: option?.dataset.reactionId, strikeId: option?.querySelector('[data-strike-chip][aria-pressed="true"]')?.dataset.strikeChip ?? option?.querySelector("[data-strike]")?.value ?? null, event, button })
        : handlers.onSkip?.({ message, combatantId, event, button });
      Promise.resolve(done).catch((error) => {
        console.warn(`${MODULE_ID} | reaction prompt`, error);
        globalThis.ui?.notifications?.warn?.(error?.message ?? String(error));
      });
    });
  }
}

// Redraws the reaction cards already in the chat log: the turn moved on, or a reaction was spent.
export function refreshVisibleReactionCards() {
  const messages = globalThis.game?.messages;
  const cards = globalThis.document?.querySelectorAll?.(".chat-message[data-message-id]") ?? [];
  for (const element of cards) {
    const message = messages?.get?.(element.dataset.messageId);
    if (promptFlag(message)) decorateCard(message, element);
  }
}
