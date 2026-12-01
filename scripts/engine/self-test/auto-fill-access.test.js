import assert from "node:assert/strict";
import { autoFillAllowed, autoFillGapOnly } from "../../ui/panel/auto-fill-access.js";
import { autoOpenSkipsTurn } from "../../ui/panel/auto-open.js";
import { shouldAutoFillOnTurnStart } from "../../ui/panel/turn-start-auto-fill.js";

// Sherp: "third action suggestions only" -- the GM can hold Auto-fill back from players until they
// are down to their last action (or last two), so it suggests instead of planning the whole turn.
const previousGame = globalThis.game;
const withSettings = (values) => { globalThis.game = { settings: { get: (_module, key) => values[key] } }; };
const player = { id: "p1", isGM: false };
const gm = { id: "gm", isGM: true };
// A turn with `spent` normal actions used so far.
const turn = (spent) => ({ profile: { conditions: { slugs: [], values: {} } }, actionsSpent: { normal: spent, total: spent } });

try {
  withSettings({});
  assert.equal(autoFillAllowed(turn(0), player), true, "default: players always have Auto-fill");

  withSettings({ playerAutoFillWhen: "last" });
  assert.equal(autoFillAllowed(turn(0), player), false, "three actions left: not yet");
  assert.equal(autoFillAllowed(turn(1), player), false, "two left: not yet");
  assert.equal(autoFillAllowed(turn(2), player), true, "one left: Auto-fill suggests the third action");
  assert.equal(autoFillAllowed(turn(0), gm), true, "the GM always has it");
  assert.equal(autoFillAllowed(null, player), false, "no turn to read: held back");

  withSettings({ playerAutoFillWhen: "last-two" });
  assert.equal(autoFillAllowed(turn(0), player), false);
  assert.equal(autoFillAllowed(turn(1), player), true, "two left");

  // Sherp: planning two steps without running them never brought the third-action prompt up.
  // The player's own planned steps count like spent actions; Auto-fill's suggestions don't.
  const own = (id, cost = 1) => ({ instanceId: id, actionCost: cost });
  const twoPlanned = { steps: [own("a"), own("b")] };
  withSettings({ playerAutoFillWhen: "last" });
  assert.equal(autoFillAllowed(turn(0), player, { steps: [own("a")] }), false, "one planned, two open: not yet");
  assert.equal(autoFillAllowed(turn(0), player, twoPlanned), true, "two planned, one open: suggest the third");
  assert.equal(autoFillAllowed(turn(0), player, { steps: [own("a", 2)] }), true, "a two-action activity planned");
  assert.equal(autoFillAllowed(turn(1), player, { steps: [own("a")] }), true, "one used, one planned");
  assert.equal(autoFillAllowed(turn(0), player, { steps: [own("a"), { ...own("b"), autoFillGenerated: true }] }), false,
    "Auto-fill's own step doesn't open the gate");
  assert.equal(autoFillAllowed(turn(0), player, { steps: [...twoPlanned.steps, { ...own("c"), autoFillGenerated: true }] }), true,
    "still offered after it filled the gap (cycle, refill)");
  const ranFirst = { ...turn(1), actionTracker: { executionIds: ["a"] } };
  assert.equal(autoFillAllowed(ranFirst, player, { steps: [own("a")] }), false, "a step already run isn't counted twice");
  assert.equal(autoFillGapOnly(turn(0), player, twoPlanned), true, "open through planned steps: fill around them only");
  assert.equal(autoFillGapOnly(turn(2), player, twoPlanned), false, "one action really left: whole Auto-fill");
  assert.equal(autoFillGapOnly(turn(0), gm, twoPlanned), false);
  withSettings({ playerAutoFillWhen: "last-two" });
  assert.equal(autoFillAllowed(turn(0), player, { steps: [own("a")] }), true, "one planned, two open");

  // Sherp: "only show Combater on PCs turn for them" -- per-player auto-open on own turns only.
  const ownedBy = (userId, hasPlayerOwner = true) => ({ combatant: { hasPlayerOwner, actor: { testUserPermission: (user) => user.id === userId } } });
  assert.equal(autoOpenSkipsTurn(ownedBy("p1"), player, { ownTurnsOnly: true }), false, "my turn: opens");
  assert.equal(autoOpenSkipsTurn(ownedBy("p2"), player, { ownTurnsOnly: true }), true, "another player's turn: stays away");
  assert.equal(autoOpenSkipsTurn(ownedBy("none", false), player, { ownTurnsOnly: true }), true, "NPC turn: stays away");
  assert.equal(autoOpenSkipsTurn(ownedBy("p2"), player, {}), false, "setting off: unchanged");
  assert.equal(autoOpenSkipsTurn(ownedBy("p1"), gm, { ownTurnsOnly: true }), false, "the player setting never applies to the GM");
  assert.equal(autoOpenSkipsTurn(ownedBy("p1"), gm, { npcTurnsOnly: true }), true, "GM mode: player-owned turn skipped");
  assert.equal(autoOpenSkipsTurn(ownedBy("none", false), gm, { npcTurnsOnly: true }), false);
  assert.equal(autoOpenSkipsTurn({ combatant: null }, player, { ownTurnsOnly: true }), false);

  withSettings({ playerAutoFillWhen: "always", hideAutoFillFromPlayers: true });
  assert.equal(autoFillAllowed(turn(2), player), false, "Hide Auto-fill from players still wins");
  // Sherp: with Hide left on, "Last action only" did nothing and the last action showed no prompt.
  withSettings({ playerAutoFillWhen: "last", hideAutoFillFromPlayers: true });
  assert.equal(autoFillAllowed(turn(2), player), true, "Last action only is the more specific choice");
  assert.equal(autoFillAllowed(turn(0), player), false, "and still holds Auto-fill back before that");

  // Auto-fill at turn start never runs for a player while it's held back.
  withSettings({ playerAutoFillWhen: "last", autoFillOnTurnStart: true });
  const actor = { testUserPermission: () => true };
  const combat = { started: true, combatant: { id: "c1", actor } };
  const panel = { _context: { ...turn(0), combatant: { id: "c1" } }, _builder: { draft: { steps: [] } } };
  assert.equal(shouldAutoFillOnTurnStart(panel, combat, player), false);
  withSettings({ playerAutoFillWhen: "always", autoFillOnTurnStart: true });
  assert.equal(shouldAutoFillOnTurnStart(panel, combat, player), true);
} finally {
  globalThis.game = previousGame;
}

console.log("Auto-fill access tests passed.");
