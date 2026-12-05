// A reaction's Trigger sentence -> structured clauses the matcher can test against an event.
//
// Compendium triggers are prose ("An enemy within 15 feet damages the dragon", "You fail a saving
// throw"). Each detector below finds one kind of happening in that prose and reads who does it
// (agent) and who it happens to (patient) from the words around the verb. Roles are relative to
// the creature that owns the reaction: "self", "ally", "enemy" or "any" (some other creature).
// A trigger nothing here recognises yields no clauses and is never offered.

export const TRIGGER = Object.freeze({
  HIT: "hit",
  MISS: "miss",
  TARGETED: "targeted",
  DAMAGE: "damage",
  DOWNED: "downed",
  SPELL: "spell",
  PROVOKE: "provoke",
  LEAVE: "leave",
  ENTER: "enter",
  SAVE: "save",
  CHECK: "check",
  TURN_START: "turn-start",
  TURN_END: "turn-end",
  CONDITION: "condition",
  INITIATIVE: "initiative",
  ACTION: "action",
});

const DAMAGE_WORDS = ["fire", "cold", "electricity", "acid", "sonic", "mental", "poison", "void", "vitality", "spirit", "force", "bleed",
  "piercing", "slashing", "bludgeoning", "lightning", "thunder", "necrotic", "radiant", "psychic"];
const PHYSICAL = ["bludgeoning", "piercing", "slashing"];
const ENERGY = ["fire", "cold", "electricity", "acid", "sonic", "force", "vitality", "void"];

export function normalizeTriggerText(value) {
  return String(value ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/@\w+\[[^\]]*\]\{([^}]*)\}/g, "$1")
    .replace(/\[\[[^\]]*\]\]\{([^}]*)\}/g, "$1")
    .replace(/\[\[\/act ([a-z-]+)[^\]]*\]\]/gi, "$1")
    .replace(/&reference\[([a-z ]+)[^\]]*\](?:\{([^}]*)\})?/gi, (_all, name, label) => label ?? name)
    .replace(/@\w+\[[^\]]*\]|\[\[[^\]]*\]\]/g, " ")
    .replace(/[’`]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

// --- Who --------------------------------------------------------------------------------------------

const ALLY = /\b(?:ally|allies|allied|companion|companions|minion|familiar|eidolon|friend|wearer|mount|student)\b/;
const ENEMY = /\b(?:enemy|enemies|foe|foes|opponent|opponents|hostile|prey|quarry)\b/;
const OTHER = /\b(?:creature|creatures|target|targets|attacker|someone|anyone|somebody|pc|pcs|character|characters|caster|spellcaster|member|follower|effect|spell|attack|strike|hazard|trap|source|object|something)\b/;
// Where a noun phrase's head ends: "an enemy | adjacent to your eidolon", "a creature | the dragon can see".
const AFTER_HEAD = /\b(?:within|adjacent|of|that|who|whom|which|in|at|with|from|inside|outside|next to|(?:it|you|they|he|she|the \w+) can)\b/;
const SELF_PRONOUN = /^(?:it|them|they|him|her|itself|themself|themselves|yourself|you|me)$/;
const STOP_OBJECT = /\b(?:with|while|when|if|and|that|unless|but|using|as|during|from|by|who|which|within|in|on|at)\b|[,.;:(]/;

const LEAD_IN = /^(?:(?:or|and|either|when|if|whenever|then|trigger|after|before|while|both|also|you (?:can )?(?:see|hear|witness|observe|notice))\b[\s:]*)+/;
// The tail of a relative clause ("a creature it can see or hear within 15 feet"), not a creature.
const NOT_A_NOUN = /^(?:hear|see|sense|smell|detect|touch|within|higher|lower|greater|otherwise|similar|not|is|are|has|have|can|could|would|hp|hit points?|critically|successfully)\b/;
const INDEFINITE = /^(?:another|any|some|two|three|four|multiple|several|each|every|other|more than|at least|one or more)\b/;

function partRole(part) {
  const text = part.trim().replace(LEAD_IN, "").trim();
  if (!text || NOT_A_NOUN.test(text)) return null;
  if (/^(?:an?|one|two|three|either|both|small|medium|large)$/.test(text)) return null;
  // The head noun decides ("an enemy adjacent to your eidolon" is an enemy); the rest is where it is.
  const head = text.split(AFTER_HEAD)[0].trim();
  for (const phrase of head && head !== text ? [head, text] : [text]) {
    if (ALLY.test(phrase)) return "ally";
    if (ENEMY.test(phrase)) return "enemy";
    if (/^your (?:[\w'-]+ ){0,2}?(?:targets?|marks?)\b/.test(phrase)) return "any";
    // "your Strike", "your spell": the reactor's own doing.
    if (/^(?:you|your)\b/.test(phrase)) return "self";
    if (OTHER.test(phrase) || INDEFINITE.test(phrase)) return "any";
  }
  // A name the reader does not know: the reactor itself ("the dragon", "Taljjae").
  return /^(?:the|this|that)\b/.test(text) ? "self" : "named";
}

// The creatures a noun phrase names, or null when it names none.
function rolesOf(phrase) {
  const roles = new Set();
  for (const part of String(phrase ?? "").split(/\bor\b/)) {
    const role = partRole(part);
    if (role) roles.add(role);
  }
  // An unknown name next to a known kind of creature is an adjective ("a dazzled or blinded
  // creature"); on its own it is the reactor's name ("Taljjae is reduced to 0 Hit Points").
  if (roles.delete("named") && !roles.size) roles.add("self");
  return roles.size ? [...roles] : null;
}

/**
 * The subject of a verb. The first clause's subject is everything before it ("you or an ally
 * within reach"); a later clause's is only what follows the last "or", "and" or comma, since the
 * words before that belong to the previous clause ("... is the target of a Strike or attempts").
 */
function subjectRoles(before, first) {
  const text = String(before ?? "");
  if (first) return rolesOf(text);
  const separator = [...text.matchAll(/,|;|\bor\b|\band\b/g)].at(-1);
  return separator ? rolesOf(text.slice(separator.index + separator[0].length)) : null;
}

/**
 * The trigger inside longer prose. D&D 5e items often carry a whole description ("... When you
 * fail a Dexterity saving throw while wearing it, you can use your reaction to ..."), and monster
 * reactions read "Trigger: ... Response: ...". Only the triggering part is parsed.
 */
const SENSES = "(?!(?:also |still |clearly )?(?:see|hear|sense|perceive|observe|detect|smell|reach|cast|heal))";

export function triggerPart(value) {
  const text = normalizeTriggerText(value);
  const labelled = /\btrigger\s*:\s*(.*?)(?:\bresponse\s*:|\beffect\s*:|$)/.exec(text);
  if (labelled) return labelled[1].trim();
  const response = new RegExp(`\\b(?:you|it|they|he|she) (?:can|may) ${SENSES}|\\b(?:use|uses|take|takes) (?:a|its|your|their|his|her) reaction\\b`);
  if (!response.test(text)) return text;
  const clause = new RegExp(`\\b(?:when|whenever|if|in response to)\\b\\s+(.*?)(?=,? (?:you|it|they|he|she|the \\w+) (?:(?:can|may) ${SENSES}|uses?\\b|adds?\\b)|,? as a reaction|\\.|$)`).exec(text);
  return clause ? clause[1].trim() : "";
}

/** Who a verb acts on. `direct` verbs ("hits X") take the next words; others need "against X". */
function objectRoles(after, { direct = true } = {}) {
  let text = String(after ?? "").trim();
  const preposition = /^(?:against|on|at|to|targeting|versus|vs\.?)\s+/.exec(text);
  if (!preposition && !direct) return null;
  if (preposition) text = text.slice(preposition[0].length);
  // "misses a Strike against the frog prince": the creature is after "against".
  const versus = /^(?:[\w'-]+ ){0,4}?(?:strikes?|attacks?)(?: rolls?)? (?:against|on|at|targeting) /.exec(text);
  if (versus) text = text.slice(versus[0].length);
  const stop = STOP_OBJECT.exec(text);
  if (stop) text = text.slice(0, stop.index);
  text = text.trim();
  if (!text || /^(?:or|and)\b/.test(text)) return null;
  if (SELF_PRONOUN.test(text)) return ["self"];
  return rolesOf(text);
}

// "... by a creature it can see", "... from an enemy within 5 feet"
function agentAfter(after) {
  const match = /\b(?:by|from)\s+(?:an? |the |another |any )?((?:[\w'-]+\s){0,4}?(?:ally|allies|enemy|enemies|foe|foes|opponent|creature|creatures|attacker|target|hostile creature))\b/.exec(String(after ?? "").slice(0, 90));
  return match ? rolesOf(match[1], null) : null;
}

// --- What -------------------------------------------------------------------------------------------

function outcomes(phrase, { fail }) {
  const text = String(phrase ?? "");
  const out = new Set();
  const [plain, critical, word] = fail
    ? ["failure", "criticalFailure", /(critically )?(?:fail|miss)/g]
    : ["success", "criticalSuccess", /(critically )?(?:succe|hit)/g];
  for (const match of text.matchAll(word)) {
    out.add(critical);
    if (!match[1]) out.add(plain);
  }
  if (/\bcritical (?:hit|success|failure|miss)\b/.test(text)) out.add(critical);
  if (/\bbut not critically\b/.test(text)) out.delete(critical);
  return [...out];
}

function damageTypesIn(text) {
  const types = new Set(DAMAGE_WORDS.filter((word) => new RegExp(`\\b${word}\\b`).test(text)));
  if (/\bphysical\b/.test(text)) for (const type of PHYSICAL) types.add(type);
  if (/\benergy\b/.test(text)) for (const type of ENERGY) types.add(type);
  return [...types];
}

function attackMode(text) {
  const melee = /\b(?:melee|unarmed)\b/.test(text);
  const ranged = /\b(?:ranged|thrown)\b/.test(text);
  if (melee === ranged) return null;
  return melee ? "melee" : "ranged";
}

const BE = "(?:is|are|you're|you are|it's|they're|would be|was|were|being|be|gets?|becomes?)";
const POSSESSIVE = "(?:a|an|its|their|your|his|her|the|that|this|any|another|one)";

// Conditions a trigger can name, by the word the prose uses -> the condition's slug.
const CONDITION_SLUGS = Object.freeze({
  blinded: "blinded", clumsy: "clumsy", confused: "confused", controlled: "controlled", dazzled: "dazzled", deafened: "deafened",
  doomed: "doomed", drained: "drained", enfeebled: "enfeebled", fascinated: "fascinated", fatigued: "fatigued", fleeing: "fleeing",
  frightened: "frightened", grabbed: "grabbed", immobilized: "immobilized", "off-guard": "off-guard", "flat-footed": "off-guard",
  paralyzed: "paralyzed", petrified: "petrified", prone: "prone", quickened: "quickened", restrained: "restrained", sickened: "sickened",
  slowed: "slowed", stunned: "stunned", stupefied: "stupefied", unconscious: "unconscious", wounded: "wounded",
  charmed: "charmed", grappled: "grappled", incapacitated: "incapacitated", poisoned: "poisoned", exhaustion: "exhaustion",
  suppressed: "suppressed", glitching: "glitching", untethered: "untethered",
});
const CONDITION = `(?:${Object.keys(CONDITION_SLUGS).join("|")})`;
const CONDITION_LIST = `${CONDITION}(?: \\d+)?(?:(?:,? or|,? and|,) (?:the )?${CONDITION}(?: \\d+)?)*`;
// What a creature does to put a condition on another.
const INFLICTS = Object.freeze({ grabs: "grabbed", grapples: "grappled", restrains: "restrained", frightens: "frightened", stuns: "stunned", blinds: "blinded", paralyzes: "paralyzed", immobilizes: "immobilized" });

function conditionsIn(text) {
  return [...new Set([...String(text ?? "").matchAll(new RegExp(`\\b${CONDITION}\\b`, "g"))].map((match) => CONDITION_SLUGS[match[0]]))];
}

// Actions a trigger can name -> the slug the system's roll or card carries.
const ACTION_SLUGS = Object.freeze({
  escape: "escape", escapes: "escape", disarm: "disarm", disarms: "disarm", grapple: "grapple", grapples: "grapple", grappling: "grapple",
  shove: "shove", shoves: "shove", trip: "trip", trips: "trip", reposition: "reposition", repositions: "reposition",
  demoralize: "demoralize", demoralizes: "demoralize", feint: "feint", feints: "feint", "recall knowledge": "recall-knowledge",
  seek: "seek", seeks: "seek", hide: "hide", hides: "hide", sneak: "sneak", sneaks: "sneak", "tumble through": "tumble-through",
  "raise a shield": "raise-a-shield", "raises a shield": "raise-a-shield", "high jump": "high-jump", "long jump": "long-jump",
  "high-jump": "high-jump", "long-jump": "long-jump", leap: "leap", leaps: "leap", climb: "climb", climbs: "climb", swim: "swim", swims: "swim",
  balance: "balance", "arrest a fall": "arrest-a-fall", "grab an edge": "grab-an-edge", "maneuver in flight": "maneuver-in-flight",
  "create a diversion": "create-a-diversion", lie: "lie", steal: "steal", "pick a lock": "pick-a-lock", "disable a device": "disable-device",
  "treat wounds": "treat-wounds", "battle medicine": "battle-medicine", "bon mot": "bon-mot", mount: "mount", mounts: "mount",
});
const ACTION_NAME = `(?:${Object.keys(ACTION_SLUGS).toSorted((left, right) => right.length - left.length).join("|")})`;

// Traits an "uses a ... action" trigger can ask for.
const ACTION_TRAITS = ["move", "manipulate", "concentrate", "auditory", "attack", "linguistic", "visual", "emotion", "fear", "mental",
  "fortune", "misfortune", "healing", "sonic", "flourish", "death", "incapacitation", "olfactory", "teleportation", "polymorph", "morph"];
const traitsIn = (text) => ACTION_TRAITS.filter((kind) => new RegExp(`\\b${kind}\\b`).test(text));

/**
 * Each detector: a pattern, and how to read the clause from its match. `subject` is who the words
 * before the verb name (carried over from the previous clause in a list), `after` the text up to
 * the next clause.
 */
const DETECTORS = [
  // -- attacks ---------------------------------------------------------------------------------------
  {
    pattern: new RegExp(`\\b(?:${BE} |would have been |has been )?(?:critically )?hit\\b(?! points?)(?: or (?:critically )?hit\\b)?(?=\\s+(?:by|with|from)\\b|\\s+or\\s+(?:targeted|missed)|\\s*[.,;:]|\\s*$|\\s+(?:while|and|when|but))`, "g"),
    read: ({ text, after, subject }) => ({
      type: TRIGGER.HIT, patient: subject, agent: agentAfter(after), outcomes: outcomes(text, { fail: false }), mode: attackMode(after.slice(0, 70)),
    }),
  },
  {
    pattern: new RegExp(`\\b${BE} (?:critically )?hit\\b(?! points?)(?: or (?:critically )?hit\\b)?`, "g"),
    read: ({ text, after, subject }) => ({
      type: TRIGGER.HIT, patient: subject, agent: agentAfter(after), outcomes: outcomes(text, { fail: false }), mode: attackMode(after.slice(0, 70)),
    }),
  },
  {
    pattern: /\b(?:an? |the )?(?:(melee|ranged) )?(?:weapon |spell )?attack(?: roll)? (?:critically )?hits\b/g,
    read: ({ text, match, after, subject }) => ({
      type: TRIGGER.HIT, agent: null, patient: objectRoles(after) ?? subject, outcomes: outcomes(text, { fail: false }), mode: match[1] ?? null,
    }),
  },
  {
    pattern: /\b(?:critically )?hits\b(?! points?)|\b(?:critically )?hit\b(?! points?| by\b| with\b| or critically hit)/g,
    read: ({ text, after, subject }) => ({
      type: TRIGGER.HIT, agent: subject, patient: objectRoles(after), outcomes: outcomes(text, { fail: false }), mode: attackMode(after.slice(0, 70)),
    }),
  },
  {
    pattern: new RegExp(`\\b(?:(?:critically )?succeeds?(?: or critically succeeds?)?|gets? a (?:critical )?success) (?:on|at|with|in) ${POSSESSIVE} (?:[\\w'-]+ ){0,2}?(?:strikes?|attacks?(?: rolls?)?)\\b`, "g"),
    read: ({ text, after, subject }) => ({
      type: TRIGGER.HIT, agent: subject, patient: objectRoles(after, { direct: false }), outcomes: outcomes(text, { fail: false }), mode: attackMode(text + after.slice(0, 40)),
    }),
  },
  {
    pattern: /\b(?:rolls?|scores?|gets?|lands?) a critical hit\b/g,
    read: ({ after, subject }) => ({ type: TRIGGER.HIT, agent: subject, patient: objectRoles(after, { direct: false }), outcomes: ["criticalSuccess"], mode: null }),
  },
  {
    pattern: new RegExp(`\\b(?:critically )?fails?(?: or critically fails?)?(?:,? \\(?but (?:doesn't|don't|does not|do not|not) critically(?: fail)?\\)?,?)? (?:on |at |with |in )?${POSSESSIVE} (?:[\\w'-]+ ){0,2}?(?:strikes?|attacks?(?: rolls?)?)\\b`, "g"),
    read: ({ text, after, subject }) => ({
      type: TRIGGER.MISS, agent: subject, patient: objectRoles(after, { direct: false }), outcomes: outcomes(text, { fail: true }), mode: attackMode(text + after.slice(0, 40)),
    }),
  },
  {
    pattern: /\b(?:critically )?fails?(?: or critically fails?)? to (?:strike|hit|attack)\b/g,
    read: ({ text, after, subject }) => ({
      type: TRIGGER.MISS, agent: subject, patient: objectRoles(after), outcomes: outcomes(text, { fail: true }), mode: attackMode(after.slice(0, 40)),
    }),
  },
  {
    pattern: /\b(?:critically )?miss(?:es|ed)?\b(?! chance)/g,
    read: ({ text, after, subject }) => ({
      type: TRIGGER.MISS, agent: subject, patient: objectRoles(after), outcomes: outcomes(text, { fail: true }), mode: attackMode(after.slice(0, 60)),
    }),
  },
  {
    pattern: new RegExp(`\\b${BE} (?:critically )?missed\\b`, "g"),
    read: ({ text, after, subject }) => ({ type: TRIGGER.MISS, patient: subject, agent: agentAfter(after), outcomes: outcomes(text, { fail: true }), mode: attackMode(after.slice(0, 60)) }),
  },
  {
    pattern: new RegExp(`\\b${BE} (?:the )?(targeted|attacked|the target of)\\b(?: (?:with|by) )?`, "g"),
    read: ({ match, after, subject }) => {
      const what = after.slice(0, 80);
      const spell = /\bspells?\b/.test(what);
      const attack = match[1] === "attacked" || /\b(?:attacks?|strikes?)\b/.test(what) || !/\b(?:spell|effect|ability)\b/.test(what);
      return {
        type: TRIGGER.TARGETED, patient: subject, agent: agentAfter(after), mode: attackMode(what),
        attack: attack || (!spell && /\beffect\b/.test(what)), spell: spell || /\beffect\b/.test(what),
      };
    },
  },
  {
    pattern: /\btargets ([^.;,]{1,50}?) with (?:a|an|its|their|his|her) ([^.;,]{0,45})/g,
    read: ({ match, subject }) => {
      const spell = /\bspell\b/.test(match[2]);
      return {
        type: TRIGGER.TARGETED, agent: subject, patient: objectRoles(match[1]), mode: attackMode(match[2]),
        attack: /\b(?:attack|strike)\b/.test(match[2]) || !spell, spell: spell || /\beffect\b/.test(match[2]),
      };
    },
  },
  {
    pattern: new RegExp(`\\b(?:makes?|attempts?|takes an action to|would make|is making|uses an action to make) (?:${POSSESSIVE} )?(?:[\\w'-]+ ){0,3}?(?:strikes?|attacks?)(?: rolls?)?\\b`, "g"),
    read: ({ text, after, subject }) => ({
      type: TRIGGER.TARGETED, agent: subject, patient: /^\s*(?:against|on|at|targeting)\b/.test(after) ? objectRoles(after) : null,
      mode: attackMode(text), attack: true, spell: /\bspell attack\b/.test(text),
    }),
  },
  {
    pattern: /(?<!\b(?:melee|ranged|weapon|unarmed|spell|an|the|of|its|their|your|more|two|three|all|such|these|those|other|area)\s)\battacks\b(?! of\b| against\b(?= it\b)| rolls?\b| that\b)/g,
    read: ({ after, subject }) => ({ type: TRIGGER.TARGETED, agent: subject, patient: objectRoles(after), mode: attackMode(after.slice(0, 50)), attack: true, spell: false }),
  },

  {
    pattern: /(?<!\b(?:melee|ranged|weapon|unarmed|spell|an?|the|of|its|their|your|more|two|three|all|such|these|those|other|consecutive|jaws|claw|fist)\s)\bstrikes\b(?! against\b| with\b| that\b| of\b)/g,
    read: ({ after, subject }) => ({ type: TRIGGER.TARGETED, agent: subject, patient: objectRoles(after), mode: attackMode(after.slice(0, 60)), attack: true, spell: false }),
  },
  {
    pattern: /\battack roll (?:for a strike targeting|to strike|against|targeting) ([^.;,]{1,40}?) ((?:critically )?(?:fails|succeeds)(?: or critically (?:fails|succeeds))?)/g,
    read: ({ match }) => {
      const fail = /fails/.test(match[2]);
      return { type: fail ? TRIGGER.MISS : TRIGGER.HIT, agent: null, patient: objectRoles(match[1]), outcomes: outcomes(match[2], { fail }), mode: null };
    },
  },
  {
    pattern: /\b(?:rolls?|gets?) an? ((?:critical )?(?:failure|success)(?:,? or (?:an? )?(?:critical )?(?:failure|success))*)(?: \([^)]*\))? (?:on|at|with) (?:a|an|its|their|your|his|her) ([^.;]{0,50})/g,
    read: ({ match, subject }) => {
      const terms = [...match[1].matchAll(/(critical )?(failure|success)/g)];
      const fail = terms[0][2] === "failure";
      const single = terms.length === 1;
      const results = [...new Set(terms.flatMap(([, crit, word]) => {
        const plain = word === "failure" ? "failure" : "success";
        const critical = word === "failure" ? "criticalFailure" : "criticalSuccess";
        if (crit) return [critical];
        return single && !/not a critical/.test(match[0]) ? [plain, critical] : [plain];
      }))];
      const what = match[2];
      if (/\b(?:saving throw|save)\b/.test(what)) return { type: TRIGGER.SAVE, agent: subject, outcomes: results };
      if (/\b(?:strike|attack)\b/.test(what)) return { type: fail ? TRIGGER.MISS : TRIGGER.HIT, agent: subject, patient: null, outcomes: results, mode: attackMode(what) };
      return /\bcheck\b/.test(what) ? { type: TRIGGER.CHECK, agent: subject, outcomes: results } : null;
    },
  },
  {
    pattern: /\bspell (?:is cast|targets|would target|includes)\b/g,
    read: ({ text, after }) => (/is cast/.test(text)
      ? { type: TRIGGER.SPELL, agent: null, patient: null }
      : { type: TRIGGER.TARGETED, agent: null, patient: objectRoles(after), mode: null, attack: false, spell: true }),
  },
  {
    pattern: /(?<!\b(?:it|he|she|they|that|who|which|where|while)\s)\bstands(?: up)?\b(?! (?:in|on|at|within|adjacent|next|between|before|behind)\b)/g,
    read: ({ subject }) => ({ type: TRIGGER.PROVOKE, agent: subject, traits: ["move"] }),
  },

  // -- damage ----------------------------------------------------------------------------------------
  {
    pattern: /\b(?:takes?|taking|took|would take|suffers?|is dealt|are dealt|receives?|is subjected to|are subjected to)\s([^.;]{0,60}?)\bdamage\b/g,
    read: ({ match, after, subject }) => ({ type: TRIGGER.DAMAGE, patient: subject, agent: agentAfter(after), damageTypes: damageTypesIn(match[1]) }),
  },
  {
    pattern: new RegExp(`\\b${BE} damaged?\\b`, "g"),
    read: ({ after, subject }) => ({ type: TRIGGER.DAMAGE, patient: subject, agent: agentAfter(after), damageTypes: damageTypesIn(after.slice(0, 60)) }),
  },
  {
    pattern: /\b(?:damages|would damage|is about to damage|damag(?:ing|ed) (?=you\b|it\b|the\b|an?\b))/g,
    read: ({ text, after, subject }) => ({ type: TRIGGER.DAMAGE, agent: subject, patient: objectRoles(after), damageTypes: damageTypesIn(text + after.slice(0, 50)) }),
  },
  {
    // "deals Tsemone piercing or slashing damage", "deals damage to a creature", "inflicts fire damage on it"
    pattern: /\b(?:deals?|dealt|inflicts?|would deal)\s([^.;]{0,60}?)\bdamage\b/g,
    read: ({ match, after, subject }) => ({
      type: TRIGGER.DAMAGE, agent: subject, patient: objectRoles(after, { direct: false }) ?? objectRoles(match[1].replace(/\b(?:\w+ing|or|and|,)\b.*$/, "")),
      damageTypes: damageTypesIn(match[1]),
    }),
  },
  {
    pattern: new RegExp(`\\b(?:${BE} )?(?:reduced|brought|dropped) to (?:0|zero)\\b|\\b(?:drops?|falls?|reach(?:es)?) (?:to )?(?:0|zero) h`, "g"),
    read: ({ after, subject }) => ({ type: TRIGGER.DOWNED, patient: subject, agent: agentAfter(after) }),
  },
  {
    pattern: /\b(?:reduces?|brings?|drops?) ([^.;,]{1,45}?) to (?:0|zero)\b/g,
    read: ({ match, subject }) => ({ type: TRIGGER.DOWNED, agent: subject, patient: objectRoles(match[1]) }),
  },
  {
    pattern: /\b(?:dies|would die|is killed|are killed|is slain|is destroyed|would be destroyed|gains? the dying condition|becomes? dying)\b/g,
    read: ({ after, subject }) => ({ type: TRIGGER.DOWNED, patient: subject, agent: agentAfter(after) }),
  },
  {
    pattern: /\b(?:kills|slays)\b/g,
    read: ({ after, subject }) => ({ type: TRIGGER.DOWNED, agent: subject, patient: objectRoles(after) }),
  },

  // -- spells and actions ----------------------------------------------------------------------------
  {
    pattern: /\b(?:casts?|casting|is casting|begins? casting|starts? casting|begins? to cast|uses?)\b (?:an? |the )?(?:[\w'-]+(?:,| or)? ){0,5}?spells?\b/g,
    read: ({ after, subject }) => {
      const target = /\b(?:that targets?|targeting|that would affect|against)\s+([^.;,]{1,40})/.exec(after.slice(0, 90));
      return { type: TRIGGER.SPELL, agent: subject, patient: target ? objectRoles(target[1]) : null };
    },
  },
  {
    pattern: /\b(?:uses?|using|takes?|performs?) (?:an?|any) (?:action|ability|activity) (?:with|that has) (?:the|an?) ([a-z,\s-]{0,50}?)traits?\b/g,
    read: ({ match, subject }) => {
      const kinds = traitsIn(match[1]);
      return kinds.length ? { type: TRIGGER.PROVOKE, agent: subject, traits: kinds } : null;
    },
  },
  {
    pattern: /\b(?:uses?|using|takes?|performs?|attempts?)\s(?:an?|any)\s([a-z,\s-]{0,70}?)\b(?:actions?|activity)\b/g,
    read: ({ match, subject }) => {
      const kinds = traitsIn(match[1]);
      return kinds.length ? { type: TRIGGER.PROVOKE, agent: subject, traits: kinds } : null;
    },
  },
  {
    pattern: /\b(?:uses?|creates?|activates?) (?:an? |any )?(?:magical )?(auditory|sonic|fortune|misfortune|healing|fear|emotion|mental|visual|linguistic|teleportation|polymorph)(?:(?:,| or| and) (?:an? )?[a-z]+)* (?:effect|ability|spell)/g,
    read: ({ text, subject }) => ({
      type: TRIGGER.PROVOKE, agent: subject,
      traits: ["auditory", "sonic", "fortune", "misfortune", "healing", "fear", "emotion", "mental", "visual", "linguistic", "teleportation", "polymorph"].filter((kind) => text.includes(kind)),
    }),
  },
  {
    pattern: /\b(?:leaves?|leaving|exits?) (?:a |its |the |their |your )?(?:square|space|reach|area|aura)\b|\bleaves? [\w' -]{0,30}?(?:reach|space|aura)\b|\b(?:moves?|moving|attempts? to move|tries to move|steps?|strides?) (?:away|out of)\b|\bmoves? (?:or is moved )?(?:more than \d+ feet )?away from\b/g,
    read: ({ subject }) => ({ type: TRIGGER.LEAVE, agent: subject }),
  },
  {
    pattern: /(?<!\b(?:a|an|the|its|their|that|this|of|during|same|single|to|free)\s)\b(?:moves?|comes?|approach(?:es)?|steps?|walks?|strides?|flies|crawls?|arrives?|appears?|passes) (?:(?! or | and |,)[\w' -]){0,60}?\b(?:within|into|adjacent|onto|on to|on|in|next to|in reach|through|across|over|inside|on top of)\b|\benters?\b|\bapproach(?:es)?\b/g,
    read: ({ subject }) => ({ type: TRIGGER.ENTER, agent: subject }),
  },
  {
    pattern: /\bends? (?:a|an|its|their|your|his|her) (?:move|movement|move action|stride|step)\b/g,
    read: ({ subject }) => ({ type: TRIGGER.ENTER, agent: subject, endOnly: true }),
  },

  // -- conditions ------------------------------------------------------------------------------------
  {
    pattern: new RegExp(`\\b(?:loses?|losing|recovers? from|is no longer|are no longer) (?:the )?${CONDITION_LIST}(?: conditions?)?`, "g"),
    read: ({ text, subject }) => ({ type: TRIGGER.CONDITION, patient: subject, agent: null, conditions: conditionsIn(text), lost: true }),
  },
  {
    pattern: new RegExp(`\\b(?:gains?|gaining|would gain|receives?|acquires?|is given|are given) (?:the |an? )?${CONDITION_LIST}(?: conditions?)?`, "g"),
    read: ({ text, after, subject }) => ({ type: TRIGGER.CONDITION, patient: subject, agent: agentAfter(after), conditions: conditionsIn(text) }),
  },
  {
    pattern: new RegExp(`\\b(?:becomes?|becoming|would (?:otherwise )?(?:become|be)|is knocked|are knocked|is rendered|is made|gets?|falls?) ${CONDITION_LIST}`, "g"),
    read: ({ text, after, subject }) => ({ type: TRIGGER.CONDITION, patient: subject, agent: agentAfter(after), conditions: conditionsIn(text) }),
  },
  {
    pattern: /\b(?:would be|is|are|becomes?) affected by (?:a|an|any) (?:[\w-]+ )?condition\b/g,
    read: ({ after, subject }) => ({ type: TRIGGER.CONDITION, patient: subject, agent: agentAfter(after), conditions: [] }),
  },
  {
    pattern: new RegExp(`\\b(${Object.keys(INFLICTS).join("|")})\\b`, "g"),
    read: ({ match, after, subject }) => {
      const patient = objectRoles(after);
      return patient ? { type: TRIGGER.CONDITION, agent: subject, patient, conditions: [INFLICTS[match[1]]] } : null;
    },
  },
  {
    pattern: /\bknocks ([^.;,]{1,40}?) prone\b/g,
    read: ({ match, subject }) => ({ type: TRIGGER.CONDITION, agent: subject, patient: objectRoles(match[1]), conditions: ["prone"] }),
  },

  // -- named actions ---------------------------------------------------------------------------------
  {
    pattern: new RegExp(`\\b(?:(successfully|critically succeeds? (?:at|on|in) an attempt to|succeeds? (?:at|on|in) an attempt to|fails? (?:in )?(?:an|their|its|his|her|your) attempts? to|critically fails? (?:an|their|its|his|her|your) attempts? to|makes? a successful) |attempts? to |tries to |is about to |uses? |using |(?=(?:escapes|disarms|shoves|trips|repositions|demoralizes|feints|seeks|hides|sneaks|raises a shield|leaps|climbs|swims|mounts)\\b))(?:the )?(${ACTION_NAME}(?:(?:,? or|,? and|,) ${ACTION_NAME})*)(?= attempt\\b| action\\b|[\\s.,;]|$)`, "g"),
    read: ({ match, after, subject }) => {
      const how = match[1] ?? "";
      const outcomes = !how ? [] : /fail/.test(how) ? (/critically/.test(how) ? ["criticalFailure"] : ["failure", "criticalFailure"])
        : /critically/.test(how) ? ["criticalSuccess"] : ["success", "criticalSuccess"];
      const slugs = [...new Set([...match[2].matchAll(new RegExp(ACTION_NAME, "g"))].map((found) => ACTION_SLUGS[found[0]]))];
      return { type: TRIGGER.ACTION, agent: subject, patient: objectRoles(after.replace(/^\s*(?:attempt|action)\b/, "")), slugs, outcomes };
    },
  },

  // -- initiative ------------------------------------------------------------------------------------
  {
    pattern: new RegExp(`\\b(?:(?:is|are) about to roll|would roll|rolls?|rolling)(?: for)? initiative\\b|\\b(?:(?:is|are) about to roll|would roll|rolls?|attempts?) (?:${POSSESSIVE} )?(?:[\\w'-]+ ){0,4}?checks? (?:to determine|for) (?:\\w+ )?initiative\\b`, "g"),
    read: ({ subject }) => ({ type: TRIGGER.INITIATIVE, agent: subject }),
  },

  // -- checks ----------------------------------------------------------------------------------------
  {
    pattern: new RegExp(`\\b(?:attempts?|rolls?|makes?|would attempt|must attempt|is about to (?:roll|attempt|make)|are about to (?:roll|attempt|make)) (?:${POSSESSIVE} )?(?:[\\w'-]+ ){0,2}?(?:saving throws?|saves?)\\b`, "g"),
    read: ({ subject }) => ({ type: TRIGGER.SAVE, agent: subject, outcomes: [] }),
  },
  {
    pattern: new RegExp(`\\b(?:critically )?(?:fails?|succeeds?)(?:,? or (?:critically )?(?:fails?|succeeds?))?(?:,? \\(?but (?:doesn't|don't|does not|do not|not) critically(?: fail)?\\)?,?)? (?:on |at |in |with )?(?:${POSSESSIVE} )?(?:[\\w'-]+,? ){0,4}?(?:saving throws?|saves?)\\b`, "g"),
    read: ({ text, subject }) => ({ type: TRIGGER.SAVE, agent: subject, outcomes: [...outcomes(text, { fail: true }), ...outcomes(text, { fail: false })] }),
  },
  {
    pattern: new RegExp(`\\b(?:attempts?|rolls?|makes?|would attempt|is about to (?:roll|attempt|make)) (?:${POSSESSIVE} )?(?!flat |recovery |attack )(?:[\\w'-]+ ){0,2}?checks?\\b`, "g"),
    read: ({ subject }) => ({ type: TRIGGER.CHECK, agent: subject, outcomes: [] }),
  },
  {
    pattern: new RegExp(`\\b(?:critically )?(?:fails?|succeeds?)(?:,? or (?:critically )?(?:fails?|succeeds?))?(?:,? \\(?but (?:doesn't|don't|does not|do not|not) critically(?: fail)?\\)?,?)? (?:on |at |in |with )?(?:${POSSESSIVE} )?(?!flat |recovery |attack )(?:[\\w'-]+,? ){0,6}?checks?\\b`, "g"),
    read: ({ text, subject }) => ({ type: TRIGGER.CHECK, agent: subject, outcomes: [...outcomes(text, { fail: true }), ...outcomes(text, { fail: false })] }),
  },

  // -- turns -----------------------------------------------------------------------------------------
  {
    pattern: /\b(?:starts?|begins?) (?:its|their|your|his|her|a|the) (?:[\w'-]+ )?turn\b|\bturn (?:begins|starts)\b|\b(?:start|beginning) of (?:its|your|their|a creature's|each|the) [\w' -]{0,20}?turn\b/g,
    read: ({ text, subject }) => ({ type: TRIGGER.TURN_START, agent: /\byour\b/.test(text) ? ["self"] : subject }),
  },
  {
    pattern: /\bends? (?:its|their|your|his|her|a|the) (?:[\w'-]+ )?turn\b|\bturn ends\b|\bend of (?:its|your|their|a creature's|each|the) [\w' -]{0,20}?turn\b/g,
    read: ({ text, subject }) => ({ type: TRIGGER.TURN_END, agent: /\byour\b/.test(text) ? ["self"] : subject }),
  },
];

// Whose distance a range measures: the creature named just before it ("an ally within 15 feet is
// hit" is about the ally, however far the attacker stands). Null when no creature is named there.
function rangeRoleOf(text, index) {
  const nouns = [...text.slice(Math.max(0, index - 40), index).matchAll(/\b(all(?:y|ies)|enem(?:y|ies)|foes?|opponents?|creatures?)\b/gi)];
  const noun = nouns.at(-1)?.[1]?.toLowerCase();
  if (!noun) return null;
  if (noun.startsWith("all")) return "ally";
  return noun.startsWith("creature") ? "any" : "enemy";
}

function rangeOf(text) {
  const feet = /\bwithin (\d+)[ -](?:feet|foot|ft)\b/.exec(text);
  if (feet) return { rangeFeet: Number(feet[1]), reach: false, rangeRole: rangeRoleOf(text, feet.index) };
  if (/\b(?:within|in|inside|into) (?:[\w'-]+ ){0,4}?reach\b/.test(text)) return { rangeFeet: null, reach: true, rangeRole: null };
  const adjacent = /\badjacent\b|\bnext to\b/.exec(text);
  if (adjacent) return { rangeFeet: 5, reach: false, rangeRole: rangeRoleOf(text, adjacent.index) };
  return { rangeFeet: null, reach: false, rangeRole: null };
}

const cache = new Map();

/** Trigger prose -> { clauses, rangeFeet, reach }. Cached: compendium triggers repeat endlessly. */
export function parseTrigger(value) {
  const text = triggerPart(value);
  if (cache.has(text)) return cache.get(text);
  const found = [];
  for (const detector of DETECTORS) {
    for (const match of text.matchAll(detector.pattern)) found.push({ detector, match, start: match.index, end: match.index + match[0].length });
  }
  // Earliest first; of overlapping matches the first detector listed (the more specific) wins.
  found.sort((left, right) => left.start - right.start || DETECTORS.indexOf(left.detector) - DETECTORS.indexOf(right.detector));
  const kept = [];
  for (const entry of found) {
    if (kept.some((other) => entry.start < other.end && other.start < entry.end)) continue;
    kept.push(entry);
  }
  kept.sort((left, right) => left.start - right.start);

  const clauses = [];
  let previous = null;
  kept.forEach((entry, index) => {
    const floor = index > 0 ? kept[index - 1].end : 0;
    const sentence = Math.max(text.lastIndexOf(".", entry.start - 1), text.lastIndexOf(";", entry.start - 1), text.lastIndexOf(":", entry.start - 1)) + 1;
    const before = text.slice(Math.max(floor, sentence), entry.start);
    const ceiling = index + 1 < kept.length ? kept[index + 1].start : text.length;
    const after = text.slice(entry.end, ceiling);
    const subject = subjectRoles(before, index === 0) ?? previous ?? ["self"];
    previous = subject;
    const clause = entry.detector.read({ text: entry.match[0], match: entry.match, subject, after });
    if (clause) clauses.push(clause);
  });
  const parsed = Object.freeze({ clauses, ...rangeOf(text) });
  if (cache.size > 5000) cache.clear();
  cache.set(text, parsed);
  return parsed;
}
