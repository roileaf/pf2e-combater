import assert from "node:assert/strict";
import { actionBudget, quickenedEligible, turnActionPool } from "../action/budget.js";
import { activationCost, dnd5eBudget, dnd5eTurnPool, dnd5eWithExtraActions } from "../../systems/dnd5e/economy.js";
import { ACTION_SURGE_HELD_SCORE, activityRange, averageFormula, buildDnd5eCandidates, hitChance, saveFailChance } from "../../systems/dnd5e/actions.js";
import { ACTION_SURGE_COST, movePathPoints, offHandAllowed, opportunityProvokers, withDnd5eActionSurge, withDnd5eBonusActions, withDnd5eOpportunityAttacks, withDnd5eTurnPasses } from "../../systems/dnd5e/planning.js";
import { actorMovementOptions, preferredActorMovement } from "../../readers/actor-profile.js";
import { dnd5eSpent, readDnd5eChatAction } from "../../systems/dnd5e/tracker.js";
import { executeDnd5eActivity, prepareAttackMode, resourceRevertOp, resourceSnapshot, resourceSnapshotAfter, revertDnd5eResources, spellSlotFor } from "../../systems/dnd5e/execution.js";
import { extraAttackCount, linkedAttackWeapon, parseMultiattackSequence } from "../../systems/dnd5e/multiattack.js";
import { legendaryPointsLeft } from "../../systems/dnd5e/economy.js";
import { reactionCardSpend, readyCost } from "../../state/turn-controls.js";
import { createAreaRegionData } from "../area/region.js";
import { computeAreaMarker } from "../action/builder/projection.js";
import { brandTranslations, moduleTitle } from "../../system.js";
import { t as translate } from "../../i18n.js";
import { bestLegendaryAction, legendaryCombatants, legendarySuggestions, legendarySuggestionText } from "../../systems/dnd5e/legendary.js";
import { legendarySuggestionView } from "../../ui/panel/view-model.js";
import { resolveTacticPersonality } from "../../rules/tactic-personality.js";
import { dnd5eClassIdentifiers } from "../../systems/dnd5e/tactics.js";
import { damageMultiplier, dnd5eDefensiveMeta, dnd5eIntelFacts, executeDnd5eStudy, expectedDefenses, studyDc, studySkill } from "../../systems/dnd5e/intel.js";
import { describeIntelChanges, intelCategoryLabel } from "../../rules/intel-ledger.js";
import { applyFlankingToAttackRoll, flankedHitChance, flankingAlly, flankMoveCandidates } from "../../systems/dnd5e/flanking.js";
import { bestDnd5eReaction, clearDnd5eReactionTriggers, reactionAcBonus, reactionKind, recordDnd5eReactionTrigger, REACTION_KIND } from "../../systems/dnd5e/reactions.js";

const previousGame = globalThis.game;

function activities(list) {
  const map = new Map(list.map((activity) => [activity.id, activity]));
  map.contents = list;
  return map;
}

function weapon({ id, name, toHit, damage, reach = 5, type = "melee", range = null, equipped = true }) {
  return {
    id, name, type: "weapon", img: "",
    system: {
      equipped,
      range: { value: range, reach, units: "ft" },
      activities: activities([{
        id: `${id}-attack`, type: "attack", activation: { type: "action" },
        attack: { type: { value: type, classification: "weapon" } },
        range: { value: range ?? reach, units: "ft", reach },
        labels: { toHit: `+${toHit}`, damages: [{ formula: damage }] },
        target: { affects: { type: "" }, template: { type: "" } },
      }]),
    },
  };
}

function spell({ id, name, level, activation = "action", type = "attack", prepared = 1, range = 60, damage = null, heal = null, save = null, dc = null, affects = "creature" }) {
  return {
    id, name, type: "spell", img: "",
    system: {
      level, prepared, method: "spell", properties: new Set(),
      activities: activities([{
        id: `${id}-act`, type, activation: { type: activation },
        attack: type === "attack" ? { type: { value: "ranged", classification: "spell" } } : null,
        range: { value: range, units: "ft" },
        save: save ? { ability: new Set([save]), dc: { value: dc } } : null,
        labels: { toHit: type === "attack" ? "+5" : undefined, damages: damage || heal ? [{ formula: damage ?? heal }] : [] },
        target: { affects: { type: affects, count: 1 }, template: { type: "" } },
      }]),
    },
  };
}

try {
  globalThis.game = { system: { id: "dnd5e" }, user: { isGM: true } };

  // --- Economy -------------------------------------------------------------------------------------
  assert.equal(activationCost("action"), 1);
  assert.equal(activationCost("bonus"), "bonus");
  assert.equal(activationCost("reaction"), "reaction");
  assert.equal(activationCost("minute"), null, "minutes aren't a combat turn option");
  assert.equal(activationCost("legendary"), null, "legendary actions aren't taken on the creature's turn");
  assert.equal(activationCost("special"), null, "special activations (Legendary Resistance, Arcane Recovery) are never planned");

  const pool = turnActionPool({ speed: 30, conditions: { slugs: [] } });
  assert.equal(pool.economy, "dnd5e");
  assert.deepEqual([pool.normalActions, pool.bonusActions, pool.reactions, pool.movementFeet, pool.totalActions], [1, 1, 1, 30, 1]);
  assert.equal(dnd5eTurnPool({ speed: 30, conditions: { slugs: ["stunned"] } }).normalActions, 0, "stunned: no actions");
  assert.equal(dnd5eTurnPool({ speed: 30, conditions: { slugs: ["stunned"] } }).reactions, 0, "stunned: no reactions");
  assert.equal(dnd5eTurnPool({ speed: 30, conditions: { slugs: ["grappled"] } }).movementFeet, 0, "grappled: speed 0");
  assert.equal(dnd5eTurnPool({ speed: 30, conditions: { slugs: ["grappled"] } }).normalActions, 1, "grappled still acts");

  const spentBudget = dnd5eBudget(pool, { normal: 1, bonus: 1, feet: 20 });
  assert.deepEqual([spentBudget.normalActions, spentBudget.bonusActions, spentBudget.movementFeet], [0, 0, 10]);
  assert.equal(dnd5eBudget(pool, { normal: 1, dashes: 1, feet: 40 }).movementFeet, 20, "Dash adds a speed's worth of feet");
  assert.equal(actionBudget({ turnActionPool: pool, actionsSpent: { normal: 0, bonus: 1 } }).bonusActions, 0);
  assert.equal(quickenedEligible({ slug: "stride" }, 1, { turnActionPool: pool }), false, "5e has no quickened action");

  // --- Math ----------------------------------------------------------------------------------------
  assert.equal(averageFormula("1d8 + 3"), 7.5);
  assert.equal(averageFormula("2d6"), 7);
  assert.equal(averageFormula("1d4+1"), 3.5);
  assert.equal(averageFormula("1d6 - 1"), 2.5);
  assert.equal(averageFormula("4"), 4);
  assert.equal(hitChance(5, 15), 0.55, "+5 vs AC 15 hits on 10+");
  assert.equal(hitChance(20, 10), 0.95, "a natural 1 still misses");
  assert.equal(hitChance(-5, 30), 0.05, "a natural 20 still hits");
  assert.equal(Math.round(saveFailChance(13, 2) * 100), 50, "DC 13 vs +2 fails on 1-10");

  // Weapon ranges: melee reach, ranged weapons by their normal increment (not the long range).
  const bow = weapon({ id: "bow", name: "Longbow", toHit: 4, damage: "1d8 + 2", type: "ranged", range: 150, reach: null });
  bow.system.range.long = 600;
  assert.equal(activityRange(bow, bow.system.activities.contents[0]), 150);
  const cone = { system: {} };
  assert.equal(activityRange(cone, { range: { units: "self" }, target: { template: { type: "cone", size: 15 } } }), 15, "self cone reaches its size");

  // --- Reader + scoring ----------------------------------------------------------------------------
  const sword = weapon({ id: "sword", name: "Longsword", toHit: 5, damage: "1d8 + 3" });
  const healingWord = spell({ id: "hw", name: "Healing Word", level: 1, activation: "bonus", type: "heal", heal: "1d4 + 2" });
  const bane = spell({ id: "bane", name: "Bane", level: 1, prepared: 0, type: "save", save: "cha", dc: 12 });
  const fireBolt = spell({ id: "fb", name: "Fire Bolt", level: 0, range: 120, damage: "1d10" });
  const rope = { id: "rope", name: "Rope", type: "consumable", system: { type: { value: "trinket" }, activities: activities([{ id: "r", type: "utility", activation: { type: "action" }, range: {}, target: {} }]) } };
  const actor = {
    id: "a1", name: "Cleric", type: "character",
    items: [sword, healingWord, bane, fireBolt, rope],
    system: { spells: { spell1: { value: 1, max: 2, level: 1 } } },
  };
  const goblin = { id: "g1", name: "Goblin", distance: 5, hpPercent: 1, ac: 15, actor: { system: { attributes: { hp: { value: 7 } }, abilities: { cha: { save: { value: -1 } } } } } };
  const ally = { id: "f1", name: "Fighter", distance: 25, hpPercent: 0.3 };
  const context = {
    actor: { document: actor }, token: { id: "t1" },
    profile: { speed: 30, hp: { percent: 1 }, conditions: { slugs: [] } },
    enemies: [goblin], allies: [ally],
  };
  const built = buildDnd5eCandidates(context);
  const names = built.candidates.map((candidate) => candidate.name);
  assert.ok(names.includes("Longsword"), "the equipped weapon is offered");
  assert.ok(names.includes("Fire Bolt"), "cantrips need no slot");
  assert.ok(names.includes("Healing Word"), "a hurt ally in range makes the heal useful");
  assert.ok(!names.includes("Rope"), "mundane gear isn't a combat option");
  assert.ok(built.rejected.some((entry) => entry.action.name === "Bane" && /prepared/i.test(entry.reason)), "unprepared spells are unavailable");
  const swordCandidate = built.candidates.find((candidate) => candidate.name === "Longsword");
  assert.equal(swordCandidate.preferredTarget?.name, "Goblin");
  assert.equal(swordCandidate.activityProfile.mapAttacks, 0, "5e attacks don't advance a multiple attack penalty");
  assert.equal(built.candidates.find((candidate) => candidate.name === "Healing Word").actionCost, "bonus");

  // Out of reach: priced as an approach (blocked here, estimated after a Move) on the nearest enemy.
  const far = buildDnd5eCandidates({ ...context, enemies: [{ ...goblin, distance: 25 }, { ...goblin, id: "g2", name: "Far Goblin", distance: 60 }] });
  const approach = far.approachable.find((candidate) => candidate.name === "Longsword");
  assert.ok(approach, "an out-of-reach melee attack becomes an approach candidate");
  assert.ok(approach.score <= -999, "approach candidates carry the blocked score until re-scored after a Move");
  assert.equal(approach.suggestedTarget?.name, "Goblin", "the approach aims at the enemy a Move can reach");

  // No spell slots: leveled spells drop out, cantrips stay.
  const dry = buildDnd5eCandidates({ ...context, actor: { document: { ...actor, system: { spells: { spell1: { value: 0, max: 2, level: 1 } } } } } });
  assert.ok(dry.rejected.some((entry) => entry.action.name === "Healing Word" && /slot/i.test(entry.reason)));
  assert.ok(dry.candidates.some((candidate) => candidate.name === "Fire Bolt"));

  // Incapacitated: nothing to plan.
  assert.equal(buildDnd5eCandidates({ ...context, profile: { ...context.profile, conditions: { slugs: ["paralyzed"] } } }).candidates.length, 0);

  // --- Bonus actions in plans ----------------------------------------------------------------------
  const plans = [{ steps: [swordCandidate], score: 40 }];
  const bonus = { id: "hw", name: "Healing Word", actionCost: "bonus", score: 30, available: true };
  const useless = { id: "ne", name: "Nimble Escape", actionCost: "bonus", score: -5, available: true };
  const withBonus = withDnd5eBonusActions(plans, [swordCandidate, bonus, useless], { bonusActions: 1 });
  assert.deepEqual(withBonus[0].steps.map((step) => step.name), ["Longsword", "Healing Word"]);
  assert.equal(withBonus[0].score, 70);
  assert.deepEqual(withDnd5eBonusActions(plans, [bonus], { bonusActions: 0 })[0].steps.length, 1, "no bonus action left: unchanged");
  assert.equal(withDnd5eBonusActions(plans, [bonus], { bonusActions: 1, reservedSteps: [bonus] })[0].steps.length, 1, "a hand-picked bonus action fills the slot");
  assert.equal(withDnd5eBonusActions(plans, [useless], { bonusActions: 1 })[0].steps.length, 1, "a bonus action that isn't worth it is left out");

  // --- Tracking ------------------------------------------------------------------------------------
  const usage = { type: "usage", system: { activation: { type: "bonus" }, activity: { uuid: "x" }, item: { name: "Second Wind", uuid: "Item.sw", type: "feat" } } };
  assert.deepEqual(
    (({ cost, slug, label }) => ({ cost, slug, label }))(readDnd5eChatAction(usage)),
    { cost: "bonus", slug: "second-wind", label: "Second Wind" },
  );
  assert.equal(readDnd5eChatAction({ type: "usage", system: { activation: { type: "minute" }, activity: { uuid: "x" }, item: { name: "Alarm" } } }), null);
  assert.equal(readDnd5eChatAction({ type: "roll", system: {} }), null, "rolls after the card aren't a second spend");
  assert.equal(readDnd5eChatAction({ flags: { dnd5e: { activity: { uuid: "y" }, activation: { type: "action" }, item: { name: "Mace" } } } }).cost, 1, "dnd5e 4 flags still read");
  const spent = dnd5eSpent([{ cost: 1 }, { cost: "bonus" }, { cost: "reaction" }, { cost: 1, dash: true }], { canvasFeet: 35 });
  assert.deepEqual([spent.normal, spent.bonus, spent.reaction, spent.feet, spent.dashes], [2, 1, 1, 35, 1]);

  // --- Execution helpers ---------------------------------------------------------------------------
  const caster = { system: { spells: { spell1: { value: 0, max: 2, level: 1 }, spell2: { value: 1, max: 1, level: 2 }, pact: { value: 1, max: 1, level: 2 } } } };
  assert.equal(spellSlotFor(caster, { type: "spell", system: { level: 1, method: "spell" } }), "spell2", "lowest slot with one left");
  assert.equal(spellSlotFor(caster, { type: "spell", system: { level: 1, method: "pact" } }), "pact");
  assert.equal(spellSlotFor(caster, { type: "spell", system: { level: 0 } }), null, "cantrips use no slot");
  const item = { id: "i1", system: { uses: { spent: 0 }, quantity: 3 } };
  const activity = { id: "act", uses: { spent: 0 } };
  const before = resourceSnapshot({ uuid: "Actor.a", system: caster.system }, item, activity);
  const after = { ...before, spells: { ...before.spells, spell2: 0 }, itemUses: 1 };
  const op = resourceRevertOp(before, after);
  assert.deepEqual([op.kind, op.spells, op.itemUses, op.quantity], ["dnd5e-resources", { spell2: 1 }, 0, null], "undo restores only what the use spent");
  assert.equal(resourceRevertOp(before, before), null, "nothing spent: no undo op");

  // --- Multiattack parsing (SRD texts, dnd5e 6 compendium) ---------------------------------------
  const sw = { id: "WaEunPCFG0EddNTt", name: "Longsword" };
  const ss = { id: "cXf5q5xw30ICGxZg", name: "Shortsword" };
  assert.deepEqual(parseMultiattackSequence("<p>The [[lookup @name lowercase]]{monster} makes two [[/item .WaEunPCFG0EddNTt]]{longsword} attacks. If it has a [[/item .cXf5q5xw30ICGxZg]]{shortsword} drawn, it can also make a shortsword attack.</p>", [sw, ss]),
    ["WaEunPCFG0EddNTt", "WaEunPCFG0EddNTt"], "Veteran: two longsword attacks; the optional shortsword isn't counted");
  const axe = { id: "T1QQrbvnvnM73eIe", name: "Battleaxe" };
  const star = { id: "5ri5zr7IJKsaZNF7", name: "Morningstar" };
  assert.deepEqual(parseMultiattackSequence("<p>The [[lookup @name lowercase]]{monster} makes two attacks: one with its [[/item .T1QQrbvnvnM73eIe]]{battleaxe} and one with its [[/item .5ri5zr7IJKsaZNF7]]{morningstar}.</p>", [axe, star]),
    [axe.id, star.id], "Ettin: one of each");
  const scim = { id: "tSPkVJScEndipsFU", name: "Scimitar" };
  const dagger = { id: "mBUKIzY6aUW5Fnlm", name: "Dagger" };
  assert.deepEqual(parseMultiattackSequence("<p>The [[lookup @name lowercase]]{monster} makes three melee attacks: two with its [[/item .tSPkVJScEndipsFU]]{scimitar} and one with its [[/item .mBUKIzY6aUW5Fnlm]]{dagger}. Or the [[lookup @name lowercase]]{monster} makes two ranged attacks with its [[/item .mBUKIzY6aUW5Fnlm]]{daggers}.</p>", [scim, dagger]),
    [scim.id, scim.id, dagger.id], "Bandit Captain: the first option only");
  const bite = { id: "060hAjIEDdMDfVoE", name: "Bite" };
  const claw = { id: "pzDFBmC7wfQsMJzw", name: "Claw" };
  assert.deepEqual(parseMultiattackSequence("<p>The [[lookup @name lowercase]]{monster} can use its [[/item .ySrfqC410pMPhqpH]]{Frightful Presence}. It then makes three attacks: one with its [[/item .060hAjIEDdMDfVoE]]{bite} and two with its [[/item .pzDFBmC7wfQsMJzw]]{claws}.</p>", [bite, claw]),
    [bite.id, claw.id, claw.id], "Adult Red Dragon: Frightful Presence isn't an attack");
  assert.deepEqual(parseMultiattackSequence("The hobgoblin makes two attacks with its scimitar.", [{ id: "s1", name: "Scimitar" }]), ["s1", "s1"], "homebrew text without links");
  assert.deepEqual(parseMultiattackSequence("The beast makes two attacks: one with its bite and one with its claws.", [{ id: "b", name: "Bite" }, { id: "c", name: "Claw" }]), ["b", "c"], "plural names match");
  assert.deepEqual(parseMultiattackSequence("It makes two melee attacks.", [{ id: "bow", name: "Bow", ranged: true }, { id: "club", name: "Club", ranged: false }]), ["club", "club"], "no weapon named: a melee weapon for melee attacks");
  assert.deepEqual(parseMultiattackSequence("It uses its Frightful Presence.", [bite]), [], "no attacks: nothing to plan");
  assert.equal(extraAttackCount({ items: [{ name: "Extra Attack" }] }), 2);
  assert.equal(extraAttackCount({ items: [{ name: "Extra Attack (2)" }] }), 3);

  // Multiattack becomes one Attack step that makes every listed attack.
  const bearItems = [
    weapon({ id: "bite", name: "Bite", toHit: 6, damage: "1d8 + 4" }),
    weapon({ id: "claws", name: "Claws", toHit: 6, damage: "2d6 + 4" }),
    { id: "multi", name: "Multiattack", type: "feat", img: "", system: {
      description: { value: "<p>The bear makes two attacks: one with its [[/item .bite]]{bite} and one with its [[/item .claws]]{claws}.</p>" },
      activities: activities([{ id: "m", type: "utility", activation: { type: "action" }, range: { units: "self" }, target: {} }]),
    } },
  ];
  const bear = buildDnd5eCandidates({ ...context, actor: { document: { id: "bear", name: "Brown Bear", items: bearItems, system: { spells: {} } } } });
  const multi = bear.candidates.find((candidate) => candidate.slug === "multiattack");
  assert.ok(multi, "the Multiattack is an attack option");
  assert.equal(multi.name, "Multiattack (Bite, Claws)");
  assert.deepEqual(multi.dnd5e.sequence.map((entry) => entry.itemId), ["bite", "claws"]);
  assert.equal(multi.averageDamage, 19.5);
  assert.ok(multi.score > bear.candidates.find((candidate) => candidate.name === "Claws").score, "both attacks beat either one");
  assert.match(multi.reason, /^2 attacks at/);

  // Extra Attack: the weapon step makes two attacks and is scored for both.
  const fighter = buildDnd5eCandidates({ ...context, actor: { document: { ...actor, items: [sword, { id: "ea", name: "Extra Attack", type: "feat", system: { activities: activities([]) } }] } } });
  const twoSwings = fighter.candidates.find((candidate) => candidate.name === "Longsword");
  assert.equal(twoSwings.dnd5e.sequence.length, 2);
  assert.ok(twoSwings.score > swordCandidate.score, "two attacks are worth more than one");

  // Execution runs every attack and undoes them all (ammunition back to where it started).
  const used = [];
  let quantity = 20;
  const shoot = (id) => ({ id, use: async () => { quantity -= 1; used.push(id); return { message: { id: `msg-${used.length}` } }; } });
  const bowItem = { id: "bow", name: "Shortbow", get system() { return { quantity, activities: new Map([["a", shoot("a")]]) }; } };
  const archer = { uuid: "Actor.archer", system: { spells: {} }, items: new Map([["bow", bowItem]]) };
  const volley = await executeDnd5eActivity({
    actor: archer, step: {}, action: { name: "Shortbow", item: bowItem, activityId: "a", targetingProfile: {}, dnd5e: { sequence: [{ itemId: "bow", activityId: "a" }, { itemId: "bow", activityId: "a" }] } },
  });
  assert.equal(volley.status, "done");
  assert.deepEqual(used, ["a", "a"]);
  const ops = volley.patch.execution.revert.ops;
  assert.deepEqual(ops.filter((op) => op.kind === "chat").map((op) => op.messageId).toSorted(), ["msg-1", "msg-2"], "every card is undone");
  assert.deepEqual(ops.filter((op) => op.kind === "dnd5e-resources").map((op) => op.quantity), [19, 20], "last attack undoes first, ending at the starting quantity");
  let calls = 0;
  const flaky = { id: "x", name: "Claws", system: { activities: new Map([["a", { type: "attack", use: async () => (calls++ === 0 ? { message: { id: "m1" } } : null) }]]) } };
  const partial = await executeDnd5eActivity({
    actor: { uuid: "Actor.x", system: {}, items: new Map([["x", flaky]]) }, step: {},
    action: { name: "Multiattack", targetingProfile: {}, dnd5e: { sequence: [{ itemId: "x", activityId: "a" }, { itemId: "x", activityId: "a" }] } },
  });
  assert.equal(partial.status, "done", "a cancelled second attack keeps the first");
  assert.match(partial.patch.execution.result, /1 of 2 attacks/);

  // Areas: Combater places the template where the plan aimed it; dnd5e mustn't ask for another, and
  // the creatures the area covers stay targeted (not just the planned lead target).
  const usageCalls = [];
  const burning = { id: "bh", name: "Burning Hands", type: "spell", uuid: "Item.bh", system: { level: 1, activities: new Map([["a", { id: "a", uuid: "Item.bh.Activity.a", type: "save", target: { template: { type: "cone", size: 15 } }, use: async (usage) => { usageCalls.push(usage); return { message: { id: "bh-card" } }; } }]]) } };
  const sorcerer = { uuid: "Actor.s", system: { spells: { spell1: { value: 2, max: 2, level: 1 } } }, items: new Map([["bh", burning]]) };
  const coneAction = { name: "Burning Hands", item: burning, activityId: "a", targetingProfile: { enemy: true, area: true, type: "cone", distance: 15, angle: 53.13 }, dnd5e: { spellLevel: 1 } };
  const cast = await executeDnd5eActivity({ actor: sorcerer, step: { targetTokenIds: ["lead"] }, action: coneAction, patch: { areaMarker: { center: { x: 10, y: 10 } }, targetTokenIds: ["a", "b"] } });
  assert.equal(cast.status, "done");
  assert.deepEqual(usageCalls[0].create, { measuredTemplate: false }, "no second, hand-placed template");
  assert.deepEqual(cast.patch.targetTokenIds, ["a", "b"], "the area's targets are kept");
  await executeDnd5eActivity({ actor: sorcerer, step: {}, action: coneAction, patch: {} });
  assert.equal(usageCalls[1].create, undefined, "no planned area (no board): dnd5e places it as usual");
  const coneRegion = createAreaRegionData({ context: { token: { center: { x: 0, y: 0 } } }, action: coneAction, marker: { center: { x: 20, y: 0 }, rotation: 0 } });
  assert.equal(coneRegion.shapes[0].type, "cone");
  assert.equal(coneRegion.shapes[0].angle, 53.13, "a 5e cone is as wide as it is long");
  assert.equal(coneRegion.flags.dnd5e.activity, "Item.bh.Activity.a", "tagged like dnd5e's own template");
  assert.equal(coneRegion.flags.dnd5e.spellLevel, 1);
  const coneSpell = spell({ id: "bh2", name: "Burning Hands", level: 1, type: "save", save: "dex", dc: 13, damage: "3d6" });
  Object.assign(coneSpell.system.activities.contents[0], { range: { units: "self" }, target: { affects: { type: "creature" }, template: { type: "cone", size: 15 } } });
  const coneCandidate = buildDnd5eCandidates({ ...context, actor: { document: { ...actor, items: [coneSpell] } } }).detected.find((candidate) => candidate.name === "Burning Hands");
  assert.equal(coneCandidate.targetingProfile.type, "cone");
  assert.equal(coneCandidate.targetingProfile.angle, 53.13, "planning uses the 5e cone width too");

  // Tracking: weapon cards clicked on the sheet share one Attack action.
  const swing = { cost: 1, weaponAttack: true };
  assert.equal(dnd5eSpent([swing, swing], { attacksPerAction: 2 }).normal, 1, "Extra Attack: two swings, one action");
  assert.equal(dnd5eSpent([swing, swing, swing], { attacksPerAction: 2 }).normal, 2, "a third swing needs another action");
  assert.equal(dnd5eSpent([swing, swing]).normal, 2, "without Extra Attack each swing is an action");
  assert.equal(dnd5eSpent([{ cost: 1, multiattack: 3 }, swing, swing, swing]).normal, 1, "a Multiattack covers the attacks it lists");
  assert.equal(readDnd5eChatAction({ type: "usage", system: { activation: { type: "action" }, activity: { uuid: "x", type: "attack" }, item: { name: "Claws", type: "weapon" } } }).weaponAttack, true);

  // --- Opportunity attacks -------------------------------------------------------------------------
  // Positions in feet on one row; distance is just |a - b|. The orc stands at 0 with 5 ft reach.
  const orc = { id: "orc", name: "Orc", hpPercent: 1, conditions: { slugs: [] } };
  const flat = (center, enemy) => Math.abs(center.x - (enemy.x ?? 0));
  const threat = () => ({ reach: 5, expected: 6 });
  const oaContext = { profile: { defenses: { ac: 15 } }, enemies: [orc] };
  assert.deepEqual(opportunityProvokers(oaContext, { x: 5 }, { x: 30 }, { distance: flat, threat }).map((entry) => entry.name), ["Orc"], "leaving reach provokes");
  assert.equal(opportunityProvokers(oaContext, { x: 30 }, { x: 5 }, { distance: flat, threat }).length, 0, "moving into reach doesn't");
  assert.equal(opportunityProvokers(oaContext, { x: 5 }, { x: 5 }, { distance: flat, threat }).length, 0, "staying in reach doesn't");
  assert.equal(opportunityProvokers({ ...oaContext, enemies: [{ ...orc, reactionBlocked: true }] }, { x: 5 }, { x: 30 }, { distance: flat, threat }).length, 0, "no reaction, no attack");
  assert.equal(opportunityProvokers({ ...oaContext, enemies: [{ ...orc, conditions: { slugs: ["stunned"] } }] }, { x: 5 }, { x: 30 }, { distance: flat, threat }).length, 0, "incapacitated enemies don't react");

  const move = { id: "dnd5e-move", source: "dnd5e-generic", slug: "stride", name: "Move", actionCost: 0, destination: { x: 30 }, score: 0 };
  const shortbowShot = { id: "bow", name: "Shortbow", actionCost: 1, score: 30 };
  const provokers = (origin, destination) => (origin?.x === 5 && destination?.x === 30 ? [{ id: "orc", name: "Orc", expected: 6 }] : []);
  const backAway = { steps: [move, shortbowShot], score: 30 };
  const stayAndHit = { steps: [{ id: "sword", name: "Scimitar", actionCost: 1, score: 40 }], score: 40 };
  const oaStart = { token: { center: { x: 5, y: 0 } } };
  const priced = withDnd5eOpportunityAttacks([backAway], oaStart, [], { provokers });
  assert.equal(priced[0].score, 30 - 60, "the plan pays the opportunity attack's expected damage");
  assert.match(priced[0].steps[0].reason, /provokes an opportunity attack from Orc/);
  const disengaged = withDnd5eOpportunityAttacks([{ steps: [{ id: "dnd5e-disengage", name: "Disengage", actionCost: 1 }, move], score: -25 }], oaStart, [], { provokers });
  assert.equal(disengaged[0].score, -25, "after Disengage the move is free");
  const nimble = { id: "ne", name: "Nimble Escape: Disengage", actionCost: "bonus", available: true, score: -10 };
  const escaped = withDnd5eOpportunityAttacks([backAway], oaStart, [nimble], { provokers });
  assert.deepEqual(escaped[0].steps.map((step) => step.name), ["Nimble Escape: Disengage", "Move", "Shortbow"], "a bonus Disengage goes before the provoking move");
  assert.equal(escaped[0].score, 30, "and the plan no longer pays the attack");
  const bigHeal = { id: "hw", name: "Healing Word", actionCost: "bonus", available: true, score: 90 };
  assert.deepEqual(withDnd5eOpportunityAttacks([backAway], oaStart, [nimble, bigHeal], { provokers })[0].steps.map((step) => step.name), ["Move", "Shortbow"],
    "a bonus action worth more than the opportunity attack is kept instead of Disengaging");
  const ranked = withDnd5eTurnPasses([backAway, stayAndHit], oaStart, [], { provokers });
  assert.equal(ranked[0], stayAndHit, "plans are re-ranked after the opportunity attack is priced");
  assert.equal(withDnd5eBonusActions(escaped, [bigHeal], { bonusActions: 1 })[0].steps.length, 3, "a plan whose bonus action went to Disengage gets no second one");

  // --- Recharge -------------------------------------------------------------------------------------
  const breath = spell({ id: "breath", name: "Fire Breath", level: 0, type: "save", damage: "16d6", save: "dex", dc: 21, affects: "creature" });
  breath.type = "feat";
  breath.system.uses = { max: 1, value: 1, recovery: [{ period: "recharge", formula: "5" }] };
  const recharged = buildDnd5eCandidates({ ...context, actor: { document: { ...actor, items: [breath] } } }).candidates.find((candidate) => candidate.name === "Fire Breath");
  assert.equal(recharged.dnd5e.recharge, "5");
  assert.ok(recharged.reasons.some((reason) => /Recharge 5–6/.test(reason)), "the plan says to use it while it's ready");
  breath.system.uses.value = 0;
  assert.ok(buildDnd5eCandidates({ ...context, actor: { document: { ...actor, items: [breath] } } }).rejected.some((entry) => entry.action.name === "Fire Breath"), "a spent recharge ability waits for dnd5e's recharge roll");

  // --- Legendary actions ----------------------------------------------------------------------------
  const tail = weapon({ id: "tailwpn", name: "Tail", toHit: 14, damage: "2d8 + 8", reach: 15 });
  const tailAttack = { id: "tailatk", name: "Tail Attack", type: "feat", img: "", system: {
    description: { value: "<p>The dragon makes a [[/item .tailwpn]]{tail} attack.</p>" },
    activities: activities([{ id: "la", type: "utility", activation: { type: "legendary", value: 1 }, range: { units: "self" }, target: {} }]),
  } };
  const wing = { id: "wing", name: "Wing Attack (Costs 2 Actions)", type: "feat", img: "", system: {
    description: { value: "<p>Each creature within 10 feet must succeed on a DC 22 Dexterity saving throw.</p>" },
    activities: activities([{ id: "wa", type: "save", activation: { type: "legendary", value: 2 }, save: { ability: new Set(["dex"]), dc: { value: 22 } }, range: { units: "self" }, labels: { damages: [{ formula: "2d6 + 8" }] }, target: { template: { type: "radius", size: 10 } } }]),
  } };
  const dragonDoc = { id: "dragon", name: "Dragon", items: [tail, tailAttack, wing], system: { spells: {}, resources: { legact: { max: 3, value: 1, spent: 2 } } } };
  assert.equal(legendaryPointsLeft(dragonDoc), 1);
  assert.equal(linkedAttackWeapon(dragonDoc, tailAttack)?.id, "tailwpn", "Tail Attack makes the Tail's attack");
  const dragonBuilt = buildDnd5eCandidates({ ...context, actor: { document: dragonDoc } });
  const tailCandidate = [...dragonBuilt.candidates, ...dragonBuilt.approachable].find((candidate) => candidate.name === "Tail Attack");
  assert.equal(tailCandidate.actionCost, "legendary");
  assert.equal(tailCandidate.legendaryPoints, 1);
  assert.deepEqual(tailCandidate.dnd5e.sequence.map((entry) => entry.itemId), ["tailatk", "tailwpn"], "post the feature (spends the point), then roll the attack");
  assert.equal(tailCandidate.maxRange, 15, "it reaches as far as the tail");
  assert.ok(dragonBuilt.rejected.some((entry) => entry.action.name === "Wing Attack (Costs 2 Actions)" && /2 legendary/.test(entry.reason)), "a 2-point action needs 2 points left");
  assert.equal(withDnd5eBonusActions([{ steps: [], score: 0 }], [{ ...tailCandidate, score: 99 }], { bonusActions: 1 })[0].steps.length, 0, "legendary actions aren't part of the creature's own turn");
  const legendaryBefore = resourceSnapshot({ uuid: "Actor.d", system: { spells: {}, resources: { legact: { spent: 0 } } } }, null, null);
  const legendaryAfter = { ...legendaryBefore, legendarySpent: 1 };
  assert.equal(resourceRevertOp(legendaryBefore, legendaryAfter).legendarySpent, 0, "undo gives the legendary point back");
  assert.equal(readyCost(), 1, "Ready takes one action in 5e");

  // --- Reactions -----------------------------------------------------------------------------------
  const reactionFeat = (id, name, condition, description = "", type = "utility", extra = {}) => ({
    id, name, type: "feat", img: "",
    system: {
      description: { value: description },
      activities: activities([{ id: `${id}-act`, type, activation: { type: "reaction", condition }, range: { value: 60, units: "ft" }, target: { affects: { type: "creature", count: 1 }, template: { type: "" } }, labels: {}, ...extra }]),
    },
  });
  const shieldSpell = spell({ id: "shield", name: "Shield", level: 1, activation: "reaction", type: "utility", range: 0, affects: "self" });
  shieldSpell.system.activities.contents[0].activation.condition = "which you take when you are hit by an attack or targeted by the magic missile spell";
  const parry = reactionFeat("parry", "Parry", "", "<p>The knight adds 2 to its AC against one melee attack that would hit it.</p>");
  const uncanny = reactionFeat("ud", "Uncanny Dodge", "When an attacker that you can see hits you with an attack", "<p>You can use your reaction to halve the attack's damage against you.</p>");
  const counterspell = spell({ id: "cs", name: "Counterspell", level: 3, activation: "reaction", type: "utility" });
  const rebuke = spell({ id: "hr", name: "Hellish Rebuke", level: 1, activation: "reaction", type: "save", save: "dex", dc: 13, damage: "2d10" });
  rebuke.system.activities.contents[0].activation.condition = "which you take in response to being damaged by a creature within 60 feet of you that you can see";
  assert.equal(reactionKind(shieldSpell, shieldSpell.system.activities.contents[0], "buff"), REACTION_KIND.AC);
  assert.equal(reactionAcBonus(shieldSpell, shieldSpell.system.activities.contents[0]), 5, "Shield: +5 AC");
  assert.equal(reactionAcBonus(parry, parry.system.activities.contents[0]), 2, "Parry reads its AC bonus from the text");
  assert.equal(reactionKind(uncanny, uncanny.system.activities.contents[0], "utility"), REACTION_KIND.HALVE);
  assert.equal(reactionKind(counterspell, counterspell.system.activities.contents[0], "utility"), REACTION_KIND.COUNTER);
  assert.equal(reactionKind(rebuke, rebuke.system.activities.contents[0], "save-damage"), REACTION_KIND.RETALIATE);

  const wizard = {
    id: "w1", name: "Wizard", type: "character",
    items: [sword, shieldSpell, uncanny, rebuke, counterspell],
    system: { spells: { spell1: { value: 2, max: 2, level: 1 }, spell3: { value: 1, max: 1, level: 3 } } },
  };
  const raider = { id: "o1", name: "Orc", distance: 5, hpPercent: 1, ac: 13, actor: { system: { attributes: { hp: { value: 15 } }, abilities: { dex: { save: { value: 1 } } } } } };
  const wizardContext = {
    actor: { document: wizard }, token: { id: "wt" },
    profile: { speed: 30, hp: { percent: 1 }, conditions: { slugs: [] }, defenses: { ac: 14 } },
    enemies: [raider], allies: [],
  };
  const reactionOf = (result, name) => [...result.candidates, ...result.rejected.map((entry) => entry.action)].find((candidate) => candidate.name === name);
  clearDnd5eReactionTriggers();
  globalThis.game.combat = { id: "c1", round: 2, turn: 0, started: true };

  // Held: an raider in reach makes Shield worth holding; nothing has happened yet.
  const held = buildDnd5eCandidates(wizardContext);
  const heldShield = reactionOf(held, "Shield");
  assert.equal(heldShield.actionCost, "reaction");
  assert.ok(heldShield.score > 0 && !heldShield.liveTrigger, "Shield is worth holding with an enemy in reach");
  assert.match(heldShield.reason, /\+5 AC/);
  assert.ok(reactionOf(held, "Counterspell").score < 0, "no enemy caster: Counterspell isn't worth holding");
  const opportunity = held.candidates.find((candidate) => candidate.slug === "opportunity-attack");
  assert.equal(opportunity?.name, "Opportunity Attack (Longsword)", "every creature gets an Opportunity Attack with its melee weapon");
  assert.equal(opportunity.actionCost, "reaction");
  assert.equal(opportunity.dnd5e.sequence, null, "one attack, not Extra Attack's");
  assert.ok(opportunity.score > 0, "an enemy in reach might provoke");
  const sheathed = { ...weapon({ id: "maul", name: "Maul", toHit: 7, damage: "2d6 + 4", equipped: false }) };
  const armed = buildDnd5eCandidates({ ...wizardContext, actor: { document: { ...wizard, items: [sheathed, sword] } } });
  assert.equal(armed.candidates.find((candidate) => candidate.slug === "opportunity-attack")?.name, "Opportunity Attack (Longsword)", "an unequipped weapon can't make the opportunity attack");
  assert.ok(!withDnd5eTurnPasses([{ steps: [], score: 0 }], wizardContext, held.candidates)[0].steps.some((step) => step.actionCost === "reaction"), "reactions never become turn steps");

  // Live: the raider's 17 hits AC 14; Shield's +5 turns it into a miss.
  const attackOn = (total, natural) => ({
    type: "attack", speaker: { token: "o1", actor: "raider-actor", alias: "Orc" },
    rolls: [{ total, dice: [{ faces: 20, results: [{ result: natural, active: true }] }] }],
    system: { targets: [{ token: "Scene.s.Token.wt", actor: "Actor.w1", ac: 14, name: "Wizard" }] },
  });
  assert.equal(recordDnd5eReactionTrigger(attackOn(17, 12)).length, 1);
  const live = buildDnd5eCandidates(wizardContext);
  const liveShield = reactionOf(live, "Shield");
  assert.ok(liveShield.liveTrigger, "the attack is Shield's trigger");
  assert.ok(liveShield.score > heldShield.score, "a hit Shield can turn is worth more than holding it");
  assert.match(liveShield.reason, /Turns Orc's hit \(17 vs AC 14\) into a miss/);
  assert.equal(bestDnd5eReaction(live.candidates)?.name, "Shield", "the live reaction is the one to use");
  assert.ok(reactionOf(live, "Uncanny Dodge").liveTrigger, "a hit is Uncanny Dodge's trigger too");

  clearDnd5eReactionTriggers();
  recordDnd5eReactionTrigger(attackOn(21, 15));
  assert.ok(reactionOf(buildDnd5eCandidates(wizardContext), "Shield").score < 0, "21 beats AC 19 anyway: Shield is wasted");
  clearDnd5eReactionTriggers();
  recordDnd5eReactionTrigger(attackOn(23, 20));
  assert.match(reactionOf(buildDnd5eCandidates(wizardContext), "Shield").reason, /critical/, "AC can't stop a critical hit");
  clearDnd5eReactionTriggers();
  recordDnd5eReactionTrigger(attackOn(12, 8));
  assert.ok(reactionOf(buildDnd5eCandidates(wizardContext), "Shield").score < 0, "a miss needs no Shield");

  // Damage: Hellish Rebuke answers whoever just damaged you; Uncanny Dodge halves it.
  clearDnd5eReactionTriggers();
  recordDnd5eReactionTrigger({ type: "damage", speaker: { token: "o1", alias: "Orc" }, rolls: [{ total: 12, options: { type: "slashing" } }], system: { targets: [{ token: "Scene.s.Token.wt" }] } });
  const damaged = buildDnd5eCandidates(wizardContext);
  assert.ok(reactionOf(damaged, "Hellish Rebuke").liveTrigger, "damage is Hellish Rebuke's trigger");
  assert.equal(reactionOf(damaged, "Hellish Rebuke").preferredTarget?.name, "Orc");
  assert.match(reactionOf(damaged, "Uncanny Dodge").reason, /Halves Orc's 12 damage/);

  // A spell cast by an enemy within 60 feet is Counterspell's trigger; a later turn forgets it.
  clearDnd5eReactionTriggers();
  recordDnd5eReactionTrigger({ type: "usage", speaker: { token: "o1", alias: "Orc" }, item: { name: "Fireball", type: "spell", system: { level: 3 } }, system: { item: { type: "spell" }, level: 3 } });
  assert.match(reactionOf(buildDnd5eCandidates(wizardContext), "Counterspell").reason, /Orc is casting Fireball \(level 3\)/);
  globalThis.game.combat = { id: "c1", round: 2, turn: 1, started: true };
  assert.ok(!reactionOf(buildDnd5eCandidates(wizardContext), "Counterspell").liveTrigger, "triggers last only for the turn they happened in");
  clearDnd5eReactionTriggers();

  // Tracking: a reaction card spends the reaction, and so does an action used off-turn.
  const wizardCombatant = { id: "cw", tokenId: "wt", actorId: "w1", flags: {}, actor: {} };
  const orcCombatant = { id: "co", tokenId: "o1", actorId: "raider-actor", flags: {}, actor: {} };
  const trackingCombat = { id: "c1", started: true, round: 2, turn: 0, combatant: orcCombatant, combatants: [orcCombatant, wizardCombatant], turns: [orcCombatant, wizardCombatant] };
  const reactionUsage = (activation, token) => ({ type: "usage", speaker: { token }, system: { activation: { type: activation }, activity: { type: "utility" }, item: { name: "Shield", type: "spell" } } });
  assert.equal(reactionCardSpend(reactionUsage("reaction", "wt"), trackingCombat)?.combatant.id, "cw", "Shield from the sheet spends the wizard's reaction");
  assert.equal(reactionCardSpend(reactionUsage("action", "wt"), trackingCombat)?.combatant.id, "cw", "an off-turn attack is an opportunity attack or a readied action");
  assert.equal(reactionCardSpend(reactionUsage("action", "o1"), trackingCombat), null, "the raider's own turn action isn't a reaction");
  assert.equal(reactionCardSpend(reactionUsage("bonus", "wt"), trackingCombat), null);
  // A legendary Tail Attack: the feature's card, then the tail's own "action" card. Neither is a reaction.
  assert.equal(reactionCardSpend(reactionUsage("legendary", "wt"), trackingCombat), null, "a legendary action isn't a reaction");
  assert.equal(reactionCardSpend(reactionUsage("action", "wt"), trackingCombat), null, "the attack a legendary action makes isn't a reaction either");
  assert.equal(reactionCardSpend(reactionUsage("action", "wt"), trackingCombat)?.combatant.id, "cw", "the next off-turn attack is an opportunity attack again");
  delete globalThis.game.combat;

  // --- Legendary suggestions -------------------------------------------------------------------------
  const legendaryActor = (left, max = 3, hp = 200) => ({ system: { resources: { legact: { max, value: left } }, attributes: { hp: { value: hp } } } });
  const dragonC = { id: "cd", name: "Dragon", actor: legendaryActor(3) };
  const spentC = { id: "cs", name: "Tired Dragon", actor: legendaryActor(0) };
  const deadC = { id: "cx", name: "Dead Dragon", actor: legendaryActor(3, 3, 0) };
  const heroC = { id: "ch", name: "Zanna", actor: { system: { attributes: { hp: { value: 20 } } } } };
  const legendaryCombat = { started: true, combatants: [dragonC, spentC, deadC, heroC] };
  assert.deepEqual(legendaryCombatants(legendaryCombat, "ch").map((entry) => entry.id), ["cd"], "points left, alive, legendary");
  assert.deepEqual(legendaryCombatants(legendaryCombat, "cd").map((entry) => entry.id), [], "not at the end of its own turn");
  const tailOption = { name: "Tail Attack", actionCost: "legendary", available: true, score: 120, reason: "95% to hit Zanna, about 17 damage." };
  const wingOption = { name: "Wing Attack", actionCost: "legendary", available: true, score: 60 };
  const detectOption = { name: "Detect", actionCost: "legendary", available: true, score: -10 };
  const priceyOption = { name: "Big Wing", actionCost: "legendary", available: false, score: 500 };
  assert.equal(bestLegendaryAction([wingOption, tailOption, detectOption, priceyOption, { ...swordCandidate, score: 999 }])?.name, "Tail Attack", "best affordable legendary action only");
  assert.equal(bestLegendaryAction([detectOption]), null, "nothing worth a point: no suggestion");
  const suggested = legendarySuggestions(legendaryCombat, "ch", {
    readContext: (combatant) => ({ combatant }),
    buildCandidates: () => ({ candidates: [wingOption, tailOption] }),
  });
  assert.equal(suggested.length, 1);
  assert.equal(legendarySuggestionText(suggested[0]), "Dragon (3/3 legendary): Tail Attack. 95% to hit Zanna, about 17 damage.");
  assert.equal(legendarySuggestions(legendaryCombat, "ch", { readContext: () => { throw new Error("no canvas"); }, buildCandidates: () => ({}) }).length, 0, "a failed read skips the creature");

  // The dragon's panel shows it while someone else acts, never on its own turn.
  const legendaryBuilder = { context: { combatant: { id: "cd" } }, tabs: { legendary: { all: [{ ...tailOption, key: "tail" }] } } };
  const lookup = { get: (id) => legendaryCombat.combatants.find((entry) => entry.id === id) };
  globalThis.game.combat = { started: true, combatant: heroC, combatants: lookup };
  assert.equal(legendarySuggestionView(legendaryBuilder)?.name, "Tail Attack");
  assert.match(legendarySuggestionView(legendaryBuilder).title, /\(3\/3\)/);
  globalThis.game.combat = { started: true, combatant: dragonC, combatants: lookup };
  assert.equal(legendarySuggestionView(legendaryBuilder), null, "not on its own turn");
  delete globalThis.game.combat;

  // --- Tactic profiles -------------------------------------------------------------------------------
  const classItem = (identifier, levels = 5) => ({ id: `cls-${identifier}`, name: identifier, type: "class", system: { identifier, levels } });
  const featItem = (id, name, activation = null, type = "utility") => ({
    id, name, type: "feat", img: "",
    system: { uses: { max: 3, value: 3 }, activities: activation ? activities([{ id: `${id}-act`, type, activation: { type: activation }, range: { units: "self" }, target: { affects: { type: "self" }, template: { type: "" } }, labels: {} }]) : activities([]) },
  });
  const roleOf = (actor, extra = {}) => resolveTacticPersonality({ actor: { document: actor }, token: { id: `tok-${actor.id}` }, profile: { hp: { percent: 1 }, conditions: { slugs: [] }, ...(extra.profile ?? {}) }, enemies: extra.enemies ?? [], allies: [], isGM: true });
  const greataxeWeapon = weapon({ id: "axe", name: "Greataxe", toHit: 5, damage: "1d12 + 3" });
  const rageFeat = featItem("rage", "Rage", "bonus");
  const barbarianSheet = { id: "barb", name: "Barbarian", type: "character", items: [classItem("barbarian"), greataxeWeapon, rageFeat], system: { details: { level: 5 } }, effects: [] };
  assert.deepEqual(dnd5eClassIdentifiers(barbarianSheet), ["barbarian"]);
  assert.equal(roleOf(barbarianSheet).effectiveRole, "melee-striker", "a barbarian with a greataxe is a melee striker");
  const wizardSheet = { id: "wiz", name: "Wizard", type: "character", items: [classItem("wizard"), fireBolt, spell({ id: "mm", name: "Magic Missile", level: 1, type: "damage", damage: "3d4 + 3" })], system: { details: { level: 5 } } };
  assert.equal(roleOf(wizardSheet).effectiveRole, "spell-damage");
  const cureWounds = spell({ id: "cw", name: "Cure Wounds", level: 1, type: "heal", heal: "2d8 + 3", range: 5 });
  const clericSheet = { id: "clr", name: "Cleric", type: "character", items: [classItem("cleric"), cureWounds, healingWord], system: { details: { level: 5 } } };
  assert.equal(roleOf(clericSheet).effectiveRole, "healer");

  const partyLevel3 = [{ id: "h1", name: "Hero", distance: 30, hpPercent: 1, actor: { type: "character", system: { details: { level: 3 } } } }];
  const dragonActor = { id: "drg", name: "Dragon", type: "npc", items: [weapon({ id: "bite", name: "Bite", toHit: 14, damage: "2d10 + 8", reach: 10 })], system: { details: { cr: 17 }, resources: { legact: { max: 3, value: 3 } }, abilities: { int: { value: 16 } }, attributes: { movement: { walk: 40, fly: 80 } } } };
  assert.equal(roleOf(dragonActor, { enemies: partyLevel3 }).effectiveRole, "boss", "legendary actions make a boss");
  const goblinActor = { id: "gob", name: "Goblin", type: "npc", items: [weapon({ id: "scim", name: "Scimitar", toHit: 4, damage: "1d6 + 2" }), weapon({ id: "sb", name: "Shortbow", toHit: 4, damage: "1d6 + 2", type: "ranged", range: 80 }), featItem("ne", "Nimble Escape")], system: { details: { cr: 0.25 }, abilities: { int: { value: 10 } }, attributes: { movement: { walk: 30 } } } };
  const goblinTactic = roleOf(goblinActor, { enemies: partyLevel3 });
  assert.ok(["minion", "skirmisher"].includes(goblinTactic.effectiveRole), `goblins against level 3 partyLevel3: ${goblinTactic.effectiveRole}`);
  assert.equal(goblinTactic.effectiveTemperament, "opportunist", "Nimble Escape makes it an opportunist");
  assert.equal(roleOf(goblinActor, { enemies: partyLevel3, profile: { hp: { percent: 0.2 } } }).effectiveTemperament, "coward", "a badly hurt goblin turns coward");
  const orcActor = { id: "orc", name: "Orc", type: "npc", items: [greataxeWeapon, featItem("aggr", "Aggressive", "bonus")], system: { details: { cr: 0.5 }, abilities: { int: { value: 7 } }, attributes: { movement: { walk: 30 } } } };
  const orcTactic = roleOf(orcActor, { enemies: [{ ...partyLevel3[0], actor: { type: "character", system: { details: { level: 1 } } } }] });
  assert.notEqual(orcTactic.effectiveRole, "minion", "an orc isn't a minion against level 1 heroes");
  assert.equal(orcTactic.effectiveTemperament, "berserker", "Aggressive orcs charge in");

  // Rage: start it when a fight is on, never twice.
  const barbContext = { actor: { document: barbarianSheet }, token: { id: "tb" }, profile: { speed: 30, hp: { percent: 1 }, conditions: { slugs: [] } }, enemies: [{ ...goblin, distance: 20 }], allies: [], isGM: true };
  const rageFeatCandidate = (context) => [...buildDnd5eCandidates(context).candidates, ...buildDnd5eCandidates(context).rejected.map((entry) => entry.action)].find((candidate) => candidate.name === "Rage");
  const rageFeatNow = rageFeatCandidate(barbContext);
  assert.equal(rageFeatNow.actionCost, "bonus");
  assert.ok(rageFeatNow.score > 0 && /Rage first/.test(rageFeatNow.reason), "Rage is worth the bonus action when a fight is on");
  assert.ok(withDnd5eTurnPasses([{ steps: [], score: 0 }], barbContext, buildDnd5eCandidates(barbContext).candidates)[0].steps.some((step) => step.name === "Rage"), "Auto-fill adds Rage as the bonus action");
  const ragePlan = withDnd5eTurnPasses([{ steps: [{ id: "atk", name: "Greataxe", actionCost: 1, score: 50 }], score: 50 }], barbContext, buildDnd5eCandidates(barbContext).candidates)[0];
  assert.equal(ragePlan.steps[0].name, "Rage", "Rage goes before the attack it boosts");
  const ragingBarbarian = { ...barbarianSheet, effects: [{ name: "Rage", disabled: false }] };
  assert.ok(rageFeatCandidate({ ...barbContext, actor: { document: ragingBarbarian } }).score < 0, "already raging: don't rage again");
  globalThis.game.combat = { started: true, _stats: { createdTime: 1000 } };
  globalThis.game.messages = [{ type: "usage", timestamp: 2000, speaker: { token: "tb" }, system: { item: { name: "Rage" } } }];
  assert.ok(rageFeatCandidate(barbContext).score < 0, "Rage posted earlier this encounter (effect not applied): still raging");
  globalThis.game.messages = [{ type: "usage", timestamp: 500, speaker: { token: "tb" }, system: { item: { name: "Rage" } } }];
  assert.ok(rageFeatCandidate(barbContext).score > 0, "a Rage from before this encounter doesn't count");
  delete globalThis.game.messages;
  delete globalThis.game.combat;

  // Temperament moves scores: a cautious creature Dodges sooner.
  const dodgeScore = (hp) => buildDnd5eCandidates({ actor: { document: orcActor }, token: { id: "to" }, profile: { speed: 30, hp: { percent: hp }, conditions: { slugs: [] } }, enemies: [{ ...goblin, distance: 5 }], allies: [], isGM: true })
    .rejected.concat([]).map((entry) => entry.action).concat(buildDnd5eCandidates({ actor: { document: orcActor }, token: { id: "to" }, profile: { speed: 30, hp: { percent: hp }, conditions: { slugs: [] } }, enemies: [{ ...goblin, distance: 5 }], allies: [], isGM: true }).candidates)
    .find((candidate) => candidate.id === "dnd5e-dodge")?.score;
  assert.ok(dodgeScore(0.35) > dodgeScore(1), "hurt and cautious, Dodge ranks higher than when healthy and berserk");

  // --- Flanking (optional rule) ----------------------------------------------------------------------
  // No canvas: 1 pixel = 1 foot, 5-foot squares. Goblin in the middle, the fighter west, an ally east.
  const flankSetting = (mode) => { globalThis.game.settings = { get: (_module, key) => (key === "dnd5eFlanking" ? mode : undefined) }; };
  const flankGoblin = { ...goblin, id: "fg", name: "Goblin", center: { x: 12.5, y: 12.5 }, distance: 5, hpPercent: 1 };
  const eastAlly = { id: "ea", name: "Krusk", center: { x: 17.5, y: 12.5 }, hpPercent: 1, conditions: { slugs: [] } };
  const northAlly = { ...eastAlly, id: "na", center: { x: 12.5, y: 7.5 } };
  const flankContext = (allies, center = { x: 7.5, y: 12.5 }) => ({ ...context, token: { id: "t1", center }, enemies: [flankGoblin], allies });
  assert.ok(Math.abs(flankedHitChance(0.6, "advantage") - 0.84) < 1e-9, "advantage: 1 - 0.4²");
  assert.ok(Math.abs(flankedHitChance(0.6, "bonus") - 0.7) < 1e-9, "+2: +10%");
  assert.equal(flankingAlly(flankContext([eastAlly]), flankGoblin)?.name, "Krusk", "opposite sides flank");
  assert.equal(flankingAlly(flankContext([northAlly]), flankGoblin), null, "an ally at a right angle doesn't");
  const flankSword = (allies, mode) => {
    flankSetting(mode);
    return buildDnd5eCandidates(flankContext(allies)).candidates.find((candidate) => candidate.name === "Longsword");
  };
  const plainSword = flankSword([eastAlly], "off");
  const flankedSword = flankSword([eastAlly], "advantage");
  assert.ok(!plainSword.reasons.some((reason) => /Flanking/.test(reason)), "rule off: no flanking");
  assert.ok(flankedSword.score > plainSword.score, "advantage makes the attack worth more");
  assert.ok(flankedSword.reasons.includes("Flanking Goblin with Krusk: advantage."));
  assert.ok(flankSword([eastAlly], "bonus").reasons.includes("Flanking Goblin with Krusk: +2 to hit."));
  assert.ok(!flankSword([northAlly], "advantage").reasons.some((reason) => /Flanking/.test(reason)));
  flankSetting("advantage");
  const flankedBow = buildDnd5eCandidates({ ...flankContext([eastAlly]), actor: { document: { ...actor, items: [bow] } } }).candidates.find((candidate) => candidate.name === "Longbow");
  assert.ok(!flankedBow?.reasons?.some((reason) => /Flanking/.test(reason)), "flanking is for melee attacks");
  // Standing north of the goblin with the ally east: the move to flank goes to the west square.
  const moves = flankMoveCandidates(flankContext([eastAlly], { x: 12.5, y: 2.5 }), { reach: 5, feetLeft: 30, base: { id: "dnd5e-move", slug: "stride", actionCost: 0, activityProfile: {} } });
  assert.equal(moves.length, 1, "one move to flank the goblin");
  assert.deepEqual({ x: moves[0].destination.x, y: moves[0].destination.y }, { x: 7.5, y: 12.5 }, "opposite the ally");
  assert.equal(moves[0].name, "Move to flank Goblin");
  assert.equal(flankMoveCandidates(flankContext([eastAlly]), { reach: 5, feetLeft: 30, base: { activityProfile: {} } }).length, 0, "already flanking: no move needed");
  flankSetting("off");
  assert.equal(flankMoveCandidates(flankContext([eastAlly], { x: 12.5, y: 2.5 }), { reach: 5, feetLeft: 30, base: { activityProfile: {} } }).length, 0, "rule off: no flank moves");
  // The roll itself: dnd5e's pre-roll hook gets advantage (or +2) for a melee attack at a flanked target.
  const boardToken = (id, x, disposition, statuses = []) => ({ id, name: id, center: { x, y: 12.5 }, document: { disposition, width: 1, height: 1 }, actor: { statuses: new Set(statuses), system: { attributes: { hp: { value: 10, max: 10 } } } } });
  const fighterToken = boardToken("fighter", 7.5, 1);
  const goblinToken = boardToken("goblin", 12.5, -1);
  const allyToken = boardToken("ally", 17.5, 1);
  globalThis.canvas = { tokens: { placeables: [fighterToken, goblinToken, allyToken] } };
  const rollConfig = (type = "melee") => ({ subject: { attack: { type: { value: type } }, actor: { getActiveTokens: () => [fighterToken] } }, rolls: [{ parts: ["@mod"], options: {} }] });
  flankSetting("advantage");
  const melee = rollConfig();
  assert.equal(applyFlankingToAttackRoll(melee, { targets: [goblinToken] }), "advantage");
  assert.equal(melee.advantage, true, "the roll gets advantage");
  const ranged = rollConfig("ranged");
  assert.equal(applyFlankingToAttackRoll(ranged, { targets: [goblinToken] }), null, "ranged attacks don't flank");
  flankSetting("bonus");
  const plusTwo = rollConfig();
  applyFlankingToAttackRoll(plusTwo, { targets: [goblinToken] });
  assert.deepEqual(plusTwo.rolls[0].parts, ["@mod", "2"], "+2 variant adds 2 to the roll");
  globalThis.canvas.tokens.placeables = [fighterToken, goblinToken, boardToken("ally", 17.5, 1, ["stunned"])];
  assert.equal(applyFlankingToAttackRoll(rollConfig(), { targets: [goblinToken] }), null, "a stunned ally can't flank");
  delete globalThis.canvas;
  delete globalThis.game.settings;

  // --- Intel ---------------------------------------------------------------------------------------------
  const skeletonSheet = {
    id: "skel", name: "Skeleton", type: "npc", uuid: "Actor.skel",
    items: [weapon({ id: "ssword", name: "Shortsword", toHit: 4, damage: "1d6 + 2" }), featItem("undead-nature", "Undead Nature")],
    system: {
      details: { cr: 0.25, type: { value: "undead" } },
      attributes: { ac: { value: 13 }, hp: { value: 13, max: 13 }, senses: { ranges: { darkvision: 60 } } },
      abilities: { str: { save: { value: 0 } }, dex: { save: { value: 2 } }, con: { save: { value: 2 } }, int: { save: { value: -2 } }, wis: { save: { value: -1 } }, cha: { save: { value: -3 } } },
      skills: { prc: { passive: 9 } },
      traits: { size: "med", dv: { value: new Set(["bludgeoning"]) }, dr: { value: new Set() }, di: { value: new Set(["poison"]) }, ci: { value: new Set(["poisoned", "exhaustion"]) }, languages: { value: new Set(), custom: "understands the languages it knew in life" } },
    },
  };
  const skeletonFacts = dnd5eIntelFacts({ actor: { document: skeletonSheet } });
  assert.deepEqual(skeletonFacts.saves.map((entry) => entry.label), ["AC 13", "STR save +0", "DEX save +2", "CON save +2", "INT save -2", "WIS save -1", "CHA save -3"]);
  assert.deepEqual(skeletonFacts.weaknesses.map((entry) => entry.id), ["bludgeoning"], "vulnerabilities fill the Weaknesses category");
  assert.deepEqual(skeletonFacts.immunities.map((entry) => entry.id), ["poison", "poisoned", "exhaustion"], "damage and condition immunities");
  assert.equal(skeletonFacts.perception[0].label, "Passive Perception 9");
  assert.equal(skeletonFacts.strikes[0].label, "Shortsword");
  assert.equal(skeletonFacts.passives[0].label, "Undead Nature");
  assert.ok(skeletonFacts.senses[0].label.includes("60 ft"));
  assert.equal(intelCategoryLabel("saves"), "AC & Saves", "5e names for the shared categories");
  assert.ok(describeIntelChanges(skeletonSheet, { ledger: { saves: ["ac"] } }).some((change) => change.text === "AC & Saves: AC 13"));

  // What a player's plan may use: only the known facts.
  const knownOnly = dnd5eDefensiveMeta(skeletonSheet, { canSee: false, known: (category, id) => (category === "saves" && id === "dex") || (category === "weaknesses" && id === "bludgeoning") });
  assert.equal(knownOnly.ac, null, "AC not known");
  assert.deepEqual(knownOnly.saves, { dex: 2 });
  assert.deepEqual(knownOnly.weaknesses.map((entry) => entry.type), ["bludgeoning"]);
  assert.equal(knownOnly.immunities.length, 0);
  assert.equal(knownOnly.dnd5eCr, null, "identity unknown: no CR");
  assert.equal(dnd5eDefensiveMeta(skeletonSheet, { canSee: true }).ac, 13);
  assert.deepEqual(expectedDefenses(0.25), { ac: 13, save: 2 });
  assert.deepEqual(expectedDefenses(10), { ac: 17, save: 3 });

  // Unknown AC: estimated from the party's level, not read off the sheet.
  const unknownSkeleton = { id: "us", name: "Skeleton", distance: 5, hpPercent: 1, ac: null, saves: {}, creatureType: "undead", actor: { type: "npc" } };
  const levelTenContext = { ...context, actor: { document: { ...actor, type: "character", system: { ...actor.system, details: { level: 10 } } } }, enemies: [unknownSkeleton] };
  const estimated = buildDnd5eCandidates(levelTenContext).candidates.find((candidate) => candidate.name === "Longsword");
  assert.match(estimated.reason, /^45% to hit/, "+5 against an assumed AC 17 (CR 10)");
  const identified = buildDnd5eCandidates({ ...levelTenContext, enemies: [{ ...unknownSkeleton, dnd5eCr: 0.25 }] }).candidates.find((candidate) => candidate.name === "Longsword");
  assert.match(identified.reason, /^65% to hit/, "identified as CR 1/4: assumed AC 13");

  // Damage defenses: vulnerable doubles, resistant halves, immune zeroes.
  assert.equal(damageMultiplier({ name: "Skeleton", weaknesses: [{ type: "bludgeoning" }] }, ["bludgeoning"]).multiplier, 2);
  assert.equal(damageMultiplier({ name: "Imp", resistances: [{ type: "cold" }] }, ["cold"]).multiplier, 0.5);
  assert.equal(damageMultiplier({ name: "Skeleton", immunities: [{ type: "poison" }] }, ["poison"]).multiplier, 0);
  assert.equal(damageMultiplier({ name: "Skeleton", immunities: [{ type: "poisoned", condition: true }] }, ["poison"]).multiplier, 1, "a condition immunity isn't a damage immunity");
  const mace = weapon({ id: "mace", name: "Mace", toHit: 5, damage: "1d6 + 3" });
  mace.system.activities.contents[0].damage = { parts: [{ types: new Set(["bludgeoning"]) }] };
  const vsSkeleton = buildDnd5eCandidates({ ...context, actor: { document: { ...actor, items: [mace] } }, enemies: [{ ...unknownSkeleton, ac: 13, weaknesses: [{ type: "bludgeoning" }] }] }).candidates.find((candidate) => candidate.name === "Mace");
  assert.ok(vsSkeleton.reasons.includes("Skeleton is vulnerable to bludgeoning: double damage."));
  assert.deepEqual(vsSkeleton.dnd5e.damageTypes, ["bludgeoning"]);

  // Study: the skill for the type, DC 10 + CR.
  assert.equal(studySkill("undead"), "rel");
  assert.equal(studySkill("beast"), "nat");
  assert.equal(studyDc(0.25), 10);
  assert.equal(studyDc(17), 27);
  const scholar = { ...actor, type: "character", hasPlayerOwner: true, system: { ...actor.system, skills: { rel: { total: 5 } } } };
  globalThis.game.settings = { get: () => undefined };
  const studied = buildDnd5eCandidates({ ...context, actor: { document: scholar }, enemies: [{ ...unknownSkeleton, intelLedger: {} }] });
  const study = [...studied.candidates, ...studied.rejected.map((entry) => entry.action)].find((candidate) => candidate.id === "dnd5e-study");
  assert.ok(study, "Study is offered with Intel on");
  assert.equal(study.actionCost, 1);
  assert.ok(study.score > 0, "a mostly unknown creature is worth studying");
  assert.match(study.reason, /Study Skeleton/);
  const knownStudy = buildDnd5eCandidates({ ...context, actor: { document: scholar }, enemies: [{ ...unknownSkeleton, intelLedger: { identity: true, saves: true, weaknesses: true, resistances: true, immunities: true } }] });
  assert.ok([...knownStudy.candidates, ...knownStudy.rejected.map((entry) => entry.action)].find((candidate) => candidate.id === "dnd5e-study").score < 0, "nothing left to learn");
  delete globalThis.game.settings;
  const posted = [];
  globalThis.ChatMessage = { create: async (data) => { posted.push(data); return { id: "card" }; }, getSpeaker: () => ({}) };
  globalThis.game.messages = { contents: [{ id: "roll" }] };
  const studyRun = await executeDnd5eStudy({ actor: { document: { ...scholar, name: "Akra", rollSkill: async (config) => { assert.equal(config.skill, "rel"); assert.equal(config.target, 10); return [{ total: 16 }]; } } } }, { dnd5e: {} }, { token: { name: "Skeleton", actor: skeletonSheet } });
  assert.equal(studyRun.outcome, "great", "16 beats DC 10 by 5 or more");
  assert.deepEqual(studyRun.messageIds, ["roll", "card"], "undo removes the roll and the card");
  assert.match(posted[0].content, /Akra studies Skeleton: 16 vs DC 10/);
  delete globalThis.ChatMessage;
  delete globalThis.game.messages;

  // A cantrip that deals nothing on a successful save is worth less than one that halves.
  const flame = (onSave) => {
    const cantrip = spell({ id: `sf-${onSave}`, name: `Flame ${onSave}`, level: 0, type: "save", save: "dex", dc: 13, damage: "2d8" });
    cantrip.system.activities.contents[0].damage = { onSave, parts: [] };
    return buildDnd5eCandidates({ ...context, actor: { document: { ...actor, items: [cantrip] } } }).candidates.find((candidate) => candidate.name === `Flame ${onSave}`);
  };
  assert.equal(flame("none").dnd5e.damageOnSave, "none");
  assert.ok(flame("none").score < flame("half").score, "Sacred Flame: nothing on a success");

  // 0 HP: a dying character only makes death saves; a dead ally isn't worth a heal.
  const dying = buildDnd5eCandidates({ ...context, profile: { ...context.profile, hp: { percent: 0 } } });
  assert.equal(dying.candidates.length, 0);
  assert.match(dying.rejected[0].reason, /death saving throw/);
  const deadNpc = { id: "dn", name: "Dead Guard", distance: 10, hpPercent: 0, actor: { type: "npc" } };
  const dyingPc = { id: "dp", name: "Dying Fighter", distance: 10, hpPercent: 0, actor: { type: "character" } };
  const healFor = (allies) => buildDnd5eCandidates({ ...context, allies }).candidates.find((candidate) => candidate.name === "Healing Word");
  assert.equal(healFor([deadNpc]), undefined, "no healing for the dead");
  assert.equal(healFor([deadNpc, dyingPc]).preferredTarget?.name, "Dying Fighter", "the dying character gets it");

  assert.equal(extraAttackCount({ items: [{ name: "Extra Attack" }, { name: "Two Extra Attacks" }] }), 3, "2024: Two Extra Attacks");
  assert.equal(extraAttackCount({ items: [{ name: "Three Extra Attacks" }] }), 4, "2024: Three Extra Attacks");

  // Spirit Guardians: the cast draws the aura, the second activity rolls its damage. One option,
  // priced with that damage; the damage activity on its own isn't offered.
  const guardians = {
    id: "sg", name: "Spirit Guardians", type: "spell", img: "",
    system: {
      level: 3, prepared: 1, method: "spell", properties: new Set(["concentration"]),
      description: { value: "<p>You can designate any number of creatures you can see to be unaffected by it.</p>" },
      activities: activities([
        { id: "cast", type: "utility", activation: { type: "action" }, range: { units: "self" }, target: { affects: { type: "creature" }, template: { type: "radius", size: 15 } }, labels: {} },
        { id: "dmg", type: "save", activation: { type: "action" }, range: { units: "spec" }, save: { ability: new Set(["wis"]), dc: { value: 13 } }, damage: { onSave: "half", parts: [] }, labels: { damages: [{ formula: "3d8" }] }, target: { affects: { type: "creature" }, template: { type: "" } } },
      ]),
    },
  };
  const guardianOptions = buildDnd5eCandidates({ ...context, actor: { document: { ...actor, items: [guardians], system: { spells: { spell3: { value: 1, max: 1, level: 3 } } } } } }).detected.filter((candidate) => candidate.item?.id === "sg");
  assert.equal(guardianOptions.length, 1, "one Spirit Guardians option");
  assert.equal(guardianOptions[0].name, "Spirit Guardians");
  assert.equal(guardianOptions[0].activityId, "cast", "the cast runs (it draws the aura)");
  assert.equal(guardianOptions[0].role, "save-damage");
  assert.equal(guardianOptions[0].dnd5e.saveDc, 13);
  assert.ok(guardianOptions[0].averageDamage > 13, "priced with the damage activity's 3d8");
  assert.equal(guardianOptions[0].targetingProfile.enemiesOnly, true, "the caster spares allies");

  // Cubes: a Thunderwave from self isn't centered on the caster, and its planned spot carries to the step.
  const thunderwave = spell({ id: "tw", name: "Thunderwave", level: 1, type: "save", save: "con", dc: 13, damage: "2d8" });
  Object.assign(thunderwave.system.activities.contents[0], { range: { units: "self" }, target: { affects: { type: "creature" }, template: { type: "cube", size: 15 } } });
  const twCandidate = buildDnd5eCandidates({ ...context, actor: { document: { ...actor, items: [thunderwave] } } }).detected.find((candidate) => candidate.name === "Thunderwave");
  assert.equal(twCandidate.targetingProfile.selfCentered, false);
  assert.equal(twCandidate.targetingProfile.cubeFromSelf, true);
  const cubeMarker = computeAreaMarker({ token: { id: "t1", center: { x: 0, y: 0 } } }, { ...twCandidate, activityProfile: { areaPlacementCenter: { x: 200, y: 50 } } });
  assert.deepEqual({ shape: cubeMarker.shape, center: cubeMarker.center, distance: cubeMarker.distance }, { shape: "cube", center: { x: 200, y: 50 }, distance: 15 });

  // One leveled spell a turn: Fireball as the action leaves no room for a Healing Word.
  const fireballStep = { id: "fb3", name: "Fireball", actionCost: 1, score: 300, dnd5e: { spellLevel: 3 } };
  const healingBonus = { id: "hw1", name: "Healing Word", actionCost: "bonus", score: 80, available: true, dnd5e: { spellLevel: 1 } };
  const shillelagh = { id: "sh0", name: "Shillelagh", actionCost: "bonus", score: 20, available: true, dnd5e: { spellLevel: 0 } };
  assert.deepEqual(withDnd5eBonusActions([{ steps: [fireballStep], score: 300 }], [healingBonus, shillelagh])[0].steps.map((step) => step.name), ["Fireball", "Shillelagh"], "no second slot spell");
  assert.deepEqual(withDnd5eBonusActions([{ steps: [{ id: "fbolt", name: "Fire Bolt", actionCost: 1, score: 50, dnd5e: { spellLevel: 0 } }], score: 50 }], [healingBonus])[0].steps.map((step) => step.name), ["Fire Bolt", "Healing Word"], "a cantrip leaves room for Healing Word");

  // --- Concentration --------------------------------------------------------------------------------------
  const bless = spell({ id: "bless", name: "Bless", level: 1, type: "utility" });
  bless.system.properties = new Set(["concentration"]);
  const blessed = (concentrationItems) => buildDnd5eCandidates({ ...context, actor: { document: { ...actor, items: [bless], concentration: { items: new Set(concentrationItems), effects: new Set() } } } });
  const blessScore = (items) => { const b = blessed(items); return [...b.candidates, ...b.rejected.map((entry) => entry.action)].find((candidate) => candidate.name === "Bless"); };
  const freshBless = blessScore([]);
  const recast = blessScore([bless]);
  assert.ok(recast.score <= -200 && /Already concentrating on Bless/.test(recast.reasons.join(" ")), "don't recast a running concentration spell");
  const swap = blessScore([{ id: "web", name: "Web" }]);
  assert.ok(swap.score < freshBless.score && swap.reasons.some((reason) => /Ends your concentration on Web/.test(reason)), "a new concentration spell ends the old one");

  // --- Flying, swimming and climbing speeds ----------------------------------------------------------------
  assert.deepEqual(preferredActorMovement({ system: { attributes: { movement: { walk: 0, fly: 20, hover: true } } } }), { action: "fly", speed: 20 }, "a Beholder flies");
  assert.deepEqual(preferredActorMovement({ system: { attributes: { movement: { walk: 10, fly: 80 } } } }), { action: "fly", speed: 80 }, "a Giant Eagle plans at its fly speed");
  assert.deepEqual(preferredActorMovement({ system: { attributes: { movement: { walk: 0, swim: 40 } } } }), { action: "swim", speed: 40 }, "a Shark swims");
  assert.deepEqual(preferredActorMovement({ system: { attributes: { movement: { walk: 30, climb: 30 } } } }), { action: "walk", speed: 30 }, "climbing isn't picked over walking");
  assert.deepEqual(actorMovementOptions({ system: { attributes: { movement: { walk: 30, burrow: 15, climb: 20 } } } }).map((option) => option.action), ["walk", "climb", "burrow"], "every speed is offered");
  assert.equal(turnActionPool({ speed: preferredActorMovement({ system: { attributes: { movement: { walk: 0, fly: 20 } } } }).speed, conditions: { slugs: [] } }).movementFeet, 20, "the turn's feet come from the fly speed");

  // --- Action Surge -----------------------------------------------------------------------------------------
  const surgeCard = readDnd5eChatAction({ type: "usage", system: { activation: { type: "special" }, activity: { uuid: "Actor.f.Item.as.Activity.a", type: "utility" }, item: { name: "Action Surge", uuid: "Actor.f.Item.as" } } });
  assert.equal(surgeCard?.actionSurge, true, "an Action Surge card is read");
  assert.equal(surgeCard.cost, 0, "it spends nothing");
  const surged = dnd5eSpent([{ cost: 1 }, surgeCard, { cost: 1 }]);
  assert.deepEqual([surged.normal, surged.extraActions], [2, 1]);
  assert.equal(dnd5eBudget(dnd5eWithExtraActions(pool, surged.extraActions), surged).normalActions, 0, "two actions spent of two");
  assert.equal(dnd5eBudget(dnd5eWithExtraActions(pool, 1), { normal: 1 }).normalActions, 1, "the surge's action is still there");
  assert.equal(dnd5eWithExtraActions(dnd5eTurnPool({ speed: 30, conditions: { slugs: ["stunned"] } }), 1).normalActions, 0, "no surge while stunned");
  const actionSurge = { id: "as", name: "Action Surge", type: "feat", img: "", system: { identifier: "action-surge", uses: { max: 1, value: 1, spent: 0 }, activities: activities([{ id: "asa", type: "utility", activation: { type: "special" }, range: {}, target: {} }]) } };
  const surgeFighter = { ...actor, items: [sword, actionSurge] };
  const surgeBuilt = buildDnd5eCandidates({ ...context, actor: { document: surgeFighter } });
  const surgeCandidate = surgeBuilt.candidates.find((candidate) => candidate.dnd5e?.actionSurge);
  assert.ok(surgeCandidate, "Action Surge is a candidate though its activation is special");
  assert.deepEqual([surgeCandidate.actionCost, surgeCandidate.score], [0, ACTION_SURGE_HELD_SCORE], "free, and never worth anything on its own");
  const usedSurge = buildDnd5eCandidates({ ...context, actor: { document: surgeFighter }, actionTracker: { entries: [{ actionSurge: true, cost: 0 }] } });
  assert.ok(usedSurge.rejected.some((entry) => entry.action.dnd5e?.actionSurge), "one Action Surge a turn");
  const hardHit = { id: "hit", name: "Longsword", actionCost: 1, score: 120, available: true };
  const surgePlan = withDnd5eActionSurge([{ steps: [hardHit], score: 120 }], [surgeCandidate, hardHit])[0];
  assert.deepEqual(surgePlan.steps.map((step) => step.name), ["Longsword", "Action Surge", "Longsword"], "surge for a second Attack action");
  assert.equal(surgePlan.score, 120 + 120 - ACTION_SURGE_COST);
  const weakHit = { ...hardHit, score: 30 };
  assert.equal(withDnd5eActionSurge([{ steps: [weakHit], score: 30 }], [surgeCandidate, weakHit])[0].steps.length, 1, "not worth the use on a weak action");
  assert.equal(withDnd5eActionSurge([{ steps: [], score: 0 }], [surgeCandidate, hardHit])[0].steps.length, 0, "the turn's own action comes first");
  const strayed = withDnd5eActionSurge([{ steps: [{ ...surgeCandidate }], score: ACTION_SURGE_HELD_SCORE }], [surgeCandidate, weakHit])[0];
  assert.deepEqual([strayed.steps.length, strayed.score], [0, 0], "a surge the search planned alone is dropped");
  assert.deepEqual(withDnd5eTurnPasses([{ steps: [hardHit], score: 120 }], {}, [surgeCandidate, hardHit], { normalActions: 2 })[0].steps.length, 1, "with two actions left there's nothing to surge for");

  // --- Undo: every consumption target, a used-up item, concentration ----------------------------------------
  const kiItem = { id: "ki", type: "feat", system: { uses: { spent: 1, max: 5 } }, toObject: () => ({ _id: "ki" }) };
  const fighterClass = { id: "cls", type: "class", system: { hd: { spent: 0 } }, toObject: () => ({ _id: "cls" }) };
  const flurryActivity = { id: "fl", uses: { spent: 0 }, consumption: { targets: [
    { type: "itemUses", target: "ki", value: 1 }, { type: "attribute", target: "resources.primary.value", value: 1 }, { type: "hitDice", target: "smallest", value: 1 },
  ] } };
  const flurry = { id: "flurry", type: "feat", system: { uses: { spent: 0 }, activities: activities([flurryActivity]) }, toObject: () => ({ _id: "flurry" }) };
  const monkItems = new Map([["ki", kiItem], ["cls", fighterClass], ["flurry", flurry]]);
  const monk = { uuid: "Actor.m", system: { spells: {}, resources: { primary: { value: 3 } } }, items: monkItems };
  const monkBefore = resourceSnapshot(monk, flurry, flurryActivity);
  kiItem.system.uses.spent = 2;
  monk.system.resources.primary.value = 2;
  fighterClass.system.hd.spent = 1;
  const monkOp = resourceRevertOp(monkBefore, resourceSnapshotAfter(monk, monkBefore, flurry, flurryActivity));
  assert.deepEqual(monkOp.otherItems, { ki: { uses: 1 }, cls: { hitDice: 0 } }, "Ki/Focus and hit dice come back");
  assert.deepEqual(monkOp.attributes, { "resources.primary.value": 3 }, "an attribute resource comes back");
  // A compendium feature's target names the compendium Ki item; the actor's copy is found by its source.
  const sourcedKi = { id: "localKi", type: "feat", system: { uses: { spent: 0 } } };
  const sourcedActivity = { id: "fl2", consumption: { targets: [{ type: "itemUses", target: "Compendium.dnd5e.classfeatures.Item.10b6z2W1txNkrGP7" }] } };
  const sourcedMonk = { system: { spells: {} }, items: new Map([["localKi", sourcedKi]]), sourcedItems: new Map([["Compendium.dnd5e.classfeatures.Item.10b6z2W1txNkrGP7", new Set([sourcedKi])]]) };
  assert.deepEqual(Object.keys(resourceSnapshot(sourcedMonk, flurry, sourcedActivity).otherItems), ["localKi"], "a compendium uuid target resolves to the actor's copy");
  const undoCalls = [];
  const undoActor = {
    effects: new Map(), items: new Map([["ki", kiItem], ["cls", fighterClass]]),
    update: async (data) => undoCalls.push(["actor", data]),
    createEmbeddedDocuments: async (type, data, options) => undoCalls.push(["create", type, data.map((entry) => entry._id), options]),
    deleteEmbeddedDocuments: async (type, ids) => undoCalls.push(["delete", type, ids]),
    updateEmbeddedDocuments: async (type, data) => undoCalls.push(["updateItems", type, data]),
  };
  await revertDnd5eResources(monkOp, { actor: undoActor });
  assert.deepEqual(undoCalls.find((call) => call[0] === "actor")[1], { "system.resources.primary.value": 3 });
  assert.deepEqual(undoCalls.find((call) => call[0] === "updateItems")[2], [{ _id: "ki", "system.uses.spent": 1 }, { _id: "cls", "system.hd.spent": 0 }]);

  const potionActivity = { id: "drink", uses: { spent: 0 } };
  const potion = { id: "pot", type: "consumable", system: { quantity: 1, uses: { spent: 0 } }, toObject: () => ({ _id: "pot", name: "Potion of Healing" }) };
  const drinker = { uuid: "Actor.p", system: { spells: {} }, items: new Map([["pot", potion]]) };
  const potionBefore = resourceSnapshot(drinker, potion, potionActivity);
  drinker.items.delete("pot");
  const potionOp = resourceRevertOp(potionBefore, resourceSnapshotAfter(drinker, potionBefore, potion, potionActivity));
  assert.equal(potionOp.recreateItem?._id, "pot", "the last potion comes back");
  undoCalls.length = 0;
  await revertDnd5eResources(potionOp, { actor: { ...undoActor, items: new Map() } });
  assert.deepEqual(undoCalls.find((call) => call[0] === "create"), ["create", "Item", ["pot"], { keepId: true }], "recreated with its id");

  const oldWeb = { id: "web", toObject: () => ({ _id: "web", name: "Concentrating: Web" }) };
  const concentrator = { uuid: "Actor.c", system: { spells: { spell2: { value: 2, max: 3, level: 2 } } }, items: new Map(), concentration: { effects: new Set([oldWeb]), items: new Set() } };
  const holdBefore = resourceSnapshot(concentrator, null, null);
  concentrator.system.spells.spell2.value = 1;
  concentrator.concentration.effects = new Set([{ id: "hold", toObject: () => ({ _id: "hold" }) }]);
  const holdOp = resourceRevertOp(holdBefore, resourceSnapshotAfter(concentrator, holdBefore, null, null));
  assert.deepEqual([holdOp.removeEffects, holdOp.restoreEffects.map((effect) => effect._id)], [["hold"], ["web"]], "the cast's concentration ends, the one it replaced returns");
  undoCalls.length = 0;
  await revertDnd5eResources(holdOp, { actor: { ...undoActor, effects: new Map([["hold", {}]]) } });
  assert.deepEqual(undoCalls.slice(0, 2).map((call) => call.slice(0, 3)), [["delete", "ActiveEffect", ["hold"]], ["create", "ActiveEffect", ["web"]]]);

  // --- Damage-type bypasses ---------------------------------------------------------------------------------
  const werewolf = { name: "Werewolf", actor: { system: { traits: { di: { value: new Set(["bludgeoning", "piercing", "slashing"]), bypasses: new Set(["mgc", "sil"]) }, dr: { value: new Set() }, dv: { value: new Set() } } } } };
  assert.equal(damageMultiplier(werewolf, ["slashing"]).multiplier, 0, "a mundane sword does nothing");
  assert.equal(damageMultiplier(werewolf, ["slashing"], { properties: ["mgc"] }).multiplier, 1, "a magic sword gets through");
  assert.equal(damageMultiplier(werewolf, ["slashing"], { properties: ["sil"] }).multiplier, 1, "so does a silvered one");
  assert.equal(damageMultiplier(werewolf, ["slashing"], { properties: ["ada"] }).multiplier, 0, "adamantine doesn't");
  const knownWerewolf = { name: "Werewolf", immunities: [{ type: "slashing", bypasses: ["mgc"] }] };
  assert.equal(damageMultiplier(knownWerewolf, ["slashing"], { properties: ["mgc"] }).multiplier, 1, "a board entry's known defenses keep their bypasses");
  const magicSword = weapon({ id: "msword", name: "Longsword +1", toHit: 6, damage: "1d8 + 4" });
  magicSword.system.properties = new Set(["mgc"]);
  const wolfFight = (blade) => buildDnd5eCandidates({ ...context, actor: { document: { ...actor, items: [blade] } }, enemies: [{ ...goblin, name: "Werewolf", actor: { system: { ...werewolf.actor.system, attributes: { hp: { value: 58 } } } } }] });
  const swordVsWolf = wolfFight({ ...sword, system: { ...sword.system, activities: activities([{ ...sword.system.activities.contents[0], damage: { parts: [{ types: ["slashing"] }] } }]) } });
  const magicVsWolf = wolfFight({ ...magicSword, system: { ...magicSword.system, activities: activities([{ ...magicSword.system.activities.contents[0], damage: { parts: [{ types: ["slashing"] }] } }]) } });
  const mundaneScore = [...swordVsWolf.candidates, ...swordVsWolf.rejected.map((entry) => entry.action)].find((candidate) => candidate.name === "Longsword").score;
  const magicScore = magicVsWolf.candidates.find((candidate) => candidate.name === "Longsword +1").score;
  assert.ok(magicScore > mundaneScore + 50, "the magic weapon is the one that hurts a werewolf");

  // --- Ranged attacks: long range and a foe within 5 feet ---------------------------------------------------
  const longbow = weapon({ id: "lb", name: "Longbow", toHit: 6, damage: "1d8 + 3", type: "ranged", range: 150, reach: null });
  longbow.system.range.long = 600;
  const archerActor = { ...actor, items: [longbow] };
  const shootAt = (enemies) => buildDnd5eCandidates({ ...context, actor: { document: archerActor }, enemies }).candidates.find((candidate) => candidate.name === "Longbow");
  const farOrc = { ...goblin, id: "o1", name: "Orc", distance: 300, ac: 13 };
  const longShot = shootAt([farOrc]);
  assert.ok(longShot, "a target past normal range is still in range");
  assert.ok(longShot.reasons.some((reason) => /past normal range/.test(reason)), "at disadvantage");
  const nearShot = shootAt([{ ...farOrc, distance: 100 }]);
  assert.ok(nearShot.score > longShot.score && !nearShot.reasons.some((reason) => /Disadvantage/.test(reason)), "within normal range: no disadvantage");
  assert.equal(shootAt([{ ...farOrc, distance: 700 }]), undefined, "past long range is out of range");
  const pinned = shootAt([{ ...farOrc, distance: 100 }, { ...goblin, id: "g9", name: "Goblin", distance: 5, ac: 30 }]);
  assert.ok(pinned.reasons.some((reason) => /Goblin is within 5 feet/.test(reason)), "an enemy within 5 feet gives disadvantage");
  assert.ok(pinned.score < nearShot.score);
  const stunnedNeighbor = shootAt([{ ...farOrc, distance: 100 }, { ...goblin, id: "g9", name: "Goblin", distance: 5, ac: 30, conditions: { slugs: ["stunned"] } }]);
  assert.ok(!stunnedNeighbor.reasons.some((reason) => /within 5 feet/.test(reason)), "an incapacitated neighbor doesn't");

  // --- Two-weapon fighting ----------------------------------------------------------------------------------
  const lightBlade = (id, name) => {
    const blade = weapon({ id, name, toHit: 5, damage: "1d6 + 3" });
    blade.system.properties = new Set(["lgt", "fin"]);
    return blade;
  };
  const twinActor = { ...actor, items: [lightBlade("ssA", "Shortsword"), lightBlade("ssB", "Scimitar")], system: { ...actor.system, abilities: { str: { mod: 0 }, dex: { mod: 3 } } } };
  const twin = buildDnd5eCandidates({ ...context, actor: { document: twinActor } });
  const offHand = twin.candidates.find((candidate) => candidate.id === "dnd5e-offhand-ssB");
  assert.ok(offHand, "a second light weapon gives an off-hand attack");
  assert.equal(offHand.actionCost, "bonus");
  assert.equal(offHand.averageDamage, 3.5, "no ability modifier on the off-hand damage");
  assert.equal(twin.candidates.find((candidate) => candidate.name === "Shortsword").dnd5e.lightMelee, true);
  assert.equal(buildDnd5eCandidates({ ...context, actor: { document: { ...twinActor, items: [lightBlade("ssA", "Shortsword"), sword] } } }).candidates.some((candidate) => candidate.dnd5e?.offHand), false, "needs two light weapons");
  const styled = buildDnd5eCandidates({ ...context, actor: { document: { ...twinActor, items: [...twinActor.items, { id: "twf", name: "Fighting Style: Two-Weapon Fighting", type: "feat", system: { activities: activities([]) } }] } } });
  assert.equal(styled.candidates.find((candidate) => candidate.id === "dnd5e-offhand-ssB").averageDamage, 6.5, "the Two-Weapon Fighting style keeps the modifier");
  const mainHand = twin.candidates.find((candidate) => candidate.name === "Shortsword");
  const withOffHand = withDnd5eBonusActions([{ steps: [mainHand], score: mainHand.score }], twin.candidates.filter((candidate) => candidate.dnd5e?.offHand));
  assert.deepEqual(withOffHand[0].steps.map((step) => step.id), [mainHand.id, "dnd5e-offhand-ssB"], "the other blade attacks as the bonus action");
  const boltOnly = withDnd5eBonusActions([{ steps: [{ id: "fb", name: "Fire Bolt", actionCost: 1, score: 50 }], score: 50 }], [offHand]);
  assert.equal(boltOnly[0].steps.length, 1, "no off-hand attack without a light weapon Attack");
  assert.equal(withDnd5eBonusActions([{ steps: [], score: 0 }], [offHand], { lightAttackTaken: true })[0].steps.length, 1, "an Attack already made this turn opens it");
  assert.equal(offHandAllowed(twin.candidates.find((candidate) => candidate.id === "dnd5e-offhand-ssA"), [mainHand]), false, "not the same blade again");
  const lightSwing = { cost: 1, weaponAttack: true, light: true };
  assert.deepEqual([dnd5eSpent([lightSwing, lightSwing]).normal, dnd5eSpent([lightSwing, lightSwing]).bonus], [1, 1], "the off-hand card is the bonus action");
  assert.deepEqual([dnd5eSpent([lightSwing, lightSwing, lightSwing], { attacksPerAction: 2 }).normal, dnd5eSpent([lightSwing, lightSwing, lightSwing], { attacksPerAction: 2 }).bonus], [1, 1], "after Extra Attack's two swings");
  assert.equal(dnd5eSpent([lightSwing, { cost: 1, weaponAttack: true }]).normal, 2, "a heavy weapon's attack isn't an off-hand one");
  assert.equal(dnd5eSpent([lightSwing, { actionSurge: true, cost: 0 }, lightSwing]).normal, 2, "with a surged action left, it's that action");
  const flagCalls = [];
  const flagged = (mode) => ({ type: "weapon", flags: { dnd5e: { last: { atk: { attackMode: mode } } } }, setFlag: async (...args) => flagCalls.push(["set", ...args]), unsetFlag: async (...args) => flagCalls.push(["unset", ...args]) });
  await prepareAttackMode(flagged(null), { id: "atk", type: "attack" }, { offHand: true });
  await prepareAttackMode(flagged("offhand"), { id: "atk", type: "attack" }, { offHand: false });
  await prepareAttackMode(flagged("oneHanded"), { id: "atk", type: "attack" }, { offHand: false });
  assert.deepEqual(flagCalls, [["set", "dnd5e", "last.atk.attackMode", "offhand"], ["unset", "dnd5e", "last.atk.attackMode"]], "dnd5e rolls the off-hand attack without the modifier, and the next main-hand attack normally");

  // --- Opportunity attacks along the path -------------------------------------------------------------------
  const guard = { id: "guard", name: "Guard", x: 50 };
  const guardContext = { profile: { defenses: { ac: 15 } }, enemies: [guard] };
  const along = (origin, destination, extra = {}) => opportunityProvokers(guardContext, origin, destination, { distance: flat, threat, spacing: 10, ...extra }).map((entry) => entry.name);
  assert.deepEqual(along({ x: 0 }, { x: 120 }), ["Guard"], "running past a guard provokes it");
  assert.deepEqual(along({ x: 0 }, { x: 40 }), [], "stopping short of its reach doesn't");
  assert.deepEqual(along({ x: 0 }, { x: 50 }), [], "ending in its reach doesn't");
  assert.deepEqual(along({ x: 0, y: 0 }, { x: 0, y: 100 }, { waypoints: [{ x: 50, y: 50 }] }), ["Guard"], "the step's waypoints are followed");
  assert.equal(movePathPoints({ x: 0, y: 0 }, { x: 30, y: 0 }, [], 10).length, 4, "one point per square");

  // --- Naming ----------------------------------------------------------------------------------------------
  assert.equal(moduleTitle(), "Combater", "a 5e world calls it Combater");
  assert.equal(moduleTitle("pf2e"), "PF2e Combater");
  const strings = { PF2E_COMBATER: { Keybind: { ToggleName: "Toggle PF2e Combater" }, Other: "Unrelated" }, PF2E: { X: "PF2e Combater stays" } };
  assert.equal(brandTranslations(strings, "PF2E_COMBATER"), 1);
  assert.equal(strings.PF2E_COMBATER.Keybind.ToggleName, "Toggle Combater");
  assert.equal(strings.PF2E.X, "PF2e Combater stays", "only the module's own strings change");
  assert.equal(translate("Missing.Key", "Open the PF2e Combater panel."), "Open the Combater panel.", "fallback text too");
  assert.equal(brandTranslations(strings, "PF2E_COMBATER", "pf2e"), 0, "PF2e worlds keep the package name");

  // PF2e is untouched by all of this.
  globalThis.game = { system: { id: "pf2e" } };
  assert.equal(turnActionPool({}).normalActions, 3);
  assert.equal(turnActionPool({}).economy, undefined);
  assert.equal(readyCost(), 2, "PF2e Ready stays two actions");
} finally {
  if (previousGame === undefined) delete globalThis.game;
  else globalThis.game = previousGame;
}

console.log("D&D 5e tests passed.");
