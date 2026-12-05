// From matches to chat cards: who is told what.
//
// One card per trigger per set of recipients. A player-owned creature's card goes to its owners;
// every GM-run creature that can answer the same trigger shares one GM card. A player is never told
// more than they could see: a private roll loses its outcome and notes, and a trigger they could
// not perceive at all sends them nothing.

import { MODULE_ID } from "../constants.js";
import { t } from "../i18n.js";
import { EVENT_KIND, actionKey } from "./events.js";

export const PERCEIVE = Object.freeze({ FULL: "full", REDACTED: "redacted", NONE: "none" });
const PERCEIVE_RANK = { [PERCEIVE.FULL]: 2, [PERCEIVE.REDACTED]: 1, [PERCEIVE.NONE]: 0 };

function strikeSentence(event, name, target) {
  if (!target) return t("Reactions.SentenceAttacks", "{name} attacks.", { name });
  switch (event.outcome) {
    case "criticalSuccess": return t("Reactions.SentenceCriticallyHits", "{name} critically hits {target}.", { name, target });
    case "success": return t("Reactions.SentenceHits", "{name} hits {target}.", { name, target });
    case "failure": return t("Reactions.SentenceMisses", "{name} misses {target}.", { name, target });
    case "criticalFailure": return t("Reactions.SentenceCriticallyMisses", "{name} critically misses {target}.", { name, target });
    default: return t("Reactions.SentenceAttacksTarget", "{name} attacks {target}.", { name, target });
  }
}

/**
 * What happened, in one plain sentence. `redacted` drops anything read off a roll the reader could
 * not see.
 */
export function eventSentence(event, { name = "", target = "", redacted = false } = {}) {
  const who = name || t("Reactions.SomeCreature", "A creature");
  switch (event.kind) {
    case EVENT_KIND.MOVE:
      return event.moveNear
        ? t("Reactions.SentenceMoveNear", "{name} moves nearby.", { name: who })
        : t("Reactions.SentenceMove", "{name} moves out of reach.", { name: who });
    case EVENT_KIND.TURN_START:
      return t("Reactions.SentenceTurnStart", "{name}'s turn begins.", { name: who });
    case EVENT_KIND.TURN_END:
      return t("Reactions.SentenceTurnEnd", "{name}'s turn ends.", { name: who });
    case EVENT_KIND.INITIATIVE:
      return t("Reactions.SentenceInitiative", "{name} rolls initiative.", { name: who });
    case EVENT_KIND.CONDITION:
      if (event.lost) return t("Reactions.SentenceConditionLost", "{target} is no longer {condition}.", { target: target || who, condition: event.itemName ?? "" });
      return t("Reactions.SentenceCondition", "{target} becomes {condition}.", { target: target || who, condition: event.itemName ?? "" });
    case EVENT_KIND.SKILL_CHECK:
      if (redacted) return t("Reactions.SentenceCheckRedacted", "{name} attempts a check.", { name: who });
      if (["failure", "criticalFailure"].includes(event.outcome)) return t("Reactions.SentenceCheckFails", "{name} fails a check.", { name: who });
      return ["success", "criticalSuccess"].includes(event.outcome)
        ? t("Reactions.SentenceCheckSucceeds", "{name} succeeds at a check.", { name: who })
        : t("Reactions.SentenceCheck", "{name} attempts a check.", { name: who });
    case EVENT_KIND.STRIKE:
      if (redacted) {
        return target
          ? t("Reactions.SentenceAttackedRedacted", "{target} is attacked.", { target })
          : t("Reactions.SentenceAttackRedacted", "A creature attacks.");
      }
      return strikeSentence(event, who, target);
    case EVENT_KIND.DAMAGE_ROLL:
      if (redacted || event.amount === null) {
        return target
          ? t("Reactions.SentenceDamageRedacted", "{target} is about to take damage.", { target })
          : t("Reactions.SentenceDamageAnyRedacted", "Damage is about to be dealt.");
      }
      return target
        ? t("Reactions.SentenceDamage", "{name} is about to deal {amount} damage to {target}.", { name: who, amount: event.amount, target })
        : t("Reactions.SentenceDamageAny", "{name} is about to deal {amount} damage.", { name: who, amount: event.amount });
    case EVENT_KIND.DAMAGE_TAKEN:
      return t("Reactions.SentenceDamageTaken", "{target} takes damage.", { target: target || who });
    case EVENT_KIND.SPELL_CAST:
      if (redacted || !event.itemName) return t("Reactions.SentenceSpellRedacted", "{name} casts a spell.", { name: redacted ? t("Reactions.SomeCreature", "A creature") : who });
      return t("Reactions.SentenceSpell", "{name} casts {spell}.", { name: who, spell: event.itemName });
    case EVENT_KIND.PERCEPTION:
      if (redacted) return t("Reactions.SentencePerceptionRedacted", "{name} attempts a Perception check.", { name: who });
      return ["failure", "criticalFailure"].includes(event.outcome)
        ? t("Reactions.SentencePerceptionFails", "{name} fails a Perception check.", { name: who })
        : t("Reactions.SentencePerception", "{name} attempts a Perception check.", { name: who });
    case EVENT_KIND.SAVE:
      if (redacted) return t("Reactions.SentenceSaveRedacted", "{name} attempts a saving throw.", { name: who });
      return ["failure", "criticalFailure"].includes(event.outcome)
        ? t("Reactions.SentenceSaveFails", "{name} fails a saving throw.", { name: who })
        : t("Reactions.SentenceSave", "{name} attempts a saving throw.", { name: who });
    default:
      if (redacted || !event.itemName) return t("Reactions.SentenceActionRedacted", "{name} acts.", { name: redacted ? t("Reactions.SomeCreature", "A creature") : who });
      return t("Reactions.SentenceAction", "{name} uses {action}.", { name: who, action: event.itemName });
  }
}

/**
 * Card specs for one event.
 *
 * deps:
 *   ownersOf(combatantId) -> ids of the active players who own that creature
 *   gmIds                 -> ids of the active GMs
 *   mode                  -> "all" | "players"
 *   perceive(userId)      -> PERCEIVE level for that player (GMs always see everything)
 *   nameFor(ref, userId)  -> the name that user knows the creature by ({ tokenId, actorId })
 *   rowInfo(combatantId)  -> { name, img }
 *   round                 -> the combat round, for the header
 */
export function promptSpecs(event, matches, deps = {}) {
  const gmIds = [...(deps.gmIds ?? [])];
  const ownersOf = deps.ownersOf ?? (() => []);
  const perceive = deps.perceive ?? (() => PERCEIVE.FULL);
  const nameFor = deps.nameFor ?? (() => "");
  const rowInfo = deps.rowInfo ?? (() => ({}));

  // One row per creature, its reactions in match order (certain ones first).
  const rows = new Map();
  for (const match of matches ?? []) {
    if (!rows.has(match.combatantId)) {
      rows.set(match.combatantId, { combatantId: match.combatantId, actorId: match.actorId, tokenId: match.tokenId, options: [] });
    }
    rows.get(match.combatantId).options.push(match);
  }

  const groups = new Map();
  for (const row of rows.values()) {
    const owners = [...new Set(ownersOf(row.combatantId))].toSorted();
    const key = owners.length ? owners.join(",") : "gm";
    if (!groups.has(key)) groups.set(key, { owners, rows: [] });
    groups.get(key).rows.push(row);
  }

  const specs = [];
  for (const group of groups.values()) {
    const gmCard = !group.owners.length;
    if (gmCard && (deps.mode === "players" || !gmIds.length)) continue;
    const level = gmCard
      ? PERCEIVE.FULL
      : group.owners.map((id) => perceive(id)).toSorted((left, right) => PERCEIVE_RANK[left] - PERCEIVE_RANK[right])[0];
    if (level === PERCEIVE.NONE) continue;
    const redacted = level === PERCEIVE.REDACTED;
    const reader = gmCard ? gmIds[0] : group.owners[0];
    const sentence = eventSentence(event, {
      name: event.source?.tokenId || event.source?.actorId ? nameFor(event.source, reader) : "",
      target: event.targets[0] ? nameFor(event.targets[0], reader) : "",
      redacted,
    });
    specs.push({
      whisper: gmCard ? gmIds : group.owners,
      gmCard,
      flag: {
        eventId: event.id,
        combatId: event.combatId,
        stamp: event.stamp,
        actionKey: actionKey(event),
        round: deps.round ?? null,
        sentence,
        rows: group.rows.map((row) => {
          const info = rowInfo(row.combatantId) ?? {};
          const options = row.options.toSorted((left, right) => Number(left.confidence !== "certain") - Number(right.confidence !== "certain"));
          return {
            combatantId: row.combatantId,
            actorId: row.actorId,
            tokenId: row.tokenId,
            name: info.name ?? "",
            img: info.img ?? "",
            state: "pending",
            options: options.map((option) => ({
              reactionId: option.reactionId,
              slug: option.slug,
              name: option.name,
              confidence: option.confidence,
              note: redacted ? "" : option.note ?? "",
              triggerText: option.triggerText ?? "",
              strikes: option.strikes ?? [],
              strikeTargetTokenId: option.strikeTargetTokenId ?? null,
              castTargetTokenId: option.castTargetTokenId ?? null,
              psiAmp: option.psiAmp ?? null,
            })),
          };
        }),
      },
    });
  }
  return specs;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

// GM only. The card's body is drawn from the flag when it renders (see card.js); the stored content
// is the plain sentence, for chat exports and for clients without the module's renderer.
export async function createPromptMessages(specs) {
  const ChatMessage = globalThis.ChatMessage;
  if (!ChatMessage?.create || !specs?.length) return [];
  const created = [];
  for (const spec of specs) {
    const message = await ChatMessage.create({
      content: `<div class="pf2e-combater-reaction-card"><p>${escapeHtml(spec.flag.sentence)}</p></div>`,
      whisper: spec.whisper,
      speaker: { alias: t("Reactions.CardSpeaker", "Reaction") },
      flags: { [MODULE_ID]: { reactionPrompt: spec.flag } },
    });
    if (message) created.push(message);
  }
  return created;
}
