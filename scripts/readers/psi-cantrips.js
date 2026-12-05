// Psychic psi cantrips and amps (PF2e).
//
// PF2e marks a psi cantrip with the "psi-cantrip" tag (an ItemAlteration on the conscious mind or
// on "Psi Cantrips and Amps") and amps it through actor roll options: "amp-spell" ("Amp Psi
// Cantrips" on the spellcasting tab) adds the "amped" tag and a 1 Focus Point cost, and an amp feat's
// "alternate-amp:<feat>" swaps in that feat's amp. A standard psi cantrip's own change (guidance's
// 120-foot range) is only description text, so the ranges are listed here.

import { systemValue } from "../foundry-data.js";
import { t } from "../i18n.js";

export const AMP_OPTION = "amp-spell";
export const ALTERNATE_AMP_OPTION = "alternate-amp";
// The step value for the cantrip's own amp; an alternate amp is the amp feat's slug.
export const DEFAULT_AMP = "amp";

// "The range of guidance increases to 120 feet" and the like, from each conscious mind.
const PSI_RANGE_FEET = Object.freeze({
  daze: 120,
  figment: 60,
  frostbite: 120,
  guidance: 120,
  ignition: 60,
  message: 120,
  "telekinetic-projectile": 60,
});

function list(value) {
  if (Array.isArray(value)) return value;
  if (value instanceof Set) return [...value];
  return [];
}

function slugOf(item) {
  return String(item?.slug ?? item?.system?.slug ?? "").toLowerCase();
}

export function isPsiCantrip(item) {
  if (item?.type && item.type !== "spell") return false;
  return list(item?.system?.traits?.otherTags).map(String).includes("psi-cantrip");
}

/** The range a psi cantrip has once its conscious mind changes it, or null. */
export function psiRangeFeet(item, slug = slugOf(item)) {
  if (!isPsiCantrip(item)) return null;
  return PSI_RANGE_FEET[slug] ?? null;
}

/** A targeting profile with the psi cantrip's longer range, when it has one. Touch stays touch. */
export function withPsiRange(profile, item, slug) {
  const feet = psiRangeFeet(item, slug);
  if (!feet) return profile;
  const current = Number(profile?.maxRange ?? profile?.range);
  if (profile?.touch === true || (Number.isFinite(current) && (current <= 5 || current >= feet))) return profile;
  return { ...(profile ?? {}), maxRange: feet };
}

function rollOptionRules(item) {
  return list(item?.system?.rules).filter((rule) => rule?.key === "RollOption");
}

function itemsOf(actor) {
  const items = actor?.items;
  if (!items) return [];
  if (Array.isArray(items)) return items;
  if (typeof items.values === "function") return [...items.values()];
  return [...items];
}

/** The item whose rule is the "Amp Psi Cantrips" toggle, or null when the actor has none. */
export function ampToggleItem(actor) {
  return itemsOf(actor).find((item) => rollOptionRules(item).some((rule) => rule.option === AMP_OPTION)) ?? null;
}

/** The alternate amps the actor's feats give: [{ id, featId, label }]. */
export function alternateAmps(actor) {
  return itemsOf(actor).flatMap((item) => rollOptionRules(item)
    .filter((rule) => rule.option === ALTERNATE_AMP_OPTION)
    .flatMap((rule) => list(rule.suboptions).map((suboption) => ({
      id: String(suboption?.value ?? slugOf(item)),
      featId: item.id,
      label: item.name ?? String(suboption?.value ?? ""),
    }))));
}

function attackOrSave(action) {
  const traits = list(action?.item?.system?.traits?.value).map(String);
  return traits.includes("attack") || Boolean(action?.saveProfile) || Boolean(systemValue(action?.item?.system?.defense?.save?.statistic));
}

function targetsCreatures(action) {
  const profile = action?.targetingProfile ?? {};
  return profile.area !== true && (profile.enemy === true || profile.ally === true || profile.self !== true);
}

function hasRange(action) {
  const range = Number(action?.targetingProfile?.maxRange ?? action?.targetingProfile?.range);
  return Number.isFinite(range) && range > 5;
}

// What each amp feat asks of the cantrip it replaces the amp of. Unknown feats fit any cantrip.
const ALTERNATE_AMP_FITS = Object.freeze({
  "homing-beacon": (action) => targetsCreatures(action) && attackOrSave(action),
  "remove-presence": (action) => targetsCreatures(action) && attackOrSave(action),
  "whispering-steps": (action) => Number(action?.actionCost) >= 2 && targetsCreatures(action) && attackOrSave(action),
  "shatter-space": (action) => Number(action?.actionCost) >= 2,
  "target-of-psychic-ire": (action) => Number(action?.actionCost) >= 2 && targetsCreatures(action),
  "warp-space": hasRange,
  "mental-balm": (action) => action?.targetingProfile?.enemy !== true,
});

function focusPoints(actor) {
  const value = Number(systemValue(actor?.system?.resources?.focus?.value));
  return Number.isFinite(value) ? value : 0;
}

/**
 * The amps a planned psi cantrip can take: the cantrip's own amp, then each alternate amp it fits.
 * [] for anything else, or when the actor has no "Amp Psi Cantrips" toggle to drive.
 */
export function ampOptionsFor(actor, action) {
  if (!isPsiCantrip(action?.item) || !ampToggleItem(actor)) return [];
  const own = { id: DEFAULT_AMP, label: t("Psi.AmpDefault", "Amp") };
  const alternates = alternateAmps(actor).filter((amp) => (ALTERNATE_AMP_FITS[amp.id] ?? (() => true))(action));
  return [own, ...alternates.map((amp) => ({ id: amp.id, featId: amp.featId, label: amp.label }))];
}

export function ampFocusResource(actor) {
  const focus = actor?.system?.resources?.focus;
  const max = Number(systemValue(focus?.max));
  return { type: "focus", remaining: focusPoints(actor), max: Number.isFinite(max) ? max : null };
}

export function ampLabel(amp, options = []) {
  if (!amp) return t("Psi.AmpOff", "No amp");
  if (amp === DEFAULT_AMP) return t("Psi.Amped", "Amped");
  return options.find((option) => option.id === amp)?.label ?? amp;
}

/** The next amp in the cycle Off -> Amp -> each alternate -> Off. */
export function nextAmp(current, options = []) {
  const ids = [null, ...options.map((option) => option.id)];
  const index = ids.indexOf(current ?? null);
  return ids[(index + 1) % ids.length];
}

function optionOn(actor, option) {
  return actor?.rollOptions?.all?.[option] === true;
}

async function toggle(actor, option, itemId, value, suboption) {
  if (!itemId || typeof actor?.toggleRollOption !== "function") return;
  await actor.toggleRollOption("all", option, itemId, value, suboption);
}

/**
 * The actor's one "alternate-amp" toggle. The amp feats' rules are mergeable: PF2e folds them into a
 * single toggle (owned by one of the feats) with each feat as a suboption, so it is switched as one,
 * never per feat. Seen live on PF2e 8.7.2.
 */
function alternateAmpToggle(actor) {
  const domains = Object.values(actor?.synthetics?.toggles ?? {});
  const found = domains.flatMap((domain) => Object.values(domain ?? {}))
    .find((entry) => entry?.option === ALTERNATE_AMP_OPTION);
  if (!found) return null;
  return {
    itemId: found.itemId,
    checked: found.checked === true,
    selected: list(found.suboptions).find((entry) => entry?.selected)?.value ?? null,
  };
}

/**
 * Sets the actor's amp toggles for one cast (`amp` null for an unamped cast) and returns a function
 * that puts them back. The toggles live on the actor, so a cast with the sheet's Amp box ticked
 * would otherwise be amped (and cost a Focus Point) whatever the plan said.
 */
export async function applyAmpForCast(actor, amp) {
  const ampItem = ampToggleItem(actor);
  if (!ampItem) return async () => {};
  const before = { amp: optionOn(actor, AMP_OPTION), alternate: alternateAmpToggle(actor) };
  const wantAmp = Boolean(amp);
  const wantAlternate = wantAmp && amp !== DEFAULT_AMP ? amp : null;
  if (before.amp !== wantAmp) await toggle(actor, AMP_OPTION, ampItem.id, wantAmp);
  // Read again: the alternate toggle is disabled until "amp-spell" is on.
  const alternate = alternateAmpToggle(actor);
  if (alternate && wantAlternate && !(alternate.checked && alternate.selected === wantAlternate)) {
    await toggle(actor, ALTERNATE_AMP_OPTION, alternate.itemId, true, wantAlternate);
  } else if (alternate && !wantAlternate && alternate.checked) {
    await toggle(actor, ALTERNATE_AMP_OPTION, alternate.itemId, false, alternate.selected ?? undefined);
  }
  return async () => {
    // The alternate first, while "amp-spell" still leaves it enabled.
    const now = alternateAmpToggle(actor);
    const was = before.alternate;
    if (now && was && (now.checked !== was.checked || (was.checked && now.selected !== was.selected))) {
      await toggle(actor, ALTERNATE_AMP_OPTION, now.itemId, was.checked, was.selected ?? undefined);
    }
    if (optionOn(actor, AMP_OPTION) !== before.amp) await toggle(actor, AMP_OPTION, ampItem.id, before.amp);
  };
}
