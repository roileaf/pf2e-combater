// D&D 5e action reader and scorer. Turns an actor's item activities (weapon attacks, spells,
// features, consumables) plus the basic combat actions (Move, Dash, Dodge, Disengage) into the
// candidate shape the panel, browser and planner share with PF2e.
//
// Scoring here is deliberately plain: expected damage against the best target in reach, healing
// for the most hurt ally, and a few defensive heuristics. It replaces PF2e's scorer on dnd5e.

import { canAttackTarget, contextAllies, contextEnemies } from "../../engine/target-pool.js";
import { scoredAreaPlacement } from "../../engine/scoring/area.js";
import { contextActorDocument } from "../../engine/actor-context.js";
import { collectionValues } from "../../foundry-data.js";
import { t } from "../../i18n.js";
import { tacticPersonalityAdjustment } from "../../rules/tactic-personality.js";
import { dnd5eClassTacticAdjustment } from "./tactics.js";
import { damageMultiplier, estimatedCr, expectedDefenses, studyCandidate } from "./intel.js";
import { readIntelLedger } from "../../rules/intel-ledger.js";
import { componentEnabled } from "../../settings.js";
import { dnd5eFlankingMode, flankedCritChance, flankedHitChance, flankingAlly, flankingReason, flankMoveCandidates } from "./flanking.js";
import { opportunityAttackCandidate, reactionAcBonus, reactionKind, reactionTriggerText, scoreDnd5eReaction } from "./reactions.js";
import { dnd5eConcentration } from "./economy.js";
import { isDying } from "./economy.js";
import { activationCost, BONUS_COST, isImmobilized, isIncapacitated, LEGENDARY_COST, legendaryPoints, legendaryPointsLeft, REACTION_COST } from "./economy.js";
import { extraAttackCount, isActionSurgeItem, isMultiattackItem, linkedAttackWeapon, multiattackSequence } from "./multiattack.js";

export const DND5E_SOURCE = "dnd5e-activity";
export const DND5E_GENERIC_SOURCE = "dnd5e-generic";

const MELEE_REACH = 5;
const BLOCKED_SCORE = -1000;
const POINTS_PER_HP = 10;

// --- Small readers -------------------------------------------------------------------------------

function slugify(value) {
  return String(value ?? "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function numeric(value, fallback = null) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

// "1d8 + 3", "2d6", "1d4+1" -> average roll.
export function averageFormula(formula) {
  const text = String(formula ?? "").replace(/\s+/g, "");
  if (!text) return 0;
  let total = 0;
  let rest = text;
  for (const [match, count, faces] of text.matchAll(/(\d*)d(\d+)/gi)) {
    total += (Number(count) || 1) * (Number(faces) + 1) / 2;
    rest = rest.replace(match, "");
  }
  for (const [, sign, value] of rest.matchAll(/([+-])(\d+)/g)) total += sign === "-" ? -Number(value) : Number(value);
  const bare = /^(\d+)$/.exec(rest);
  if (bare) total += Number(bare[1]);
  return Math.max(0, total);
}

function activityFormulas(activity) {
  const labels = activity?.labels?.damages;
  if (Array.isArray(labels) && labels.length) return labels.map((entry) => entry?.formula).filter(Boolean);
  const parts = activity?.damage?.parts ?? [];
  return collectionValues(parts).map((part) => part?.formula ?? (part?.number && part?.denomination ? `${part.number}d${part.denomination}${part.bonus ? `+${part.bonus}` : ""}` : null)).filter(Boolean);
}

export function averageActivityAmount(activity) {
  if (activity?.type === "heal") {
    const formula = activity?.labels?.damages?.[0]?.formula ?? activity?.healing?.formula;
    return averageFormula(formula);
  }
  return activityFormulas(activity).reduce((sum, formula) => sum + averageFormula(formula), 0);
}

function attackBonus(activity) {
  const label = String(activity?.labels?.toHit ?? "").replace(/\s+/g, "");
  return numeric(label.replace(/^\+/, ""), 0);
}

function saveDc(activity) {
  return numeric(activity?.save?.dc?.value, null) ?? numeric(/DC\s*(\d+)/i.exec(String(activity?.labels?.save ?? ""))?.[1], null);
}

function saveAbilities(activity) {
  const raw = activity?.save?.ability;
  if (!raw) return [];
  return raw instanceof Set ? [...raw] : Array.isArray(raw) ? raw : [raw];
}

// Chance that a d20 + bonus meets the target number (natural 1 misses, natural 20 hits).
function d20Chance(bonus, target) {
  const need = target - bonus;
  return Math.min(0.95, Math.max(0.05, (21 - need) / 20));
}

export function hitChance(bonus, ac) {
  return d20Chance(bonus, Number(ac) || 10);
}

// Chance the target FAILS a save of this DC.
export function saveFailChance(dc, saveBonus) {
  return 1 - d20Chance(Number(saveBonus) || 0, Number(dc) || 10);
}

// AC and saves: the board entry's (the sheet for the GM, what the party knows for a player), else
// the typical value for the creature's apparent challenge.
function targetAc(target, context = null) {
  const known = numeric(target?.ac ?? target?.defenses?.ac ?? target?.actor?.system?.attributes?.ac?.value ?? target?.actor?.document?.system?.attributes?.ac?.value, null);
  return known ?? expectedDefenses(estimatedCr(context, target)).ac;
}

function targetSaveBonus(target, ability, context = null) {
  if (Number.isFinite(Number(target?.saves?.[ability]))) return Number(target.saves[ability]);
  const actor = target?.actor?.document ?? target?.actor ?? target?.token?.actor ?? null;
  const save = actor?.system?.abilities?.[ability]?.save;
  return numeric(save?.value ?? save, null) ?? expectedDefenses(estimatedCr(context, target)).save;
}

function targetHp(target) {
  const actor = target?.actor ?? target?.token?.actor ?? null;
  return numeric(actor?.system?.attributes?.hp?.value, null);
}

function hpPercent(entry) {
  return numeric(entry?.hpPercent ?? entry?.hp?.percent, 1);
}

// --- Range ----------------------------------------------------------------------------------------

// Normal range for an activity in feet: reach for melee, the short increment for ranged weapons,
// the spell's range for spells. Self/touch -> 0 / reach.
export function activityRange(item, activity) {
  const units = String(activity?.range?.units ?? item?.system?.range?.units ?? "").toLowerCase();
  // A self-centered area (a 15-foot cone, a 10-foot aura) reaches as far as the area does.
  if (units === "self") return areaOf(activity)?.size ?? 0;
  if (units === "touch") return MELEE_REACH;
  const attackType = activity?.attack?.type?.value;
  if (item?.type === "weapon") {
    const reach = numeric(item.system?.range?.reach ?? activity?.range?.reach, null);
    if (attackType === "melee") return reach ?? MELEE_REACH;
    return numeric(item.system?.range?.value, null) ?? numeric(activity?.range?.value, MELEE_REACH);
  }
  if (attackType === "melee") return numeric(activity?.range?.reach, MELEE_REACH) ?? MELEE_REACH;
  if (units === "ft") return numeric(activity?.range?.value, MELEE_REACH);
  if (units === "mi") return 5280 * (numeric(activity?.range?.value, 1) ?? 1);
  return numeric(activity?.range?.value, MELEE_REACH) ?? MELEE_REACH;
}

function areaOf(activity) {
  const template = activity?.target?.template;
  const type = String(template?.type ?? "");
  if (!type) return null;
  return { type, size: numeric(template?.size, 5) };
}

// --- Availability ---------------------------------------------------------------------------------

function spellSlotsAvailable(actor, level) {
  const spells = actor?.system?.spells ?? {};
  return Object.values(spells).some((slot) => numeric(slot?.value, 0) > 0
    && numeric(slot?.level, 0) >= level && numeric(slot?.max, 0) > 0);
}

function spellAvailability(actor, item) {
  const level = numeric(item.system?.level, 0);
  const method = String(item.system?.method ?? item.system?.preparation?.mode ?? "spell");
  const prepared = numeric(item.system?.prepared ?? item.system?.preparation?.prepared, 1);
  if (method === "spell" && level > 0 && prepared === 0) {
    return { available: false, reason: t("Dnd5e.Unprepared", "Not prepared.") };
  }
  if (level === 0 || ["innate", "atwill", "ritual"].includes(method)) return { available: true, reason: "" };
  if (!spellSlotsAvailable(actor, level)) {
    return { available: false, reason: t("Dnd5e.NoSlots", "No spell slots of level {level} or higher left.", { level }) };
  }
  return { available: true, reason: "" };
}

function usesAvailability(item, activity) {
  for (const uses of [activity?.uses, item?.system?.uses]) {
    const max = numeric(uses?.max, 0);
    if (max > 0 && numeric(uses?.value, max) <= 0) return { available: false, reason: t("Dnd5e.NoUses", "No uses left.") };
  }
  const recharge = item?.system?.uses?.recovery?.find?.((entry) => entry?.period === "recharge");
  if (recharge && item.system?.uses?.value === 0) return { available: false, reason: t("Dnd5e.Recharging", "Recharging.") };
  return { available: true, reason: "" };
}

function weaponReady(item) {
  if (item?.type !== "weapon") return true;
  return item.system?.equipped !== false;
}

// --- Roles ----------------------------------------------------------------------------------------

const DEFENSIVE_UTILITY = /\b(shield|mage armor|shield of faith|sanctuary|protection|bless|blur|mirror image|haste)\b/i;

function activityRole(item, activity) {
  const type = activity?.type;
  if (type === "heal") return "healing";
  if (type === "attack") return "damage";
  if (type === "save") {
    if (activityFormulas(activity).length) return "save-damage";
    // A save that targets an object or a space (Light) isn't a debuff on a creature.
    return ["object", "space"].includes(String(activity?.target?.affects?.type ?? "")) ? "utility" : "debuff";
  }
  if (type === "damage") return activityFormulas(activity).length ? "damage" : "utility";
  if (type === "summon") return "summon";
  if (type === "utility" && DEFENSIVE_UTILITY.test(item?.name ?? "")) return "buff";
  return "utility";
}

// dnd5e template shape -> the area type the shared placement code understands.
function sharedAreaType(shape, fromSelf) {
  if (shape === "cone") return "cone";
  if (["line", "wall"].includes(shape)) return "line";
  if (["cube", "square"].includes(shape)) return "cube";
  // sphere, radius, cylinder, circle: an emanation around the creature, else a burst where aimed.
  return fromSelf ? "emanation" : "burst";
}

function targetingFor(item, activity, role, range) {
  const affects = String(activity?.target?.affects?.type ?? "");
  const units = String(activity?.range?.units ?? "").toLowerCase();
  const area = areaOf(activity);
  const self = affects === "self" || (units === "self" && !area);
  const enemy = ["damage", "save-damage", "debuff"].includes(role);
  const ally = ["healing", "buff"].includes(role) && !self;
  return {
    enemy,
    ally,
    self,
    area: Boolean(area),
    areaShape: area?.type ?? null,
    areaSize: area?.size ?? null,
    // The shared area geometry's vocabulary: type and distance (radius, length or side).
    ...(area ? { type: sharedAreaType(area.type, units === "self"), distance: area.size } : {}),
    // A 5e cone is as wide at its end as it is long: about 53 degrees, not PF2e's 90.
    ...(area?.type === "cone" ? { angle: 53.13 } : {}),
    // Spirit Guardians and the like spare the creatures the caster chooses: allies inside don't count.
    ...(area && /\b(designate any number of creatures|creatures of your choice|choose any number of creatures)\b/i.test(String(item?.system?.description?.value ?? "")) ? { enemiesOnly: true } : {}),
    // A cone, line or cube "from self" starts at the caster's edge; only spheres and radii center on it.
    selfCentered: Boolean(area) && units === "self" && !["cone", "line", "cube", "square"].includes(area.type),
    ...(area && units === "self" && ["cube", "square"].includes(area.type) ? { cubeFromSelf: true } : {}),
    maxRange: range,
    targetCount: numeric(activity?.target?.affects?.count, area ? null : 1),
  };
}

// --- Target choice and score ----------------------------------------------------------------------

function inRange(entry, range) {
  const distance = numeric(entry?.distance, Infinity);
  return distance <= Math.max(range, MELEE_REACH);
}

// Each attack the step makes: Extra Attack repeats the weapon, a Multiattack lists its own.
function attackProfileOf(candidate) {
  const profile = candidate.dnd5e?.attackProfile;
  if (Array.isArray(profile) && profile.length) return profile;
  return Array.from({ length: candidate.dnd5e?.attacksPerAction ?? 1 }, () => ({ bonus: candidate.dnd5e.attackBonus, average: candidate.averageDamage }));
}

// Long range of a ranged weapon (feet), or null.
function longRangeOf(item, activity) {
  if (item?.type !== "weapon" || activity?.attack?.type?.value !== "ranged") return null;
  const long = numeric(item.system?.range?.long ?? activity?.range?.long, null);
  return long && long > activityRange(item, activity) ? long : null;
}

// Disadvantage on a ranged attack: a hostile creature within 5 feet that can act, or a target past
// the weapon's normal range (out to its long range). Returns the reason, or "".
function rangedDisadvantage(candidate, enemy, context) {
  if (!candidate.isRanged || candidate.activityType !== "attack") return "";
  const adjacent = contextEnemies(context).filter(canAttackTarget).filter((entry) => hpPercent(entry) > 0
    && numeric(entry?.distance, Infinity) <= MELEE_REACH
    && !(entry?.conditions?.slugs ?? []).some((slug) => ["incapacitated", "stunned", "paralyzed", "unconscious", "petrified"].includes(slug)));
  if (adjacent.length) return t("Dnd5e.DisadvantageAdjacent", "Disadvantage: {name} is within 5 feet.", { name: adjacent[0].name });
  const short = numeric(candidate.targetingProfile?.maxRange, MELEE_REACH);
  if (candidate.dnd5e?.longRange && numeric(enemy?.distance, 0) > Math.max(short, MELEE_REACH)) {
    return t("Dnd5e.DisadvantageLongRange", "Disadvantage: {name} is past normal range.", { name: enemy?.name ?? "" });
  }
  return "";
}

function scoreAttack(candidate, enemies, context = null) {
  const attacks = attackProfileOf(candidate);
  // Flanking (optional rule): melee attacks against an enemy an ally flanks from the other side.
  const mode = context && candidate.activityType === "attack" && !candidate.isRanged ? dnd5eFlankingMode() : "off";
  let best = null;
  for (const enemy of enemies) {
    const ac = targetAc(enemy, context);
    const ally = mode !== "off" ? flankingAlly(context, enemy) : null;
    const defense = damageMultiplier(enemy, candidate.dnd5e?.damageTypes, { properties: candidate.dnd5e?.damageProperties });
    const disadvantage = context ? rangedDisadvantage(candidate, enemy, context) : "";
    const flank = ally ? mode : "off";
    // Disadvantage: both d20s must hit (and a critical needs two natural 20s).
    const roll = (chance) => (disadvantage ? chance * chance : flankedHitChance(chance, flank));
    // A critical doubles the dice; approximate as +half the average on a natural 20.
    const crit = disadvantage ? 0.0025 : flankedCritChance(flank);
    const expected = defense.multiplier * attacks.reduce((sum, attack) => sum + attack.average * (roll(hitChance(attack.bonus, ac)) + crit * 0.5), 0);
    const chance = roll(hitChance(attacks[0].bonus, ac));
    const hp = targetHp(enemy);
    const kill = hp !== null && hp > 0 && expected >= hp ? 15 : 0;
    const finisher = (1 - hpPercent(enemy)) * 10;
    const score = expected * POINTS_PER_HP + kill + finisher;
    if (!best || score > best.score) best = { enemy, score, chance, expected, attacks: attacks.length, flank: ally && !disadvantage ? flankingReason(enemy, ally, flank) : "", defenseNote: defense.note, disadvantage };
  }
  return best;
}

// Who an area catches from where the creature stands: the shared placement search picks the aim.
// Null when the board has no positions (tests, scene-less combats).
function areaPlacementFor(candidate, context, enemies) {
  if (!candidate.targetingProfile?.area || !context?.token?.center) return null;
  if (!enemies.every((enemy) => enemy?.center ?? enemy?.token?.center)) return null;
  return scoredAreaPlacement(candidate, context, {
    enemyValues: enemies,
    allyValues: contextAllies(context),
    maxCastRange: candidate.targetingProfile.selfCentered || ["cone", "line"].includes(candidate.targetingProfile.type)
      ? 0 : candidate.targetingProfile.maxRange,
  });
}

function scoreSave(candidate, enemies, context = null) {
  const dc = candidate.dnd5e.saveDc;
  const ability = candidate.dnd5e.saveAbilities[0] ?? "dex";
  const average = candidate.averageDamage;
  const onSave = candidate.dnd5e?.damageOnSave ?? (candidate.role === "save-damage" ? "half" : "none");
  const onSaveShare = onSave === "full" ? 1 : onSave === "none" ? 0 : 0.5;
  const saveOf = (enemy) => targetSaveBonus(enemy, ability, context);
  const expectedOn = (enemy) => {
    const fail = saveFailChance(dc, saveOf(enemy));
    return damageMultiplier(enemy, candidate.dnd5e?.damageTypes, { properties: candidate.dnd5e?.damageProperties }).multiplier * average * (fail + (1 - fail) * onSaveShare);
  };
  const placement = areaPlacementFor(candidate, context, enemies);
  if (placement) {
    if (!placement.enemies.length) return null;
    const caught = placement.enemies;
    const expected = caught.reduce((sum, enemy) => sum + expectedOn(enemy), 0);
    // Friendly fire: allies caught pay the same expected damage, weighted up.
    const friendly = placement.allies.reduce((sum, ally) => sum + average * 0.6, 0);
    const control = candidate.role === "debuff" ? caught.reduce((sum, enemy) => sum + 25 * saveFailChance(dc, saveOf(enemy)), 0) : 0;
    const lead = caught[0];
    return {
      enemy: lead,
      score: (expected - friendly * 1.5) * POINTS_PER_HP + control,
      chance: saveFailChance(dc, saveOf(lead)),
      expected,
      areaHits: caught.length,
      alliesHit: placement.allies.length,
      placement,
    };
  }
  const hits = candidate.targetingProfile.area ? Math.max(1, Math.min(enemies.length, areaHitEstimate(candidate))) : 1;
  let best = null;
  for (const enemy of enemies) {
    const fail = saveFailChance(dc, saveOf(enemy));
    const expected = expectedOn(enemy) * hits;
    const controlValue = candidate.role === "debuff" ? 25 * fail : 0;
    const score = expected * POINTS_PER_HP + controlValue + (1 - hpPercent(enemy)) * 6;
    if (!best || score > best.score) best = { enemy, score, chance: fail, expected, defenseNote: damageMultiplier(enemy, candidate.dnd5e?.damageTypes, { properties: candidate.dnd5e?.damageProperties }).note };
  }
  return best;
}

function areaHitEstimate(candidate) {
  const size = numeric(candidate.targetingProfile.areaSize, 5);
  if (size >= 20) return 3;
  if (size >= 15) return 2;
  return 1;
}

// Dead, not dying: a monster or NPC at 0 HP, or anything with the Dead status. Healing can't help.
function isDead(entry) {
  const slugs = entry?.conditions?.slugs ?? [];
  if (slugs.includes("dead")) return true;
  const type = String(entry?.actor?.type ?? entry?.actor?.document?.type ?? entry?.type ?? "");
  return type === "npc" && hpPercent(entry) <= 0;
}

function scoreHealing(candidate, context) {
  const self = contextActorDocument(context, { allowActorFallback: true });
  const pool = [
    ...(candidate.targetingProfile.self ? [] : contextAllies(context)),
    { ...(context?.profile ?? {}), id: context?.token?.id ?? self?.id, name: self?.name, distance: 0, hpPercent: context?.profile?.hp?.percent ?? 1, self: true },
  ].filter((entry) => (inRange(entry, candidate.targetingProfile.maxRange) || entry.self) && !isDead(entry));
  const hurt = pool.filter((entry) => hpPercent(entry) < 0.6)
    .toSorted((left, right) => hpPercent(left) - hpPercent(right))[0];
  if (!hurt) return null;
  // A downed ally (0 HP) is the most urgent heal in 5e: any healing brings them back up.
  const downed = hpPercent(hurt) <= 0 ? 60 : 0;
  const score = candidate.averageDamage * 6 + (1 - hpPercent(hurt)) * 40 + downed;
  return { ally: hurt, score };
}

function resourceCost(candidate) {
  // Legendary points come back every round; recharge abilities are handled on their own.
  if (candidate.actionCost === LEGENDARY_COST || candidate.dnd5e.recharge) return 0;
  const level = candidate.dnd5e.spellLevel;
  if (level === null || level === undefined) return candidate.dnd5e.limitedUses ? 6 : 0;
  return level === 0 ? 0 : 6 * level;
}

function targetReference(entry, type) {
  return entry ? { id: entry.id ?? entry.token?.id ?? null, name: entry.name ?? "", type } : null;
}

// allowApproach: at turn start, an attack with nobody in reach is still priced (against the
// enemies a Move can bring into reach) and flagged needsApproach. When the planner re-scores on a
// projected board, out of reach is out of reach.
export function scoreDnd5eCandidate(context, candidate, { allowApproach = false, asReactionBase = false, tactics = true } = {}) {
  // Action Surge is priced by the turn pass, with the action it buys.
  if (candidate.dnd5e?.actionSurge) {
    return { ...candidate, score: ACTION_SURGE_HELD_SCORE, needsApproach: false, reason: t("Dnd5e.SurgeReason", "Take one more action this turn."), reasons: [t("Dnd5e.SurgeReason", "Take one more action this turn.")] };
  }
  // The actor's tactic profile and class feature timing value the action for this creature.
  if (tactics && !asReactionBase) return withDnd5eTactics(context, scoreDnd5eCandidate(context, candidate, { allowApproach, tactics: false }));
  // A reaction is worth what its trigger makes it worth (an attack it can turn, damage it halves).
  if (candidate.actionCost === REACTION_COST && !asReactionBase) {
    const base = (target) => scoreDnd5eCandidate(target ? { ...context, enemies: [target] } : context, candidate, { asReactionBase: true });
    const plain = base(null);
    const reaction = scoreDnd5eReaction(context, candidate, base);
    return { ...plain, needsApproach: false, ...reaction };
  }
  const enemies = contextEnemies(context).filter(canAttackTarget).filter((entry) => hpPercent(entry) > 0);
  // A ranged weapon reaches out to its long range (at disadvantage past the normal one).
  const range = Math.max(candidate.targetingProfile?.maxRange ?? MELEE_REACH, numeric(candidate.dnd5e?.longRange, 0));
  const reachable = enemies.filter((entry) => inRange(entry, range));
  const speed = numeric(context?.actionTracker?.budget?.movementFeet, null) ?? numeric(context?.profile?.speed, 30);
  const afterMove = enemies.filter((entry) => inRange(entry, range + speed));
  const reasons = [];
  let score = 0;
  let target = null;
  let needsApproach = false;
  let areaPlacement = null;

  switch (candidate.role) {
    case "damage":
    case "save-damage":
    case "debuff": {
      if (!reachable.length && !allowApproach) {
        return { ...candidate, score: BLOCKED_SCORE, reason: t("Dnd5e.OutOfRange", "No enemy within {range} feet.", { range }) };
      }
      // Out of reach: the planner's Move closes on the nearest enemy, so the approach is priced
      // against that enemy (a better target further off would still be out of reach after it).
      const nearest = (list) => list.toSorted((left, right) => numeric(left?.distance, Infinity) - numeric(right?.distance, Infinity)).slice(0, 1);
      const pool = reachable.length ? reachable : afterMove.length ? nearest(afterMove) : nearest(enemies);
      needsApproach = !reachable.length && enemies.length > 0;
      const best = candidate.dnd5e.attackBonus !== null && candidate.activityType === "attack"
        ? scoreAttack(candidate, pool, context)
        : candidate.dnd5e.saveDc !== null ? scoreSave(candidate, pool, reachable.length ? context : null) : scoreAttack({ ...candidate, dnd5e: { ...candidate.dnd5e, attackBonus: 99 } }, pool);
      if (!best) return { ...candidate, score: BLOCKED_SCORE, reason: t("Dnd5e.NoEnemy", "No enemy to target.") };
      areaPlacement = best.placement ?? null;
      score = best.score;
      target = targetReference(best.enemy, "enemy");
      if (candidate.activityType === "attack" && best.attacks > 1) {
        reasons.push(t("Dnd5e.AttacksReason", "{count} attacks at {chance}% to hit {name}, about {damage} damage.", {
          count: best.attacks, chance: Math.round(best.chance * 100), name: best.enemy.name, damage: Math.round(best.expected),
        }));
      } else if (candidate.activityType === "attack") {
        reasons.push(t("Dnd5e.AttackReason", "{chance}% to hit {name}, about {damage} damage.", {
          chance: Math.round(best.chance * 100), name: best.enemy.name, damage: Math.round(best.expected),
        }));
      } else if (candidate.dnd5e.saveDc !== null && best.areaHits) {
        reasons.push(best.areaHits === 1
          ? t("Dnd5e.AreaReasonOne", "Catches {name}, about {damage} damage.", { name: best.enemy.name, damage: Math.round(best.expected) })
          : t("Dnd5e.AreaReason", "Catches {count} enemies, about {damage} damage in all.", { count: best.areaHits, damage: Math.round(best.expected) }));
        if (best.alliesHit) {
          reasons.push(best.alliesHit === 1
            ? t("Dnd5e.AreaAllyOne", "Also catches an ally.")
            : t("Dnd5e.AreaAllies", "Also catches {count} allies.", { count: best.alliesHit }));
        }
      } else if (candidate.dnd5e.saveDc !== null) {
        reasons.push(t("Dnd5e.SaveReason", "{chance}% that {name} fails the save.", { chance: Math.round(best.chance * 100), name: best.enemy.name }));
      } else {
        reasons.push(t("Dnd5e.DamageReason", "About {damage} damage to {name}.", { damage: Math.round(best.expected), name: best.enemy.name }));
      }
      if (best.flank) reasons.push(best.flank);
      if (best.disadvantage) reasons.push(best.disadvantage);
      if (best.defenseNote) reasons.push(best.defenseNote);
      break;
    }
    case "healing": {
      const best = scoreHealing(candidate, context);
      if (!best) return { ...candidate, score: BLOCKED_SCORE, reason: t("Dnd5e.NobodyHurt", "Nobody in range needs healing.") };
      score = best.score;
      target = targetReference(best.ally, best.ally.self ? "self" : "ally");
      reasons.push(t("Dnd5e.HealReason", "Heals {name} for about {amount}.", { name: best.ally.name, amount: Math.round(candidate.averageDamage) }));
      break;
    }
    case "buff": {
      score = enemies.length ? 22 : -100;
      reasons.push(t("Dnd5e.BuffReason", "Strengthens the party for the fight."));
      break;
    }
    case "summon": {
      score = enemies.length ? 18 : -100;
      break;
    }
    default:
      // A utility with no combat effect Combater can read (Thaumaturgy, Light) shouldn't fill a turn.
      score = candidate.actionCost === 0 ? -50 : -10;
  }

  score -= resourceCost(candidate);
  // A recharge ability may not come back for rounds: use it while it's charged.
  if (candidate.dnd5e.recharge && score > 0) {
    score += 12;
    reasons.push(t("Dnd5e.RechargeReason", "Recharge {range}: use it while it's ready.", { range: `${candidate.dnd5e.recharge}${Number(candidate.dnd5e.recharge) < 6 ? "–6" : ""}` }));
  }
  // Concentration: recasting what's already up wastes the slot; a new one ends the old.
  if (candidate.dnd5e.concentration) {
    const concentration = dnd5eConcentration(contextActorDocument(context, { allowActorFallback: true }));
    if (concentration.itemIds.has(candidate.item?.id)) {
      score = Math.min(score, -200);
      reasons.unshift(t("Dnd5e.AlreadyConcentrating", "Already concentrating on {name}.", { name: candidate.item?.name ?? candidate.name }));
    } else if (concentration.active) {
      score -= 25 + (concentration.names.length ? 10 : 0);
      reasons.push(concentration.names.length
        ? t("Dnd5e.EndsConcentrationOn", "Ends your concentration on {name}.", { name: concentration.names.join(", ") })
        : t("Dnd5e.EndsConcentration", "Ends your current concentration."));
    }
  }
  return {
    ...candidate,
    ...(areaPlacement ? {
      activityProfile: {
        ...(candidate.activityProfile ?? {}),
        areaHitCount: areaPlacement.enemies.length,
        areaPlacementCenter: areaPlacement.areaPlacementCenter,
        areaPlacementAimPoint: areaPlacement.areaPlacementAimPoint,
        areaPlacementOptions: areaPlacement.areaPlacementOptions,
      },
    } : {}),
    score,
    needsApproach,
    reason: reasons[0] ?? "",
    reasons,
    ...(target ? { suggestedTarget: target, preferredTarget: target } : {}),
  };
}

// Role/temperament (Brute, Cautious...) and class feature timing (Rage, Hunter's Mark) on top of
// the tactical score. Blocked candidates stay blocked.
export function withDnd5eTactics(context, scored) {
  if (!scored || Number(scored.score) <= -900) return scored;
  const actor = contextActorDocument(context, { allowActorFallback: true });
  const feature = dnd5eClassTacticAdjustment(context, scored, actor);
  const personality = tacticPersonalityAdjustment(context, scored, { role: scored.role });
  const delta = feature.scoreDelta + personality.scoreDelta;
  if (!delta && !feature.reasons.length) return scored;
  const reasons = [...feature.reasons, ...(scored.reasons ?? []), ...personality.reasons];
  return { ...scored, score: Number(scored.score) + delta, reasons, reason: reasons[0] ?? scored.reason ?? "", ...(feature.first ? { bonusFirst: true } : {}) };
}

// --- Candidates -----------------------------------------------------------------------------------

// Combat-relevant item types. Consumables only when they are magic consumables; tools, loot and
// mundane gear are never planned.
const COMBAT_CONSUMABLE_TYPES = new Set(["potion", "scroll", "wand", "rod", "poison"]);

function isCombatItem(item) {
  if (["spell", "feat", "weapon"].includes(item.type)) return true;
  if (item.type === "consumable") return COMBAT_CONSUMABLE_TYPES.has(String(item.system?.type?.value ?? ""));
  if (item.type === "equipment") return item.system?.equipped === true && Boolean(item.system?.attunement || item.system?.properties?.has?.("mgc"));
  return false;
}

// What can carry damage past "nonmagical" resistances: a weapon's magic, silvered and adamantine
// properties; spell damage is magical.
const BYPASS_PROPERTIES = ["mgc", "sil", "ada"];

function damagePropertiesOf(item) {
  const properties = item?.system?.properties;
  const has = (value) => (typeof properties?.has === "function" ? properties.has(value) : Array.isArray(properties) && properties.includes(value));
  const list = BYPASS_PROPERTIES.filter(has);
  if (item?.type === "spell" && !list.includes("mgc")) list.push("mgc");
  // A +1 weapon is magical even when the property wasn't ticked.
  if (item?.type === "weapon" && Number(item?.system?.magicalBonus) > 0 && !list.includes("mgc")) list.push("mgc");
  return list;
}

// The damage types an activity deals ("fire", "slashing"), for resistances.
function damageTypesOf(activity) {
  const types = new Set();
  for (const part of activity?.damage?.parts ?? []) for (const type of part?.types ?? []) types.add(String(type));
  for (const label of activity?.labels?.damages ?? []) if (label?.damageType) types.add(String(label.damageType));
  return [...types];
}

function rechargeOf(item, activity) {
  for (const uses of [activity?.uses, item?.system?.uses]) {
    const recovery = collectionValues(uses?.recovery).find((entry) => entry?.period === "recharge");
    if (recovery) return String(recovery.formula ?? "6");
  }
  return null;
}

// The activity that carries an area spell's damage when the cast itself only draws the area:
// Spirit Guardians casts a 15-foot aura (utility) and rolls its damage from a second, save activity.
function areaDamageSibling(item, activity) {
  if (!areaOf(activity) || activityFormulas(activity).length || activity?.type === "heal") return null;
  return collectionValues(item?.system?.activities).find((entry) => entry !== activity
    && ["save", "damage"].includes(entry?.type) && activityFormulas(entry).length) ?? null;
}

function activityCandidate(actor, item, activity, multiple, attacksPerAction) {
  const legendary = activity?.activation?.type === "legendary";
  const actionCost = legendary ? LEGENDARY_COST : activationCost(activity?.activation?.type);
  if (actionCost === null) return null;
  // Priced with its damage activity; the cast is still what runs (and draws the area).
  const damageSibling = areaDamageSibling(item, activity);
  const role = damageSibling ? (damageSibling.type === "save" ? "save-damage" : "damage") : activityRole(item, activity);
  const range = activityRange(item, activity);
  const isSpell = item.type === "spell";
  const isWeaponAttack = activity.type === "attack" && activity.attack?.type?.classification === "weapon";
  const points = legendary ? legendaryPoints(activity) : 0;
  const availability = isSpell ? spellAvailability(actor, item)
    : legendary && legendaryPointsLeft(actor) < points
      ? { available: false, reason: t("Dnd5e.NoLegendaryPoints", "Needs {points} legendary action points.", { points }) }
      : usesAvailability(item, activity);
  // A legendary feature that only makes an attack ("Tail Attack: the dragon makes a tail attack")
  // posts itself (spending the points), then makes that weapon's attack, and is scored as it.
  const legendaryWeapon = legendary && activity.type === "utility" ? linkedAttackWeapon(actor, item) : null;
  const ready = weaponReady(item);
  const average = averageActivityAmount(damageSibling ?? activity);
  const name = multiple && activity.name ? `${item.name}: ${activity.name}` : item.name;
  const spellLevel = isSpell ? numeric(item.system?.level, 0) : null;
  const concentration = Boolean(item.system?.properties?.has?.("concentration") || item.system?.duration?.concentration);
  const candidate = {
    id: `dnd5e-${item.id}-${activity.id}`,
    name,
    slug: slugify(item.name),
    img: item.img,
    actionCost,
    actionType: legendary ? "legendary" : actionCost === BONUS_COST ? "bonus" : actionCost === REACTION_COST ? "reaction" : actionCost === 0 ? "free" : "action",
    ...(legendary ? { legendaryPoints: points } : {}),
    source: DND5E_SOURCE,
    confidence: "medium",
    executable: "dnd5e-activity",
    detected: true,
    available: availability.available && ready,
    unavailableReason: availability.reason || (ready ? "" : t("Dnd5e.NotEquipped", "Not equipped.")),
    item,
    activityId: activity.id,
    activityType: activity.type,
    role,
    category: isSpell ? "spell" : isWeaponAttack ? "strike" : item.type,
    traits: [],
    attackTrait: activity.type === "attack",
    isRanged: activity.attack?.type?.value === "ranged",
    range: { max: range, increment: range },
    maxRange: range,
    averageDamage: average,
    damageProfile: average ? { average } : null,
    targetingProfile: targetingFor(item, activity, role, range),
    // 5e has no multiple attack penalty.
    activityProfile: { mapAttacks: 0, ...(isWeaponAttack && attacksPerAction > 1 ? { countedStrikes: attacksPerAction } : {}) },
    setupFor: [],
    reasons: [],
    dnd5e: {
      attackBonus: activity.type === "attack" ? attackBonus(activity) : null,
      attacksPerAction: isWeaponAttack ? attacksPerAction : 1,
      attackProfile: activity.type === "attack"
        ? Array.from({ length: isWeaponAttack ? attacksPerAction : 1 }, () => ({ bonus: attackBonus(activity), average }))
        : null,
      // Execution makes this many attacks with the weapon (Extra Attack).
      sequence: isWeaponAttack && attacksPerAction > 1
        ? Array.from({ length: attacksPerAction }, () => ({ itemId: item.id, activityId: activity.id, name: item.name }))
        : null,
      saveDc: saveDc(damageSibling ?? activity),
      saveAbilities: saveAbilities(damageSibling ?? activity),
      spellLevel,
      concentration,
      limitedUses: numeric(item.system?.uses?.max, 0) > 0,
      recharge: rechargeOf(item, activity),
      damageTypes: damageTypesOf(damageSibling ?? activity),
      damageProperties: damagePropertiesOf(item),
      longRange: longRangeOf(item, activity),
      // A light melee weapon's Attack action opens the off-hand bonus attack.
      ...(isWeaponAttack && isLightMeleeWeapon(item, activity) ? { lightMelee: true } : {}),
      // What a successful save still takes: "half" (Fireball), "none" (Sacred Flame), "full".
      damageOnSave: (damageSibling ?? activity)?.damage?.onSave ?? null,
      ...(actionCost === REACTION_COST ? {
        reactionKind: reactionKind(item, activity, role),
        reactionTrigger: reactionTriggerText(item, activity),
        acBonus: reactionAcBonus(item, activity, actor),
      } : {}),
    },
  };
  if (!legendaryWeapon) return candidate;
  const weaponRange = activityRange(legendaryWeapon.item, legendaryWeapon.activity);
  const weaponAverage = averageActivityAmount(legendaryWeapon.activity);
  const bonus = attackBonus(legendaryWeapon.activity);
  return {
    ...candidate,
    activityType: "attack",
    role: "damage",
    attackTrait: true,
    isRanged: legendaryWeapon.ranged,
    range: { max: weaponRange, increment: weaponRange },
    maxRange: weaponRange,
    averageDamage: weaponAverage,
    damageProfile: { average: weaponAverage },
    targetingProfile: { enemy: true, ally: false, self: false, area: false, maxRange: weaponRange, targetCount: 1 },
    dnd5e: {
      ...candidate.dnd5e,
      attackBonus: bonus,
      attackProfile: [{ bonus, average: weaponAverage }],
      // The legendary feature first (it spends the points), then the attack it makes.
      sequence: [
        { itemId: item.id, activityId: activity.id, name: item.name },
        { itemId: legendaryWeapon.item.id, activityId: legendaryWeapon.activity.id, name: legendaryWeapon.name },
      ],
    },
  };
}

function genericCandidates(context) {
  const profile = context?.profile ?? context?.actor?.profile ?? {};
  const speed = numeric(profile.speed ?? profile.landSpeed, 30);
  // Feet still left this turn when the tracker knows them (already moved, or Dashed).
  const feetLeft = numeric(context?.actionTracker?.budget?.movementFeet, null) ?? speed;
  const immobile = isImmobilized(profile);
  const prone = (profile?.conditions?.slugs ?? []).includes("prone");
  const base = {
    source: DND5E_GENERIC_SOURCE,
    confidence: "medium",
    detected: true,
    item: null,
    traits: [],
    setupFor: [],
    reasons: [],
    dnd5e: { attackBonus: null, saveDc: null, saveAbilities: [], spellLevel: null },
  };
  const movementBlocked = immobile ? t("Dnd5e.SpeedZero", "Your speed is 0.") : "";
  return [
    {
      ...base,
      id: "dnd5e-move",
      name: t("Dnd5e.Move", "Move"),
      slug: "stride",
      actionCost: 0,
      actionType: "free",
      executable: "chat-guidance",
      role: "mobility",
      movementAction: profile?.movementAction ?? "walk",
      // Standing up from prone costs half your speed.
      movementFeet: prone ? Math.max(0, feetLeft - Math.floor(speed / 2)) : feetLeft,
      available: !immobile && feetLeft > 0,
      unavailableReason: movementBlocked || (feetLeft > 0 ? "" : t("Dnd5e.NoMovementLeft", "No movement left this turn.")),
      activityProfile: { strideCount: 1 },
    },
    {
      ...base,
      id: "dnd5e-dash",
      name: t("Dnd5e.Dash", "Dash"),
      slug: "stride",
      actionCost: 1,
      actionType: "action",
      executable: "chat-guidance",
      role: "mobility",
      movementAction: profile?.movementAction ?? "walk",
      available: !immobile,
      unavailableReason: movementBlocked,
      movementFeet: speed,
      activityProfile: { strideCount: 1, dash: true },
    },
    {
      ...base,
      id: "dnd5e-dodge",
      name: t("Dnd5e.Dodge", "Dodge"),
      slug: "dodge",
      actionCost: 1,
      actionType: "action",
      executable: "chat-guidance",
      role: "defense",
      available: true,
      activityProfile: {},
      targetingProfile: { self: true },
    },
    {
      ...base,
      id: "dnd5e-disengage",
      name: t("Dnd5e.Disengage", "Disengage"),
      slug: "disengage",
      actionCost: 1,
      actionType: "action",
      executable: "chat-guidance",
      role: "defense",
      available: true,
      activityProfile: {},
      targetingProfile: { self: true },
    },
  ];
}

// Move stays at 0 (see below); Dash, Dodge and Disengage follow the tactic profile (a cautious
// creature Dodges sooner, a skirmisher Dashes).
function isFreeMove(candidate) {
  return candidate.id === "dnd5e-move" || String(candidate.id ?? "").startsWith("dnd5e-flank-");
}

function scoreGeneric(context, candidate) {
  // A move into a flanking square is worth the attacks it improves; the planner re-prices those
  // from the square it ends in, so the move itself scores like any Move.
  if (String(candidate.id ?? "").startsWith("dnd5e-flank-")) return { ...candidate, score: 0 };
  const scored = scoreGenericBase(context, candidate);
  return isFreeMove(candidate) ? scored : withDnd5eTactics(context, scored);
}

function scoreGenericBase(context, candidate) {
  const enemies = contextEnemies(context).filter(canAttackTarget).filter((entry) => hpPercent(entry) > 0);
  const hp = numeric(context?.profile?.hp?.percent, 1);
  const adjacent = enemies.filter((entry) => numeric(entry?.distance, Infinity) <= MELEE_REACH);
  switch (candidate.id) {
    case "dnd5e-move":
      // Moving costs no action in 5e. Not negative: the planner ranks any plan with a negative step
      // below every clean plan, which would bury "Move, then Multiattack" under a weak ranged shot.
      return { ...candidate, score: 0, reason: t("Dnd5e.MoveReason", "Move up to your speed.") };
    case "dnd5e-study":
      // Priced when it was built (what the party doesn't know, how good the roller is).
      return candidate;
    case "dnd5e-dash":
      return { ...candidate, score: -8, reason: t("Dnd5e.DashReason", "Double your movement this turn.") };
    case "dnd5e-dodge": {
      const score = adjacent.length && hp < 0.35 ? 12 + adjacent.length * 4 : -20;
      return { ...candidate, score, reason: t("Dnd5e.DodgeReason", "Attacks against you have disadvantage until your next turn.") };
    }
    case "dnd5e-disengage": {
      const score = adjacent.length && hp < 0.3 ? 10 + adjacent.length * 3 : -25;
      return { ...candidate, score, reason: t("Dnd5e.DisengageReason", "Move away without provoking opportunity attacks.") };
    }
    default:
      return { ...candidate, score: 0 };
  }
}

// A monster's Multiattack as one Attack action that makes each attack it lists.
function multiattackCandidate(actor, item) {
  const sequence = multiattackSequence(actor, item);
  if (sequence.length < 2) return null;
  const activity = collectionValues(item.system?.activities)[0] ?? null;
  const actionCost = activationCost(activity?.activation?.type ?? "action") ?? 1;
  const ranges = sequence.map((entry) => activityRange(entry.item, entry.activity));
  // Every attack must reach the target: the shortest range is the step's range.
  const range = Math.min(...ranges);
  const counts = new Map();
  for (const entry of sequence) counts.set(entry.name, (counts.get(entry.name) ?? 0) + 1);
  const label = [...counts.entries()].map(([name, count]) => (count > 1 ? `${name} ×${count}` : name)).join(", ");
  const profile = sequence.map((entry) => ({ bonus: attackBonus(entry.activity), average: averageActivityAmount(entry.activity) }));
  const average = profile.reduce((sum, attack) => sum + attack.average, 0);
  const ready = sequence.every((entry) => weaponReady(entry.item));
  return {
    id: `dnd5e-multiattack-${item.id}`,
    name: t("Dnd5e.MultiattackName", "{name} ({attacks})", { name: item.name, attacks: label }),
    slug: "multiattack",
    img: item.img,
    actionCost,
    actionType: "action",
    source: DND5E_SOURCE,
    confidence: "medium",
    executable: "dnd5e-activity",
    detected: true,
    available: ready,
    unavailableReason: ready ? "" : t("Dnd5e.NotEquipped", "Not equipped."),
    item,
    activityId: activity?.id ?? null,
    activityType: "attack",
    role: "damage",
    category: "strike",
    traits: [],
    attackTrait: true,
    isRanged: sequence.every((entry) => entry.ranged),
    range: { max: range, increment: range },
    maxRange: range,
    averageDamage: average,
    damageProfile: { average },
    targetingProfile: { enemy: true, ally: false, self: false, area: false, maxRange: range, targetCount: 1 },
    activityProfile: { mapAttacks: 0, countedStrikes: sequence.length },
    setupFor: [],
    reasons: [],
    dnd5e: {
      attackBonus: profile[0].bonus,
      attacksPerAction: sequence.length,
      attackProfile: profile,
      sequence: sequence.map((entry) => ({ itemId: entry.item.id, activityId: entry.activity.id, name: entry.name })),
      saveDc: null,
      saveAbilities: [],
      spellLevel: null,
      concentration: false,
      limitedUses: false,
    },
  };
}

// --- Two-weapon fighting -------------------------------------------------------------------------

function hasProperty(item, value) {
  const properties = item?.system?.properties;
  return typeof properties?.has === "function" ? properties.has(value) : Array.isArray(properties) && properties.includes(value);
}

function isLightMeleeWeapon(item, activity) {
  return item?.type === "weapon" && hasProperty(item, "lgt") && activity?.attack?.type?.value === "melee"
    && item.system?.equipped !== false;
}

function abilityMod(actor, ability) {
  return numeric(actor?.system?.abilities?.[ability]?.mod, 0) ?? 0;
}

// The ability modifier a weapon's damage adds (finesse: the better of Str and Dex).
function weaponDamageMod(actor, item) {
  const str = abilityMod(actor, "str");
  return hasProperty(item, "fin") ? Math.max(str, abilityMod(actor, "dex")) : str;
}

function hasTwoWeaponFightingStyle(actor) {
  return collectionValues(actor?.items).some((item) => /\btwo[- ]weapon fighting\b/i.test(String(item?.name ?? "")));
}

// Off-hand attacks: holding two light melee weapons, the Attack action with one lets the other attack
// as a bonus action, without the ability modifier on damage (unless it's negative, or the creature
// has the Two-Weapon Fighting style). The bonus pass adds it only after such an attack.
function offHandCandidates(actor, fromItems) {
  const light = fromItems.filter((candidate) => candidate.dnd5e?.lightMelee && candidate.actionCost === 1 && candidate.available !== false);
  // Two weapons: two light items, or a stack of two (a pair of daggers).
  const pair = light.length >= 2 || light.some((candidate) => numeric(candidate.item?.system?.quantity, 1) >= 2);
  if (!pair) return [];
  const keepMod = hasTwoWeaponFightingStyle(actor);
  return light.map((candidate) => {
    const mod = weaponDamageMod(actor, candidate.item);
    const perHit = Math.max(0, numeric(candidate.dnd5e.attackProfile?.[0]?.average, candidate.averageDamage) - (keepMod ? 0 : Math.max(0, mod)));
    const bonus = candidate.dnd5e.attackBonus;
    return {
      ...candidate,
      id: `dnd5e-offhand-${candidate.item.id}`,
      name: t("Dnd5e.OffHandName", "Off-hand: {name}", { name: candidate.item.name }),
      slug: `offhand-${candidate.slug}`,
      actionCost: BONUS_COST,
      actionType: "bonus",
      averageDamage: perHit,
      damageProfile: { average: perHit },
      activityProfile: { mapAttacks: 0 },
      dnd5e: {
        ...candidate.dnd5e,
        attacksPerAction: 1,
        attackProfile: [{ bonus, average: perHit }],
        sequence: null,
        lightMelee: false,
        offHand: true,
        offHandOf: candidate.item.id,
        offHandStack: numeric(candidate.item?.system?.quantity, 1) >= 2,
      },
    };
  });
}

// Action Surge as a free step that runs the feature (spending its use). It is never worth anything on
// its own: the turn pass adds it, with the extra action it buys, when that action is worth the use.
export const ACTION_SURGE_HELD_SCORE = -30;

function actionSurgeCandidate(actor, item, context) {
  const activity = collectionValues(item.system?.activities)[0] ?? null;
  if (!activity) return null;
  const uses = usesAvailability(item, activity);
  // One Action Surge a turn, even with two uses.
  const usedThisTurn = (context?.actionTracker?.entries ?? []).some((entry) => entry?.actionSurge);
  return {
    id: `dnd5e-${item.id}-${activity.id}`,
    name: item.name,
    slug: "action-surge",
    img: item.img,
    actionCost: 0,
    actionType: "free",
    source: DND5E_SOURCE,
    confidence: "medium",
    executable: "dnd5e-activity",
    detected: true,
    available: uses.available && !usedThisTurn,
    unavailableReason: usedThisTurn ? t("Dnd5e.SurgeUsed", "Already used Action Surge this turn.") : uses.reason,
    item,
    activityId: activity.id,
    activityType: activity.type,
    role: "action-surge",
    category: "feat",
    traits: [],
    targetingProfile: { self: true },
    activityProfile: {},
    setupFor: [],
    reasons: [],
    dnd5e: { actionSurge: true, attackBonus: null, saveDc: null, saveAbilities: [], spellLevel: null, limitedUses: true },
  };
}

// Moves into flanking squares, within the reach of the creature's longest usable melee attack.
function flankMoves(context, generic, fromItems) {
  const move = generic.find((candidate) => candidate.id === "dnd5e-move");
  if (!move?.available) return [];
  const reach = Math.max(0, ...fromItems.filter((candidate) => candidate.activityType === "attack" && !candidate.isRanged
    && candidate.available !== false && candidate.actionCost === 1).map((candidate) => Number(candidate.maxRange) || 0));
  return flankMoveCandidates(context, { reach, feetLeft: Number(move.movementFeet) || 0, base: move });
}

// Any 5e candidate on any (possibly projected) board: the planner's re-scoring entry point.
export function scoreDnd5eAction(context, action) {
  if (action?.source === DND5E_GENERIC_SOURCE) return scoreGeneric(context, action);
  if (action?.source !== DND5E_SOURCE) return { ...action, score: Number(action?.score) || 0 };
  return scoreDnd5eCandidate(context, action);
}

export function readDnd5eActions(context) {
  const actor = contextActorDocument(context, { allowActorFallback: true });
  if (!actor) return [];
  const attacksPerAction = extraAttackCount(actor);
  const fromItems = collectionValues(actor.items).flatMap((item) => {
    // A Multiattack the text resolves becomes one attack step; one it can't read stays a plain
    // feature the player can still post.
    if (isMultiattackItem(item)) {
      const multiattack = multiattackCandidate(actor, item);
      if (multiattack) return [multiattack];
    }
    if (isActionSurgeItem(item)) {
      const surge = actionSurgeCandidate(actor, item, context);
      return surge ? [surge] : [];
    }
    const activities = collectionValues(item.system?.activities);
    if (!activities.length) return [];
    if (!isCombatItem(item)) return [];
    // A damage activity that an area cast is priced with (Spirit Guardians) isn't an option of its own:
    // on its own it would roll damage without casting the aura.
    const pricedSiblings = new Set(activities.map((activity) => areaDamageSibling(item, activity)).filter(Boolean));
    const shown = activities.filter((activity) => !pricedSiblings.has(activity));
    return shown.map((activity) => activityCandidate(actor, item, activity, shown.length > 1, attacksPerAction))
      .filter(Boolean)
      // Gear and consumables only count when they do something in a fight (a potion heals, a
      // wand blasts); a rope's or waterskin's "use" isn't a combat option.
      .filter((candidate) => ["spell", "feat", "weapon"].includes(item.type) || candidate.role !== "utility");
  });
  // Every creature can make an Opportunity Attack with a melee weapon.
  const opportunity = opportunityAttackCandidate(fromItems);
  fromItems.push(...offHandCandidates(actor, fromItems));
  const generic = genericCandidates(context);
  // Study (2024): the 5e Recall Knowledge, when Intel is on.
  const study = componentEnabled("intel")
    ? studyCandidate(context, { ...generic[0], movementAction: undefined, movementFeet: undefined, activityProfile: {} }, {
      readLedger: (enemy) => enemy?.intelLedger ?? readIntelLedger(enemy?.actor?.document ?? enemy?.actor),
    })
    : null;
  if (study) generic.push(study);
  return [...generic, ...flankMoves(context, generic, fromItems), ...fromItems, ...(opportunity ? [opportunity] : [])];
}

// Same result shape as the PF2e buildCandidates.
export function buildDnd5eCandidates(context) {
  const detected = readDnd5eActions(context);
  const profile = context?.profile ?? context?.actor?.profile ?? {};
  if (isIncapacitated(profile)) {
    const reason = isDying(profile)
      ? t("Dnd5e.Dying", "At 0 hit points: make a death saving throw instead.")
      : t("Dnd5e.Incapacitated", "Incapacitated: can't take actions.");
    return { candidates: [], rejected: detected.map((action) => ({ action, reason })), detected, approachable: [] };
  }
  const candidates = [];
  const rejected = [];
  const approachable = [];
  for (const action of detected) {
    if (!action.available) {
      rejected.push({ action, reason: action.unavailableReason || t("Reject.NotAvailable", "Action is not available in current context.") });
      continue;
    }
    const scored = action.source === DND5E_GENERIC_SOURCE ? scoreGeneric(context, action) : scoreDnd5eCandidate(context, action, { allowApproach: true });
    if (scored.needsApproach) {
      // The planner prices an approach as (score here) + (projected score - score here), so it
      // carries the blocked score it has from where the creature stands; the target stays.
      approachable.push({ ...scored, available: true, score: BLOCKED_SCORE, approachEstimate: scored.score });
      rejected.push({ action: scored, reason: t("Dnd5e.OutOfRange", "No enemy within {range} feet.", { range: scored.maxRange }) });
      continue;
    }
    if (scored.score <= -900) {
      rejected.push({ action: scored, reason: scored.reason });
      continue;
    }
    candidates.push(scored);
  }
  return { candidates: candidates.toSorted((left, right) => right.score - left.score), rejected, detected, approachable };
}
