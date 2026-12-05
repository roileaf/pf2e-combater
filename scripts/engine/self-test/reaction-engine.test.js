import assert from "node:assert/strict";
import { EVENT_KIND, actionKey, conditionTriggerEvent, initiativeTriggerEvent, liveStamp, messageTriggerEvent, moveTriggerEvent, turnStamp, turnTriggerEvent } from "../../reactions/events.js";
import { feetBetween, pathPassesWithin } from "../../reactions/geometry.js";
import { matchReactions } from "../../reactions/matcher.js";
import { championAuraFeet, ruleFor } from "../../reactions/rules.js";
import { PERCEIVE, eventSentence, promptSpecs } from "../../reactions/prompt.js";
import { cardHtml, rowState } from "../../reactions/card.js";
import { resolvedRows } from "../../reactions/use.js";
import { carryDamageTypes, damageAlreadyAsked, initiativeRolled, rememberDamageAsked, gainedConditions, createPromptStore, forgetAction, movementPath, movementProvokes, reactionEngineEnabled, rememberPrompt, sequenceAction, shouldPrompt, turnEvents } from "../../reactions/engine.js";
import { parseTrigger, triggerPart } from "../../reactions/trigger-text.js";
import { reactionListBlock, reactionListFlag } from "../../reactions/manual.js";
import { dnd5eActorReactions, dnd5eMeleeAttacks, dnd5eMeleeReach, dnd5eMessageEvent, hpDropEvent, useDnd5eReaction } from "../../systems/dnd5e/reaction-prompts.js";
import { reactionAcBonus } from "../../systems/dnd5e/reactions.js";

// Reaction trigger engine: chat cards and token moves become trigger events, a rule table decides
// whose reaction answers them, and each owner gets one chat card with a Use button.

// --- events ---------------------------------------------------------------------------------------

const combat = { id: "c1", round: 2, turn: 1, started: true, combatant: { tokenId: "gob" } };
const message = (context, extra = {}) => ({
  id: "m1",
  flags: { pf2e: { context, origin: { uuid: "Actor.g.Item.sword", type: "weapon", ...(extra.origin ?? {}) } } },
  speaker: { token: "gob", actor: "g", alias: "Goblin" },
  whisper: [],
  blind: false,
  rolls: [{ total: 21 }],
  ...extra,
});

{
  assert.equal(turnStamp(combat), "c1:2:1");
  assert.equal(turnStamp(null), "");

  const strike = messageTriggerEvent(message({
    type: "attack-roll", outcome: "success", dc: { value: 20 },
    target: { token: "Scene.s.Token.rogue", actor: "Actor.r" }, options: ["item:melee"],
  }), combat);
  assert.equal(strike.kind, EVENT_KIND.STRIKE);
  assert.equal(strike.outcome, "success");
  assert.equal(strike.targets[0].tokenId, "rogue");
  assert.equal(strike.stamp, "c1:2:1");
  assert.equal(strike.messagePublic, true);
  assert.equal(strike.total, 21);
  assert.equal(strike.dc, 20);
  assert.equal(strike.ranged, false);

  assert.equal(messageTriggerEvent(message({ type: "attack-roll", options: ["item:ranged"] }), combat).ranged, true);
  assert.equal(messageTriggerEvent(message({ type: "attack-roll" }, { whisper: ["gm"] }), combat).messagePublic, false,
    "a whispered roll is not public");
  assert.equal(messageTriggerEvent(message({ type: "attack-roll" }, { blind: true }), combat).messagePublic, false);

  const damage = messageTriggerEvent(message({ type: "damage-roll", target: { token: "Scene.s.Token.rogue" } },
    { rolls: [{ total: 9, instances: [{ type: "slashing" }] }, { total: 5 }] }), combat);
  assert.equal(damage.kind, EVENT_KIND.DAMAGE_ROLL);
  assert.equal(damage.amount, 14);
  assert.deepEqual(damage.damageTypes, ["slashing"]);

  const taken = messageTriggerEvent(message({ type: "damage-taken" }, { speaker: { token: "rogue", actor: "r", alias: "Rogue" } }), combat);
  assert.equal(taken.kind, EVENT_KIND.DAMAGE_TAKEN);
  assert.equal(taken.targets[0].tokenId, "rogue", "the speaker of a damage-taken card is who took it");
  assert.equal(taken.source.tokenId, null);
  assert.equal(messageTriggerEvent({ ...message({ type: "damage-taken" }), flags: { pf2e: { context: { type: "damage-taken" }, appliedDamage: { isHealing: true } } } }, combat), null,
    "healing is nobody's trigger");

  assert.equal(messageTriggerEvent(message({ type: "saving-throw", outcome: "failure" }), combat).kind, EVENT_KIND.SAVE);
  const trip = messageTriggerEvent(message({ type: "skill-check", options: ["action:trip"] }), combat);
  assert.equal(trip.kind, EVENT_KIND.SKILL_CHECK);
  assert.equal(trip.slug, "trip");

  const spell = messageTriggerEvent({
    id: "m2", flags: { pf2e: { casting: { id: "e1" }, origin: { type: "spell", uuid: "Actor.g.Item.fear", rollOptions: ["origin:item:trait:manipulate"] } } },
    speaker: { token: "gob", actor: "g" }, whisper: [], rolls: [],
  }, combat);
  assert.equal(spell.kind, EVENT_KIND.SPELL_CAST);
  assert.ok(spell.traits.includes("manipulate"));

  const action = messageTriggerEvent({
    id: "m3", flags: { pf2e: { origin: { type: "action", uuid: "Actor.g.Item.interact" } } },
    speaker: { token: "gob", actor: "g" }, whisper: [], rolls: [],
    item: { type: "action", system: { traits: { value: ["manipulate"] } } },
  }, combat);
  assert.equal(action.kind, EVENT_KIND.ACTION_USED);
  assert.ok(action.traits.includes("manipulate"), "traits come from the origin item too");

  assert.equal(messageTriggerEvent(message({ type: "attack-roll", isReroll: true }), combat).isReroll, true);
  for (const type of ["flat-check", "initiative", "recovery-check", "counteract-check"]) {
    assert.equal(messageTriggerEvent(message({ type }), combat), null, `${type} is nobody's trigger`);
  }
  assert.equal(messageTriggerEvent(message({ type: "attack-roll" }), { ...combat, started: false }), null);
  assert.equal(messageTriggerEvent(message({ type: "attack-roll" }), null), null);
  assert.equal(messageTriggerEvent({ id: "plain", flags: {}, speaker: { token: "gob" }, content: "hello" }, combat), null,
    "an ordinary chat line is nobody's trigger");
  assert.equal(messageTriggerEvent({ ...message({ type: "attack-roll" }), flags: { "pf2e-combater": { reactionPrompt: {} }, pf2e: { context: { type: "attack-roll" } } } }, combat), null,
    "the engine's own cards never trigger it");

  // A deleted origin item makes message.item throw; the event still comes from the flags.
  const broken = message({ type: "attack-roll", outcome: "success" });
  Object.defineProperty(broken, "item", { get() { throw Error("deleted"); } });
  assert.equal(messageTriggerEvent(broken, combat).kind, EVENT_KIND.STRIKE);

  const token = { id: "gob", actorId: "g", name: "Goblin" };
  const path = [{ x: 0, y: 0 }, { x: 300, y: 0 }];
  const move = moveTriggerEvent({ token, path, combat });
  assert.equal(move.kind, EVENT_KIND.MOVE);
  assert.equal(move.path.length, 2);
  assert.equal(move.maybeStep, false);
  assert.equal(moveTriggerEvent({ token: { id: "other" }, path, combat }), null, "off-turn movement is forced movement");
  assert.equal(moveTriggerEvent({ token: { id: "other" }, path, combat, tagged: true }).kind, EVENT_KIND.MOVE);
  assert.equal(moveTriggerEvent({ token, path: [{ x: 0, y: 0 }, { x: 100, y: 0 }], combat }).maybeStep, true);
  assert.equal(moveTriggerEvent({ token, path: [{ x: 0, y: 0 }, { x: 0, y: 0 }], combat }), null, "no distance, no move");

  const sameAction = messageTriggerEvent(message({ type: "damage-roll" }), combat);
  assert.equal(actionKey(strike), actionKey(sameAction), "a Strike and its damage are one action");
  assert.notEqual(actionKey(strike), actionKey(messageTriggerEvent(message({ type: "attack-roll" }, { origin: { uuid: "Actor.g.Item.bow" } }), combat)));
}

// --- geometry -------------------------------------------------------------------------------------

const scene = { id: "s", grid: { size: 100, distance: 5 } };
const doc = (id, x, y, size = 1, extra = {}) => ({ id, x, y, width: size, height: size, elevation: 0, parent: scene, ...extra });

{
  assert.equal(globalThis.canvas, undefined, "geometry must not need the canvas");
  assert.equal(feetBetween(doc("a", 0, 0), doc("b", 100, 0)), 5);
  assert.equal(feetBetween(doc("a", 0, 0), doc("b", 100, 100)), 5, "diagonal neighbours are adjacent");
  assert.equal(feetBetween(doc("a", 0, 0), doc("b", 200, 0)), 10);
  assert.equal(feetBetween(doc("big", 0, 0, 2), doc("b", 200, 100)), 5, "a large token's far edge counts");
  assert.equal(feetBetween(doc("a", 0, 0), doc("b", 0, 0)), 0);

  const fighter = doc("ftr", 0, 0);
  const goblin = doc("gob", 100, 0);
  assert.equal(pathPassesWithin(goblin, [{ x: 100, y: 0 }, { x: 400, y: 0 }], fighter, 5), true, "walking away leaves a square in reach");
  assert.equal(pathPassesWithin(goblin, [{ x: 400, y: 0 }, { x: 100, y: 0 }], fighter, 5), false, "walking up provokes nothing");
  assert.equal(pathPassesWithin(goblin, [{ x: 400, y: 300 }, { x: 800, y: 300 }], fighter, 5), false);
  assert.equal(pathPassesWithin(goblin, [{ x: 200, y: 0 }, { x: 500, y: 0 }], fighter, 10), true, "reach 10 covers one empty square");
  assert.equal(pathPassesWithin(goblin, [{ x: 400, y: 100 }, { x: -400, y: 100 }], fighter, 5), true,
    "a straight drag past the creature is checked square by square");
}

// --- matcher --------------------------------------------------------------------------------------

const reactionItem = (id, name, trigger = "") => ({
  id, name, type: "action",
  system: { actionType: { value: "reaction" }, actions: { value: null }, traits: { value: [] },
    description: { value: trigger ? `<p><strong>Trigger</strong> ${trigger}</p><p><strong>Effect</strong> Something.</p>` : "" } },
});
const actor = (id, alliance, items, extra = {}) => ({ id, uuid: `Actor.${id}`, alliance, items, getReach: () => 5, system: { attributes: { hp: { value: 20 } } }, ...extra });
const combatant = (id, actorDoc, tokenDoc) => ({ id, actorId: actorDoc.id, tokenId: tokenDoc.id, actor: actorDoc, token: tokenDoc });

{
  const fighterActor = actor("f", "party", [reactionItem("rs", "Reactive Strike")]);
  const rogueActor = actor("r", "party", [reactionItem("nd", "Nimble Dodge")]);
  const goblinActor = actor("g", "opposition", []);
  const fighterToken = doc("ftr", 0, 0);
  const rogueToken = doc("rog", 0, 300);
  const goblinToken = doc("gob", 100, 0);
  const fight = {
    id: "c1", round: 2, turn: 1, started: true, combatant: { tokenId: "gob" },
    combatants: [combatant("cf", fighterActor, fighterToken), combatant("cr", rogueActor, rogueToken), combatant("cg", goblinActor, goblinToken)],
  };
  const deps = (extra = {}) => ({
    reactionUsed: () => false, reactionBlock: () => null, awaitingFirstTurn: () => false, reactionsBeforeFirstTurn: true,
    actorReactions: (who) => who.items.map((item) => ({
      id: item.id, name: item.name, item, slug: item.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      trigger: /Trigger<\/strong> ([^<]+)/.exec(item.system.description.value)?.[1] ?? "", traits: [],
    })),
    strikesFor: (_actor, reaches) => (reaches(5) ? [{ id: "strike-longsword", label: "Longsword" }] : []),
    ...extra,
  });

  const away = moveTriggerEvent({ token: goblinToken, path: [{ x: 100, y: 0 }, { x: 500, y: 0 }], combat: fight });
  const reactive = matchReactions(away, fight, deps());
  assert.equal(reactive.length, 1);
  assert.equal(reactive[0].combatantId, "cf");
  assert.equal(reactive[0].slug, "reactive-strike");
  assert.equal(reactive[0].confidence, "certain");
  assert.equal(reactive[0].strikes.length, 1);
  assert.equal(reactive[0].strikeTargetTokenId, "gob");

  const closing = moveTriggerEvent({ token: goblinToken, path: [{ x: 500, y: 0 }, { x: 100, y: 0 }], combat: fight });
  assert.equal(matchReactions(closing, fight, deps()).length, 0, "moving into reach provokes nothing");

  const step = moveTriggerEvent({ token: goblinToken, path: [{ x: 100, y: 0 }, { x: 200, y: 0 }], combat: fight });
  assert.match(matchReactions(step, fight, deps())[0].note, /Step/, "a one-square move might be a Step");

  assert.equal(matchReactions(away, fight, deps({ reactionUsed: (entry) => entry.id === "cf" })).length, 0, "reaction already spent");
  assert.equal(matchReactions(away, fight, deps({ reactionBlock: (who) => (who.id === "f" ? { slug: "stunned" } : null) })).length, 0);
  assert.equal(matchReactions(away, fight, deps({ awaitingFirstTurn: (entry) => entry.id === "cf" })).length, 0);
  assert.equal(matchReactions(away, fight, deps({ strikesFor: () => [] })).length, 0, "no melee weapon that reaches");

  // An ally walking past is not an enemy leaving reach.
  const allyMove = moveTriggerEvent({ token: rogueToken, path: [{ x: 100, y: 100 }, { x: 500, y: 100 }], combat: fight, tagged: true });
  assert.equal(matchReactions(allyMove, fight, deps()).length, 0);
  // The mover never reacts to its own move.
  const ownMove = moveTriggerEvent({ token: fighterToken, path: [{ x: 0, y: 0 }, { x: 0, y: 500 }], combat: fight, tagged: true });
  assert.equal(matchReactions(ownMove, fight, deps()).length, 0);

  const strikeOn = (total, outcome = "success", targetToken = "rog", targetActor = "r") => messageTriggerEvent(message({
    type: "attack-roll", outcome, dc: { value: 20 }, target: { token: `Scene.s.Token.${targetToken}`, actor: `Actor.${targetActor}` }, options: ["item:melee"],
  }, { rolls: [{ total }] }), fight);
  const dodge = matchReactions(strikeOn(21), fight, deps());
  assert.equal(dodge.length, 1);
  assert.equal(dodge[0].slug, "nimble-dodge");
  assert.match(dodge[0].note, /miss/);
  assert.doesNotMatch(matchReactions(strikeOn(25), fight, deps())[0].note, /into a miss/);
  assert.equal(matchReactions(strikeOn(12, "failure"), fight, deps()).length, 0, "a miss needs no dodge");
  assert.equal(matchReactions(strikeOn(21, "success", "ftr", "f"), fight, deps()).length, 0, "the attack was not on the rogue");

  // Manipulate action in reach, and a ranged Strike in reach, both provoke.
  const manipulate = messageTriggerEvent({
    id: "m9", flags: { pf2e: { origin: { type: "action", uuid: "Actor.g.Item.draw", rollOptions: ["origin:item:trait:manipulate"] } } },
    speaker: { token: "gob", actor: "g" }, whisper: [], rolls: [],
  }, fight);
  assert.equal(matchReactions(manipulate, fight, deps())[0]?.slug, "reactive-strike");
  const ranged = messageTriggerEvent(message({ type: "attack-roll", outcome: "failure", options: ["item:ranged"], target: { token: "Scene.s.Token.rog" } }), fight);
  assert.equal(matchReactions(ranged, fight, deps())[0]?.slug, "reactive-strike");

  // "May apply": only when the reactor is plainly involved.
  const wardActor = actor("w", "party", [reactionItem("ward", "Stone Ward", "An enemy hits you with a Strike.")]);
  const chatterActor = actor("ch", "party", [reactionItem("cheer", "Battle Cheer", "An ally makes an attack.")]);
  const table = { ...fight, combatants: [...fight.combatants, combatant("cw", wardActor, doc("ward", 0, 600)), combatant("cc", chatterActor, doc("chat", 0, 700))] };
  const onWard = matchReactions(strikeOn(21, "success", "ward", "w"), table, deps());
  assert.deepEqual(onWard.map((match) => [match.slug, match.confidence]), [["stone-ward", "possible"]]);
  assert.match(onWard[0].triggerText, /hits you/);
  assert.equal(matchReactions(strikeOn(21, "success", "ftr", "f"), table, deps()).length, 0,
    "an unrelated Strike prompts nobody, whatever their trigger text says about attacks");
  assert.equal(matchReactions(strikeOn(21, "success", "ward", "w"), table, deps({ includePossible: false })).length, 0);

  // Named variants use the base rule.
  assert.equal(ruleFor("attack-of-opportunity-jaws-only", "Attack of Opportunity (Jaws Only)"), ruleFor("attack-of-opportunity"));
  assert.equal(ruleFor("guardians-deflection-fighter", "Guardian's Deflection (Fighter)"), ruleFor("guardians-deflection"));
  assert.equal(ruleFor("reactive-shield-arm", "Reactive Shield Arm"), null, "a longer name is a different ability");
  assert.equal(ruleFor("ferocity-mimicry", "Ferocity Mimicry"), null);
  assert.equal(ruleFor("something-else"), null);

  // Shield Block: only with the shield raised, and only for the creature being damaged.
  const shieldActor = actor("s", "party", [reactionItem("sb", "Shield Block")], { attributes: { shield: { raised: true, hardness: 5, itemId: "sh" } } });
  const shieldFight = { ...fight, combatants: [...fight.combatants, combatant("cs", shieldActor, doc("shd", 100, 100))] };
  const damageOn = (targetToken) => messageTriggerEvent(message({ type: "damage-roll", target: { token: `Scene.s.Token.${targetToken}` } },
    { rolls: [{ total: 11, instances: [{ type: "slashing" }] }] }), shieldFight);
  const block = matchReactions(damageOn("shd"), shieldFight, deps());
  assert.equal(block.length, 1);
  assert.match(block[0].note, /Hardness 5 against 11/);
  shieldActor.attributes.shield.raised = false;
  assert.equal(matchReactions(damageOn("shd"), shieldFight, deps()).length, 0, "shield not raised");
  shieldActor.attributes.shield.raised = true;
  assert.equal(matchReactions(damageOn("rog"), shieldFight, deps()).length, 0, "someone else is damaged");

  // Champion reactions: an enemy damages an ally (or the champion), everyone inside the aura.
  const championActor = actor("p", "party", [
    reactionItem("ret", "Retributive Strike"), reactionItem("lib", "Liberating Step"),
    reactionItem("iron", "Iron Command"), reactionItem("exalt", "Exalted Retributive Strike"),
  ]);
  const championToken = doc("chm", 100, 300);
  const championFight = { ...fight, combatant: fight.combatants[2], combatants: [...fight.combatants, combatant("cp", championActor, championToken)] };
  const slugsFor = (event) => matchReactions(event, championFight, deps()).filter((match) => match.combatantId === "cp").map((match) => match.slug).toSorted();
  const hurt = (targetToken, extra = {}) => messageTriggerEvent(message({ type: "damage-roll", target: { token: `Scene.s.Token.${targetToken}` } },
    { rolls: [{ total: 9, instances: [{ type: "slashing" }] }], ...extra }), championFight);
  assert.deepEqual(slugsFor(hurt("rog")), ["exalted-retributive-strike", "liberating-step", "retributive-strike"], "an ally is damaged");
  assert.equal(matchReactions(hurt("rog"), championFight, deps()).find((match) => match.slug === "retributive-strike").confidence, "certain");
  assert.deepEqual(slugsFor(hurt("chm")), ["iron-command"], "the champion is damaged: Iron Command, by its exact rule");
  assert.equal(ruleFor("iron-repercussions"), null, "Iron Repercussions is a feat, not a reaction");
  // Outside the aura nothing is offered, until the aura on the sheet says it is wider.
  championToken.x = 800;
  assert.deepEqual(slugsFor(hurt("rog")), [], "25 feet from the enemy");
  championActor.auras = new Map([["champions-aura", { radius: 40 }]]);
  assert.deepEqual(slugsFor(hurt("rog")), ["exalted-retributive-strike", "liberating-step", "retributive-strike"], "Expand Aura");
  assert.equal(championAuraFeet(championActor), 40);
  assert.equal(championAuraFeet({}), 15);
  championActor.auras = undefined;
  championToken.x = 100;
  // An area spell's damage roll names nobody: the damage landing on the ally is the trigger.
  const landed = messageTriggerEvent({ id: "dt1", flags: { pf2e: { context: { type: "damage-taken" }, appliedDamage: { isHealing: false } } },
    speaker: { token: "rog", actor: "r" }, whisper: [], rolls: [] }, championFight);
  assert.equal(landed.kind, EVENT_KIND.DAMAGE_TAKEN);
  const afterward = matchReactions(landed, championFight, deps()).filter((match) => match.combatantId === "cp");
  assert.deepEqual(afterward.map((match) => match.slug).toSorted(), ["exalted-retributive-strike", "liberating-step", "retributive-strike"]);
  assert.match(afterward[0].note, /already applied/);
  // The damage of a roll that was asked about is not asked about again when it lands, once.
  const asked = createPromptStore();
  const retributive = matchReactions(hurt("rog"), championFight, deps()).find((match) => match.slug === "retributive-strike");
  assert.equal(damageAlreadyAsked(asked, landed, retributive), false, "nothing was asked yet");
  rememberDamageAsked(asked, hurt("rog"), retributive);
  assert.equal(damageAlreadyAsked(asked, landed, retributive), true);
  assert.equal(damageAlreadyAsked(asked, landed, retributive), false, "a second lot of damage is a new trigger");
  // Liberating Step also answers the ally being grabbed or restrained, nothing else does.
  const gains = (slug, lost = false) => conditionTriggerEvent({ combat: championFight, combatant: championFight.combatants[1], conditions: [slug], lost });
  assert.deepEqual(slugsFor(gains("grabbed")), ["liberating-step"]);
  assert.deepEqual(slugsFor(gains("restrained")), ["liberating-step"]);
  assert.deepEqual(slugsFor(gains("frightened")), []);
  assert.deepEqual(slugsFor(gains("grabbed", true)), [], "no longer grabbed");

  // Initiative: only a creature's first value is a roll; later changes reorder the tracker.
  const seen = new Map();
  assert.equal(initiativeRolled(seen, { id: "x" }, { initiative: 17 }, false), true, "rolled before the fight");
  assert.equal(initiativeRolled(seen, { id: "x" }, { initiative: 12 }, true), false, "moved in the order (Delay, dropping to 0 HP)");
  assert.equal(initiativeRolled(seen, { id: "y" }, { initiative: 9 }, true), false, "first seen mid-fight after a reload");
  seen.set("z", null);
  assert.equal(initiativeRolled(seen, { id: "z" }, { initiative: 14 }, true), true, "joined mid-fight and rolled");
  assert.equal(initiativeRolled(seen, { id: "z" }, { hidden: true }, true), false);
}

// --- trigger text ---------------------------------------------------------------------------------
// Triggers are taken word for word from the PF2e, SF2e and D&D 5e compendiums.

{
  const read = (text) => parseTrigger(text).clauses.map((clause) => [clause.type, clause.agent?.join("/") ?? "-", clause.patient?.join("/") ?? "-"].join(" "));

  assert.deepEqual(read("The dragon is critically hit by an attack"), ["hit - self"]);
  assert.deepEqual(parseTrigger("The dragon is critically hit by an attack").clauses[0].outcomes, ["criticalSuccess"]);
  assert.deepEqual(parseTrigger("The rebel is hit or critically hit by an attack made by a creature the rogue can see").clauses[0].outcomes.toSorted(), ["criticalSuccess", "success"]);
  assert.deepEqual(read("A creature critically hits you with a melee Strike."), ["hit any self"]);
  assert.equal(parseTrigger("A creature critically hits you with a melee Strike.").clauses[0].mode, "melee");
  assert.deepEqual(read("An enemy damages the archon's ally and both are within 15 feet of the archon"), ["damage enemy ally"]);
  assert.equal(parseTrigger("An enemy damages the archon's ally and both are within 15 feet of the archon").rangeFeet, 15);
  assert.deepEqual(read("An enemy adjacent to your eidolon deals damage to your eidolon"), ["damage enemy ally"], "the head noun decides who");
  assert.deepEqual(read("An ally within 10 feet of you takes physical damage."), ["damage - ally"]);
  assert.deepEqual(parseTrigger("An ally within 10 feet of you takes physical damage.").clauses[0].damageTypes, ["bludgeoning", "piercing", "slashing"]);
  assert.deepEqual(read("You would be reduced to 0 Hit Points but not immediately killed."), ["downed - self"]);
  assert.deepEqual(read("The redcap reduces a creature to 0 Hit Points with a halberd Strike"), ["downed self any"]);
  assert.deepEqual(read("An ally within 60 feet fails a saving throw"), ["save ally -"]);
  assert.deepEqual(read("The gold dragon fails a saving throw"), ["save self -"]);
  assert.deepEqual(read("A creature within 60 feet Casts a Spell"), ["spell any -"]);
  assert.deepEqual(read("A creature within the royal guard's reach uses a move action"), ["provoke any -"]);
  assert.equal(parseTrigger("A creature within the royal guard's reach uses a move action").reach, true);
  // The subject carries through a list.
  assert.deepEqual(read("A creature within 30 feet uses a manipulate action, uses a move action, or makes a ranged attack"),
    ["provoke any -", "provoke any -", "targeted any -"]);
  assert.deepEqual(read("An enemy reduces you to 0 HP, an enemy critically hits you, or you critically fail a saving throw against an enemy's effect."),
    ["downed enemy self", "hit enemy self", "save self -"]);
  assert.deepEqual(read("The norn critically fails a check or a creature critically hits the norn"), ["check self -", "hit any self"]);
  assert.deepEqual(read("An enemy within 60 feet is the target of a Strike or attempts a Will save"), ["targeted - enemy", "save enemy -"]);
  assert.deepEqual(read("A creature that starts its move outside the gogiteth's reach moves into its reach."), ["enter any -"]);
  assert.deepEqual(read("An adjacent foe moves away."), ["leave enemy -"]);
  assert.deepEqual(read("A creature ends its turn adjacent to the medusa."), ["turn-end any -"]);
  assert.deepEqual(read("An ally's turn begins."), ["turn-start ally -"]);
  assert.deepEqual(read("A creature misses a Strike against the frog prince"), ["miss any self"]);
  assert.deepEqual(read("You reduce your primary target to 0 Hit Points using Auto-Fire."), ["downed self any"]);
  // Compendium markup is read as its label.
  assert.deepEqual(read("A foe within 90 feet becomes @UUID[Compendium.pf2e.conditionitems.Item.j91X7x0XSomq8d60]{Prone} or critically fails on a Strike"), ["condition - enemy", "miss enemy -"]);
  // D&D 5e: activation conditions, monster "Trigger: ... Response: ..." blocks and whole descriptions.
  assert.deepEqual(read("when you are hit by an attack roll or targeted by the Magic Missile spell"), ["hit - self"]);
  assert.equal(parseTrigger("when you are hit by an attack roll or targeted by the Magic Missile spell").clauses[0].mode, null);
  assert.deepEqual(read("taking damage from a creature that you can see within 60 feet of yourself"), ["damage any self"]);
  assert.deepEqual(read("when you see a creature within 60 feet of you casting a spell"), ["spell any -"]);
  assert.deepEqual(read("Trigger: The [[lookup @name lowercase]]{monster} is hit by a melee attack roll while holding a weapon. Response: The monster adds 3 to its AC against that attack, possibly causing it to miss."),
    ["hit - self"], "the response is not part of the trigger");
  assert.deepEqual(read("Starting at 5th level, when an attacker that you can see hits you with an attack, you can use your reaction to halve the attack's damage against you."),
    ["hit any self"]);
  // Nothing to read: a place, a device, a story beat.
  assert.deepEqual(read("Pressure is applied to the floor tile."), []);
  assert.deepEqual(read("Combat begins"), []);
  assert.equal(triggerPart("Trigger: An attack roll hits the monster. Response: The monster uses Antennae."), "an attack roll hits the monster.");
}

// One reactor with one reaction read from `trigger`: does this event offer it?
{
  const scene30 = scene;
  const board = ({ hp = {}, turn = "E", at = {} } = {}) => {
    const make = (id, alliance) => ({ id, uuid: `Actor.${id}`, alliance, getReach: () => 5, system: { attributes: { hp: { value: hp[id] ?? 20 } } } });
    const actors = { R: make("R", "party"), A: make("A", "party"), E: make("E", "opposition") };
    const spot = (key, x, y) => doc(`t${key}`, at[key]?.x ?? x, at[key]?.y ?? y, 1, { parent: scene30 });
    const tokens = { R: spot("R", 0, 0), A: spot("A", 0, 100), E: spot("E", 100, 0) };
    const combatants = ["R", "A", "E"].map((key) => ({ id: `c${key}`, name: key, actorId: key, tokenId: tokens[key].id, actor: actors[key], token: tokens[key] }));
    return { combat: { id: "c1", round: 1, turn: 2, started: true, combatants, combatant: combatants.find((entry) => entry.name === turn) }, tokens, combatants };
  };
  const happening = (kind, source, target, extra = {}) => ({
    id: "e", kind, combatId: "c1", stamp: "c1:1:2", source: source ? { tokenId: `t${source}`, actorId: source, name: source } : { tokenId: null, actorId: null, name: "" },
    targets: target ? [{ tokenId: `t${target}`, actorId: target }] : [], outcome: null, total: 25, dc: 20, traits: [], options: [], ranged: false,
    amount: null, damageTypes: [], path: [], maybeStep: false, originUuid: "Actor.X.Item.y", messagePublic: true, seenBy: [], isReroll: false, ...extra,
  });
  const offers = (trigger, build, options) => {
    const table = board(options);
    const event = typeof build === "function" ? build(table) : build;
    return matchReactions(event, table.combat, {
      reactionUsed: () => false, reactionBlock: options?.block ?? (() => null), awaitingFirstTurn: options?.awaiting ?? (() => false), reactionsBeforeFirstTurn: true,
      actorReactions: (who) => (who.id === "R" ? [{ id: "x", slug: options?.slug ?? "some-reaction", name: options?.name ?? "Some Reaction", trigger, traits: [] }] : []),
      strikesFor: () => [],
    }).length > 0;
  };
  const K = EVENT_KIND;
  const strike = (source, target, outcome, extra) => happening(K.STRIKE, source, target, { outcome, ...extra });
  const move = (who, from, to, tagged = false) => ({ combat: fightNow, tokens }) => moveTriggerEvent({ token: tokens[who], path: [from, to], combat: fightNow, tagged });

  // Conditions: gained or lost, by whom, which one. Nothing says who caused it: the creature whose turn it is.
  const gains = (who, conditions, lost = false) => ({ combat: fightNow, combatants }) =>
    conditionTriggerEvent({ combat: fightNow, combatant: combatants.find((entry) => entry.name === who), conditions, name: conditions[0], lost });
  assert.ok(offers("You would gain the Fatigued condition.", gains("R", ["fatigued"])));
  assert.ok(!offers("You would gain the Fatigued condition.", gains("R", ["frightened"])), "another condition");
  assert.ok(!offers("You would gain the Fatigued condition.", gains("A", ["fatigued"])), "someone else gained it");
  assert.ok(offers("A creature within 60 feet gains the Frightened condition.", gains("E", ["frightened"])));
  assert.ok(!offers("A creature within 60 feet gains the Frightened condition.", gains("R", ["frightened"])), "a creature is not the reactor");
  assert.ok(!offers("A creature within 60 feet gains the Frightened condition.", gains("E", ["frightened"]), { at: { E: { x: 2000, y: 0 } } }), "too far");
  assert.ok(offers("An ally within 30 feet would become Frightened, Clumsy or Stupefied", gains("A", ["clumsy"])));
  assert.ok(!offers("An ally within 30 feet would become Frightened, Clumsy or Stupefied", gains("E", ["clumsy"])));
  assert.ok(offers("The worm Grabs a creature.", gains("E", ["grabbed"]), { turn: "R" }), "on the worm's own turn, it did the grabbing");
  assert.ok(!offers("The worm Grabs a creature.", gains("E", ["grabbed"]), { turn: "A" }), "an ally grabbed it");
  assert.ok(offers("You become Grabbed or Restrained by a creature", gains("R", ["restrained"])));
  assert.ok(offers("A creature within 60 feet loses the Frightened condition", gains("E", ["frightened"], true)));
  assert.ok(!offers("A creature within 60 feet loses the Frightened condition", gains("E", ["frightened"])), "gaining is not losing");
  assert.ok(!offers("A creature within 60 feet gains the Frightened condition.", gains("E", ["frightened"], true)));
  assert.ok(!offers("An enemy that is frightened hits you", gains("E", ["frightened"])), "a described creature is not a trigger");
  assert.ok(offers("You would become Paralyzed", gains("R", ["paralyzed"]), { block: () => ({ slug: "paralyzed" }) }), "the condition it answers does not silence it");
  assert.ok(!offers("You would become Frightened", gains("R", ["frightened"]), { block: () => ({ slug: "paralyzed" }) }), "already paralyzed");
  assert.deepEqual(gainedConditions({ type: "condition", slug: "frightened", name: "Frightened" }), { slugs: ["frightened"], name: "Frightened" });
  assert.deepEqual(gainedConditions({ statuses: new Set(["prone"]), name: "Prone" }), { slugs: ["prone"], name: "Prone" });
  assert.equal(gainedConditions({ type: "effect", name: "Bless" }), null);
  assert.equal(conditionTriggerEvent({ combat: { id: "c", started: false }, combatant: { id: "x", tokenId: "t" }, conditions: ["prone"] }), null, "no fight, no trigger");

  // Initiative: answered before the first turn, whatever the first-turn rule says.
  const rolls = (who) => ({ combat: fightNow, combatants }) => initiativeTriggerEvent({ combat: fightNow, combatant: combatants.find((entry) => entry.name === who) });
  assert.ok(offers("Larmine rolls initiative", rolls("R"), { awaiting: () => true }));
  assert.ok(!offers("Larmine rolls initiative", rolls("E")));
  assert.ok(offers("Tewakam is about to roll a Perception or Survival check to determine his initiative", rolls("R")));
  assert.ok(!offers("You would gain the Fatigued condition.", gains("R", ["fatigued"]), { awaiting: () => true }), "other triggers still wait for the first turn");
  assert.equal(liveStamp({ id: "c", started: false }), "c:1:0", "a fight about to begin opens on round 1");
  assert.equal(liveStamp({ id: "c", started: true, round: 2, turn: 3 }), "c:2:3");
  assert.equal(initiativeTriggerEvent({ combat: { id: "c", started: false }, combatant: { id: "x", tokenId: "t", name: "X" } }).stamp, "c:1:0");
  assert.equal(eventSentence({ kind: K.INITIATIVE }, { name: "Larmine" }), "Larmine rolls initiative.");
  assert.equal(eventSentence({ kind: K.CONDITION, itemName: "Frightened" }, { target: "Valeros" }), "Valeros becomes Frightened.");
  assert.equal(eventSentence({ kind: K.CONDITION, itemName: "Frightened", lost: true }, { target: "Valeros" }), "Valeros is no longer Frightened.");

  // Named actions: the skill check or card carries the action's slug.
  const does = (source, target, slug, outcome) => happening(K.SKILL_CHECK, source, target, { outcome, slug });
  assert.ok(offers("An enemy makes a successful Disarm, Escape, Grapple, Shove, or Trip attempt.", does("E", "R", "trip", "success")));
  assert.ok(!offers("An enemy makes a successful Disarm, Escape, Grapple, Shove, or Trip attempt.", does("E", "R", "trip", "failure")));
  assert.ok(!offers("An enemy makes a successful Disarm, Escape, Grapple, Shove, or Trip attempt.", does("E", "R", "demoralize", "success")));
  assert.ok(!offers("An enemy makes a successful Disarm, Escape, Grapple, Shove, or Trip attempt.", does("A", "E", "trip", "success")), "an ally is no enemy");
  assert.ok(offers("A creature attempts to Escape while you have them Grabbed.", does("E", null, "escape", "failure")));
  assert.ok(offers("The ogre boss successfully Trips a creature using an ogre hook", does("R", "E", "trip", "criticalSuccess")));
  assert.ok(offers("A creature you can see uses Recall Knowledge.", does("E", null, "recall-knowledge", "success")));
  assert.ok(!offers("A creature trips the wire", strike("E", "R", "success")), "a tripwire is no Trip");

  // Own rolls with mixed results, lists of skills, traits beyond the common ones.
  assert.ok(offers("The Terwa chosen rolls a success or a critical failure on a check", happening(K.SKILL_CHECK, "R", null, { outcome: "criticalFailure" })));
  assert.ok(!offers("The Terwa chosen rolls a success or a critical failure on a check", happening(K.SKILL_CHECK, "R", null, { outcome: "failure" })));
  assert.ok(offers("You fail a Reflex or Will saving throw", happening(K.SAVE, "R", null, { outcome: "failure" })));
  assert.ok(offers("You fail or critically fail a Deception, Diplomacy, Intimidation, or Society check", happening(K.SKILL_CHECK, "R", null, { outcome: "failure" })));
  assert.ok(offers("A creature within 30 feet takes an action with the linguistic trait", happening(K.ACTION_USED, "E", null, { traits: ["linguistic"] })));
  assert.ok(!offers("A creature within 30 feet takes an action with the linguistic trait", happening(K.ACTION_USED, "E", null, { traits: ["manipulate"] })));
  assert.ok(offers("A creature within 60 feet uses a teleportation effect", happening(K.SPELL_CAST, "E", null, { traits: ["teleportation"] })));
  assert.ok(offers("An enemy you're observing attempts to Strike an ally you can also observe.", strike("E", "A", "failure")));
  assert.ok(offers("An allied creature within 30 feet reaches 0 HP", happening(K.DAMAGE_TAKEN, null, "A"), { hp: { A: 0 } }));

  // Reactions whose item carries no trigger text.
  const named = (slug, name) => ({ slug, name });
  assert.ok(offers("", happening(K.ACTION_USED, "E", null, { slug: "mount" }), named("buck", "Buck")));
  assert.ok(!offers("", happening(K.ACTION_USED, "E", null, { slug: "mount" }), { ...named("buck", "Buck"), at: { E: { x: 900, y: 0 } } }), "the rider is elsewhere");
  assert.ok(offers("", strike("E", "R", "success", { ranged: true, itemName: "Rock" }), named("catch-rock", "Catch Rock")));
  assert.ok(!offers("", strike("E", "R", "success", { ranged: true, itemName: "Longbow" }), named("catch-rock", "Catch Rock")));
  assert.ok(offers("", strike("E", "R", "success"), named("uncanny-dodge", "Uncanny Dodge")));
  assert.ok(!offers("", strike("E", "R", "failure"), named("uncanny-dodge", "Uncanny Dodge")));
  assert.ok(offers("", strike("E", "A", "success"), named("protection", "Protection")));
  assert.ok(!offers("", strike("E", "A", "success"), { ...named("protection", "Protection"), at: { A: { x: 0, y: 900 } } }), "the ally is out of arm's reach");

  // Attacks: who is hit, how hard, with what.
  assert.ok(offers("The dragon is critically hit by an attack", strike("E", "R", "criticalSuccess")));
  assert.ok(!offers("The dragon is critically hit by an attack", strike("E", "R", "success")), "a hit is not a critical hit");
  assert.ok(!offers("The dragon is critically hit by an attack", strike("E", "A", "criticalSuccess")), "someone else was hit");
  assert.ok(offers("The dragon is targeted with an attack", strike("E", "R", "failure")), "targeted: hit or miss");
  // A range measures the creature it is written beside, not everyone involved (found live).
  const archer = { at: { E: { x: 1500, y: 0 } } };
  assert.equal(parseTrigger("An ally within 15 feet is hit by an attack.").rangeRole, "ally");
  assert.equal(parseTrigger("An enemy within 60 feet casts a spell.").rangeRole, "enemy");
  assert.equal(parseTrigger("An enemy ends its turn adjacent to you.").rangeRole, "enemy");
  assert.ok(offers("An ally within 15 feet is hit by an attack.", strike("E", "A", "success"), archer), "the ally is near, the archer far");
  assert.ok(!offers("An ally within 15 feet is hit by an attack.", strike("E", "A", "success"), { at: { A: { x: 0, y: 900 } } }), "the ally is far");
  assert.ok(!offers("An enemy within 15 feet hits an ally.", strike("E", "A", "success"), archer), "the enemy is far");
  assert.ok(offers("An enemy within 15 feet hits an ally.", strike("E", "A", "success"), { at: { A: { x: 0, y: 900 } } }), "the enemy is near, the ally far");
  assert.ok(offers("A creature within 30 feet is hit by an attack.", strike("E", "A", "success"), archer));
  assert.ok(offers("An ally within 30 feet is reduced to 0 Hit Points.", happening(K.DAMAGE_TAKEN, null, "A"), { hp: { A: 0 }, ...archer }));
  // A creature that just dropped is already dying when its card arrives; that is its trigger, not a block.
  const dying = { hp: { R: 0 }, block: (who) => (who.id === "R" ? { slug: "dying" } : null) };
  assert.ok(offers("You would be reduced to 0 Hit Points.", happening(K.DAMAGE_TAKEN, null, "R"), dying));
  assert.ok(!offers("You take fire damage.", happening(K.DAMAGE_TAKEN, null, "R"), dying), "dying answers nothing else");
  assert.ok(!offers("You would be reduced to 0 Hit Points.", happening(K.DAMAGE_TAKEN, null, "R"), { hp: { R: 0 }, block: () => ({ slug: "stunned" }) }), "stunned still blocks");
  assert.ok(!offers("An ally within 30 feet is reduced to 0 Hit Points.", happening(K.DAMAGE_TAKEN, null, "A"), { hp: { A: 0 }, block: (who) => (who.id === "R" ? { slug: "unconscious" } : null) }),
    "unconscious for another reason");
  assert.ok(offers("A creature critically hits you with a melee Strike.", strike("E", "R", "criticalSuccess")));
  assert.ok(!offers("A creature critically hits you with a melee Strike.", strike("E", "R", "criticalSuccess", { ranged: true })), "melee only");
  assert.ok(offers("An enemy misses you with a ranged attack.", strike("E", "R", "failure", { ranged: true })));
  assert.ok(!offers("An enemy misses you with a ranged attack.", strike("E", "R", "success", { ranged: true })));
  assert.ok(offers("An ally within 30 feet of you critically fails a Strike.", strike("A", "E", "criticalFailure")));
  assert.ok(!offers("An ally within 30 feet of you critically fails a Strike.", strike("R", "E", "criticalFailure")), "an ally, not you");
  assert.ok(offers("The gang leader rolls a critical hit against a creature", strike("R", "E", "criticalSuccess")), "the reactor's own roll");
  assert.ok(!offers("The gang leader rolls a critical hit against a creature", strike("A", "E", "criticalSuccess")));
  assert.ok(offers("A creature within reach of an adlet's jaws Strike attacks one of the adlet's allies.", strike("E", "A", "success")));
  assert.ok(!offers("A creature within reach of an adlet's jaws Strike attacks one of the adlet's allies.", strike("E", "R", "success")));
  assert.ok(!offers("The dragon is targeted with an attack", strike("A", "R", "success")), "an ally's attack is nobody's hostile act");

  // Damage: taken or about to be, by type.
  const damage = (source, target, types = ["slashing"]) => happening(K.DAMAGE_ROLL, source, target, { amount: 9, damageTypes: types });
  assert.ok(offers("The dragon takes fire damage", damage("E", "R", ["fire"])));
  assert.ok(!offers("The dragon takes fire damage", damage("E", "R", ["cold"])), "the wrong kind of damage");
  assert.ok(offers("The dragon takes fire damage", happening(K.DAMAGE_TAKEN, null, "R")), "an applied-damage card names no type: offered");
  assert.ok(offers("An enemy damages the archon's ally and both are within 15 feet of the archon", damage("E", "A")));
  assert.ok(!offers("An enemy damages the archon's ally and both are within 15 feet of the archon", damage("E", "R")));
  assert.ok(offers("An ally within 10 feet of you takes physical damage.", happening(K.DAMAGE_TAKEN, null, "A")));
  assert.ok(!offers("An ally within 10 feet of you takes physical damage.", happening(K.DAMAGE_TAKEN, null, "R")));

  // Dropping to 0: the fallen creature answers its own fall, and only that.
  assert.ok(offers("The wight is reduced to 0 Hit Points", happening(K.DAMAGE_TAKEN, null, "R"), { hp: { R: 0 } }));
  assert.ok(!offers("The wight is reduced to 0 Hit Points", happening(K.DAMAGE_TAKEN, null, "R")), "still standing");
  assert.ok(!offers("The dragon takes fire damage", happening(K.DAMAGE_TAKEN, null, "R"), { hp: { R: 0 } }), "a creature at 0 HP answers nothing else");
  assert.ok(offers("An ally within 30 feet would be reduced to 0 HP but not immediately killed.", happening(K.DAMAGE_TAKEN, null, "A"), { hp: { A: 0 } }));
  assert.ok(offers("The redcap reduces a creature to 0 Hit Points with a halberd Strike", happening(K.DAMAGE_TAKEN, null, "E"), { hp: { E: 0 }, turn: "R" }),
    "on its own turn, the reactor dealt it");
  assert.ok(!offers("The redcap reduces a creature to 0 Hit Points with a halberd Strike", happening(K.DAMAGE_TAKEN, null, "E"), { hp: { E: 0 }, turn: "A" }));

  // Spells and provoking actions.
  const spell = (source) => happening(K.SPELL_CAST, source, null, { traits: ["manipulate", "concentrate"] });
  assert.ok(offers("A creature within 60 feet Casts a Spell", spell("E")));
  assert.ok(!offers("A creature within 60 feet Casts a Spell", spell("A")), "an ally's spell needs no answer");
  assert.ok(!offers("A creature within 60 feet Casts a Spell", spell("R")));
  assert.ok(offers("You cast an innate spell from a gnome heritage or ancestry feat.", spell("R")));
  assert.ok(offers("The glass golem is targeted by a spell", spell("E")), "a spell card names no targets: offered");
  assert.ok(offers("A creature within the royal guard's reach uses a move action", happening(K.ACTION_USED, "E", null, { traits: ["move"] })));
  assert.ok(!offers("A creature within the royal guard's reach uses a move action", happening(K.ACTION_USED, "E", null, { traits: ["manipulate"] })));
  assert.ok(offers("A creature within 30 feet of the soniphak uses an auditory action", happening(K.ACTION_USED, "E", null, { traits: ["auditory"] })));

  // Moves: leaving, arriving, and where the trigger names a place instead of a distance.
  const tokens = board().tokens;
  const fightNow = board().combat;
  const leaves = move("E", { x: 100, y: 0 }, { x: 900, y: 0 });
  const arrives = move("E", { x: 900, y: 0 }, { x: 100, y: 0 });
  assert.ok(offers("An adjacent foe moves away.", leaves));
  assert.ok(!offers("An adjacent foe moves away.", arrives));
  assert.ok(offers("A creature that starts its move outside the gogiteth's reach moves into its reach.", arrives));
  assert.ok(!offers("A creature that starts its move outside the gogiteth's reach moves into its reach.", leaves));
  assert.ok(offers("A creature comes within 30 feet", move("E", { x: 1500, y: 0 }, { x: 500, y: 0 })));
  assert.ok(!offers("A creature comes within 30 feet", move("E", { x: 500, y: 0 }, { x: 300, y: 0 })), "it was already within 30 feet");
  assert.ok(!offers("A creature enters the area", arrives), "a place only the GM knows");
  assert.ok(offers("An ally ends a move action adjacent to you.", move("A", { x: 0, y: 900 }, { x: 0, y: 100 }, true)));
  assert.ok(!offers("An ally ends a move action adjacent to you.", arrives), "an enemy is not an ally");

  // Saves and checks: whose, and how they went.
  const save = (source, outcome) => happening(K.SAVE, source, null, { outcome });
  assert.ok(offers("An ally within 60 feet fails a saving throw", save("A", "failure")));
  assert.ok(!offers("An ally within 60 feet fails a saving throw", save("R", "failure")), "your own save is not an ally's");
  assert.ok(!offers("An ally within 60 feet fails a saving throw", save("A", "success")));
  assert.ok(offers("The gold dragon fails a saving throw", save("R", "criticalFailure")));
  assert.ok(!offers("The gold dragon fails a saving throw", save("A", "failure")));
  assert.ok(offers("A creature within 120 feet attempts a saving throw", save("E", "success")));
  assert.ok(offers("You critically fail an Acrobatics check", happening(K.SKILL_CHECK, "R", null, { outcome: "criticalFailure" })));
  assert.ok(!offers("You critically fail an Acrobatics check", happening(K.SKILL_CHECK, "R", null, { outcome: "failure" })));

  // Turns.
  const turnOf = (who, kind) => ({ combat: fight, combatants }) => turnTriggerEvent({ combat: fight, combatant: combatants.find((entry) => entry.name === who), kind });
  assert.ok(offers("A creature ends its turn adjacent to the medusa.", turnOf("E", K.TURN_END)));
  assert.ok(!offers("A creature ends its turn adjacent to the medusa.", turnOf("E", K.TURN_START)));
  assert.ok(!offers("A creature ends its turn adjacent to the medusa.", turnOf("R", K.TURN_END)));
  assert.ok(offers("An ally's turn begins.", turnOf("A", K.TURN_START)));

  // D&D 5e wording goes through the same reader.
  assert.ok(offers("when you are hit by an attack roll or targeted by the Magic Missile spell", strike("E", "R", "success")));
  assert.ok(offers("taking damage from a creature that you can see within 60 feet of yourself", damage("E", "R", ["fire"])));
  assert.ok(offers("when you see a creature within 60 feet of you casting a spell", spell("E")));
  assert.ok(offers("When a hostile creature misses you with a melee attack, you can use your reaction to force that creature to repeat the same attack against another creature", strike("E", "R", "failure")));

  // Turn changes become events for the creature leaving its turn and the one starting.
  const rounds = board();
  rounds.combat.previous = { combatantId: "cA" };
  rounds.combat.combatants.get = (id) => rounds.combatants.find((entry) => entry.id === id);
  assert.deepEqual(turnEvents(rounds.combat, { turn: 2 }).map((event) => [event.kind, event.source.tokenId]), [[K.TURN_END, "tA"], [K.TURN_START, "tE"]]);
  assert.deepEqual(turnEvents(rounds.combat, { initiative: 3 }), [], "not a turn change");

  // Found live (SF2e Diatha): applied damage carries no type; the roll before it in the same turn did.
  const memory = {};
  carryDamageTypes(memory, happening(K.DAMAGE_ROLL, "E", "R", { damageTypes: ["cold"] }));
  const applied = carryDamageTypes(memory, happening(K.DAMAGE_TAKEN, null, "R"));
  assert.deepEqual(applied.damageTypes, ["cold"]);
  assert.ok(!offers("The diatha takes acid, electricity, fire, piercing, slashing, or sonic damage", applied), "cold is not on the list");
  assert.ok(offers("The diatha takes acid, electricity, fire, piercing, slashing, or sonic damage", happening(K.DAMAGE_TAKEN, null, "R", { damageTypes: ["fire"] })));
  assert.deepEqual(carryDamageTypes(memory, happening(K.DAMAGE_TAKEN, null, "R", { stamp: "c1:1:3" })).damageTypes, [], "another turn: unknown again");
  assert.deepEqual(carryDamageTypes({}, happening(K.DAMAGE_TAKEN, null, "R")).damageTypes, []);
}

// --- prompt ---------------------------------------------------------------------------------------

{
  const event = messageTriggerEvent(message({
    type: "attack-roll", outcome: "success", dc: { value: 20 }, target: { token: "Scene.s.Token.rog", actor: "Actor.r" },
  }), combat);
  const match = (combatantId, extra = {}) => ({
    combatantId, actorId: `a-${combatantId}`, tokenId: `t-${combatantId}`, reactionId: `r-${combatantId}`, slug: "nimble-dodge",
    name: "Nimble Dodge", confidence: "certain", note: "+2 AC turns this hit into a miss.", triggerText: "", strikes: [], ...extra,
  });
  const owners = { cf: ["p1"], cr: ["p2"], shared: ["p2", "p1"], npc1: [], npc2: [], away: [] };
  const deps = (extra = {}) => ({
    gmIds: ["gm"], mode: "all", round: 2,
    ownersOf: (id) => owners[id] ?? [],
    perceive: () => PERCEIVE.FULL,
    nameFor: (ref) => ({ gob: "Goblin", rog: "Rogue" })[ref.tokenId] ?? "",
    rowInfo: (id) => ({ name: `Name ${id}`, img: "" }),
    ...extra,
  });

  const two = promptSpecs(event, [match("cf"), match("cr")], deps());
  assert.equal(two.length, 2, "each owner gets their own card");
  assert.deepEqual(two.map((spec) => spec.whisper), [["p1"], ["p2"]]);
  assert.ok(two.every((spec) => spec.gmCard === false));
  assert.equal(two[0].flag.sentence, "Goblin hits Rogue.");
  assert.equal(two[0].flag.stamp, "c1:2:1");
  assert.equal(two[0].flag.rows[0].state, "pending");

  const shared = promptSpecs(event, [match("shared")], deps());
  assert.equal(shared.length, 1, "co-owners share one card");
  assert.deepEqual(shared[0].whisper, ["p1", "p2"]);

  const npcs = promptSpecs(event, [match("npc1"), match("npc2")], deps());
  assert.equal(npcs.length, 1, "the GM's creatures share one card");
  assert.equal(npcs[0].gmCard, true);
  assert.deepEqual(npcs[0].whisper, ["gm"]);
  assert.equal(npcs[0].flag.rows.length, 2);
  assert.equal(promptSpecs(event, [match("npc1")], deps({ mode: "players" })).length, 0, "players only: no GM card");
  assert.equal(promptSpecs(event, [match("npc1")], deps({ gmIds: [] })).length, 0);
  assert.equal(promptSpecs(event, [match("away")], deps())[0].gmCard, true, "a PC whose player is away goes to the GM");

  const redacted = promptSpecs(event, [match("cf")], deps({ perceive: () => PERCEIVE.REDACTED }));
  assert.equal(redacted[0].flag.sentence, "Rogue is attacked.");
  assert.equal(redacted[0].flag.rows[0].options[0].note, "", "a private roll's outcome never reaches the note");
  assert.equal(promptSpecs(event, [match("cf")], deps({ perceive: () => PERCEIVE.NONE })).length, 0, "nothing perceived, nothing sent");
  assert.equal(promptSpecs(event, [match("shared")], deps({ perceive: (id) => (id === "p1" ? PERCEIVE.FULL : PERCEIVE.REDACTED) }))[0].flag.sentence,
    "Rogue is attacked.", "a shared card says only what every reader may know");

  const mixed = promptSpecs(event, [match("cf", { confidence: "possible", reactionId: "maybe" }), match("cf")], deps());
  assert.deepEqual(mixed[0].flag.rows[0].options.map((option) => option.confidence), ["certain", "possible"], "sure things first");

  assert.equal(eventSentence(moveTriggerEvent({ token: { id: "gob" }, path: [{ x: 0, y: 0 }, { x: 300, y: 0 }], combat }), { name: "Goblin" }),
    "Goblin moves out of reach.");
}

// --- D&D 5e ---------------------------------------------------------------------------------------

{
  const savedGame = globalThis.game;
  globalThis.game = { ...(savedGame ?? {}), system: { id: "dnd5e" } };
  try {
    const d20 = (result, total, extra = {}) => ({ total, dice: [{ faces: 20, results: [{ result, active: true }] }], options: {}, ...extra });
    const card = (type, system, rolls = [], extra = {}) => ({
      id: "m5", type, system, rolls, speaker: { token: "gob", actor: "g", alias: "Goblin" }, whisper: [], blind: false, ...extra,
    });
    const onRogue = [{ token: "Scene.s.Token.rog", actor: "Actor.r", ac: 15 }];
    const activityUuid = "Actor.g.Item.scimitar.Activity.atk";

    const hit = dnd5eMessageEvent(card("attack", { targets: onRogue, activity: { uuid: activityUuid } }, [d20(12, 17)]), combat);
    assert.equal(hit.kind, EVENT_KIND.STRIKE);
    assert.equal(hit.outcome, "success");
    assert.deepEqual([hit.total, hit.dc, hit.targets[0].tokenId, hit.originUuid], [17, 15, "rog", activityUuid]);
    assert.equal(dnd5eMessageEvent(card("attack", { targets: onRogue }, [d20(5, 9)]), combat).outcome, "failure");
    assert.equal(dnd5eMessageEvent(card("attack", { targets: onRogue }, [d20(20, 24)]), combat).outcome, "criticalSuccess");
    assert.equal(dnd5eMessageEvent(card("attack", { targets: onRogue }, [d20(1, 16)]), combat).outcome, "failure", "a natural 1 misses");
    assert.equal(dnd5eMessageEvent(card("attack", { targets: [] }, [d20(12, 17)]), combat).outcome, null, "no target, no AC to compare");
    const rangedHit = dnd5eMessageEvent({ ...card("attack", { targets: onRogue }, [d20(12, 17)]), getAssociatedActivity: () => ({ attack: { type: { value: "ranged" } } }) }, combat);
    assert.equal(rangedHit.ranged, true);

    const burn = dnd5eMessageEvent(card("damage", { targets: onRogue }, [{ total: 7, options: { type: "fire" } }, { total: 2, options: { type: "slashing" } }]), combat);
    assert.deepEqual([burn.kind, burn.amount, burn.damageTypes], [EVENT_KIND.DAMAGE_ROLL, 9, ["fire", "slashing"]]);
    assert.equal(dnd5eMessageEvent(card("usage", { item: { type: "spell" } }), combat).kind, EVENT_KIND.SPELL_CAST);
    assert.equal(dnd5eMessageEvent(card("usage", { item: { type: "feat" } }), combat).kind, EVENT_KIND.ACTION_USED);
    assert.equal(dnd5eMessageEvent(card("usage", { item: { type: "feat" }, activation: { type: "reaction" } }), combat), null, "a reaction's own card is not a trigger");
    assert.equal(dnd5eMessageEvent(card("usage", { item: { type: "spell" }, activation: { type: "reaction" } }), combat).kind, EVENT_KIND.SPELL_CAST,
      "a spell cast as a reaction is still a spell being cast (Counterspell answers it)");
    const failedSave = dnd5eMessageEvent(card("save", { type: "ability", ability: "dex" }, [d20(4, 6, { options: { target: 13 } })]), combat);
    assert.deepEqual([failedSave.kind, failedSave.outcome], [EVENT_KIND.SAVE, "failure"]);
    assert.equal(dnd5eMessageEvent(card("save", { type: "death" }, [d20(4, 4)]), combat), null);
    assert.equal(dnd5eMessageEvent(card("check", { type: "initiative" }, [d20(4, 6)]), combat), null);
    assert.equal(dnd5eMessageEvent(card("healing", { targets: onRogue }, [{ total: 5 }]), combat), null);

    // Applied damage: hit points dropping, with the old value dnd5e passes along.
    const table = { id: "c1", round: 2, turn: 1, started: true, combatants: [{ id: "cr", tokenId: "rog", actorId: "r" }] };
    const hurt = hpDropEvent({ actor: { id: "r", system: { attributes: { hp: { value: 3 } } } }, options: { dnd5e: { hp: { value: 12 } } }, combat: table });
    assert.deepEqual([hurt.kind, hurt.amount, hurt.targets[0].tokenId], [EVENT_KIND.DAMAGE_TAKEN, 9, "rog"]);
    assert.equal(hpDropEvent({ actor: { id: "r", system: { attributes: { hp: { value: 12 } } } }, options: { dnd5e: { hp: { value: 3 } } }, combat: table }), null, "healing");
    assert.equal(hpDropEvent({ actor: { id: "x", system: { attributes: { hp: { value: 1 } } } }, options: { dnd5e: { hp: { value: 3 } } }, combat: table }), null, "not in the fight");

    // A creature's reactions: anything with a reaction activity, plus the Opportunity Attack.
    const shield = { id: "shield", name: "Shield", type: "spell", system: { activities: { a: { id: "a", type: "utility", activation: { type: "reaction", condition: "when you are hit by an attack roll or targeted by the Magic Missile spell" } } } } };
    const rebuke = { id: "rebuke", name: "Hellish Rebuke", type: "spell", system: { activities: { a: { id: "a", type: "save", activation: { type: "reaction", condition: "taking damage from a creature that you can see within 60 feet of yourself" } } } } };
    const sword = { id: "sword", name: "Longsword", type: "weapon", system: { equipped: true, activities: { a: { id: "a", type: "attack", attack: { type: { value: "melee", classification: "weapon" } }, damage: { parts: [{ formula: "1d8 + 3" }] } } } } };
    const bow = { id: "bow", name: "Longbow", type: "weapon", system: { equipped: true, activities: { a: { id: "a", type: "attack", attack: { type: { value: "ranged", classification: "weapon" } } } } } };
    const glaive = { id: "glaive", name: "Glaive", type: "weapon", system: { equipped: true, range: { reach: 10 }, activities: { a: { id: "a", type: "attack", attack: { type: { value: "melee" } }, damage: { parts: [{ formula: "1d10" }] } } } } };
    const wizard = { id: "w", uuid: "Actor.w", type: "character", items: [shield, rebuke, sword, bow], system: { attributes: { hp: { value: 20 } } } };
    const listed = dnd5eActorReactions(wizard);
    assert.deepEqual(listed.map((entry) => entry.slug), ["shield", "hellish-rebuke", "opportunity-attack"]);
    assert.equal(listed[0].acBonus, 5);
    assert.match(listed[0].trigger, /hit by an attack roll/);
    assert.deepEqual(dnd5eActorReactions({ ...wizard, items: [bow] }).map((entry) => entry.slug), [], "no melee attack, no Opportunity Attack");
    // Found live: a 2024 Mage casts Counterspell through its Protective Magic feature. The spell copy
    // dnd5e keeps on the actor is "unprepared"; it is the reaction, the feature is not, and it is
    // cast through the feature's own activity.
    const castCalls = [];
    const protective = { id: "pm", name: "Protective Magic", type: "feat", system: { description: { value: "The mage casts Counterspell." },
      activities: new Map([["c1", { id: "c1", type: "cast", activation: { type: "reaction" }, use: async () => { castCalls.push("c1"); return {}; } }]]) } };
    const granted = { id: "cs", name: "Counterspell", type: "spell", flags: { dnd5e: { cachedFor: ".Item.pm.Activity.c1" } },
      system: { prepared: 0, method: "spell", activities: { a: { id: "a", type: "save", activation: { type: "reaction", condition: "when you see a creature within 60 feet of yourself casting a spell" }, use: async () => { castCalls.push("own"); return {}; } } } } };
    const unprepared = { id: "sh2", name: "Shield", type: "spell", system: { prepared: 0, method: "spell", activities: shield.system.activities } };
    const mageItems = [protective, granted, unprepared];
    const mage = { id: "m", type: "npc", items: Object.assign(mageItems, { get: (id) => mageItems.find((entry) => entry.id === id) }) };
    assert.deepEqual(dnd5eActorReactions(mage).map((entry) => entry.slug), ["counterspell", "shield"], "a monster's spells need no preparing");
    assert.deepEqual(dnd5eActorReactions({ ...mage, type: "character" }).map((entry) => entry.slug), ["counterspell"], "a character's unprepared Shield is left out");
    await useDnd5eReaction({ actor: mage, option: { reactionId: "cs", name: "Counterspell" } });
    assert.deepEqual(castCalls, ["c1"], "cast through the feature's activity");
    // That copy has no trigger wording of its own, and a spell's description says what it does.
    const bare = (name, description) => dnd5eActorReactions({ id: "b", type: "npc", items: [{ id: "x", name, type: "spell",
      system: { description: { value: description }, activities: { a: { id: "a", type: "utility", activation: { type: "reaction", condition: "" } } } } }] })[0].trigger;
    assert.match(bare("Counterspell", "You attempt to interrupt a creature in the process of casting a spell."), /^when you see a creature within 60 feet/);
    assert.match(bare("Shield", "Until the start of your next turn, you have a +5 bonus to AC."), /^when you are hit by an attack roll/);
    assert.equal(bare("Homebrew Ward", "Until the start of your next turn, you take no damage."), "", "an unknown spell is never guessed from its effect");
    assert.deepEqual(dnd5eMeleeAttacks(wizard).map((attack) => [attack.id, attack.reach]), [["sword", 5]]);
    assert.equal(dnd5eMeleeReach({ ...wizard, items: [sword, glaive] }), 10);

    // In a fight: tokens carry the sides (D&D 5e actors have no alliance).
    const pc = doc("wiz", 0, 0, 1, { disposition: 1 });
    const foe = doc("orc", 100, 0, 1, { disposition: -1 });
    const orc = { id: "o", uuid: "Actor.o", type: "npc", items: [], system: { attributes: { hp: { value: 15 } } } };
    const orcTurn = { id: "co", actorId: "o", tokenId: "orc", actor: orc, token: foe };
    const battle = {
      id: "c5", round: 1, turn: 1, started: true, combatant: orcTurn,
      combatants: [{ id: "cw", actorId: "w", tokenId: "wiz", actor: wizard, token: pc }, orcTurn],
    };
    const deps5e = { reactionUsed: () => false, reactionBlock: () => null, awaitingFirstTurn: () => false, reactionsBeforeFirstTurn: true, actorReactions: dnd5eActorReactions };
    const answers = (event) => matchReactions(event, battle, deps5e).map((match) => match.slug);

    const flees = moveTriggerEvent({ token: foe, path: [{ x: 100, y: 0 }, { x: 600, y: 0 }], combat: battle });
    const opportunity = matchReactions(flees, battle, deps5e);
    assert.deepEqual(opportunity.map((match) => [match.slug, match.confidence, match.strikeTargetTokenId]), [["opportunity-attack", "certain", "orc"]]);
    assert.deepEqual(opportunity[0].strikes, [{ id: "sword", label: "Longsword" }]);
    assert.deepEqual(answers(moveTriggerEvent({ token: foe, path: [{ x: 100, y: 0 }, { x: 100, y: 100 }], combat: battle })), [],
      "moving around inside reach provokes nothing in 5e");
    assert.deepEqual(answers(moveTriggerEvent({ token: foe, path: [{ x: 600, y: 0 }, { x: 100, y: 0 }], combat: battle })), []);
    assert.deepEqual(answers(moveTriggerEvent({ token: foe, path: [{ x: 600, y: 100 }, { x: -600, y: 100 }], combat: battle })), ["opportunity-attack"],
      "walking past: into reach and out again in one move");
    assert.deepEqual(answers(moveTriggerEvent({ token: foe, path: [{ x: 600, y: 300 }, { x: -600, y: 300 }], combat: battle })), [], "passing out of reach");
    // Damage that temporary hit points absorb whole is still damage taken.
    assert.equal(hpDropEvent({ actor: { id: "w", system: { attributes: { hp: { value: 20, temp: 0 } } } }, options: { dnd5e: { hp: { value: 20, temp: 5 } } }, combat: battle }).amount, 5);
    assert.equal(hpDropEvent({ actor: { id: "w", system: { attributes: { hp: { value: 20, temp: 5 } } } }, options: { dnd5e: { hp: { value: 20, temp: 0 } } }, combat: battle }), null, "gaining temporary hit points");

    const attackOn = (natural, total) => dnd5eMessageEvent({
      ...card("attack", { targets: [{ token: "Scene.s.Token.wiz", actor: "Actor.w", ac: 15 }], activity: { uuid: "Actor.o.Item.axe.Activity.a" } }, [d20(natural, total)]),
      speaker: { token: "orc", actor: "o", alias: "Orc" },
    }, battle);
    const shielded = matchReactions(attackOn(12, 17), battle, deps5e);
    assert.deepEqual(shielded.map((match) => match.slug), ["shield"]);
    assert.match(shielded[0].note, /turns this hit into a miss/);
    assert.match(matchReactions(attackOn(15, 22), battle, deps5e)[0].note, /would not change/);
    assert.match(matchReactions(attackOn(20, 24), battle, deps5e)[0].note, /critical hit lands/);
    assert.deepEqual(answers(attackOn(3, 8)), [], "a miss needs no Shield");

    const scorch = dnd5eMessageEvent({
      ...card("damage", { targets: [{ token: "Scene.s.Token.wiz", actor: "Actor.w", ac: 15 }], activity: { uuid: "Actor.o.Item.axe.Activity.a" } }, [{ total: 8, options: { type: "slashing" } }]),
      speaker: { token: "orc", actor: "o", alias: "Orc" },
    }, battle);
    assert.deepEqual(answers(scorch), ["hellish-rebuke"]);
    assert.deepEqual(answers(hpDropEvent({ actor: wizard, options: { dnd5e: { hp: { value: 30 } } }, combat: battle })), ["hellish-rebuke"],
      "damage applied with no card still triggers it");

    // Found live: an Opportunity Attack rolls the attack itself and waits for it (the item's usage
    // card returns before its roll dialog, after the targets were put back).
    const calls = [];
    const blade = {
      id: "blade", name: "Blade", type: "weapon", system: {
        equipped: true,
        activities: [{
          type: "attack", attack: { type: { value: "melee" } },
          use: async () => { calls.push("use"); return {}; },
          rollAttack: async (config, dialog) => { calls.push(["rollAttack", dialog.configure]); return calls.length > 1 ? [] : [{ total: 12 }]; },
        }],
      },
    };
    const duelist = { id: "d", items: [blade] };
    const strikeOption = { reactionId: "dnd5e-opportunity-attack", strikes: [{ id: "blade", label: "Blade" }] };
    assert.equal(await useDnd5eReaction({ actor: duelist, option: strikeOption, event: { shiftKey: true } }), true);
    assert.deepEqual(calls, [["rollAttack", false]]);
    assert.equal(await useDnd5eReaction({ actor: duelist, option: strikeOption }), false, "a cancelled roll spends nothing");
    // 2024 monsters: Parry's bonus is a lookup of its activity's roll.
    const parry = { name: "Parry", system: { description: { value: "<p><em>Trigger:</em> The monster is hit. <em>Response:</em> The monster adds [[lookup @roll.formula activity=abc]] to its AC against that attack.</p>" } } };
    assert.equal(reactionAcBonus(parry, { roll: { formula: "2" }, activation: { condition: "hit by a melee attack roll" } }), 2);
    assert.equal(reactionAcBonus(parry, { roll: { formula: "" } }), 0);
  } finally {
    globalThis.game = savedGame;
  }
}

// --- card -----------------------------------------------------------------------------------------

{
  const live = { stamp: "c1:2:1", currentStamp: "c1:2:1" };
  assert.equal(rowState({ state: "pending" }, live), "pending");
  assert.equal(rowState({ state: "pending" }, { ...live, currentStamp: "c1:2:2" }), "expired", "the turn moved on");
  assert.equal(rowState({ state: "pending" }, { ...live, currentStamp: "" }), "expired", "the fight is over");
  assert.equal(rowState({ state: "pending" }, { ...live, reactionSpent: true }), "expired");
  assert.equal(rowState({ state: "pending" }, { ...live, inCombat: false }), "expired");
  assert.equal(rowState({ state: "pending" }, { ...live, superseded: true }), "expired", "a reroll replaced the roll");
  assert.equal(rowState({ state: "used" }, { ...live, currentStamp: "c1:3:0", reactionSpent: true }), "used", "a used row stays used");
  assert.equal(rowState({ state: "skipped" }, { ...live, superseded: true }), "skipped");

  const flag = {
    eventId: "m1", round: 2, sentence: "Goblin <b>hits</b> Rogue.",
    rows: [{
      combatantId: "cf", name: "<script>alert(1)</script>", img: "", state: "pending",
      options: [
        { reactionId: "rs", name: "Reactive Strike", confidence: "certain", note: "Not if that was a Step.", strikes: [{ id: "s1", label: "Longsword" }, { id: "s2", label: "Fist" }] },
        { reactionId: "x", name: "Stone Ward", confidence: "possible", note: "", triggerText: "An enemy hits you.", strikes: [] },
      ],
    }, { combatantId: "cr", name: "Rogue", img: "r.png", state: "pending", options: [{ reactionId: "nd", name: "Nimble Dodge", confidence: "certain", strikes: [{ id: "s3", label: "Rapier" }] }] }],
  };
  const html = cardHtml(flag);
  assert.ok(!html.includes("<script>"), "names are escaped");
  assert.ok(html.includes("Goblin &lt;b&gt;hits&lt;/b&gt; Rogue."));
  assert.equal(html.match(/class="combater-reaction-row"/g).length, 2);
  assert.equal(html.match(/data-confidence="possible"/g).length, 1);
  assert.equal(html.match(/data-strike-chip=/g).length, 2, "a weapon picker only when there is a choice: chips for a few");
  assert.equal(html.match(/aria-pressed="true"/g).length, 1, "the first weapon is picked");
  assert.ok(!html.includes("<select"));
  const armory = { rows: [{ combatantId: "cf", name: "F", options: [{ reactionId: "rs", name: "Reactive Strike", confidence: "certain", strikeTargetTokenId: "tg", strikes: ["a", "b", "c", "d"].map((id) => ({ id, label: id })) }] }] };
  const crowded = cardHtml(armory, { targetNames: { tg: "Gob<lin" } });
  assert.equal(crowded.match(/<select/g).length, 1, "many weapons: a dropdown");
  assert.ok(crowded.includes("Gob&lt;lin"), "who the Strike is aimed at");
  assert.ok(!cardHtml(armory).includes("combater-reaction-target"), "no name known: no arrow");
  assert.ok(html.includes("Nimble Dodge · Rapier"), "a single weapon is named on the reaction");
  assert.equal(html.match(/data-action="use-reaction"/g).length, 3);
  assert.equal(html.match(/data-action="skip-reaction"/g).length, 2);
  assert.ok(html.includes("May apply"));

  const settled = cardHtml(flag, { states: { cf: "expired", cr: "used" }, canUse: {} });
  assert.ok(!settled.includes("data-action="), "a settled card has no buttons");
  assert.ok(settled.includes("Expired") && settled.includes("Used"));
  assert.ok(!cardHtml(flag, { canUse: { cf: false, cr: false } }).includes("data-action="), "someone else's creature: read only");
}

// --- resolve --------------------------------------------------------------------------------------

{
  const flag = { rows: [{ combatantId: "cf", state: "pending" }, { combatantId: "cr", state: "skipped" }] };
  const used = resolvedRows(flag, { combatantId: "cf", state: "used", usedName: "Reactive Strike" });
  assert.deepEqual(used[0], { combatantId: "cf", state: "used", usedName: "Reactive Strike" });
  assert.equal(used[1], flag.rows[1]);
  const again = resolvedRows({ rows: used }, { combatantId: "cf", state: "skipped" });
  assert.equal(again[0], used[0], "the second owner's click changes nothing");
  assert.equal(resolvedRows(flag, { combatantId: "cr", state: "used" })[1], flag.rows[1], "a skipped row stays skipped");
  assert.deepEqual(resolvedRows(flag, { combatantId: "nobody", state: "used" }), flag.rows);
  assert.deepEqual(resolvedRows(flag, { combatantId: "cf", state: "expired" }), flag.rows, "only used or skipped is recorded");
}

// --- engine ---------------------------------------------------------------------------------------

{
  const on = { mode: "all", reactionModuleActive: false, isActiveGM: true, supportedSystem: true };
  assert.equal(reactionEngineEnabled(on), true);
  assert.equal(reactionEngineEnabled({ ...on, mode: "players" }), true);
  assert.equal(reactionEngineEnabled({ ...on, mode: "off" }), false);
  assert.equal(reactionEngineEnabled({ ...on, reactionModuleActive: true }), false, "PF2e Reaction prompts already");
  assert.equal(reactionEngineEnabled({ ...on, isActiveGM: false }), false, "one detector: the active GM");
  assert.equal(reactionEngineEnabled({ ...on, supportedSystem: false }), false);

  const store = createPromptStore();
  const strike = messageTriggerEvent(message({ type: "attack-roll", outcome: "success" }), combat);
  const itsDamage = messageTriggerEvent(message({ type: "damage-roll" }), combat);
  const another = messageTriggerEvent(message({ type: "attack-roll", outcome: "success" }, { origin: { uuid: "Actor.g.Item.bow" } }), combat);
  const sure = { combatantId: "cf", reactionId: "rs", confidence: "certain" };
  const guess = { combatantId: "cf", reactionId: "ward", confidence: "possible" };
  assert.equal(shouldPrompt(store, strike, sure), true);
  rememberPrompt(store, strike, sure);
  assert.equal(shouldPrompt(store, strike, sure), false);
  assert.equal(shouldPrompt(store, itsDamage, sure), false, "the damage of the same Strike is the same action");
  assert.equal(shouldPrompt(store, another, sure), true, "a second action asks again");
  assert.equal(shouldPrompt(store, strike, { ...sure, combatantId: "cr" }), true);
  rememberPrompt(store, strike, guess);
  assert.equal(shouldPrompt(store, another, guess), false, "a guess is offered once a turn");
  forgetAction(store, strike);
  assert.equal(shouldPrompt(store, strike, sure), true, "a reroll asks afresh");
}

{
  // Two Strikes with the same weapon in one turn are two actions; each keeps its own damage roll.
  const store = createPromptStore();
  const roll = (type, extra = {}) => sequenceAction(store, messageTriggerEvent(message({ type, outcome: "success", ...extra }), combat));
  const first = roll("attack-roll");
  const firstDamage = roll("damage-roll");
  const second = roll("attack-roll");
  const secondDamage = roll("damage-roll");
  assert.equal(actionKey(first), actionKey(firstDamage));
  assert.equal(actionKey(second), actionKey(secondDamage));
  assert.notEqual(actionKey(first), actionKey(second), "the second claw is a new action");
  assert.equal(actionKey(roll("attack-roll", { isReroll: true })), actionKey(second), "a reroll stays in its action");

  // A spell card, its attack roll and its damage are one action; casting it again is another.
  const spells = createPromptStore();
  const cast = () => sequenceAction(spells, messageTriggerEvent({
    id: "s", flags: { pf2e: { casting: { id: "e" }, origin: { type: "spell", uuid: "Actor.g.Item.ray" } } }, speaker: { token: "gob", actor: "g" }, whisper: [], rolls: [],
  }, combat));
  const attack = () => sequenceAction(spells, messageTriggerEvent(message({ type: "spell-attack-roll" }, { origin: { uuid: "Actor.g.Item.ray", type: "spell" } }), combat));
  const castKey = actionKey(cast());
  assert.equal(actionKey(attack()), castKey, "the attack roll belongs to the cast");
  assert.notEqual(actionKey(cast()), castKey, "casting again is a new action");

  // Moves: Foundry hands over where the token started and every waypoint it passed.
  const movement = { id: "mv2", chain: ["mv1"], method: "dragging", origin: { x: 0, y: 0 }, destination: { x: 300, y: 100 },
    passed: { waypoints: [{ x: 100, y: 0 }, { x: 200, y: 0 }, { x: 300, y: 100 }] } };
  assert.deepEqual(movementPath(movement), [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }, { x: 300, y: 100 }]);
  assert.equal(movementProvokes(movement), true);
  assert.equal(movementProvokes({ ...movement, method: "undo" }), false, "an undone move provokes nothing");
  assert.equal(movementProvokes(movement, { isUndo: true }), false);
  assert.equal(movementProvokes({ ...movement, passed: { waypoints: [{ x: 300, y: 100, action: "displace" }] } }), false, "a shove or teleport is not a move action");
  assert.equal(movementProvokes(null), false);
}

// The reactions list: every reaction on one card, asked for by hand.
{
  const fighter = { id: "cF", name: "Valeros", tokenId: "tF", actorId: "aF", actor: { id: "aF" } };
  const fight = { id: "c9", started: true, round: 2, turn: 1 };
  const reactions = [
    { id: "r1", slug: "reactive-strike", name: "Reactive Strike", trigger: "" },
    { id: "r2", slug: "arrest-a-fall", name: "Arrest a Fall", trigger: "You fall." },
  ];
  const flag = reactionListFlag({ combat: fight, combatant: fighter, reactions, strikesFor: () => [{ id: "s1", label: "Longsword" }], targetTokenId: "tG", now: 5 });
  assert.equal(flag.manual, true);
  assert.equal(flag.stamp, "c9:2:1", "live for the turn it was asked in");
  assert.equal(flag.sentence, "Valeros's reactions.");
  assert.deepEqual(flag.rows[0].options.map((option) => [option.name, option.confidence, option.strikes.length, option.strikeTargetTokenId]),
    [["Reactive Strike", "certain", 1, "tG"], ["Arrest a Fall", "certain", 0, null]], "only a Strike reaction gets weapons and a target");
  assert.equal(rowState(flag.rows[0], { stamp: flag.stamp, currentStamp: "c9:2:1" }), "pending");
  assert.equal(rowState(flag.rows[0], { stamp: flag.stamp, currentStamp: "c9:2:2" }), "expired", "the list goes stale with the turn");
  const html = cardHtml(flag, {});
  assert.ok(html.includes("data-manual") && html.includes("fa-list"));
  assert.ok(html.includes("You fall."), "a listed reaction shows its trigger");
  assert.ok(!html.includes("May apply"), "a listed reaction is no guess");
  assert.equal((html.match(/data-action="use-reaction"/g) ?? []).length, 2);
  assert.equal((html.match(/data-action="skip-reaction"/g) ?? []).length, 1, "one Skip for the whole list");
  assert.equal(reactionListFlag({ combat: fight, combatant: fighter, reactions: [] }), null);
  assert.equal(reactionListFlag({ combat: { id: "c9", started: false }, combatant: fighter, reactions }).stamp, "c9:1:0");
  assert.equal(reactionListBlock({ combatant: fighter, reactions }), "");
  assert.match(reactionListBlock({ combatant: null, reactions }), /encounter/);
  assert.match(reactionListBlock({ combatant: fighter, reactions: [] }), /no reactions/);
  assert.match(reactionListBlock({ combatant: fighter, reactions, used: true }), /already used/);
  assert.match(reactionListBlock({ combatant: fighter, reactions, block: { slug: "stunned", name: "Stunned" } }), /Stunned/);
}

console.log("Reaction engine tests passed.");
