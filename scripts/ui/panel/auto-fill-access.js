import { SETTINGS, settingOrDefault } from "../../settings.js";
import { actionBudget } from "../../engine/action/budget.js";
import { draftNormalActionCost } from "./draft-helpers.js";

// "Auto-fill for players" (world setting): the GM can keep Auto-fill from players until they are
// down to their last action or two, so it suggests a third action instead of planning the turn.
export const PLAYER_AUTO_FILL_MODES = { always: Infinity, "last-two": 2, last: 1 };

function playerAutoFillLimit() {
  return PLAYER_AUTO_FILL_MODES[settingOrDefault(SETTINGS.playerAutoFillWhen, "always")] ?? Infinity;
}

// "Hide Auto-fill from players" removes it outright, unless the GM also picked "Last action only"
// (or "Last two"): that choice is the more specific one, and with Hide winning it did nothing at
// all, which read as the last-action suggestion being broken.
export function autoFillHiddenFromPlayers(user = globalThis.game?.user) {
  if (user?.isGM === true) return false;
  return settingOrDefault(SETTINGS.hideAutoFillFromPlayers, false) === true && playerAutoFillLimit() === Infinity;
}

/**
 * Whether this user may Auto-fill for the panel's creature right now. The GM always may.
 * Actions the player has planned themselves count like spent ones: with two steps in the plan and
 * one action open, "Last action only" offers Auto-fill for that one (Auto-fill's own suggestions
 * don't count, so the button stays after it fills the gap).
 */
export function autoFillAllowed(context, user = globalThis.game?.user, draft = null) {
  if (user?.isGM === true) return true;
  if (autoFillHiddenFromPlayers(user)) return false;
  const limit = playerAutoFillLimit();
  if (limit === Infinity) return true;
  if (!context) return false;
  const planned = draft ? draftNormalActionCost(draft, context) : 0;
  return actionBudget(context).totalActions - planned <= limit;
}

/**
 * True when Auto-fill is open to this player only because of the steps they planned: it may fill
 * the actions still open, never replace their steps with a whole-turn plan.
 */
export function autoFillGapOnly(context, user = globalThis.game?.user, draft = null) {
  return autoFillAllowed(context, user, draft) && !autoFillAllowed(context, user, null);
}
