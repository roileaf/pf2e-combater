// D&D 5e legendary actions at the end of other creatures' turns.
//
// A legendary creature spends its points at the end of another creature's turn. When a turn ends,
// the active GM is told, for each legendary creature with points left, the best legendary action
// it has from where it stands ("Adult Red Dragon (3/3): Tail Attack, 95% to hit Zanna"). The
// creature's own panel shows the same suggestion while it isn't its turn.

import { collectionValues } from "../../foundry-data.js";
import { t } from "../../i18n.js";
import { isDnd5e } from "../../system.js";
import { LEGENDARY_COST, legendaryPointsLeft } from "./economy.js";

export function legendaryPointsMax(actor) {
  return Math.max(0, Number(actor?.system?.resources?.legact?.max) || 0);
}

// The best legendary action worth taking: available, affordable, with a positive score.
export function bestLegendaryAction(actions) {
  return (actions ?? [])
    .filter((action) => action?.actionCost === LEGENDARY_COST && action.available !== false && !action.disabled && Number(action.score) > 0)
    .toSorted((left, right) => Number(right.score) - Number(left.score))[0] ?? null;
}

function defeated(combatant) {
  if (combatant?.defeated || combatant?.isDefeated) return true;
  const hp = Number(combatant?.actor?.system?.attributes?.hp?.value);
  return Number.isFinite(hp) && hp <= 0;
}

// Legendary creatures that may act now: points left, alive, and not the creature whose turn just
// ended (legendary actions come at the end of ANOTHER creature's turn).
export function legendaryCombatants(combat, endedCombatantId = null) {
  return collectionValues(combat?.combatants).filter((combatant) => combatant?.id !== endedCombatantId
    && !defeated(combatant)
    && legendaryPointsMax(combatant.actor) > 0
    && legendaryPointsLeft(combatant.actor) > 0);
}

// Each legendary creature's best option. readContext(combatant) -> context; buildCandidates(context)
// -> { candidates }. Creatures with nothing worth doing are left out.
export function legendarySuggestions(combat, endedCombatantId, { readContext, buildCandidates }) {
  return legendaryCombatants(combat, endedCombatantId).flatMap((combatant) => {
    let best = null;
    try {
      const context = readContext(combatant);
      if (!context) return [];
      best = bestLegendaryAction(buildCandidates(context)?.candidates ?? []);
    } catch (error) {
      console.warn("pf2e-combater | legendary suggestion failed", error);
      return [];
    }
    if (!best) return [];
    return [{
      combatantId: combatant.id,
      name: combatant.token?.name ?? combatant.name ?? combatant.actor?.name ?? "",
      left: legendaryPointsLeft(combatant.actor),
      max: legendaryPointsMax(combatant.actor),
      action: best,
    }];
  });
}

export function legendarySuggestionText(suggestion) {
  return t("Dnd5e.LegendaryNotice", "{name} ({left}/{max} legendary): {action}. {reason}", {
    name: suggestion.name,
    left: suggestion.left,
    max: suggestion.max,
    action: suggestion.action.name,
    reason: suggestion.action.reason ?? "",
  }).trim();
}

function turnChanged(changed) {
  return Boolean(changed) && ("turn" in changed || "round" in changed);
}

let hooked = false;
// deps: { readContext, buildCandidates } — passed in by main.js so this file stays free of the
// context reader's imports (and testable without a canvas).
export function registerLegendaryHooks(deps) {
  if (hooked || !globalThis.Hooks) return;
  hooked = true;
  globalThis.Hooks.on("updateCombat", (combat, changed) => {
    if (!isDnd5e() || !turnChanged(changed) || !combat?.started) return;
    const user = globalThis.game?.user;
    const activeGM = globalThis.game?.users?.activeGM;
    if (!user?.isGM || (activeGM && activeGM.id !== user.id)) return;
    const ended = combat.previous?.combatantId ?? null;
    // Starting the encounter ends nobody's turn.
    if (!ended) return;
    // After the board settles (the turn's last move and chat cards), not in the update itself.
    setTimeout(() => {
      for (const suggestion of legendarySuggestions(combat, ended, deps)) {
        globalThis.ui?.notifications?.info?.(legendarySuggestionText(suggestion));
      }
    }, 250);
  });
}
