// A creature's reactions, read once per actor and kept until its items change.

import { collectionValues } from "../foundry-data.js";
import { readActionCost } from "../readers/item-action-reader.js";
import { readTrigger, slugify } from "../readers/action/reader.js";
import { isDnd5e } from "../system.js";
import { dnd5eActorReactions } from "../systems/dnd5e/reaction-prompts.js";
import { DEFAULT_AMP, ampToggleItem, isPsiCantrip } from "../readers/psi-cantrips.js";
import { t } from "../i18n.js";

const cache = new Map();
const REACTION_ITEM_TYPES = new Set(["action", "feat"]);

function actorKey(actor) {
  return actor?.uuid ?? actor?.id ?? null;
}

function isReaction(item) {
  if (!REACTION_ITEM_TYPES.has(item?.type)) return false;
  const cost = readActionCost(item);
  return cost?.type === "reaction" || cost?.actionCost === "reaction";
}

// Psi cantrips whose amp lets them be cast as a reaction (amped guidance), keyed by spell slug to
// the reaction rule's slug.
const PSI_REACTION_AMPS = new Map([["guidance", "amped-guidance"]]);

function psiReactionAmps(actor) {
  if (!ampToggleItem(actor)) return [];
  return collectionValues(actor?.itemTypes?.spell ?? []).filter(isPsiCantrip).flatMap((item) => {
    const slug = PSI_REACTION_AMPS.get(slugify(item.slug ?? item.system?.slug ?? item.name ?? ""));
    if (!slug) return [];
    return [{
      id: item.id,
      slug,
      name: t("Psi.AmpedName", "{name} (Amped)", { name: item.name ?? "" }),
      item,
      trigger: "",
      traits: Array.isArray(item.system?.traits?.value) ? item.system.traits.value.map(String) : [],
      psiAmp: DEFAULT_AMP,
    }];
  });
}

function readReactions(actor) {
  if (isDnd5e()) return dnd5eActorReactions(actor);
  return [...collectionValues(actor?.items).filter(isReaction).map((item) => ({
    id: item.id,
    // PF2e leaves most compendium slugs empty and derives them from the name.
    slug: slugify(item.slug ?? item.system?.slug ?? item.name ?? ""),
    name: item.name ?? "",
    item,
    trigger: readTrigger(item),
    traits: Array.isArray(item.system?.traits?.value) ? item.system.traits.value.map(String) : [],
  })), ...psiReactionAmps(actor)];
}

export function actorReactions(actor) {
  const key = actorKey(actor);
  if (!key) return readReactions(actor);
  if (!cache.has(key)) cache.set(key, readReactions(actor));
  return cache.get(key);
}

// Forget one actor's reactions (its items changed), or everyone's.
export function clearReactionCache(actor = null) {
  const key = actorKey(actor);
  if (key) cache.delete(key);
  else cache.clear();
}
