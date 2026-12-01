// Whose turns the panel stays away from when it opens by itself.
// GM, "auto-open only on NPC turns": a turn of a player-owned creature (PC, companion, eidolon) is
// the players' to plan. Player, "auto-open only on my turns": any turn of a creature they don't own.
// The panel this opened is put away on a skipped turn; one the user opened themselves stays.
export function autoOpenSkipsTurn(combat, user, { npcTurnsOnly = false, ownTurnsOnly = false } = {}) {
  const combatant = combat?.combatant;
  if (!combatant) return false;
  if (user?.isGM === true) {
    return npcTurnsOnly === true && Boolean(combatant.hasPlayerOwner ?? combatant.actor?.hasPlayerOwner);
  }
  if (ownTurnsOnly !== true) return false;
  const actor = combatant.actor;
  const owned = actor?.testUserPermission?.(user, "OWNER") ?? combatant.isOwner ?? actor?.isOwner;
  return owned !== true;
}
