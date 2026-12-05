import assert from "node:assert/strict";
import { readSpellActions } from "../../readers/spell-reader.js";
import { ampOptionsFor, applyAmpForCast, isPsiCantrip, nextAmp, psiRangeFeet, withPsiRange } from "../../readers/psi-cantrips.js";
import { readActionResource } from "../../rules/action-resources.js";
import { executionAction } from "../execution/state.js";
import { executeDraftStep } from "../action/executor.js";
import { cyclePanelStepAmp } from "../../ui/panel/draft-workflow.js";
import { matchReactions } from "../../reactions/matcher.js";
import { EVENT_KIND, messageTriggerEvent } from "../../reactions/events.js";
import { actorReactions, clearReactionCache } from "../../reactions/catalog.js";
import { ruleFor } from "../../reactions/rules.js";

// Psychic psi cantrips (issue #14): free at 0 Focus Points, their conscious mind's longer range,
// an Amp chip that spends a Focus Point through PF2e's own amp toggles, and amped guidance offered
// as a reaction when an ally narrowly fails (issue #15).

const spell = (id, slug, extra = {}) => ({
  id, uuid: `Actor.psy.Item.${id}`, type: "spell", slug, name: slug.replace(/(^|-)(\w)/g, (_m, dash, letter) => `${dash ? " " : ""}${letter.toUpperCase()}`),
  system: { slug, location: { value: "psi" }, level: { value: 1 }, time: { value: "1" }, range: { value: "30 feet" },
    traits: { value: ["cantrip", "concentrate"], otherTags: ["psi-cantrip"] }, target: { value: "1 creature" }, ...extra.system },
  ...extra.top,
});

function psychic({ focus = 0, ampOn = false } = {}) {
  const guidance = spell("guid", "guidance");
  const projectile = spell("tkp", "telekinetic-projectile", { system: { time: { value: "2" }, traits: { value: ["attack", "cantrip"], otherTags: ["psi-cantrip"] } } });
  const plainCantrip = spell("light", "light", { system: { traits: { value: ["cantrip"], otherTags: [] } } });
  const focusSpell = spell("warp", "warp-step", { system: { level: { value: 1 }, traits: { value: ["focus"], otherTags: [] } } });
  const casts = [];
  const actor = {
    id: "psy", uuid: "Actor.psy", type: "character", level: 6, name: "Psychic", alliance: "party",
    system: { resources: { focus: { value: focus, max: 2 } }, details: { level: { value: 6 } } },
    rollOptions: { all: { "amp-spell": ampOn } },
    toggles: [],
    // Like PF2e: the amp feats' mergeable rules are one "alternate-amp" toggle, owned by one feat,
    // with each feat a suboption.
    alternate: { itemId: "shatter", checked: false, selected: "shatter-space" },
    get synthetics() {
      const alt = this.alternate;
      return { toggles: { all: {
        "amp-spell": { option: "amp-spell", itemId: "psi-amps", checked: this.rollOptions.all["amp-spell"] === true, suboptions: [] },
        "alternate-amp": { option: "alternate-amp", itemId: alt.itemId, checked: alt.checked,
          suboptions: ["warp-space", "shatter-space"].map((value) => ({ value, selected: value === alt.selected })) },
      } } };
    },
    async toggleRollOption(domain, option, itemId, value, suboption) {
      this.toggles.push([option, itemId, value, suboption ?? null]);
      if (option === "alternate-amp") {
        assert.equal(itemId, this.alternate.itemId, "the merged toggle is switched through the feat that owns it");
        this.alternate = { ...this.alternate, checked: value, selected: suboption ?? this.alternate.selected };
        for (const key of Object.keys(this.rollOptions.all)) if (key.startsWith("alternate-amp:")) delete this.rollOptions.all[key];
        if (value) this.rollOptions.all[`alternate-amp:${this.alternate.selected}`] = true;
        return;
      }
      this.rollOptions.all[option] = value;
    },
  };
  const entry = {
    id: "psi", system: { prepared: { value: "focus" } },
    async cast(item) {
      casts.push({ item: item.id, amped: actor.rollOptions.all["amp-spell"] === true, alternate: Object.keys(actor.rollOptions.all).filter((key) => key.startsWith("alternate-amp:") && actor.rollOptions.all[key]) });
      if (actor.rollOptions.all["amp-spell"]) actor.system.resources.focus.value -= 1;
      return { id: "card" };
    },
  };
  const ampFeature = { id: "psi-amps", name: "Psi Cantrips and Amps", type: "feat", system: { rules: [{ key: "RollOption", option: "amp-spell", toggleable: true }] } };
  const warpSpace = { id: "warp-space", slug: "warp-space", name: "Warp Space", type: "feat", system: { rules: [{ key: "RollOption", option: "alternate-amp", toggleable: true, suboptions: [{ value: "warp-space" }] }] } };
  const shatter = { id: "shatter", slug: "shatter-space", name: "Shatter Space", type: "feat", system: { rules: [{ key: "RollOption", option: "alternate-amp", toggleable: true, suboptions: [{ value: "shatter-space" }] }] } };
  const spells = [guidance, projectile, plainCantrip, focusSpell];
  const items = [...spells, ampFeature, warpSpace, shatter];
  Object.assign(actor, {
    items: Object.assign(items, { get: (id) => items.find((item) => item.id === id) }),
    itemTypes: { spell: spells, spellcastingEntry: [entry] },
    spellcasting: [entry],
  });
  return { actor, entry, casts, guidance, projectile };
}

// --- the psi cantrip module -------------------------------------------------------------------------
{
  const { actor, guidance } = psychic();
  assert.equal(isPsiCantrip(guidance), true);
  assert.equal(isPsiCantrip({ type: "spell", system: { traits: { value: ["cantrip"] } } }), false, "only the psi-cantrip tag makes one");
  assert.equal(psiRangeFeet(guidance), 120, "psi guidance reaches 120 feet");
  assert.equal(psiRangeFeet({ ...guidance, system: { ...guidance.system, traits: { value: ["cantrip"] } } }), null, "plain guidance keeps its range");
  assert.equal(withPsiRange({ maxRange: 30 }, guidance, "guidance").maxRange, 120);
  assert.equal(withPsiRange({ maxRange: 5, touch: true }, guidance, "guidance").maxRange, 5, "touch stays touch");
  assert.deepEqual(nextAmp(null, [{ id: "amp" }, { id: "warp-space" }]), "amp");
  assert.equal(nextAmp("amp", [{ id: "amp" }, { id: "warp-space" }]), "warp-space");
  assert.equal(nextAmp("warp-space", [{ id: "amp" }, { id: "warp-space" }]), null, "the cycle comes back to no amp");

  const oneAction = ampOptionsFor(actor, { item: guidance, actionCost: 1, targetingProfile: { maxRange: 120, ally: true } }).map((option) => option.id);
  assert.deepEqual(oneAction, ["amp", "warp-space"], "Shatter Space needs a 2-action cantrip; Warp Space only a range");
  assert.deepEqual(ampOptionsFor({ ...actor, items: [] }, { item: guidance }), [], "no amp toggle on the actor, nothing to offer");
}

// --- reading the spells -----------------------------------------------------------------------------
{
  const { actor } = psychic({ focus: 0 });
  const actions = readSpellActions({ actor: { document: actor }, battlefield: { enemies: [{ id: "e", distance: 40 }], allies: [] } });
  const guidance = actions.find((action) => action.slug === "guidance");
  assert.equal(guidance.available, true, "a psi cantrip in the focus entry is castable with no Focus Points (#14 item 1)");
  assert.equal(guidance.targetingProfile.maxRange, 120, "psi guidance plans at 120 feet (#14 item 3)");
  assert.equal(guidance.isPsiCantrip, true);
  assert.deepEqual(guidance.ampOptions.map((option) => option.id), ["amp", "warp-space"]);
  assert.equal(readActionResource(guidance).kind, "renewable", "unamped it costs nothing");
  assert.deepEqual(readActionResource({ ...guidance, psiAmp: "amp" }), { kind: "focus", poolKey: "focus", remaining: 0, max: 2 }, "amped it draws on the focus pool");

  const projectile = actions.find((action) => action.slug === "telekinetic-projectile");
  assert.ok(projectile.ampOptions.some((option) => option.id === "shatter-space"), "a 2-action psi cantrip can take Shatter Space");

  const warpStep = actions.find((action) => action.slug === "warp-step");
  assert.equal(warpStep.available, false, "a real focus spell still needs a Focus Point");
  const light = actions.find((action) => action.slug === "light");
  assert.equal(light.ampOptions, undefined, "a plain cantrip has no amp");

  assert.equal(executionAction({ psiAmp: "amp" }, guidance).psiAmp, "amp", "the step's amp reaches execution");
  assert.equal(executionAction({ psiAmp: null }, { ...guidance, psiAmp: "amp" }).psiAmp, null, "turning it off on the step wins");
}

// --- the Amp chip -----------------------------------------------------------------------------------
{
  const { actor } = psychic({ focus: 1 });
  const action = readSpellActions({ actor: { document: actor } }).find((entry) => entry.slug === "guidance");
  let step = { instanceId: "g1", actionKey: "guid" };
  const other = { instanceId: "g2", psiAmp: null };
  let draft = { steps: [step, other] };
  const warned = [];
  const saved = globalThis.ui;
  globalThis.ui = { notifications: { warn: (text) => warned.push(text) } };
  try {
    const panel = {
      _context: {}, _canExecuteDraft: () => true, _findDraftStep: () => step, _findActiveStep: () => step,
      _findBuilderAction: () => action, _readActiveDraftPlan: () => draft,
      async _persistActiveDraftStep(next) { step = next; draft = { steps: [step, other] }; }, async render() {},
    };
    await cyclePanelStepAmp(panel, "g1");
    assert.equal(step.psiAmp, "amp");
    assert.equal(step.ampResource.remaining, 1);
    await cyclePanelStepAmp(panel, "g1");
    assert.equal(step.psiAmp, "warp-space", "then the alternate amps");
    await cyclePanelStepAmp(panel, "g1");
    assert.equal(step.psiAmp, null, "then back to no amp");

    other.psiAmp = "amp";
    await cyclePanelStepAmp(panel, "g1");
    assert.equal(step.psiAmp, null, "the only Focus Point is already spent on another amped step");
    assert.equal(warned.length, 1);
  } finally {
    globalThis.ui = saved;
  }
}

// --- casting ----------------------------------------------------------------------------------------
{
  const saved = Object.fromEntries(["game", "canvas", "Hooks"].map((key) => [key, globalThis[key]]));
  try {
    globalThis.game = { user: { id: "player", targets: new Set() } };
    globalThis.canvas = undefined;
    globalThis.Hooks = undefined;
    const { actor, casts } = psychic({ focus: 1, ampOn: true });
    const context = { actor: { document: actor }, token: { id: "psy-token", center: { x: 0, y: 0 }, width: 1, height: 1 } };
    const action = readSpellActions(context).find((entry) => entry.slug === "projectile" || entry.slug === "telekinetic-projectile");

    const plain = await executeDraftStep({ context, step: { instanceId: "p1", psiAmp: null, suggestedTarget: { id: "x" } }, action: { ...action, requiresTarget: false, targetingProfile: {} } });
    assert.equal(plain.status, "done");
    assert.equal(casts.at(-1).amped, false, "a step without an amp casts unamped even with the sheet's Amp box ticked");
    assert.equal(actor.rollOptions.all["amp-spell"], true, "and the sheet's box is put back afterwards");
    assert.equal(actor.system.resources.focus.value, 1, "no Focus Point spent");

    actor.rollOptions.all["amp-spell"] = false;
    const amped = await executeDraftStep({ context, step: { instanceId: "p2", psiAmp: "shatter-space" }, action: { ...action, requiresTarget: false, targetingProfile: {} } });
    assert.equal(amped.status, "done");
    assert.equal(casts.at(-1).amped, true);
    assert.deepEqual(casts.at(-1).alternate, ["alternate-amp:shatter-space"], "the chosen alternate amp is on for the cast");
    assert.equal(actor.rollOptions.all["amp-spell"], false, "toggles restored");
    assert.equal(actor.alternate.checked, false);
    assert.notEqual(actor.rollOptions.all["alternate-amp:shatter-space"], true);
    assert.equal(actor.system.resources.focus.value, 0, "PF2e spent the Focus Point");

    // Live on PF2e 8.7.2: with Shatter Space picked on the sheet, a Warp Space step must switch the
    // one merged toggle to Warp Space for the cast and back to Shatter Space after.
    actor.system.resources.focus.value = 2;
    actor.rollOptions.all["amp-spell"] = true;
    actor.alternate = { itemId: "shatter", checked: true, selected: "shatter-space" };
    actor.rollOptions.all["alternate-amp:shatter-space"] = true;
    await executeDraftStep({ context, step: { instanceId: "p4", psiAmp: "warp-space" }, action: { ...action, requiresTarget: false, targetingProfile: {} } });
    assert.deepEqual(casts.at(-1).alternate, ["alternate-amp:warp-space"], "only Warp Space is on for the cast");
    assert.deepEqual(actor.alternate, { itemId: "shatter", checked: true, selected: "shatter-space" }, "the sheet's pick is back");
    await executeDraftStep({ context, step: { instanceId: "p5", psiAmp: "amp" }, action: { ...action, requiresTarget: false, targetingProfile: {} } });
    assert.deepEqual(casts.at(-1).alternate, [], "the cantrip's own amp turns the alternate off for the cast");
    assert.equal(actor.alternate.checked, true, "and back on after");
    actor.rollOptions.all["amp-spell"] = false;
    actor.alternate = { itemId: "shatter", checked: false, selected: "shatter-space" };
    delete actor.rollOptions.all["alternate-amp:shatter-space"];
    actor.system.resources.focus.value = 0;

    const before = casts.length;
    const broke = await executeDraftStep({ context, step: { instanceId: "p3", psiAmp: "amp" }, action: { ...action, requiresTarget: false, targetingProfile: {} } });
    assert.equal(broke.status, "failed", "no Focus Point left to amp");
    assert.equal(casts.length, before, "nothing was cast");

    const restore = await applyAmpForCast({ items: [] }, "amp");
    await restore();
  } finally {
    Object.assign(globalThis, saved);
  }
}

// --- amped guidance as a reaction -------------------------------------------------------------------
{
  const scene = { grid: { size: 100, distance: 5 }, dimensions: { size: 100, distance: 5 } };
  const doc = (id, x, y) => ({ id, x, y, width: 1, height: 1, elevation: 0, parent: scene });
  const { actor: psy } = psychic({ focus: 1 });
  clearReactionCache();
  const reactions = actorReactions(psy);
  const amped = reactions.find((entry) => entry.slug === "amped-guidance");
  assert.ok(amped, "the psychic's psi guidance is in the reaction catalog");
  assert.equal(amped.psiAmp, "amp");
  assert.equal(amped.id, "guid");
  assert.ok(ruleFor("amped-guidance"), "it has a curated rule");

  const ally = { id: "ftr", uuid: "Actor.ftr", alliance: "party", items: [], getReach: () => 5, system: { attributes: { hp: { value: 20 } } } };
  const foe = { id: "gob", uuid: "Actor.gob", alliance: "opposition", items: [], getReach: () => 5, system: { attributes: { hp: { value: 20 } } } };
  const fight = {
    id: "c1", round: 1, turn: 0, started: true,
    combatants: [
      { id: "cp", actorId: "psy", tokenId: "tp", actor: psy, token: doc("tp", 0, 0) },
      { id: "cf", actorId: "ftr", tokenId: "tf", actor: ally, token: doc("tf", 1000, 0) },
      { id: "cg", actorId: "gob", tokenId: "tg", actor: foe, token: doc("tg", 1100, 0) },
    ],
  };
  fight.combatant = fight.combatants[1];
  const deps = { reactionUsed: () => false, reactionBlock: () => null, awaitingFirstTurn: () => false, reactionsBeforeFirstTurn: true, actorReactions };
  const roll = (type, outcome, total, dc, speaker = { token: "tf", actor: "ftr", alias: "Fighter" }) => messageTriggerEvent({
    id: `m-${type}-${total}`, speaker, whisper: [], blind: false, rolls: [{ total }],
    flags: { pf2e: { context: { type, outcome, dc: { value: dc }, options: [] }, origin: null } },
  }, fight);

  const missByOne = matchReactions(roll("attack-roll", "failure", 19, 20), fight, deps).filter((match) => match.slug === "amped-guidance");
  assert.equal(missByOne.length, 1, "an ally's attack that misses by 1, 50 ft away");
  assert.equal(missByOne[0].castTargetTokenId, "tf", "cast on the ally who rolled");
  assert.equal(missByOne[0].psiAmp, "amp");
  assert.match(missByOne[0].note, /\+1 turns this failure into a success/);

  assert.equal(matchReactions(roll("attack-roll", "failure", 17, 20), fight, deps).filter((match) => match.slug === "amped-guidance").length, 0, "+1 would not save a miss by 3");
  assert.equal(matchReactions(roll("saving-throw", "criticalFailure", 10, 20), fight, deps).filter((match) => match.slug === "amped-guidance").length, 1, "a critical failure by exactly 10 becomes a failure");
  const perception = roll("perception-check", "failure", 14, 15);
  assert.equal(perception.kind, EVENT_KIND.PERCEPTION);
  assert.equal(matchReactions(perception, fight, deps).filter((match) => match.slug === "amped-guidance").length, 1, "Perception checks count");
  assert.equal(matchReactions(roll("attack-roll", "success", 25, 20), fight, deps).filter((match) => match.slug === "amped-guidance").length, 0);
  assert.equal(matchReactions(roll("attack-roll", "failure", 19, 20, { token: "tg", actor: "gob", alias: "Goblin" }), fight, deps).filter((match) => match.slug === "amped-guidance").length, 0, "never for an enemy");

  psy.system.resources.focus.value = 0;
  assert.equal(matchReactions(roll("attack-roll", "failure", 19, 20), fight, deps).filter((match) => match.slug === "amped-guidance").length, 0, "no Focus Point, no amp");
  psy.system.resources.focus.value = 1;

  fight.combatants[1].token = doc("tf", 2600, 0);
  assert.equal(matchReactions(roll("attack-roll", "failure", 19, 20), fight, deps).filter((match) => match.slug === "amped-guidance").length, 0, "beyond 120 feet");

  psy.level = 11;
  fight.combatants[1].token = doc("tf", 1000, 0);
  const rankSix = matchReactions(roll("skill-check", "failure", 18, 20), fight, deps).filter((match) => match.slug === "amped-guidance");
  assert.equal(rankSix.length, 1, "heightened to 6th rank the bonus is +2");
  assert.match(rankSix[0].note, /\+2/);
  clearReactionCache();
}

console.log("Psi cantrip regressions passed");
