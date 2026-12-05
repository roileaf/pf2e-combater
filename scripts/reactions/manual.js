// The reactions list: every reaction a creature has, as one card, for the triggers nothing in
// Foundry can see (falling, a creature speaking, anything the GM narrates). It is the same card the
// trigger engine posts, asked for by hand: Use rolls or posts the reaction and spends it.

import { MODULE_ID } from "../constants.js";
import { t } from "../i18n.js";
import { reactionBlock } from "../rules/reaction-block.js";
import { reactionUsed } from "../state/turn-controls.js";
import { actorReactions } from "./catalog.js";
import { liveStamp } from "./events.js";
import { reactionStrikes } from "./matcher.js";
import { ruleFor } from "./rules.js";

const VIDEO = /\.(?:webm|mp4|m4v|ogv)(?:\?|$)/i;

/**
 * The card flag listing `reactions` for one combatant. `strikesFor(actor)` gives the melee Strikes a
 * Strike reaction could be made with; `targetTokenId` is who the reader is targeting, if anyone.
 */
export function reactionListFlag({ combat, combatant, reactions, strikesFor = () => [], targetTokenId = null, name = "", img = "", now = Date.now() } = {}) {
  if (!combat?.id || !combatant?.id || !reactions?.length) return null;
  const actor = combatant.actor ?? null;
  const stamp = liveStamp(combat);
  const who = name || combatant.name || actor?.name || "";
  return {
    eventId: `list:${combatant.id}:${now}`,
    combatId: combat.id,
    stamp,
    actionKey: `${stamp}|${combatant.tokenId ?? combatant.actorId ?? combatant.id}|list:${now}`,
    round: combat.started ? combat.round ?? null : null,
    manual: true,
    sentence: t("Reactions.SentenceList", "{name}'s reactions.", { name: who }),
    rows: [{
      combatantId: combatant.id,
      actorId: actor?.id ?? combatant.actorId ?? null,
      tokenId: combatant.tokenId ?? combatant.token?.id ?? null,
      name: who,
      img,
      state: "pending",
      options: reactions.map((reaction) => {
        const strike = ruleFor(reaction.slug, reaction.name)?.strike === true;
        const strikes = strike ? strikesFor(actor) : [];
        return {
          reactionId: reaction.id,
          slug: reaction.slug,
          name: reaction.name,
          confidence: "certain",
          listed: true,
          note: "",
          triggerText: reaction.trigger ?? "",
          strikes,
          strikeTargetTokenId: strikes.length ? targetTokenId : null,
          castTargetTokenId: null,
          psiAmp: reaction.psiAmp ?? null,
        };
      }),
    }],
  };
}

/** Why this creature cannot be shown a reactions list right now, or "" when it can. */
export function reactionListBlock({ combatant, reactions, used = false, block = null } = {}) {
  if (!combatant) return t("Reactions.ListNoCombatant", "Only a creature in an encounter has a reaction to use.");
  if (!reactions?.length) return t("Reactions.ListNone", "{name} has no reactions.", { name: combatant.name ?? "" });
  if (used) return t("Reactions.ListUsed", "{name} has already used their reaction.", { name: combatant.name ?? "" });
  if (block) return t("Reactions.ListBlocked", "{name} cannot use reactions ({reason}).", { name: combatant.name ?? "", reason: block.name ?? block.slug ?? "" });
  return "";
}

function portrait(combatant) {
  const candidates = [combatant?.actor?.img, combatant?.token?.texture?.src, combatant?.img];
  return candidates.find((src) => typeof src === "string" && src && !VIDEO.test(src)) ?? "";
}

/** Posts the list for `combatant`, whispered to whoever asked. Throws with the reason when it cannot. */
export async function postReactionList(combatant) {
  const game = globalThis.game;
  const combat = combatant?.parent ?? combatant?.combat ?? game?.combat ?? null;
  const actor = combatant?.actor ?? null;
  const reactions = actor ? actorReactions(actor) : [];
  const reason = reactionListBlock({ combatant, reactions, used: combatant ? reactionUsed(combatant) : false, block: actor ? reactionBlock(actor) : null });
  if (reason) throw Error(reason);
  const targets = [...(game?.user?.targets ?? [])];
  const flag = reactionListFlag({
    combat,
    combatant,
    reactions,
    strikesFor: (who) => reactionStrikes(who, () => true),
    targetTokenId: targets.length === 1 ? targets[0].id : null,
    img: portrait(combatant),
  });
  if (!flag) return null;
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  return globalThis.ChatMessage.create({
    content: `<div class="pf2e-combater-reaction-card"><p>${escape(flag.sentence)}</p></div>`,
    whisper: [game.user.id],
    speaker: { alias: t("Reactions.CardSpeaker", "Reaction") },
    flags: { [MODULE_ID]: { reactionPrompt: flag } },
  });
}
