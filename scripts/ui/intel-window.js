import { MODULE_ID } from "../constants.js";
import { t } from "../i18n.js";
import { isDnd5e } from "../system.js";

// D&D 5e: facts come from Study, not Recall Knowledge, and its numbers aren't level-scaled (no bands).
function knowledgeText(text) {
  return isDnd5e() ? String(text).replaceAll("Recall Knowledge", "Study") : text;
}
import {
  INTEL_REVEAL_MODES,
  NONE_FACT_ID,
  normalizeIntelDetails,
  normalizeIntelFalseInformation,
  normalizeIntelLedger,
  normalizeIntelRevealMode,
  PARTY_INTEL_AUDIENCE,
  knownCreaturesView,
} from "../rules/intel-ledger.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

function randomId(prefix) {
  return `${prefix}-${globalThis.foundry?.utils?.randomID?.() ?? Date.now()}`;
}

function inputName(index, categoryId) {
  return `intel.${index}.${categoryId}`;
}

function revealModeInputName(index) {
  return `intel.${index}.revealMode`;
}

const REQUEST_OUTCOME_LABELS = {
  criticalsuccess: () => t("Intel.RequestCriticalSuccess", "Critical Success"),
  success: () => t("Intel.RequestSuccess", "Success"),
  failure: () => t("Intel.RequestFailure", "Failure"),
  criticalfailure: () => t("Intel.RequestCriticalFailure", "Critical Failure"),
};

// The Recall Knowledge question the GM is answering: who asked what, and how the check went.
export function requestModel(request) {
  if (!request?.questionLabel) return null;
  const outcome = REQUEST_OUTCOME_LABELS[request.outcome] ? request.outcome : null;
  return {
    title: request.actorName
      ? t("Intel.RequestAsked", "{name} asked about {question}", { name: request.actorName, question: request.questionLabel })
      : t("Intel.RequestAskedAnon", "Asked about {question}", { question: request.questionLabel }),
    outcome,
    outcomeLabel: outcome ? REQUEST_OUTCOME_LABELS[outcome]() : "",
    attemptLabel: t("RecallKnowledge.Attempt", "Attempt {number}", { number: request.attempt ?? 1 }),
    hint: outcome === "criticalfailure"
      ? t("Intel.RequestHintFalse", "Give false information in the highlighted rows.")
      : t("Intel.RequestHint", "The highlighted rows answer the question."),
  };
}

// The GM's free-text notes: editable with their own reveal tick; players see them once revealed.
export function detailsModel(entry, index, { editable = false } = {}) {
  const details = normalizeIntelDetails(entry?.details);
  const revealed = details.revealed;
  return {
    text: details.text,
    revealed,
    hasText: Boolean(details.text),
    visible: editable || (revealed && Boolean(details.text)),
    // New notes are shown to players unless the GM unticks them.
    autoReveal: !details.text,
    inputName: `intel.${index}.details`,
    label: t("Intel.DetailsLabel", "Details"),
    placeholder: t("Intel.DetailsPlaceholder", "Notes for the players: lore, behaviour, rumours, anything the checks don't cover."),
    toggleLabel: revealed
      ? t("Intel.DetailsHide", "Hide these notes from players")
      : t("Intel.DetailsReveal", "Reveal these notes to players"),
    statusLabel: revealed
      ? t("Intel.DetailsShown", "Shown to players")
      : t("Intel.DetailsHidden", "Hidden from players"),
  };
}

function factCountLabel(count) {
  if (count === 1) return t("Intel.FactOne", "1 fact");
  return t("Intel.FactMany", "{count} facts", { count });
}

function selectedCountLabel(selected, total) {
  return t("Intel.SelectedCount", "{selected}/{total} selected", { selected, total });
}

function factPreviewLabel(values) {
  if (!values.length) return "";
  if (values.length <= 2) return values.join(", ");
  return `${values.slice(0, 2).join(", ")} ${t("Intel.MoreFacts", "+{count} more", { count: values.length - 2 })}`;
}

const FALSE_FACT_FALLBACKS = {
  identity: ["aberration", "animal", "beast", "celestial", "construct", "dragon", "elemental", "fey", "fiend", "humanoid", "ooze", "plant", "spirit", "undead"],
  traits: ["aberration", "animal", "beast", "celestial", "construct", "dragon", "elemental", "fey", "fiend", "humanoid", "ooze", "plant", "spirit", "undead"],
  weaknesses: ["acid", "cold", "electricity", "fire", "force", "mental", "poison", "sonic", "spirit", "vitality", "void"],
  resistances: ["acid", "cold", "electricity", "fire", "force", "mental", "poison", "sonic", "spirit", "vitality", "void"],
  immunities: ["acid", "bleed", "cold", "death-effects", "disease", "electricity", "fire", "mental", "paralyzed", "poison", "precision", "unconscious"],
};

// Common creature abilities a GM may plant as false Recall Knowledge.
const FALSE_ABILITY_FACTS = {
  strikes: ["Claw", "Jaws", "Fist", "Tail", "Horn", "Tentacle", "Longsword", "Spear", "Greataxe", "Shortbow", "Longbow", "Crossbow"],
  actions: ["Reactive Strike", "Grab", "Improved Grab", "Knockdown", "Push", "Trample", "Swallow Whole", "Breath Weapon", "Frightful Presence", "Constrict", "Rend", "Pounce", "Sneak Attack", "Shield Block"],
  passives: ["Ferocity", "Regeneration", "Fast Healing", "Void Healing", "Aura", "All-Around Vision", "Darkvision", "Scent", "Swarm Mind", "Tremorsense"],
};

function localizedConfigOptions(mapNames, fallback = []) {
  const values = new Map();
  for (const mapName of mapNames) {
    for (const [id, rawEntry] of Object.entries(globalThis.CONFIG?.PF2E?.[mapName] ?? {})) {
      // Some PF2e maps hold strings ("PF2E.TraitFire"), others objects ({ label, attribute } for skills).
      const rawLabel = typeof rawEntry === "string" ? rawEntry : String(rawEntry?.label ?? "");
      const localized = rawLabel ? globalThis.game?.i18n?.localize?.(rawLabel) ?? rawLabel : "";
      values.set(String(id), String(localized || rawLabel || id));
    }
  }
  for (const id of fallback) {
    if (!values.has(id)) values.set(id, id.replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()));
  }
  return [...values].map(([id, label]) => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label));
}

function falseFactOptions(categoryId) {
  if (categoryId === "saves") return ["fortitude", "reflex", "will"].map((id) => ({ id, label: id[0].toUpperCase() + id.slice(1) }));
  if (categoryId === "perception") return [{ id: "perception", label: t("Intel.Perception", "Perception") }];
  if (categoryId === "identity" || categoryId === "traits") {
    return localizedConfigOptions(["creatureTraits"], FALSE_FACT_FALLBACKS[categoryId]);
  }
  if (categoryId === "skills") return localizedConfigOptions(["skills"], ["acrobatics", "athletics", "deception", "intimidation", "stealth", "survival"]);
  if (categoryId === "languages") return localizedConfigOptions(["languages"], ["common", "draconic", "goblin", "sylvan", "undercommon"]);
  if (categoryId === "senses") return localizedConfigOptions(["senses"], ["darkvision", "low-light-vision", "scent", "tremorsense", "echolocation"]);
  if (FALSE_ABILITY_FACTS[categoryId]) {
    return FALSE_ABILITY_FACTS[categoryId].map((label) => ({ id: label.toLowerCase().replace(/[^a-z0-9]+/g, "-"), label }));
  }
  if (categoryId === "immunities") {
    return localizedConfigOptions(["damageTypes", "conditionTypes"], FALSE_FACT_FALLBACKS.immunities);
  }
  return localizedConfigOptions(["damageTypes"], FALSE_FACT_FALLBACKS[categoryId]);
}

function categoryFacts(entry, category, { editable = false } = {}) {
  const facts = editable
    ? entry.availableFacts?.[category.id] ?? entry.revealedFacts?.[category.id] ?? []
    : entry.revealedFacts?.[category.id] ?? [];
  if (editable && !facts.length) {
    return [{ id: NONE_FACT_ID, isNone: true, label: t("Intel.NoneFor", "No {category}", { category: String(category.label ?? "").toLowerCase() }) }];
  }
  return facts;
}

function selectedFactIds(value, facts) {
  if (value === true) return facts.map((fact) => fact.id);
  return Array.isArray(value) ? value : [];
}

// "Reflex DC 25", "Fire 5", or a legacy free-text record.
function falseChipLabel(record, options, valueKind) {
  if (!record?.factId && record?.text) return String(record.text);
  const label = options.find((option) => option.id === record?.factId)?.label ?? record?.factLabel ?? "";
  const value = String(record?.value ?? "").trim();
  if (!value || valueKind === "none") return label;
  return valueKind === "dc" ? `${label} DC ${value}` : `${label} ${value}`;
}

// Highest and lowest of a category's values (best/worst save, biggest resistance): only where values
// differ, and for players only once the whole category is revealed at exact values, so the marks
// never hint at a hidden fact.
function extremeFactIds(facts, { canMark = true } = {}) {
  const valued = facts.filter((fact) => Number.isFinite(Number(fact?.value)));
  if (!canMark || valued.length < 2) return { highest: new Set(), lowest: new Set() };
  const values = valued.map((fact) => Number(fact.value));
  const max = Math.max(...values);
  const min = Math.min(...values);
  if (max === min) return { highest: new Set(), lowest: new Set() };
  return {
    highest: new Set(valued.filter((fact) => Number(fact.value) === max).map((fact) => fact.id)),
    lowest: new Set(valued.filter((fact) => Number(fact.value) === min).map((fact) => fact.id)),
  };
}

function extremeMark(id, extremes) {
  if (extremes.highest.has(id)) return { extreme: "highest", extremeIcon: "fa-arrow-up", extremeLabel: t("Intel.Highest", "Highest") };
  if (extremes.lowest.has(id)) return { extreme: "lowest", extremeIcon: "fa-arrow-down", extremeLabel: t("Intel.Lowest", "Lowest") };
  return {};
}

function audienceName(id) {
  return globalThis.game?.actors?.get?.(id)?.name ?? id;
}

// "Only Merisiel believes this" for a falsehood one character holds.
function knownByLabel(record) {
  const ids = Array.isArray(record?.knownBy) ? record.knownBy : [];
  if (!ids.length) return "";
  return t("Intel.KnownOnlyBy", "Only {names}", { names: ids.map(audienceName).join(", ") });
}

// Who the GM is filing ticks under: ["party"], or one or more characters.
export function intelAudienceIds(view) {
  const ids = Array.isArray(view?.intelAudiences) && view.intelAudiences.length
    ? view.intelAudiences
    : [view?.intelAudience ?? view?.entries?.[0]?.audience ?? PARTY_INTEL_AUDIENCE];
  const clean = [...new Set(ids.map(String).filter(Boolean))];
  return clean.includes(PARTY_INTEL_AUDIENCE) || !clean.length ? [PARTY_INTEL_AUDIENCE] : clean;
}

// Clicking a card: the whole party on its own, or characters toggled in and out (none left: party).
export function nextIntelAudience(current, clicked) {
  const id = String(clicked || PARTY_INTEL_AUDIENCE);
  if (id === PARTY_INTEL_AUDIENCE) return [PARTY_INTEL_AUDIENCE];
  const characters = current.filter((entry) => entry !== PARTY_INTEL_AUDIENCE);
  const next = characters.includes(id) ? characters.filter((entry) => entry !== id) : [...characters, id];
  return next.length ? next : [PARTY_INTEL_AUDIENCE];
}

function personalFactCount(ledger) {
  return Object.values(ledger ?? {}).reduce((total, value) => total + (value === true ? 1 : (Array.isArray(value) ? value.length : 0)), 0);
}

function audienceModel(view, editable) {
  const options = Array.isArray(view?.audienceOptions) ? view.audienceOptions : [];
  if (!editable || options.length < 2) return null;
  const selected = intelAudienceIds(view);
  const ledgers = view?.entries?.[0]?.characterLedgers ?? {};
  const names = selected.map((id) => options.find((option) => option.id === id)?.label ?? audienceName(id));
  const party = selected.includes(PARTY_INTEL_AUDIENCE);
  return {
    label: t("Intel.AudienceLabel", "Known to"),
    hint: party
      ? t("Intel.AudiencePartyHint", "Every player sees what you tick.")
      : names.length > 1
        ? t("Intel.AudienceCharactersHint", "Only {names} learn what you tick; facts the whole party knows are locked.", { names: names.join(", ") })
        : t("Intel.AudienceCharacterHint", "Only {name} learns what you tick; facts the whole party knows are locked.", { name: names[0] ?? "" }),
    options: options.map((option) => {
      const count = option.isParty ? 0 : personalFactCount(ledgers[option.id]?.ledger);
      return {
        ...option,
        selected: selected.includes(option.id),
        count,
        countLabel: count ? t("Intel.AudienceOwnFacts", "{count} facts only they know", { count }) : "",
      };
    }),
    shareLabel: party
      ? t("Intel.ShareAllWithParty", "Share everything any character knows")
      : t("Intel.ShareWithSelected", "Give them everything any character knows"),
    shareHint: t("Intel.ShareHint", "Ticks every fact marked \"Known by\"; save to apply."),
  };
}

function categoryModel(entry, category, index, { editable = false } = {}) {
  const values = editable
    ? entry.available?.[category.id] ?? entry.revealed?.[category.id] ?? []
    : entry.revealed?.[category.id] ?? [];
  const facts = categoryFacts(entry, category, { editable });
  const selectedIds = selectedFactIds(entry.values?.[category.id], facts);
  // Who knows each fact: the party, and which characters. For the selected audience a fact is
  // known (ticked), partly known ("Known by Ezren": ticking gives it to the audience), or, for
  // characters, already the whole party's (ticked and locked).
  const audiences = Array.isArray(entry.audiences) && entry.audiences.length ? entry.audiences : [entry.audience ?? PARTY_INTEL_AUDIENCE];
  const forParty = audiences.includes(PARTY_INTEL_AUDIENCE);
  const tracksKnowers = editable && entry.partyValues !== undefined;
  const partyIds = tracksKnowers ? selectedFactIds(entry.partyValues?.[category.id], facts) : [];
  const characterIds = tracksKnowers
    ? Object.entries(entry.characterLedgers ?? {}).map(([id, value]) => [id, selectedFactIds(value?.ledger?.[category.id], facts)])
    : [];
  const factState = (id) => {
    if (!tracksKnowers) return { known: selectedIds.includes(id), partial: false, locked: false, knowers: [] };
    const inParty = partyIds.includes(id);
    const knowers = characterIds.filter(([, ids]) => ids.includes(id)).map(([character]) => character);
    const known = forParty ? inParty : (inParty || audiences.every((audience) => knowers.includes(audience)));
    return { known, partial: !known && knowers.length > 0, locked: !forParty && inParty, knowers };
  };
  const checkedIds = tracksKnowers ? facts.filter((fact) => factState(fact.id).known || selectedIds.includes(fact.id)).map((fact) => fact.id) : selectedIds;
  const selectedCount = checkedIds.length;
  const totalCount = facts.length;
  const falseOptions = falseFactOptions(category.id);
  const categoryFalseInformation = (Array.isArray(entry.falseInformation) ? entry.falseInformation : [])
    .filter((record) => record.category === category.id);
  const revealedFalseInformation = categoryFalseInformation.filter((record) => record.revealed === true);
  // The GM can show or hide a planted fact from the editor; a Recall Knowledge
  // result for this category additionally reveals new ones by default.
  const revealsByDefault = entry.falseInformationRevealCategory === category.id;
  const canRevealFalseInformation = editable || revealsByDefault;
  const availableCount = (entry.availableFacts?.[category.id] ?? []).length;
  const playerSeesWholeCategory = entry.values?.[category.id] === true
    || (availableCount > 0 && selectedCount >= availableCount);
  const extremes = extremeFactIds(editable ? facts : (entry.revealedFacts?.[category.id] ?? []), {
    canMark: editable || (playerSeesWholeCategory && normalizeIntelRevealMode(entry.revealMode) === INTEL_REVEAL_MODES.exact),
  });
  const revealedFactByLabel = new Map((entry.revealedFacts?.[category.id] ?? []).map((fact) => [String(fact.label), fact]));
  const revealedItems = values.map((value) => ({
    label: String(value),
    isFalse: false,
    tooltip: "",
    ...extremeMark(revealedFactByLabel.get(String(value))?.id, extremes),
    uuid: revealedFactByLabel.get(String(value))?.uuid ?? "",
    infoLabel: t("Intel.AbilityDetails", "Show details"),
  }));
  if (!editable) {
    for (const record of revealedFalseInformation) {
      const label = String(record.label || record.text || "").trim();
      if (!label) continue;
      let matchingIndex = -1;
      for (let itemIndex = revealedItems.length - 1; itemIndex >= 0; itemIndex -= 1) {
        if (!revealedItems[itemIndex].isFalse && revealedItems[itemIndex].label === label) {
          matchingIndex = itemIndex;
          break;
        }
      }
      const falseItem = {
        label,
        isFalse: true,
        tooltip: t("Intel.FalseInformationGmTooltip", "False information; players see this as normal revealed Intel."),
      };
      if (matchingIndex >= 0) revealedItems[matchingIndex] = falseItem;
      else revealedItems.push(falseItem);
    }
  }
  const falseValueKind = ["saves", "perception"].includes(category.id)
    ? "dc"
    : (["weaknesses", "resistances", "skills"].includes(category.id) ? "amount" : "none");
  const requested = editable && (entry.requestedCategories ?? []).includes(category.id);
  return {
    ...category,
    requested,
    requestedLabel: t("Intel.RequestedTag", "Asked"),
    checked: selectedCount > 0,
    inputName: inputName(index, category.id),
    values,
    hasValues: editable ? values.length > 0 : revealedItems.length > 0,
    revealedItems,
    facts: facts.map((fact) => ({
      ...fact,
      ...extremeMark(fact.id, extremes),
      infoLabel: t("Intel.AbilityDetails", "Show details"),
      inputName: inputName(index, category.id),
      ...(() => {
        const state = factState(fact.id);
        return {
          known: state.known,
          // Ticked: already known, or pre-ticked for a Recall Knowledge result (still to save).
          checked: state.known || selectedIds.includes(fact.id),
          locked: state.locked,
          partial: state.partial,
          knownByLabel: state.partial ? t("Intel.KnownByNames", "Known by {names}", { names: state.knowers.map(audienceName).join(", ") }) : "",
        };
      })(),
      lockedLabel: t("Intel.KnownToParty", "The whole party knows this"),
    })),
    selectedCount,
    totalCount,
    markIcon: selectedCount === 0 ? "fa-plus" : (selectedCount === totalCount ? "fa-check" : "fa-minus"),
    countLabel: factCountLabel(values.length),
    detailLabel: editable
      ? (selectedCount > 0 ? selectedCountLabel(selectedCount, totalCount) : factPreviewLabel(values) || t("Intel.NoSystemValues", "No system values found"))
      : factCountLabel(values.length),
    emptyLabel: t("Intel.NoSystemValues", "No system values found"),
    unknownLabel: t("Intel.Unknown", "Unknown"),
    revealAllLabel: t("Intel.ToggleCategoryAll", "Select or clear all {category} facts", { category: category.label }),
    falseInformation: categoryFalseInformation
      .map((record, recordIndex) => ({
        ...record,
        id: String(record.id ?? `false-${recordIndex}`),
        text: String(record.text ?? ""),
        inputName: `intel.${index}.falseInformation.${String(record.id ?? `false-${recordIndex}`)}`,
        entryIndex: index,
        legacy: !record.factId && Boolean(record.text),
        chipFactLabel: falseOptions.find((option) => option.id === record.factId)?.label ?? record.factLabel ?? "",
        chipLabel: falseChipLabel(record, falseOptions, falseValueKind),
        options: falseOptions.map((option) => ({ ...option, selected: option.id === record.factId })),
        hasValue: falseValueKind !== "none",
        isDc: falseValueKind === "dc",
        revealed: record.revealed === true,
        canReveal: canRevealFalseInformation,
        revealLabel: record.revealed === true
          ? t("Intel.HidePreparedFalseInformation", "Hide this misinformation from players")
          : t("Intel.RevealPreparedFalseInformation", "Reveal this prepared misinformation to players"),
        sourceLabel: [
          record.revealed === true ? t("Intel.FalseInformationRevealed", "Revealed to players") : t("Intel.FalseInformationPrepared", "Prepared; hidden from players"),
          knownByLabel(record),
          record.sourceActorName,
          record.question,
          `Attempt ${record.attempt}`,
        ].filter(Boolean).join(" · "),
      })),
    falseOptions,
    falseHasValue: falseValueKind !== "none",
    falseIsDc: falseValueKind === "dc",
    canRevealFalseInformation,
    falseDefaultRevealed: revealsByDefault,
    falseInformationLabel: t("Intel.FalseInformation", "False information"),
    addFalseInformationLabel: t("Intel.AddFalseInformation", "Add false information to {category}", { category: category.label }),
    addFalseShortLabel: t("Intel.AddFalseShort", "False fact"),
    addFalseConfirmLabel: t("Intel.AddFalseConfirm", "Add this false fact"),
    cancelFalseLabel: t("Dialog.Cancel", "Cancel"),
  };
}

// Who knows what about this creature: party characters as columns, every fact anyone knows as a
// row. A cell is "party" (everyone knows it), "own" (only some characters), or "false" (a falsehood
// that character believes).
export function knowledgeGridModel(entry, categories, audienceOptions = []) {
  const columns = (Array.isArray(audienceOptions) ? audienceOptions : [])
    .filter((option) => !option.isParty)
    .map((option) => ({ id: option.id, label: option.label, img: option.img ?? "" }));
  const ledgers = entry.characterLedgers ?? {};
  for (const [id, value] of Object.entries(ledgers)) {
    if (!columns.some((column) => column.id === id)) columns.push({ id, label: value?.name || audienceName(id), img: "" });
  }
  if (!columns.length) return null;
  const marks = {
    party: { icon: "fa-users", label: t("Intel.GridParty", "Whole party knows") },
    own: { icon: "fa-check", label: t("Intel.GridOwn", "Knows it") },
    false: { icon: "fa-triangle-exclamation", label: t("Intel.GridFalse", "Believes this false fact") },
  };
  const cell = (kind) => (kind ? { kind, ...marks[kind] } : { kind: "" });
  const groups = [];
  for (const category of categories) {
    const facts = entry.availableFacts?.[category.id] ?? [];
    const partyIds = selectedFactIds(entry.partyValues?.[category.id], facts);
    const rows = facts.flatMap((fact) => {
      const inParty = partyIds.includes(fact.id);
      const knowers = columns.filter((column) => selectedFactIds(ledgers[column.id]?.ledger?.[category.id], facts).includes(fact.id));
      if (!inParty && !knowers.length) return [];
      return [{
        label: fact.exactLabel ?? fact.label,
        cells: columns.map((column) => cell(inParty ? "party" : (knowers.includes(column) ? "own" : ""))),
      }];
    });
    for (const record of (entry.falseInformation ?? []).filter((item) => item.category === category.id && item.revealed === true)) {
      const believers = Array.isArray(record.knownBy) && record.knownBy.length ? record.knownBy : columns.map((column) => column.id);
      rows.push({
        label: record.label || record.text,
        isFalse: true,
        cells: columns.map((column) => cell(believers.includes(column.id) ? "false" : "")),
      });
    }
    if (rows.length) groups.push({ label: category.label, rows });
  }
  const rowCount = groups.reduce((total, group) => total + group.rows.length, 0);
  return {
    title: t("Intel.GridTitle", "Who knows what"),
    countLabel: t("Intel.GridCount", "{count} known facts", { count: rowCount }),
    emptyLabel: t("Intel.GridEmpty", "Nobody knows anything about this creature yet."),
    falseTag: t("Intel.GridFalseTag", "false"),
    columns,
    colspan: columns.length + 1,
    groups,
    hasRows: rowCount > 0,
  };
}

function entryModel(entry, categories, index, { canResetAttempts = false } = {}) {
  const revealMode = normalizeIntelRevealMode(entry.revealMode);
  const categoryModels = categories.map((category) => categoryModel(
    entry,
    category,
    index,
    { editable: entry.editable === true },
  ));
  const editable = entry.editable === true;
  const progressTotal = editable
    ? categoryModels.reduce((sum, category) => sum + category.totalCount, 0)
    : categoryModels.length;
  const progressCount = editable
    ? categoryModels.reduce((sum, category) => sum + category.selectedCount, 0)
    : categoryModels.filter((category) => category.hasValues).length;
  const progressTemplate = editable
    ? t("Intel.ProgressFacts", "{count} of {total} facts revealed")
    : t("Intel.ProgressTopics", "{count} of {total} topics known");
  return {
    ...entry,
    index,
    progressTotal,
    progressTemplate,
    progressLabel: progressTemplate.replace("{count}", progressCount).replace("{total}", progressTotal),
    progressPercent: progressTotal > 0 ? Math.round((progressCount / progressTotal) * 100) : 0,
    noneKnownLabel: t("Intel.NothingKnownYet", "Nothing known about this creature yet."),
    revealMode,
    // Bands are PF2e's level-scaled Low/Mid/High; 5e shows exact numbers only.
    showRevealModes: !isDnd5e(),
    revealModeOptions: isDnd5e() ? [] : [
      {
        id: INTEL_REVEAL_MODES.exact,
        label: t("Intel.RevealExact", "Exact numbers"),
        shortLabel: t("Intel.RevealExactShort", "Exact DCs"),
        hint: t("Intel.RevealExactHint", "Players see the actual DCs and amounts."),
      },
      {
        id: INTEL_REVEAL_MODES.band,
        label: t("Intel.RevealBand", "Bands only"),
        shortLabel: t("Intel.RevealBandShort", "Bands"),
        hint: t("Intel.RevealBandHint", "Players see Low, Mid, or High for level-scaled numbers."),
      },
    ].map((option) => ({
      ...option,
      inputName: revealModeInputName(index),
      checked: option.id === revealMode,
    })),
    categories: categoryModels,
    details: detailsModel(entry, index, { editable }),
    knowledgeGrid: editable ? knowledgeGridModel(entry, categories, entry.audienceOptions) : null,
    categoryColumns: [
      categoryModels.filter((_category, categoryIndex) => categoryIndex % 2 === 0),
      categoryModels.filter((_category, categoryIndex) => categoryIndex % 2 === 1),
    ],
    knownLabel: t("Intel.KnownFacts", "Revealed facts"),
    noneLabel: t("Intel.NoRevealedDataShort", "Nothing revealed"),
    selectedLabel: t("Intel.SelectedFacts", "Selected to reveal"),
    revealStyleLabel: t("Intel.RevealStyle", "Reveal style"),
    revealAllLabel: t("Intel.RevealAll", "Reveal all"),
    revealAllTooltip: knowledgeText(t(
      "Intel.RevealAllTooltip",
      "Select every available Recall Knowledge fact for this NPC. Save Intel to reveal them to players.",
    )),
    // Recall Knowledge attempt tracking is PF2e's; 5e Study has none.
    canResetAttempts: canResetAttempts && !isDnd5e(),
    resetAttemptsLabel: t("Intel.ResetAttempts", "Reset RK attempts"),
    resetAttemptsTooltip: t(
      "Intel.ResetAttemptsTooltip",
      "Reset every actor's Recall Knowledge attempt progression against this NPC.",
    ),
  };
}

// What the journal's search and trait buttons match on: only what this viewer has revealed.
const JOURNAL_TRAIT_LIMIT = 14;

export function journalSearchFields(entry) {
  const revealed = entry?.revealed ?? {};
  const labels = Object.values(revealed).flatMap((values) => (Array.isArray(values) ? values : [])).map((value) => String(value ?? ""));
  return {
    searchText: [entry?.name, ...labels].map((value) => String(value ?? "").toLowerCase()).filter(Boolean).join(" \n "),
    traitKeys: (Array.isArray(revealed.traits) ? revealed.traits : []).map((value) => String(value ?? "").trim().toLowerCase()).filter(Boolean).join("|"),
  };
}

// The most common revealed traits across the journal, as filter buttons.
export function journalTraitFilters(entries, { limit = JOURNAL_TRAIT_LIMIT } = {}) {
  const counts = new Map();
  for (const entry of Array.isArray(entries) ? entries : []) {
    const traits = Array.isArray(entry?.revealed?.traits) ? entry.revealed.traits : [];
    for (const label of new Set(traits.map((value) => String(value ?? "").trim()).filter(Boolean))) {
      const key = label.toLowerCase();
      const current = counts.get(key) ?? { id: key, label, count: 0 };
      current.count += 1;
      counts.set(key, current);
    }
  }
  return [...counts.values()]
    .toSorted((left, right) => right.count - left.count || left.label.localeCompare(right.label))
    .slice(0, Math.max(0, limit));
}

export function journalEntryMatches({ searchText = "", traitKeys = "" } = {}, { query = "", traits = [] } = {}) {
  const needle = String(query ?? "").trim().toLowerCase();
  if (needle && !String(searchText).includes(needle)) return false;
  const own = new Set(String(traitKeys).split("|").filter(Boolean));
  return [...traits].every((trait) => own.has(String(trait).toLowerCase()));
}

// What a read-only entry's header opens: the full portrait behind the thumbnail, and the creature's
// own description (its public notes) once the viewer knows what the creature is.
export function entryLinks(entry, { isGM = globalThis.game?.user?.isGM === true } = {}) {
  const actor = entry?.actor;
  const identity = entry?.values?.identity;
  const identified = isGM || identity === true || (Array.isArray(identity) && identity.length > 0);
  const img = String(actor?.img ?? "");
  return {
    portrait: Boolean(img) && !img.includes("mystery-man"),
    description: identified && Boolean(String(actor?.system?.details?.publicNotes ?? "").trim()),
  };
}

function windowContext(view, mode, { canResetAttempts = false } = {}) {
  const editable = mode === "edit" && view?.editable === true;
  const categories = view?.categories ?? [];
  const audiences = intelAudienceIds(view);
  const journal = view?.journal === true;
  const entries = (view?.entries ?? []).map((entry, index) => ({
    ...entryModel(
      { ...entry, editable, audiences, audienceOptions: view?.audienceOptions ?? [] },
      categories,
      index,
      { canResetAttempts: editable && canResetAttempts },
    ),
    ...(journal ? journalSearchFields(entry) : {}),
    ...(editable ? {} : entryLinks(entry)),
  }));
  return {
    editable,
    entries,
    request: editable ? requestModel(view?.request) : null,
    audience: audienceModel(view, editable),
    // The Known creatures journal: many creatures, so a name filter.
    search: view?.journal === true && entries.length > 1
      ? {
        placeholder: t("Intel.JournalSearch", "Search names, traits, abilities, Strikes"),
        countLabel: t("Intel.JournalCount", "{count} creatures", { count: entries.length }),
        traits: journalTraitFilters(view?.entries),
        traitsLabel: t("Intel.JournalTraitFilters", "Filter by trait"),
      }
      : null,
    journal: view?.journal === true,
    portraitTooltip: t("Intel.OpenPortrait", "Show the full portrait"),
    descriptionTooltip: t("Intel.OpenDescription", "Show this creature's description"),
    hasEntries: entries.length > 0,
    // One NPC: its Reveal all / Reset attempts sit in the window footer.
    singleEntry: entries.length === 1 ? entries[0] : null,
    title: editable
      ? (isDnd5e() ? t("Intel.ViewTitleDnd5e", "Intel") : t("Intel.ConfigureTitle", "Recall Knowledge Intel"))
      : t("Intel.ViewTitle", "Known Intel"),
    help: editable
      ? t("Intel.HelpShort", "Tick facts the party learned. Auto-fill uses a hidden defense only after its fact is ticked.")
      : knowledgeText(t("Intel.ViewHelp", "Recall Knowledge facts revealed by the GM.")),
    cancelLabel: t("Dialog.Cancel", "Cancel"),
    closeLabel: t("Dialog.Close", "Close"),
    saveLabel: t("Intel.Save", "Save intel"),
    saveChangesLabel: t("Intel.SaveChanges", "Save · {count} changes"),
    noRevealedData: knowledgeText(t("Intel.NoRevealedData", "No Recall Knowledge facts have been revealed yet.")),
    noTargetsLabel: view?.journal === true
      ? t("Intel.JournalEmpty", "Nothing is known about any creature yet.")
      : t("Intel.NoTargets", "No NPC targets available."),
  };
}

export function resolveIntelWindowView(view, viewProvider = null) {
  if (typeof viewProvider !== "function") return view ?? {};
  try {
    const fresh = viewProvider();
    return fresh && typeof fresh === "object" ? fresh : (view ?? {});
  } catch (error) {
    console.warn(`${MODULE_ID} | Failed to refresh Recall Knowledge intel window`, error);
    return view ?? {};
  }
}

const LIVE_REFRESH_HOOKS = ["renderCombatTracker", "updateCombatant", "updateToken", "updateActor", "updateCombat"];

export class IntelWindow extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: [MODULE_ID, "pf2e-combater-intel-window"],
    tag: "section",
    window: {
      frame: true,
      icon: "fa-solid fa-brain",
      positioned: true,
      resizable: true,
    },
    position: {
      width: 620,
      height: "auto",
    },
  };

  static PARTS = {
    main: {
      template: `modules/${MODULE_ID}/templates/intel-window.hbs`,
    },
  };

  constructor(view, options = {}) {
    const { mode, onSave, onResetAttempts, viewProvider, title, ...appOptions } = options;
    super({ id: randomId(`${MODULE_ID}-intel`), ...appOptions });
    this._title = typeof title === "string" && title ? title : null;
    this._search = "";
    this._traitFilters = new Set();
    this._view = view ?? {};
    this._mode = mode ?? (view?.editable === true ? "edit" : "view");
    this._onSave = typeof onSave === "function" ? onSave : null;
    this._onResetAttempts = typeof onResetAttempts === "function" ? onResetAttempts : null;
    this._viewProvider = this._mode === "view" && typeof viewProvider === "function" ? viewProvider : null;
    this._liveRefreshHooks = [];
    this._liveRefreshTimer = null;
    this._registerLiveRefreshHooks();
  }

  get title() {
    if (this._title) return this._title;
    return this._mode === "edit"
      ? (isDnd5e() ? t("Intel.ViewTitleDnd5e", "Intel") : t("Intel.ConfigureTitle", "Recall Knowledge Intel"))
      : t("Intel.ViewTitle", "Known Intel");
  }

  async _prepareContext(options) {
    await super._prepareContext(options);
    this._view = resolveIntelWindowView(this._view, this._viewProvider);
    return windowContext(this._view, this._mode, { canResetAttempts: Boolean(this._onResetAttempts) });
  }

  _registerLiveRefreshHooks() {
    if (!this._viewProvider || typeof globalThis.Hooks?.on !== "function") return;
    const refresh = () => this._scheduleLiveRefresh();
    this._liveRefreshHooks = LIVE_REFRESH_HOOKS.map((hook) => ({ hook, refresh }));
    for (const { hook } of this._liveRefreshHooks) globalThis.Hooks.on(hook, refresh);
  }

  _unregisterLiveRefreshHooks() {
    if (typeof globalThis.Hooks?.off === "function") {
      for (const { hook, refresh } of this._liveRefreshHooks) globalThis.Hooks.off(hook, refresh);
    }
    this._liveRefreshHooks = [];
    const clearTimer = globalThis.clearTimeout ?? globalThis.window?.clearTimeout;
    if (this._liveRefreshTimer && typeof clearTimer === "function") clearTimer(this._liveRefreshTimer);
    this._liveRefreshTimer = null;
  }

  _scheduleLiveRefresh() {
    if (!this._viewProvider || this._liveRefreshTimer) return;
    const setTimer = globalThis.setTimeout ?? globalThis.window?.setTimeout;
    if (typeof setTimer !== "function") {
      this.render({ force: true }).catch((error) => console.warn(`${MODULE_ID} | Intel refresh failed`, error));
      return;
    }
    this._liveRefreshTimer = setTimer(() => {
      this._liveRefreshTimer = null;
      this.render({ force: true }).catch((error) => console.warn(`${MODULE_ID} | Intel refresh failed`, error));
    }, 0);
  }

  async close(options) {
    this._unregisterLiveRefreshHooks();
    return super.close(options);
  }

  // Picking who learns the ticks redraws the facts for that audience (unsaved ticks are dropped,
  // a Recall Knowledge pre-tick is kept).
  _changeAudience(clicked) {
    const audiences = nextIntelAudience(intelAudienceIds(this._view), clicked);
    this._view = {
      ...this._view,
      intelAudiences: audiences,
      entries: (this._view.entries ?? []).map((entry) => ({ ...entry, audience: audiences[0], values: entry.preselect ?? {} })),
    };
    this.render({ force: true }).catch((error) => console.warn(`${MODULE_ID} | Intel refresh failed`, error));
  }

  // Tick every fact some character knows, so saving hands it to the selected audience.
  _shareKnownFacts() {
    for (const input of this.element.querySelectorAll(".combater-intel-fact.is-partial input[type='checkbox']:not(:disabled)")) input.checked = true;
    this._syncIntelEditorState();
  }

  // Fact ticks that differ from what the audience knew: { added, removed } by category.
  _factChanges(index) {
    const added = {};
    const removed = {};
    const entry = this.element.querySelector(`[data-intel-entry-index="${index}"]`);
    for (const input of entry?.querySelectorAll("[data-intel-fact] input[type='checkbox']:not(:disabled)") ?? []) {
      const category = input.closest("[data-intel-category]")?.dataset.intelCategory;
      if (!category) continue;
      const known = input.dataset.intelKnown === "true";
      if (input.checked && !known) (added[category] ??= []).push(input.value);
      if (!input.checked && known) (removed[category] ??= []).push(input.value);
    }
    return { added, removed };
  }

  _readForm() {
    const form = this.element.querySelector("[data-intel-form]");
    const audiences = intelAudienceIds(this._view);
    const forParty = audiences.includes(PARTY_INTEL_AUDIENCE);
    const audienceNames = Object.fromEntries(audiences.map((id) => [id, (this._view.audienceOptions ?? []).find((option) => option.id === id)?.label ?? ""]));
    return (this._view.entries ?? []).map((entry, index) => {
      const falseInformation = normalizeIntelFalseInformation(Array.from(
        this.element.querySelectorAll(`[data-intel-false-record-entry="${index}"]`),
      ).map((recordElement) => {
        const id = recordElement.dataset.intelFalseRecord;
        const existing = entry.falseInformation?.find((record) => String(record.id) === id) ?? {};
        const select = recordElement.querySelector("[data-intel-false-fact]");
        const valueInput = recordElement.querySelector("[data-intel-false-value]");
        const chip = recordElement.dataset;
        return {
          ...existing,
          id,
          category: recordElement.dataset.intelFalseCategory,
          factId: chip.intelFalseFactId ?? select?.value ?? existing.factId ?? "",
          factLabel: chip.intelFalseFactLabel ?? select?.selectedOptions?.[0]?.textContent?.trim() ?? existing.factLabel ?? "",
          value: chip.intelFalseAmount ?? valueInput?.value ?? existing.value ?? null,
          revealed: recordElement.dataset.intelFalseRevealed === "true",
          // A falsehood added now is believed by the audience it's added for.
          knownBy: existing.knownBy ?? (forParty ? [] : audiences),
        };
      }));
      const detailsRow = this.element.querySelector(`[data-intel-entry-index="${index}"] [data-intel-details]`);
      const details = detailsRow
        ? normalizeIntelDetails({
          text: detailsRow.querySelector("[data-intel-details-text]")?.value ?? "",
          revealed: detailsRow.querySelector("[data-intel-details-revealed]")?.checked === true,
        })
        : undefined;
      return {
        actor: entry.actor,
        audiences,
        audienceNames,
        ...(forParty ? {} : this._factChanges(index)),
        ...(details ? { details } : {}),
        falseInformation,
        revealMode: normalizeIntelRevealMode(Array.from(form?.elements ?? [])
          .find((element) => element?.name === revealModeInputName(index) && element.checked === true)?.value),
        value: normalizeIntelLedger(Object.fromEntries(
          (this._view.categories ?? []).map((category) => [
            category.id,
            Array.from(form?.elements ?? [])
              .filter((element) => element?.name === inputName(index, category.id) && element.checked === true)
              .map((element) => element.value),
          ]),
        )),
      };
    });
  }

  async _save(button) {
    if (!button) return;
    button.disabled = true;
    try {
      await this._onSave?.(this._readForm());
      await this.close();
    } finally {
      button.disabled = false;
    }
  }

  async _resetAttempts(index, button) {
    const entry = this._view.entries?.[index];
    if (!entry?.actor || !this._onResetAttempts) return;
    button.disabled = true;
    try {
      await this._onResetAttempts(entry.actor);
    } finally {
      button.disabled = false;
    }
  }

  _syncFactState(fact) {
    if (!fact) return;
    const checked = fact.querySelector("input[type='checkbox']")?.checked === true;
    fact.classList.toggle("is-known", checked);
    const icon = fact.querySelector(".combater-intel-fact-mark i");
    icon?.classList.toggle("fa-check", checked);
    icon?.classList.toggle("fa-plus", !checked);
  }

  _syncCategoryState(category) {
    if (!category) return;
    const inputs = Array.from(category.querySelectorAll("input[type='checkbox']"));
    const checkedCount = inputs.filter((input) => input.checked === true).length;
    const allChecked = inputs.length > 0 && checkedCount === inputs.length;
    category.classList.toggle("is-known", checkedCount > 0);
    const icon = category.querySelector(".combater-intel-category-mark i");
    icon?.classList.toggle("fa-check", allChecked);
    icon?.classList.toggle("fa-minus", checkedCount > 0 && !allChecked);
    icon?.classList.toggle("fa-plus", checkedCount === 0);
  }

  _syncEntryState(entry) {
    if (!entry) return;
    if (!entry.querySelector("[data-intel-category]")) return;
    const checkedCount = entry.querySelectorAll(
      "[data-intel-category] input[type='checkbox']:checked",
    ).length;
    entry.classList.toggle("has-revealed", checkedCount > 0);
    const status = entry.querySelector("[data-intel-status]");
    const total = Number(status?.dataset.intelTotal) || 0;
    if (status?.dataset.intelProgressTemplate) {
      status.textContent = status.dataset.intelProgressTemplate.replace("{count}", checkedCount).replace("{total}", total);
    }
    const meter = entry.querySelector("[data-intel-meter]");
    if (meter) meter.style.width = `${total > 0 ? Math.round((checkedCount / total) * 100) : 0}%`;
    this._syncSaveLabel();
  }

  // Counts fact ticks that differ from what was saved, so Save says what it will change.
  _syncSaveLabel() {
    const button = this.element?.querySelector("[data-intel-save]");
    const label = button?.querySelector("[data-intel-save-label]");
    if (!label) return;
    const factChanges = Array.from(this.element.querySelectorAll("[data-intel-fact] input[type='checkbox']"))
      .filter((input) => input.checked !== input.defaultChecked).length;
    const detailChanges = Array.from(this.element.querySelectorAll("[data-intel-details]"))
      .filter((row) => {
        const text = row.querySelector("[data-intel-details-text]");
        const revealed = row.querySelector("[data-intel-details-revealed]");
        return (text && text.value !== text.defaultValue) || (revealed && revealed.checked !== revealed.defaultChecked);
      }).length;
    const changes = factChanges + detailChanges;
    label.textContent = changes > 0
      ? String(button.dataset.saveChangesLabel ?? "").replace("{count}", changes)
      : button.dataset.saveLabel;
  }

  _syncDetailsState(row) {
    const input = row?.querySelector("[data-intel-details-revealed]");
    if (!input) return;
    const revealed = input.checked === true;
    row.classList.toggle("is-known", revealed);
    const icon = row.querySelector(".combater-intel-category-mark i");
    icon?.classList.toggle("fa-check", revealed);
    icon?.classList.toggle("fa-plus", !revealed);
    const button = row.querySelector("[data-intel-details-toggle]");
    const label = revealed
      ? t("Intel.DetailsHide", "Hide these notes from players")
      : t("Intel.DetailsReveal", "Reveal these notes to players");
    button?.setAttribute("aria-label", label);
    if (button) button.dataset.tooltip = label;
    const status = row.querySelector("[data-intel-details-status]");
    if (status) {
      status.textContent = revealed
        ? t("Intel.DetailsShown", "Shown to players")
        : t("Intel.DetailsHidden", "Hidden from players");
    }
    this._syncSaveLabel();
  }

  _syncRevealModeLabels(entry) {
    if (!entry) return;
    for (const option of entry.querySelectorAll(".combater-intel-reveal-option")) {
      option.classList.toggle("is-selected", option.querySelector("input")?.checked === true);
    }
    for (const label of entry.querySelectorAll("[data-intel-fact-label]")) {
      label.textContent = label.dataset.exactLabel || label.textContent;
    }
  }

  // Journal filter: the text matches a creature's name or anything revealed about it (traits,
  // abilities, Strikes...), and every picked trait must be one it is known to have. Kept across
  // live refreshes.
  _applySearch() {
    const filter = { query: this._search, traits: this._traitFilters };
    let shown = 0;
    for (const entry of this.element.querySelectorAll("[data-intel-entry]")) {
      const fields = "intelSearchText" in entry.dataset
        ? { searchText: entry.dataset.intelSearchText, traitKeys: entry.dataset.intelTraits ?? "" }
        : { searchText: String(entry.querySelector("h3")?.textContent ?? "").toLowerCase() };
      entry.hidden = !journalEntryMatches(fields, filter);
      if (!entry.hidden) shown += 1;
    }
    for (const button of this.element.querySelectorAll("[data-intel-trait-filter]")) {
      const active = this._traitFilters.has(button.dataset.intelTraitFilter);
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    }
    const count = this.element.querySelector("[data-intel-search-count]");
    if (count) count.textContent = shown === 1 ? t("Intel.JournalCountOne", "1 creature") : t("Intel.JournalCount", "{count} creatures", { count: shown });
  }

  // The share button only means something while a "Known by" fact is still unticked.
  _syncShareButton() {
    const button = this.element?.querySelector("[data-intel-share-known]");
    if (!button) return;
    button.disabled = !this.element.querySelector(".combater-intel-fact.is-partial input[type='checkbox']:not(:disabled):not(:checked)");
  }

  _syncIntelEditorState() {
    this._syncShareButton();
    for (const entry of this.element.querySelectorAll("[data-intel-entry]")) this._syncRevealModeLabels(entry);
    for (const fact of this.element.querySelectorAll("[data-intel-fact]")) this._syncFactState(fact);
    for (const category of this.element.querySelectorAll("[data-intel-category]")) this._syncCategoryState(category);
    for (const entry of this.element.querySelectorAll("[data-intel-entry]")) this._syncEntryState(entry);
  }

  _revealAll(entry) {
    if (!entry) return;
    for (const input of entry.querySelectorAll("[data-intel-category] input[type='checkbox']:not(:disabled)")) {
      input.checked = true;
    }
    for (const fact of entry.querySelectorAll("[data-intel-fact]")) this._syncFactState(fact);
    for (const category of entry.querySelectorAll("[data-intel-category]")) this._syncCategoryState(category);
    this._syncEntryState(entry);
  }

  _toggleCategory(category) {
    if (!category) return;
    // Facts the whole party knows stay ticked for a character audience.
    const inputs = Array.from(category.querySelectorAll("input[type='checkbox']:not(:disabled)"));
    const checked = !(inputs.length > 0 && inputs.every((input) => input.checked === true));
    for (const input of inputs) input.checked = checked;
    for (const fact of category.querySelectorAll("[data-intel-fact]")) this._syncFactState(fact);
    this._syncCategoryState(category);
    this._syncEntryState(category.closest("[data-intel-entry]"));
  }

  _falseDraft(category) {
    return category?.querySelector("[data-intel-false-draft]");
  }

  _addFalseInformation(category) {
    const draft = this._falseDraft(category);
    if (!draft) return;
    draft.hidden = false;
    draft.querySelector("select")?.focus();
  }

  _closeFalseDraft(draft) {
    if (!draft) return;
    draft.hidden = true;
    const select = draft.querySelector("[data-intel-false-fact]");
    if (select) select.value = "";
    const input = draft.querySelector("[data-intel-false-value]");
    if (input) input.value = "";
  }

  // The draft's + turns the chosen fact into a false-fact chip beside the real facts.
  _confirmFalseInformation(category) {
    const draft = this._falseDraft(category);
    const container = category?.querySelector("[data-intel-false-list]");
    const template = category?.querySelector("template[data-intel-false-template]");
    const entry = category?.closest("[data-intel-entry]");
    const select = draft?.querySelector("[data-intel-false-fact]");
    if (!draft || !container || !template || !entry || !select) return;
    if (!select.value) {
      select.focus();
      return;
    }
    const factLabel = select.selectedOptions?.[0]?.textContent?.trim() ?? select.value;
    const amount = String(draft.querySelector("[data-intel-false-value]")?.value ?? "").trim();
    const fragment = template.content.cloneNode(true);
    const record = fragment.querySelector("[data-intel-false-record]");
    record.dataset.intelFalseRecordEntry = entry.dataset.intelEntryIndex;
    record.dataset.intelFalseRecord = globalThis.foundry?.utils?.randomID?.() ?? `false-${Date.now()}`;
    record.dataset.intelFalseCategory = category.dataset.intelCategory;
    record.dataset.intelFalseFactId = select.value;
    record.dataset.intelFalseFactLabel = factLabel;
    record.dataset.intelFalseAmount = amount;
    const label = record.querySelector("[data-intel-false-chip-label]");
    if (label) label.textContent = amount ? `${factLabel} ${record.dataset.falsedc === "true" ? "DC " : ""}${amount}` : factLabel;
    record.querySelector("[data-intel-remove-false]")?.addEventListener("click", () => record.remove());
    record.querySelector("[data-intel-toggle-false]")?.addEventListener("click", (event) => this._toggleFalseInformation(record, event.currentTarget));
    container.append(fragment);
    this._closeFalseDraft(draft);
  }

  _toggleFalseInformation(record, button) {
    if (!record || !button) return;
    const revealed = record.dataset.intelFalseRevealed !== "true";
    record.dataset.intelFalseRevealed = String(revealed);
    record.classList.toggle("is-revealed", revealed);
    record.classList.toggle("is-prepared", !revealed);
    button.classList.toggle("is-revealed", revealed);
    const icon = button.querySelector("i");
    // The icon shows the current state: an open eye means players can see it.
    icon?.classList.toggle("fa-eye", revealed);
    icon?.classList.toggle("fa-eye-slash", !revealed);
    const label = revealed
      ? t("Intel.HidePreparedFalseInformation", "Hide this misinformation from players")
      : t("Intel.RevealPreparedFalseInformation", "Reveal this prepared misinformation to players");
    button.dataset.tooltip = label;
    button.setAttribute("aria-label", label);
  }

  // The ability's own description (Reactive Strike, Ferocity...), shown under its row; a second click
  // hides it. Enriched with GM-only secrets kept from players.
  async _toggleAbilityDetails(button) {
    const uuid = button?.dataset?.intelAbilityInfo;
    const row = button?.closest("[data-intel-category], .combater-intel-revealed-section");
    if (!uuid || !row) return;
    const existing = row.querySelector("[data-intel-ability-details]");
    const wasSame = existing?.dataset.uuid === uuid;
    existing?.remove();
    for (const other of row.querySelectorAll("[data-intel-ability-info].is-open")) other.classList.remove("is-open");
    if (wasSame) return;
    const item = await globalThis.fromUuid?.(uuid);
    if (!item) return;
    const TextEditor = globalThis.foundry?.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
    const raw = item.system?.description?.value ?? "";
    const description = TextEditor?.enrichHTML
      ? await TextEditor.enrichHTML(raw, { secrets: globalThis.game?.user?.isGM === true, rollData: item.getRollData?.() ?? {}, relativeTo: item })
      : raw;
    const details = document.createElement("div");
    details.className = "combater-intel-ability-details";
    details.dataset.intelAbilityDetails = "";
    details.dataset.uuid = uuid;
    const title = document.createElement("strong");
    title.textContent = item.name;
    const body = document.createElement("div");
    body.className = "combater-intel-ability-description";
    body.innerHTML = description || t("Intel.NoDescription", "No description.");
    details.append(title, body);
    row.append(details);
    button.classList.add("is-open");
  }

  _entryActor(element) {
    const index = Number(element?.closest("[data-intel-entry]")?.dataset.intelEntryIndex);
    return this._view?.entries?.[index]?.actor ?? null;
  }

  _openPortrait(element) {
    const actor = this._entryActor(element);
    const ImagePopout = globalThis.foundry?.applications?.apps?.ImagePopout;
    if (!actor?.img || typeof ImagePopout !== "function") return;
    // The name the entry shows, never the actor's own: the creature may still be unidentified.
    const title = String(element.closest("[data-intel-entry]")?.querySelector("h3")?.textContent ?? "").trim();
    new ImagePopout({ src: actor.img, window: { title } }).render({ force: true });
  }

  // The creature's public notes, shown under its header; a second click hides them.
  async _toggleDescription(button) {
    const article = button?.closest("[data-intel-entry]");
    const header = article?.querySelector(".combater-intel-target-head");
    if (!header) return;
    const existing = article.querySelector("[data-intel-creature-description]");
    if (existing) {
      existing.remove();
      button.setAttribute("aria-expanded", "false");
      return;
    }
    const actor = this._entryActor(button);
    const raw = String(actor?.system?.details?.publicNotes ?? "");
    if (!raw.trim()) return;
    const TextEditor = globalThis.foundry?.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
    const html = TextEditor?.enrichHTML
      ? await TextEditor.enrichHTML(raw, { secrets: globalThis.game?.user?.isGM === true, rollData: actor.getRollData?.() ?? {}, relativeTo: actor })
      : raw;
    const block = document.createElement("div");
    block.className = "combater-intel-ability-description combater-intel-creature-description";
    block.dataset.intelCreatureDescription = "";
    block.innerHTML = html;
    header.after(block);
    button.setAttribute("aria-expanded", "true");
  }

  _onRender(context, options) {
    super._onRender(context, options);
    for (const img of this.element.querySelectorAll("[data-intel-portrait]")) {
      img.addEventListener("click", () => this._openPortrait(img));
    }
    for (const button of this.element.querySelectorAll("[data-intel-description]")) {
      button.addEventListener("click", () => this._toggleDescription(button));
    }
    for (const button of this.element.querySelectorAll("[data-intel-ability-info]")) {
      button.addEventListener("click", (event) => {
        // Inside the fact's <label>: don't tick the checkbox.
        event.preventDefault();
        event.stopPropagation();
        this._toggleAbilityDetails(button);
      });
    }
    this.element.querySelector("[data-intel-close]")?.addEventListener("click", () => this.close());
    const search = this.element.querySelector("[data-intel-search]");
    if (search) {
      search.value = this._search;
      search.addEventListener("input", () => {
        this._search = search.value;
        this._applySearch();
      });
      for (const button of this.element.querySelectorAll("[data-intel-trait-filter]")) {
        button.addEventListener("click", () => {
          const id = button.dataset.intelTraitFilter;
          if (this._traitFilters.has(id)) this._traitFilters.delete(id);
          else this._traitFilters.add(id);
          this._applySearch();
        });
      }
      this._applySearch();
    }
    for (const card of this.element.querySelectorAll("[data-intel-audience-card]")) {
      card.addEventListener("click", () => this._changeAudience(card.dataset.intelAudienceCard));
    }
    this.element.querySelector("[data-intel-share-known]")?.addEventListener("click", () => this._shareKnownFacts());
    this.element.querySelector("[data-intel-save]")?.addEventListener("click", (event) => this._save(event.currentTarget));
    for (const button of this.element.querySelectorAll("[data-intel-reset-attempts]")) {
      button.addEventListener("click", () => this._resetAttempts(Number(button.dataset.intelResetAttempts), button));
    }
    for (const button of this.element.querySelectorAll("[data-intel-reveal-all]")) {
      button.addEventListener("click", () => this._revealAll(
        button.closest("[data-intel-entry]") ?? this.element.querySelector("[data-intel-entry]"),
      ));
    }
    for (const button of this.element.querySelectorAll("[data-intel-reveal-category]")) {
      button.addEventListener("click", () => this._toggleCategory(button.closest("[data-intel-category]")));
    }
    for (const button of this.element.querySelectorAll("[data-intel-add-false]")) {
      button.addEventListener("click", () => this._addFalseInformation(button.closest("[data-intel-category]")));
    }
    for (const button of this.element.querySelectorAll("[data-intel-false-confirm]")) {
      button.addEventListener("click", () => this._confirmFalseInformation(button.closest("[data-intel-category]")));
    }
    for (const button of this.element.querySelectorAll("[data-intel-false-cancel]")) {
      button.addEventListener("click", () => this._closeFalseDraft(button.closest("[data-intel-false-draft]")));
    }
    for (const draft of this.element.querySelectorAll("[data-intel-false-draft]")) {
      draft.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          this._confirmFalseInformation(draft.closest("[data-intel-category]"));
        } else if (event.key === "Escape") {
          event.preventDefault();
          this._closeFalseDraft(draft);
        }
      });
    }
    for (const button of this.element.querySelectorAll("[data-intel-remove-false]")) {
      button.addEventListener("click", () => button.closest("[data-intel-false-record]")?.remove());
    }
    for (const button of this.element.querySelectorAll("[data-intel-toggle-false]")) {
      button.addEventListener("click", () => this._toggleFalseInformation(button.closest("[data-intel-false-record]"), button));
    }
    this._syncIntelEditorState();
    for (const input of this.element.querySelectorAll("[data-intel-fact] input[type='checkbox']")) {
      input.addEventListener("change", () => {
        this._syncShareButton();
        this._syncFactState(input.closest("[data-intel-fact]"));
        this._syncCategoryState(input.closest("[data-intel-category]"));
        this._syncEntryState(input.closest("[data-intel-entry]"));
      });
    }
    for (const row of this.element.querySelectorAll("[data-intel-details]")) {
      const input = row.querySelector("[data-intel-details-revealed]");
      const text = row.querySelector("[data-intel-details-text]");
      row.querySelector("[data-intel-details-toggle]")?.addEventListener("click", () => {
        if (!input) return;
        input.checked = !input.checked;
        row.dataset.intelDetailsAuto = "false";
        this._syncDetailsState(row);
      });
      text?.addEventListener("input", () => {
        if (input && row.dataset.intelDetailsAuto === "true" && text.value.trim()) {
          input.checked = true;
          row.dataset.intelDetailsAuto = "false";
          this._syncDetailsState(row);
        }
        this._syncSaveLabel();
      });
    }
    for (const input of this.element.querySelectorAll("[data-intel-reveal-mode]")) {
      input.addEventListener("change", () => {
        this._syncRevealModeLabels(input.closest("[data-intel-entry]"));
      });
    }
  }
}

export async function openIntelWindow(view, options = {}) {
  const window = new IntelWindow(view, options);
  await window.render({ force: true });
  return window;
}

// One journal window at a time: every creature the viewer knows something about.
let knownCreaturesWindow = null;
export async function openKnownCreaturesWindow({ viewProvider } = {}) {
  if (knownCreaturesWindow?.rendered) {
    knownCreaturesWindow.bringToFront?.();
    return knownCreaturesWindow;
  }
  const provider = typeof viewProvider === "function" ? viewProvider : () => knownCreaturesView();
  knownCreaturesWindow = await openIntelWindow(provider(), {
    mode: "view",
    viewProvider: provider,
    title: t("Intel.JournalTitle", "Known creatures"),
  });
  return knownCreaturesWindow;
}
