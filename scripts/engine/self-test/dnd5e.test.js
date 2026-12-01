import assert from "node:assert/strict";
import { actionBudget, quickenedEligible, turnActionPool } from "../action/budget.js";
import { activationCost, dnd5eBudget, dnd5eTurnPool } from "../../systems/dnd5e/economy.js";
import { activityRange, averageFormula, buildDnd5eCandidates, hitChance, saveFailChance } from "../../systems/dnd5e/actions.js";
import { withDnd5eBonusActions } from "../../systems/dnd5e/planning.js";
import { dnd5eSpent, readDnd5eChatAction } from "../../systems/dnd5e/tracker.js";
import { executeDnd5eActivity, resourceRevertOp, resourceSnapshot, spellSlotFor } from "../../systems/dnd5e/execution.js";
import { extraAttackCount, parseMultiattackSequence } from "../../systems/dnd5e/multiattack.js";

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
  const flaky = { id: "x", name: "Claws", system: { activities: new Map([["a", { use: async () => (calls++ === 0 ? { message: { id: "m1" } } : null) }]]) } };
  const partial = await executeDnd5eActivity({
    actor: { uuid: "Actor.x", system: {}, items: new Map([["x", flaky]]) }, step: {},
    action: { name: "Multiattack", targetingProfile: {}, dnd5e: { sequence: [{ itemId: "x", activityId: "a" }, { itemId: "x", activityId: "a" }] } },
  });
  assert.equal(partial.status, "done", "a cancelled second attack keeps the first");
  assert.match(partial.patch.execution.result, /1 of 2 attacks/);

  // Tracking: weapon cards clicked on the sheet share one Attack action.
  const swing = { cost: 1, weaponAttack: true };
  assert.equal(dnd5eSpent([swing, swing], { attacksPerAction: 2 }).normal, 1, "Extra Attack: two swings, one action");
  assert.equal(dnd5eSpent([swing, swing, swing], { attacksPerAction: 2 }).normal, 2, "a third swing needs another action");
  assert.equal(dnd5eSpent([swing, swing]).normal, 2, "without Extra Attack each swing is an action");
  assert.equal(dnd5eSpent([{ cost: 1, multiattack: 3 }, swing, swing, swing]).normal, 1, "a Multiattack covers the attacks it lists");
  assert.equal(readDnd5eChatAction({ type: "usage", system: { activation: { type: "action" }, activity: { uuid: "x", type: "attack" }, item: { name: "Claws", type: "weapon" } } }).weaponAttack, true);

  // PF2e is untouched by all of this.
  globalThis.game = { system: { id: "pf2e" } };
  assert.equal(turnActionPool({}).normalActions, 3);
  assert.equal(turnActionPool({}).economy, undefined);
} finally {
  if (previousGame === undefined) delete globalThis.game;
  else globalThis.game = previousGame;
}

console.log("D&D 5e tests passed.");
