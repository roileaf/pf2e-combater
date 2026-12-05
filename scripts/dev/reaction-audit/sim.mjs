// Every compendium reaction, through the real matcher, against a battery of trigger events.
// A reactor R stands with an ally A beside it and an enemy E adjacent; each scenario is one event.
// usage: node scripts/dev/reaction-audit/sim.mjs <pf2e|sf2e|dnd5e> [bucket-or-"fires:<scenario>"] [limit] [offset] [shuffle]
// Run extract.cjs for the system first.
import fs from "node:fs";
const load = (file) => import(new URL(`../../${file}`, import.meta.url).href);
const { matchReactions } = await load("reactions/matcher.js");
const { ruleFor } = await load("reactions/rules.js");
const { parseTrigger } = await load("reactions/trigger-text.js");
const { EVENT_KIND, moveTriggerEvent, turnTriggerEvent, conditionTriggerEvent, initiativeTriggerEvent } = await load("reactions/events.js");

const system = process.argv[2];
const here = new URL("./.cache/", import.meta.url);
const all = JSON.parse(fs.readFileSync(new URL(`reactions-${system}.json`, here)));
const slugify = (value) => String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

const scene = { grid: { size: 100, distance: 5 } };
const tok = (id, x, y) => ({ id, x, y, width: 1, height: 1, elevation: 0, parent: scene, name: id });
const mk = (hpR = 20, hpA = 20, hpE = 20) => {
  const shield = { itemId: "sh", hardness: 5, raised: true, broken: false, destroyed: false };
  const actors = {
    R: { id: "R", uuid: "Actor.R", alliance: "party", getReach: () => 5, attributes: { shield }, system: { attributes: { hp: { value: hpR } } } },
    A: { id: "A", uuid: "Actor.A", alliance: "party", getReach: () => 5, system: { attributes: { hp: { value: hpA } } } },
    E: { id: "E", uuid: "Actor.E", alliance: "opposition", getReach: () => 5, system: { attributes: { hp: { value: hpE } } } },
  };
  const tokens = { R: tok("tR", 0, 0), A: tok("tA", 0, 100), E: tok("tE", 100, 0) };
  const combatants = ["R", "A", "E"].map((key) => ({ id: `c${key}`, name: key, actorId: key, tokenId: tokens[key].id, actor: actors[key], token: tokens[key] }));
  const combat = { id: "c1", round: 1, turn: 2, started: true, combatants, combatant: combatants[2] };
  return { combat, tokens, combatants };
};
const ev = (kind, source, target, extra = {}) => ({
  id: "e", kind, combatId: "c1", stamp: "c1:1:2", source: source ? { tokenId: `t${source}`, actorId: source, name: source } : { tokenId: null, actorId: null, name: "" },
  targets: target ? [{ tokenId: `t${target}`, actorId: target }] : [], outcome: null, total: 25, dc: 20, traits: [], options: [], ranged: false,
  amount: null, damageTypes: [], path: [], maybeStep: false, originUuid: "Actor.X.Item.y", messagePublic: true, seenBy: [], isReroll: false, ...extra,
});
const K = EVENT_KIND;
const CONDITIONS = ["blinded", "clumsy", "confused", "controlled", "dazzled", "deafened", "doomed", "drained", "enfeebled", "fascinated", "fatigued", "fleeing",
  "frightened", "grabbed", "immobilized", "off-guard", "paralyzed", "petrified", "prone", "quickened", "restrained", "sickened", "slowed", "stunned",
  "stupefied", "unconscious", "wounded", "charmed", "grappled", "incapacitated", "poisoned", "exhaustion", "suppressed", "glitching", "untethered"];
const gains = (index) => ({ combat, combatants }) => conditionTriggerEvent({ combat, combatant: combatants[index], conditions: CONDITIONS, name: "a condition" });
const loses = (index) => ({ combat, combatants }) => conditionTriggerEvent({ combat, combatant: combatants[index], conditions: CONDITIONS, name: "a condition", lost: true });
const ACTIONS = ["escape", "disarm", "grapple", "shove", "trip", "reposition", "demoralize", "feint", "recall-knowledge", "seek", "hide", "sneak", "tumble-through",
  "raise-a-shield", "high-jump", "long-jump", "leap", "climb", "swim", "balance", "arrest-a-fall", "grab-an-edge", "maneuver-in-flight", "create-a-diversion", "lie",
  "steal", "pick-a-lock", "disable-device", "treat-wounds", "battle-medicine", "bon-mot", "mount"];
const named = (source, target, outcome) => ACTIONS.map((slug) => [`${source} ${slug} (${outcome})`, () => ev(K.SKILL_CHECK, source, target, { outcome, slug })]);
const initiative = (index) => ({ combat, combatants }) => initiativeTriggerEvent({ combat, combatant: combatants[index] });
const SCENARIOS = [
  ["enemy hits me", () => ev(K.STRIKE, "E", "R", { outcome: "success" })],
  ["enemy crits me", () => ev(K.STRIKE, "E", "R", { outcome: "criticalSuccess" })],
  ["enemy misses me", () => ev(K.STRIKE, "E", "R", { outcome: "failure" })],
  ["enemy crit-misses me", () => ev(K.STRIKE, "E", "R", { outcome: "criticalFailure" })],
  ["enemy ranged hit on me", () => ev(K.STRIKE, "E", "R", { outcome: "success", ranged: true })],
  ["enemy ranged miss on me", () => ev(K.STRIKE, "E", "R", { outcome: "failure", ranged: true })],
  ["enemy ranged hit on my ally", () => ev(K.STRIKE, "E", "A", { outcome: "success", ranged: true })],
  ["ally ranged hit on enemy", () => ev(K.STRIKE, "A", "E", { outcome: "success", ranged: true })],
  ["ally crit-misses enemy", () => ev(K.STRIKE, "A", "E", { outcome: "criticalFailure" })],
  ["ally crit-fails a check", () => ev(K.SKILL_CHECK, "A", null, { outcome: "criticalFailure" })],
  ["ally crit-fails a save", () => ev(K.SAVE, "A", null, { outcome: "criticalFailure" })],
  ["enemy crit-fails a save", () => ev(K.SAVE, "E", null, { outcome: "criticalFailure" })],
  ["ally turn starts", ({ combat, combatants }) => turnTriggerEvent({ combat, combatant: combatants[1], kind: K.TURN_START })],
  ["enemy healing/fortune/mental effect", () => ev(K.ACTION_USED, "E", null, { traits: ["healing", "fortune", "misfortune", "mental", "linguistic", "sonic", "fear", "emotion", "visual"] })],
  ["enemy hits my ally", () => ev(K.STRIKE, "E", "A", { outcome: "success" })],
  ["enemy crits my ally", () => ev(K.STRIKE, "E", "A", { outcome: "criticalSuccess" })],
  ["enemy misses my ally", () => ev(K.STRIKE, "E", "A", { outcome: "failure" })],
  ["I hit enemy", () => ev(K.STRIKE, "R", "E", { outcome: "success" })],
  ["I crit enemy", () => ev(K.STRIKE, "R", "E", { outcome: "criticalSuccess" })],
  ["I miss enemy", () => ev(K.STRIKE, "R", "E", { outcome: "failure" })],
  ["I crit-miss enemy", () => ev(K.STRIKE, "R", "E", { outcome: "criticalFailure" })],
  ["ally hits enemy", () => ev(K.STRIKE, "A", "E", { outcome: "success" })],
  ["ally crits enemy", () => ev(K.STRIKE, "A", "E", { outcome: "criticalSuccess" })],
  ["ally misses enemy", () => ev(K.STRIKE, "A", "E", { outcome: "failure" })],
  ["enemy damage roll on me (slashing)", () => ev(K.DAMAGE_ROLL, "E", "R", { amount: 9, damageTypes: ["slashing"] })],
  ["enemy damage roll on me (fire)", () => ev(K.DAMAGE_ROLL, "E", "R", { amount: 9, damageTypes: ["fire"] })],
  ["enemy damage roll on me (cold)", () => ev(K.DAMAGE_ROLL, "E", "R", { amount: 9, damageTypes: ["cold"] })],
  ["enemy damage roll on me (electricity)", () => ev(K.DAMAGE_ROLL, "E", "R", { amount: 9, damageTypes: ["electricity"] })],
  ["enemy damage roll on ally", () => ev(K.DAMAGE_ROLL, "E", "A", { amount: 9, damageTypes: ["slashing"] })],
  ["my damage roll on enemy", () => ev(K.DAMAGE_ROLL, "R", "E", { amount: 9, damageTypes: ["slashing"] })],
  ["I take damage", () => ev(K.DAMAGE_TAKEN, null, "R")],
  ["ally takes damage", () => ev(K.DAMAGE_TAKEN, null, "A")],
  ["I drop to 0", () => ev(K.DAMAGE_TAKEN, null, "R"), [0, 20, 20]],
  ["ally drops to 0", () => ev(K.DAMAGE_TAKEN, null, "A"), [20, 0, 20]],
  ["enemy drops to 0 on my turn", () => ev(K.DAMAGE_TAKEN, null, "E"), [20, 20, 0], "R"],
  ["enemy drops to 0 on ally's turn", () => ev(K.DAMAGE_TAKEN, null, "E"), [20, 20, 0], "A"],
  ["enemy casts a spell", () => ev(K.SPELL_CAST, "E", null, { traits: ["manipulate", "concentrate"] })],
  ["ally casts a spell", () => ev(K.SPELL_CAST, "A", null, { traits: ["manipulate", "concentrate"] })],
  ["I cast a spell", () => ev(K.SPELL_CAST, "R", null, { traits: ["manipulate", "concentrate"] })],
  ["enemy manipulate action", () => ev(K.ACTION_USED, "E", null, { traits: ["manipulate"] })],
  ["enemy move action", () => ev(K.ACTION_USED, "E", null, { traits: ["move"] })],
  ["enemy concentrate action", () => ev(K.ACTION_USED, "E", null, { traits: ["concentrate"] })],
  ["enemy auditory action", () => ev(K.ACTION_USED, "E", null, { traits: ["auditory"] })],
  ["enemy ranged strike in reach", () => ev(K.STRIKE, "E", "A", { outcome: "failure", ranged: true })],
  ["enemy leaves my reach", ({ combat, tokens }) => moveTriggerEvent({ token: tokens.E, path: [{ x: 100, y: 0 }, { x: 900, y: 0 }], combat })],
  ["enemy enters my reach", ({ combat, tokens }) => moveTriggerEvent({ token: tokens.E, path: [{ x: 900, y: 0 }, { x: 100, y: 0 }], combat })],
  ["enemy comes within 30 ft", ({ combat, tokens }) => moveTriggerEvent({ token: tokens.E, path: [{ x: 1500, y: 0 }, { x: 500, y: 0 }], combat })],
  ["ally ends move adjacent", ({ combat, tokens }) => moveTriggerEvent({ token: tokens.A, path: [{ x: 0, y: 900 }, { x: 0, y: 100 }], combat, tagged: true })],
  ["ally leaves my reach", ({ combat, tokens }) => moveTriggerEvent({ token: tokens.A, path: [{ x: 0, y: 100 }, { x: 0, y: 900 }], combat, tagged: true })],
  ["I move", ({ combat, tokens }) => moveTriggerEvent({ token: tokens.R, path: [{ x: 0, y: 0 }, { x: 0, y: 900 }], combat, tagged: true })],
  ["I fail a save", () => ev(K.SAVE, "R", null, { outcome: "failure" })],
  ["I crit-fail a save", () => ev(K.SAVE, "R", null, { outcome: "criticalFailure" })],
  ["I succeed a save", () => ev(K.SAVE, "R", null, { outcome: "success" })],
  ["I crit-succeed a save", () => ev(K.SAVE, "R", null, { outcome: "criticalSuccess" })],
  ["ally fails a save", () => ev(K.SAVE, "A", null, { outcome: "failure" })],
  ["ally succeeds a save", () => ev(K.SAVE, "A", null, { outcome: "success" })],
  ["enemy fails a save", () => ev(K.SAVE, "E", null, { outcome: "failure" })],
  ["enemy succeeds a save", () => ev(K.SAVE, "E", null, { outcome: "success" })],
  ["I fail a check", () => ev(K.SKILL_CHECK, "R", null, { outcome: "failure" })],
  ["I crit-fail a check", () => ev(K.SKILL_CHECK, "R", null, { outcome: "criticalFailure" })],
  ["I succeed a check", () => ev(K.SKILL_CHECK, "R", null, { outcome: "success" })],
  ["I crit-succeed a check", () => ev(K.SKILL_CHECK, "R", null, { outcome: "criticalSuccess" })],
  ["ally fails a check", () => ev(K.SKILL_CHECK, "A", null, { outcome: "failure" })],
  ["ally succeeds a check", () => ev(K.SKILL_CHECK, "A", null, { outcome: "criticalSuccess" })],
  ["enemy fails a check", () => ev(K.SKILL_CHECK, "E", "R", { outcome: "criticalFailure" })],
  ["enemy succeeds a check", () => ev(K.SKILL_CHECK, "E", "R", { outcome: "success" })],
  ["my turn starts", ({ combat, combatants }) => turnTriggerEvent({ combat, combatant: combatants[0], kind: K.TURN_START })],
  ["my turn ends", ({ combat, combatants }) => turnTriggerEvent({ combat, combatant: combatants[0], kind: K.TURN_END })],
  ["enemy turn starts", ({ combat, combatants }) => turnTriggerEvent({ combat, combatant: combatants[2], kind: K.TURN_START })],
  ["enemy turn ends", ({ combat, combatants }) => turnTriggerEvent({ combat, combatant: combatants[2], kind: K.TURN_END })],
  ["ally turn ends", ({ combat, combatants }) => turnTriggerEvent({ combat, combatant: combatants[1], kind: K.TURN_END })],
  ["I gain a condition", gains(0)],
  ["ally gains a condition", gains(1)],
  ["enemy gains a condition", gains(2), null, "A"],
  ["enemy gains a condition on my turn", gains(2), null, "R"],
  ["I lose a condition", loses(0)],
  ["ally loses a condition", loses(1)],
  ["enemy loses a condition", loses(2)],
  ...named("E", "R", "success"), ...named("E", "R", "criticalFailure"), ...named("A", "E", "success"), ...named("A", "E", "failure"),
  ...named("R", "E", "success"), ...named("R", "E", "failure"),
  ["enemy throws a rock at me", () => ev(K.STRIKE, "E", "R", { outcome: "success", ranged: true, itemName: "Rock" })],
  ["I roll initiative", initiative(0)],
  ["ally rolls initiative", initiative(1)],
  ["enemy rolls initiative", initiative(2)],
];

const unique = new Map();
for (const entry of all) {
  const trigger = entry.trigger ?? (entry.condition || entry.description) ?? "";
  const slug = slugify(entry.slug ?? entry.name);
  const key = `${slug}|${trigger.toLowerCase()}`;
  const seen = unique.get(key) ?? { name: entry.name, slug, trigger, count: 0, hazard: 0 };
  seen.count += 1;
  if (entry.owner === "hazard") seen.hazard += 1;
  unique.set(key, seen);
}

function fires(row) {
  const out = [];
  for (const [label, build, hp, turn] of SCENARIOS) {
    const board = mk(...(hp ?? []));
    if (turn) board.combat.combatant = board.combatants.find((entry) => entry.name === turn);
    const event = build(board);
    if (!event) continue;
    const matches = matchReactions(event, board.combat, {
      reactionUsed: () => false, reactionBlock: () => null, awaitingFirstTurn: () => false, reactionsBeforeFirstTurn: true,
      actorReactions: (actor) => (actor.id === "R" ? [{ id: "x", slug: row.slug, name: row.name, trigger: row.trigger, traits: [] }] : []),
      strikesFor: () => [{ id: "s", label: "Strike" }],
    });
    if (matches.length) out.push(label);
  }
  return out;
}

const rows = [];
for (const row of unique.values()) {
  const curated = Boolean(ruleFor(row.slug, row.name));
  const parsed = parseTrigger(row.trigger);
  const hits = fires(row);
  const placeBound = parsed.clauses.length > 0 && parsed.clauses.every((clause) => clause.type === "enter") && !parsed.reach && parsed.rangeFeet === null;
  const bucket = hits.length ? (curated ? "curated: prompts" : "read from trigger: prompts")
    : curated ? "curated: silent in this battery"
    : !row.trigger ? "no trigger text on the item"
    : placeBound ? "names a place (GM's call)"
    : parsed.clauses.length ? "parsed but nothing fired"
    : "not understood";
  rows.push({ ...row, bucket, hits, clauses: parsed.clauses.map((clause) => clause.type) });
}
const total = rows.reduce((sum, row) => sum + row.count, 0);
console.log(`${system}: ${total} reactions, ${rows.length} unique`);
const buckets = new Map();
for (const row of rows) {
  const entry = buckets.get(row.bucket) ?? { copies: 0, unique: 0 };
  entry.copies += row.count;
  entry.unique += 1;
  buckets.set(row.bucket, entry);
}
for (const [bucket, entry] of [...buckets.entries()].toSorted((a, b) => b[1].copies - a[1].copies)) {
  console.log(`  ${bucket.padEnd(34)} ${String(entry.copies).padStart(5)} (${(entry.copies / total * 100).toFixed(1)}%)  ${entry.unique} unique`);
}
// Hazards are traps the GM springs, not a combatant's reaction: the score that matters leaves them out.
const prompting = (row) => row.bucket.endsWith("prompts");
const creatures = rows.reduce((sum, row) => sum + row.count - row.hazard, 0);
const creaturesPrompting = rows.filter(prompting).reduce((sum, row) => sum + row.count - row.hazard, 0);
const withTrigger = rows.filter((row) => row.trigger || prompting(row)).reduce((sum, row) => sum + row.count - row.hazard, 0);
console.log(`  creatures only (no hazards): ${creaturesPrompting} of ${creatures} prompt (${(creaturesPrompting / creatures * 100).toFixed(1)}%); of those with a trigger written, ${(creaturesPrompting / withTrigger * 100).toFixed(1)}%`);
const perScenario = new Map();
for (const row of rows) for (const label of row.hits) perScenario.set(label, (perScenario.get(label) ?? 0) + 1);
if (!process.argv[3]) console.log("  unique reactions answering each trigger:\n   ", SCENARIOS.filter(([label]) => !/^[EAR] [a-z-]+ \(/.test(label)).map(([label]) => `${label}: ${perScenario.get(label) ?? 0}`).join("\n    "));
fs.writeFileSync(new URL(`sim-${system}.json`, here), JSON.stringify(rows));

const dump = process.argv[3];
if (dump) {
  const limit = Number(process.argv[4] ?? 50);
  const offset = Number(process.argv[5] ?? 0);
  let list = dump.startsWith("fires:") ? rows.filter((row) => row.hits.includes(dump.slice(6))) : rows.filter((row) => row.bucket.startsWith(dump));
  if (process.argv.includes("creatures")) list = list.filter((row) => row.count > row.hazard);
  list = process.argv[6] === "shuffle" ? list.map((row, index) => [(index * 7919) % 1009, row]).toSorted((a, b) => a[0] - b[0]).map(([, row]) => row) : list.toSorted((a, b) => b.count - a.count);
  for (const row of list.slice(offset, offset + limit)) console.log(`${String(row.count).padStart(3)} ${row.name} :: ${row.trigger.slice(0, 160)}\n      [${row.clauses.join(",")}] => ${row.hits.join("; ")}`);
}
