# Changelog

## [3.1.2]

### Fixed

- **D&D 5e monsters that cast reaction spells through a feature were never offered them.** A Mage's Counterspell and Shield come from its Protective Magic feature; they are now offered, and Use casts through the feature so its uses are spent. A monster's spells no longer need to be "prepared".
- **D&D 5e reaction spells offered at the wrong time.** A spell with no trigger wording of its own was judged from its effect text. Shield, Counterspell, Hellish Rebuke, Absorb Elements and Feather Fall now use their real trigger, and other spells are never guessed.
- **D&D 5e: walking past a creature gave no Opportunity Attack.** Entering a creature's reach and leaving it in one move now provokes, not only a move that starts inside reach.
- **D&D 5e: Counterspell was not offered against a spell cast as a reaction** (an enemy's Shield, or another Counterspell).
- **D&D 5e: damage soaked entirely by temporary hit points** now counts as taking damage (Hellish Rebuke and similar).

## [3.1.1]

### Fixed

- **Iron Command was only offered as "May apply".** It now has its exact rule: an enemy inside the champion's aura damages the champion.
- **Liberating Step ignored grabs.** It is now also offered when an enemy grabs or restrains an ally inside the aura, not only on damage.
- **Champion's aura was always 15 feet.** The aura on the sheet is used, so Expand Aura and larger NPC auras count.
- **"Exalted" champion reactions** (Exalted Retributive Strike, Exalted Iron Command) now follow the same exact rules as the reactions they exalt.
- **Area damage never prompted a champion.** A spell's damage roll names no target, so nothing was offered. The champion is now asked when that damage lands on an ally (or on the champion), with a note that it was already applied. A Strike still asks once, on its damage roll.
- **"Rolls initiative" prompts in the middle of a fight.** Reordering the tracker (Delay, dragging a row) was read as rolling initiative. Only a creature's first initiative counts now.

## [3.1.0]

### Added

- **Reaction prompts in chat.** When something happens that a creature's reaction can answer, its owner gets a whispered chat card naming what happened and the reactions that fit, each with a Use button (and Skip). Use rolls the Strike or posts the reaction and spends it; a Strike reaction lets you pick the weapon and is aimed at whoever provoked it. Covered triggers include movement out of reach, attacks, hits, misses and critical results, damage, saves and skill checks, spells and actions by trait, named actions (Trip, Grapple, Escape, Raise a Shield and more), conditions gained or lost, rolling initiative and dropping to 0 HP. Works for PF2e, Starfinder 2e and D&D 5e (Opportunity Attack, Shield, Uncanny Dodge, Protection, Cutting Words and others). Needs a GM connected, and stays off while the PF2e Reaction module is active.
- **"May apply" reactions.** Reactions Combater has no exact rule for are still offered when their Trigger text fits what happened, marked "May apply" and shown with their trigger. A world setting turns these off.
- **Reactions list button.** A small list button beside the reaction in the action tracker posts every reaction the creature has as one card whispered to you, for triggers nothing in Foundry can see (falling, something the GM narrates).
- **Reaction prompt settings.** "Reaction prompts in chat" (everyone, player-owned creatures only, or off), "Reaction prompts: include "may apply"", and a per-user "Show reaction prompts to me".
- **Psychic psi cantrips and amps (PF2e).** Psi cantrips are recognized with their psi range, and a cantrip in the plan can be amped for 1 Focus Point: click its amp chip to cycle between no amp, the standard amp and any alternate amps from feats. The amp is switched on for the cast and the Focus Point is spent by PF2e. Amped guidance is offered as a reaction when an ally fails a check by a little.

## [3.0.3]

### Fixed

- **"Last action only" did nothing with "Hide Auto-fill from players" on.** With both settings on, Hide won and players never got the last-action suggestion. "Last action only" and "Last two actions only" now apply even when Hide is on; Hide still removes Auto-fill when the other setting is "Always".
- **Minimal bar looked long under UI themes.** The bar is only as wide as its buttons, but some UI theme modules drew a border and background on the invisible window around it, so it showed as a long empty box. That window is now always invisible.

## [3.0.2]

### Fixed

- **D&D 5e cube spells were never planned.** Thunderwave, Web, Faerie Fire and other cubes always found no targets. They're now placed on the grid: a cube "from self" touches the caster's space without covering it, and one cast at range is placed within range. The plan's spot carries to the step.
- **Spirit Guardians and similar auras scored as useless.** The cast only draws the aura while the damage is on a second activity, so it read as a utility. It's now priced with that damage (sparing allies when the spell lets you), and the damage activity is no longer offered on its own.
- **D&D 5e concentration was ignored.** Combater now reads what a creature is concentrating on: it won't recast a spell that's already running ("Already concentrating on Spirit Guardians"), and a new concentration spell says which one it would end.
- **Two slot spells in one turn.** Auto-fill could add Healing Word as the bonus action to a turn with Fireball. A leveled spell as the action now rules out a leveled bonus-action spell (cantrips are still allowed).
- **A legendary attack used up the creature's reaction.** The attack a legendary action makes (Tail Attack) posts its own card, which was read as an opportunity attack.
- **Cantrips that deal nothing on a save** (Sacred Flame, Toll the Dead) were valued as if a success still took half damage; each save spell's own rule is used now.
- **0 HP:** a dying character is no longer planned a full turn (it makes a death save), and dead monsters and NPCs aren't healed.
- **Flying, swimming and climbing creatures moved at walking speed.** A Beholder (walk 0) couldn't move and a Giant Eagle planned at 10 feet. The plan and the turn's movement now use the best speed (fly, or the only one a creature has: a shark swims); every speed is offered for a move.
- **Action Surge did nothing.** Its card now gives the turn a second action in the tracker, and Auto-fill adds Action Surge with the extra action when that action is worth the use (once a turn).
- **Undo missed some spending.** It now also restores Ki/Focus points, Channel Divinity and other uses an activity takes from another item, attribute resources, hit dice, a last potion that deleted itself, and the concentration a cast started (bringing back the one it ended).
- **Magic weapons looked useless against werewolves and gargoyles.** Resistances and immunities to nonmagical damage now let magic (and silvered or adamantine, as the sheet says) weapon damage through.
- **Ranged attacks ignored disadvantage.** An enemy within 5 feet, or a target past normal range, now prices the shot at disadvantage, and targets out to long range count as in range.
- **No two-weapon fighting.** With two light weapons, the off-hand attack is offered as the bonus action after an Attack with one of them; it rolls in dnd5e's off-hand mode (no ability modifier unless you have the Two-Weapon Fighting style), and an off-hand card from the sheet counts as the bonus action.
- **Moving past an enemy didn't provoke.** Opportunity attacks are priced along the whole move, so walking through an enemy's reach and out again counts, not only where the move starts and ends.
- **2024 Extra Attack names:** "Two Extra Attacks" and "Three Extra Attacks" now make three and four attacks.

## [3.0.1]

### Fixed

- **D&D 5e area spells landed in the wrong place.** Running a planned area spell (Fireball, Burning Hands, a breath weapon) placed Combater's template at the planned spot, then dnd5e asked for a second one to be dragged by hand, and the spell hit only the one planned target. Now the template is placed once, exactly where the plan aimed it (named after the spell and tagged as dnd5e's own), every creature inside is targeted, and undo removes it.
- **D&D 5e cones were too wide.** Cones were planned and drawn at PF2e's 90°; they now use the 5e width (as wide as they are long, about 53°).

## [3.0.0]

### Added

- **D&D 5e support.** Combater now runs on the D&D 5e system (dnd5e 5.0+). It is still early: report what plays wrong. The wiki has a new [D&D 5e](https://github.com/roileaf/pf2e-combater/wiki/D%26D-5e) page.
  - **Tracker:** follows the 5e turn. You get one action, one bonus action, one reaction, and movement in feet; Dash adds your speed again. Chat cards, steps Combater runs and token moves all count, including things used straight from the sheet.
  - **Planner:** reads weapon attacks, spells, features and magic consumables from their activities. Unprepared spells, spent slots and used-up features show as unavailable.
  - **Auto-fill:** plans one action plus free movement. When something is worth it, the bonus action is added too, for example Guiding Bolt then Healing Word on a hurt ally.
  - **Scoring:** uses chance to hit against AC, the chance a target fails its save, and average damage or healing.
  - **Running steps:** goes through the system's own activity use, so slots, uses, templates and chat cards (and midi-qol, if you use it) behave as from the sheet. Spells are cast from the lowest slot that works; Shift-click opens the cast dialog to upcast. Undo restores the slots and uses a step spent and deletes its card.
  - **Extra Attack and Multiattack:** an Attack step makes all its attacks. A fighter with Extra Attack swings twice. A monster's Multiattack is read from its text, for example "one with its bite and two with its claws", and becomes one step that makes each attack, using only the first option when the text offers alternatives. Undo removes every card and restores ammunition. Attacks clicked on the sheet are grouped the same way: both Extra Attack swings, or a Multiattack card and the attacks it lists, cost one action.
  - **Opportunity attacks:**
    - **Moving away:** a planned Move that leaves an enemy's reach says who will get an opportunity attack, and the plan pays that enemy's expected damage. Enemies that can't react (incapacitated, reaction used) don't count.
    - **Disengage:** a Move after Disengage is free. A bonus action Disengage (Cunning Action, Nimble Escape) is slotted in front of the move when it's worth more than the bonus action it replaces.
  - **Recharge abilities:** Fire Breath and the like are preferred while charged. When spent, they wait for dnd5e's own recharge roll at the start of the creature's turn.
  - **Legendary actions:**
    - **Where to find them:** a Legendary tab in Browse, and a "Legendary 3/3" points counter in the tracker.
    - **Points:** a 2-point action needs 2 points left.
    - **Attacks:** a feature that only makes an attack, like Tail Attack, posts the feature (spending the points), then rolls that weapon's attack.
    - **Undo and your turn:** undo gives the points back. Using one on another creature's turn doesn't touch that creature's actions.
    - **Suggestions:** when a turn ends, the GM gets a notice for each legendary creature with points left, naming its best legendary action, for example "Adult Red Dragon (3/3 legendary): Tail Attack. 95% to hit Zanna, about 17 damage." The creature's panel shows the same suggestion while someone else acts; its "+" adds it to uncounted actions, already aimed at the suggested target.
  - **Reactions:**
    - **Hold your reaction:** the plan shows the reaction worth holding this round and why, for example "Shield: +5 AC when an attack hits (Orc can reach you)". Its "+" adds it to uncounted actions, to run when the trigger happens.
    - **Reaction now:** when an attack on you, damage you take, or an enemy's spell is posted to chat, the card says what the reaction does right now. Shield shows "Turns Orc's hit (15 vs AC 11) into a miss" only when the total falls inside its +5; a miss, a critical hit or a total that beats it anyway ranks it low.
    - **Kinds it reads:** AC reactions (Shield, Parry, Defensive Duelist), Uncanny Dodge, damage reactions like Hellish Rebuke (aimed at whoever damaged you), Counterspell and Absorb Elements.
    - **Opportunity Attack:** every creature gets one in the Reaction tab, with its best equipped melee weapon.
    - **Tracking:** a reaction used from the sheet spends the reaction, and so does an action used outside the creature's own turn (an opportunity attack, or a readied action).
  - **Tactic profiles:**
    - **Roles from the sheet:** the Auto role and temperament now read 5e sheets. Characters go by class and their best equipped weapon, then what their spells do: a barbarian is a Melee Striker, a cleric a Healer, a bard a Buffer.
    - **Monsters:** read by CR against the party's levels, their attacks and a few signature traits. Legendary actions make a Boss, goblins against level 3 heroes are Minions, Nimble Escape makes an Opportunist, Aggressive or Rage a Berserker, and Parry a Defender. A badly hurt creature turns Cautious or Coward.
    - **What the profile changes:** role and temperament weigh actions and targets on 5e as they do in PF2e, and the tactic window works as before.
    - **Class features with timing:** Rage is taken first in a fight and never twice; Hunter's Mark and Hex mark a target once; Bardic Inspiration goes to an ally in range. Rage and marks come before the attacks they boost. A Rage or mark posted earlier in the encounter counts as active even when dnd5e didn't apply its effect.
  - **Flanking (optional rule):**
    - **Setting:** a world setting, "D&D 5e: Flanking": Off (the default), Advantage (the DMG rule), or +2 to hit. The PF2e flanking-size setting is hidden on 5e.
    - **Planning:** melee attacks against an enemy an ally flanks from the opposite side are priced with the edge, and the reason says so, for example "Flanking Orc with Krusk: advantage." A "Move to flank" step offers the square opposite the ally, so Auto-fill plans "Move to flank Orc, then Longsword" (88% to hit instead of 65%). Incapacitated allies don't flank.
    - **The roll:** a melee attack roll at a flanked target gets advantage (or +2) through dnd5e's own roll, whether it comes from Combater, the sheet or the chat card.
  - **Intel:**
    - **The Intel window and Known Creatures** now work on 5e, read from the dnd5e sheet: identity, type and size, AC and the six saves ("AC & Saves"), passive Perception, senses, skills, languages, vulnerabilities, resistances, damage and condition immunities, attacks, actions and traits. Revealing facts, per-character knowledge and GM notes work as in PF2e.
    - **Player plans use only what the party knows.** An unknown AC or save is assumed typical for the creature's challenge: its CR once identified, otherwise the party's level.
    - **Damage defenses count:** vulnerability doubles a step's expected damage, resistance halves it, immunity zeroes it, and the reason says so ("Skeleton is vulnerable to bludgeoning: double damage."). The GM's plans read the sheet; players' plans read the revealed facts.
    - **Study (2024 rules)** is the 5e Recall Knowledge: an action that rolls the knowledge skill for the creature's type (Arcana, History, Nature or Religion) against DC 10 + CR and posts how it went; the GM reveals what was learned in Intel. It's worth planning when a creature is mostly unknown and the character is good at the skill. Undo removes the roll and the card.
  - **Area spells and breath weapons:** aimed with the same placement search as PF2e. The plan counts the enemies and allies an area actually catches.
  - **Naming:** in a 5e world the panel, keybinding, settings and notices say "Combater" (the package keeps its PF2e Combater title). The Intel window drops the PF2e-only parts there: Recall Knowledge wording, the Bands reveal style and attempt resets.
  - **Fixes on 5e:**
    - **Ready:** costs one action (it was two, the PF2e cost).
    - **Out-of-turn features:** Legendary Resistance and Arcane Recovery no longer show up as free steps.
    - **Light:** targeting an object, it no longer counts as a debuff.
    - **Attack shown as an Opportunity Attack:** an attack planned against an enemy out of reach could show in the plan as the Opportunity Attack made with the same weapon.

## [2.11.5]

### Added

- **One action per item activation.** An item whose description lists several "Activate" blocks, like the Trusty Helmet (Block Manipulation as a reaction, Hunker Down for one action), now shows each block as its own action, named "Item: Activation". Each has its own cost, traits and trigger, and Auto-fill can plan the ones that cost actions. Before, only the first block was read. Items with a single activation are unchanged.

### Fixed

- **Auto-fill repeated an action you had already picked.** When Auto-fill filled in around steps you added by hand, it could add the same once-a-turn action again. Your own steps now count as used.

## [2.11.4]

### Added

- **Player: auto-open only on my turns.** A new client setting for players. The panel opens by itself when a turn of a creature you own starts and closes itself when that turn ends. A panel you opened yourself stays open. It needs "Auto-open on turn start", and it is off by default.

### Fixed

- **"Last action only" never offered Auto-fill for planned turns.** With "Auto-fill for players" set to "Last action only" (or "Last two actions only"), Auto-fill appeared only after the first actions had actually been used. Actions you have planned in the window now count too: plan two, and Auto-fill appears for the one that's left. It fills in around your steps and never replaces them.

## [2.11.3]

### Added

- **Known creatures: open the portrait and the description.** In read-only Intel (Known creatures and Known Intel), clicking a creature's thumbnail opens its full portrait, and clicking its name shows the creature's description under the header. Players get the description once the creature's Identity is known.

### Fixed

- **Known creatures were all named "Unknown creature".** A creature whose Identity isn't revealed now goes by the name on its token, as it already did in the combat tracker's Known Intel. It is "Unknown creature" only when no visible token of it exists.
- **"Your turn begins" free actions never showed as available.** Unleash Psyche and other free actions with that trigger are now offered while planning your turn. Their requirements are not tracked; you decide whether they apply.

## [2.11.2]

### Added

- **Recall Knowledge in three sections (new setting, six questions by default).** A house-rule variant: instead of one of six questions, the player picks one of three sections of the stat block: Characteristics (traits, senses, skills, languages), Offense (Strikes, actions, passive abilities) or Defense (saves, Perception, weaknesses, resistances, immunities). A success reveals that whole section. The player also picks a second section before rolling, which is answered only on a critical success. The GM's outcome card and Intel window show both picks, and "Resolve Recall Knowledge without the GM" reveals them on its own.

## [2.11.1]

### Added

- **Recall Knowledge reveals to the whole party (new setting, off by default).** The GM's Intel window after a Recall Knowledge check starts on Whole party instead of the character who rolled, saving a click each time. A single character can still be picked there, and false information from a critical failure stays with the character who rolled.
- **Forget failed Recall Knowledge after in-game time (new setting, 0 = never).** A failed check stops blocking that character once the set number of world-time hours has passed, and their next attempt starts from the first-attempt DC. The GM's "Reset RK attempts" button in a creature's Intel window still clears them at once.
- **Resolve Recall Knowledge without the GM (new setting, off by default).** When a roll is settled by an allowed check, the GM's outcome and Intel windows are skipped: a success reveals everything in the asked question's categories plus the creature's identity ("None" when the creature has nothing there), and a failure blocks further attempts. Choose between the creature's listed skills only, or those plus any Lore at the broad Lore DC. Critical failures and rolls no allowed check applies to still go to the GM.
- **Unavailable actions in the action browser.** A new Unavailable toggle lists the actions you can't use right now with the reason for each, such as "No target in range."
- **Known creatures: search more, filter by trait.** The search box now also matches revealed traits, abilities and Strikes, not just names, and the most common revealed traits appear as filter buttons.

### Fixed

- **Players are told when a Recall Knowledge check teaches them something.** The notice about what was revealed only showed for the GM. The party, or the owner of the character it was revealed to, now gets a notice to open the creature's Intel. It names no creature or fact, so it gives nothing away about a mystified token.

## [2.11.0]

### Added

- **Starfinder 2e support.** Combater now runs on the Starfinder 2e system (sf2e 1.7.1) as well as Pathfinder 2e: the panel, action tracker, planner and Intel read SF2e's own flags, icons, settings and compendiums.
- **SF2e Area Fire and Auto-Fire.** Area and automatic weapons are planned as area attacks: a basic Reflex save against the attack's DC in the weapon's burst, cone or line (Auto-Fire: a cone of half the range increment). Auto-fill picks the placement that catches the most enemies and fewest allies, counts it toward your multiple attack penalty, skips it when the loaded ammunition can't cover the expend, and fires an unwieldy weapon only once per turn. Running it targets everyone in the area (never the shooter) and posts the system's own attack card.
- **SF2e operative Aim.** Aim is planned before a ranged Strike on the same creature, and running it applies Effect: Aim to that creature so the precision damage lands. Undo removes it.
- **SF2e soldier Suppressing Fire and Primary Target.** A soldier's area attacks score higher with Suppressing Fire, and enemies who fail their save against them become Suppressed until the soldier's next turn (applied when they roll). Primary Target fires a free Strike with the same weapon at the creature the rule picks before the area attack; on a hit, that creature's success counts as a failure for Suppressing Fire.
- **SF2e envoy Get 'Em!.** Get 'Em! is planned to set up your and your allies' attacks on one enemy, and Lead by Example (2 actions) adds a Strike with your Charisma on the damage. Running it applies Effect: Get 'Em! to you and to the allies you can edit, with no prompt; the Charisma bonus ends after that Strike's damage roll. One directive per round.
- **SF2e solarian attunement.** Auto-fill plans Attune to photon or graviton (once per round) and the Solar Flare of that aspect after it: Attune first when unattuned, and switch aspect when the other flare reaches or hits better. Undo restores the previous aspect.

### Fixed

- **Cones and lines reached one square short.** Planned cones and lines now start at the edge of the creature's space, as the rules place them, instead of its middle: a 20-ft cone reaches four squares out. Templates you place yourself keep the origin you chose.
- **Two tokens of the same creature counted as one target.** A Feint or other setup on one goblin is no longer treated as paid off by a Strike on its identical twin.
- **SF2e Reload filled one round.** Reloading a weapon with a capacity now refills it, as SF2e's own Reload does (magazines still load one).

## [2.10.4]

### Added

- **Un-mystify tokens when Identity is revealed (new setting, off by default).** With PF2e Workbench's NPC mystifier: when the GM reveals a creature's Identity to the whole party in Intel, that creature's mystified tokens on the scene the GM is viewing get their real name back. Revealing Identity to a single character leaves them mystified, and a token the GM mystifies again afterwards stays mystified.

## [2.10.3]

### Added

- **Learn weaknesses, resistances and immunities when they apply (new setting, off by default).** During combat, when damage applied to an enemy is changed by one of its weaknesses, resistances or immunities, that one is recorded in the party's Intel for the creature, value included. A resistance the attack ignored is not learned. It works on its own, with or without "Learn Intel from what the party sees".

### Changed

- **Intel lists a creature's Strikes by name only.** The attack bonus ("Claw +12") is gone from the Strikes category, for the GM, for players, and for false Strike facts. Reach and ranged notes stay.

## [2.10.2]

### Fixed

- **The bar no longer says "Waiting for a combatant" beside a live plan.** With the Action tracker component off there are no action glyphs, and the bar fell back to its idle line even on a creature's turn. In combat it now reads "Planning · <name>" for the creature whose plan is shown.
- **Component setting names stay on one line.** "Component: Turn planner and executioner" wrapped over two lines in the module settings.

## [2.10.1]

### Fixed

- **The tracker bar has its Intel button.** With the planner off (the Planner component, or Tracker only mode) there is no Plan setup menu, so Intel couldn't be reached from the bar at all. The bar now shows the brain button whenever there is Intel to open, without having to turn the part on in Customize minimal bar; switching that part off still hides it.

## [2.10.0]

### Added

- **Components: switch Combater's three parts on and off.** Three new world settings, all on by default:
  - **Component: Action tracker.** Off: no action or reaction glyphs, End turn / Delay / Ready, upcoming turns, tracker glyphs in the combat tracker, or readied and reaction markers on tokens. The planner still knows how many actions are left.
  - **Component: Turn planner and executioner.** Off: everyone, the GM included, gets the tracker bar only. With the tracker off as well, the Combater window and its toolbar button are gone.
  - **Component: Intel tracker.** Off: no brain buttons, Known creatures, Recall Knowledge or Exploit Vulnerability flows, and nothing is learned from what the party sees. Recall Knowledge is rolled from the sheet, and players plan with no knowledge of enemy stats. Stored Intel is kept for when you turn it back on.
  Changes apply to every open client at once. *Combater mode* still lets each player choose Tracker only for themselves.

## [2.9.4]

### Added

- **Default Intel reveal style.** A new world setting chooses how revealed numbers are shown for every creature you haven't set a style for: exact DCs, or Low / Mid / High bands. A creature whose Intel editor you've saved keeps its own choice, and you can still switch any creature in its editor.

## [2.9.3]

### Changed

- **False information now steers the player's plan.** A false fact the GM has revealed reads as true to the player, so Auto-fill, best target and scoring now believe it too, for the characters who believe it: a false fire weakness makes fire attacks attractive, a false resistance discourages that damage type, a false save DC is used for save spells and skill actions, and a false trait counts as a trait. A false fact replaces the real one of the same kind (a false Fire resistance 15 over a known Fire 5). Prepared falsehoods that are still hidden change nothing, and the GM's own planning always uses the real stats. The world setting *False information steers player Auto-fill* (on by default) turns this off: players still see the false fact, but their plans use real facts only.

## [2.9.2]

### Added

- **Auto-fill for players: last action only.** A new world setting lets the GM hold Auto-fill back from players until they are down to their last action, or last two, so it works as a third-action suggester: players choose their first actions themselves, then Auto-fill appears with ideas for what's left (Recall Knowledge, Demoralize, Raise a Shield and so on, not only another Strike). Auto-fill at turn start waits the same way. The GM always has Auto-fill, and the action browser is unchanged.

## [2.9.1]

### Added

- **Known creatures journal.** A new brain button in the token controls (and Alt+Shift+K) opens everything your characters know about every creature they've learned something about, in or out of combat and on any scene, with a search box. Players see the party's intel plus their own characters'; the GM sees everything anyone knows. A creature whose identity isn't known yet is listed as "Unknown creature". For the GM, with a creature's token selected the same button opens that creature's intel editor instead.

## [2.9.0]

### Added

- **Intel per character.** What a character learns about a creature is now theirs until the GM shares it. A Recall Knowledge success opens the GM's intel window on the roller, so only that player sees the facts. At the top of the window, a card per party character (and "Whole party") picks who learns what you tick: click several characters to tell them all at once, or "Whole party" to share. Facts some characters already know are marked "Known by Ezren", and one click ("Give them everything any character knows") hands those to the selected characters, or to the party. A "Who knows what" table at the top of each creature shows every known fact against every party character: known by the whole party, by that character only, or a false fact they believe. A critical failure's false information is believed by the roller alone. Exploit Vulnerability files what it reveals under the thaumaturge the same way. Each player sees the party's intel plus their own characters', and when Combater plans a character's turn it only uses what that character knows (for example, it won't aim for a weakness only another character learned). Intel recorded before this update stays shared with the whole party.
- **Intel button for the minimal bar.** Customize minimal bar has a new Intel part (off by default): a brain button that opens what your character knows about the enemies, or the GM's intel editor, without opening Plan setup.

## [2.8.0]

### Added

- **PF2e Hazarder integration: disable hazards on your turn.** For each hazard PF2e Hazarder is tracking, a character gets a "Disable <hazard>" step, using the open disable option they're best at for each part of the hazard. It rolls through Hazarder, which applies the result to the hazard. Hands-on disables (Disable a Device, Thievery) need the character next to the hazard; others work from within 30 feet. The step is scored by the odds against the DC (or even odds when players can't see the DC), how many successes are left, and whether the hazard is active or only armed, so it competes with a second or third Strike rather than replacing the first. It refreshes when the hazard's progress changes. Nothing changes without Hazarder.

## [2.7.0]

### Added

- **PF2e HUD integration: Intel in its combat tracker.** Players get the Intel (brain) button on PF2e HUD's tracker rows, next to target, ping and pan, for creatures with revealed intel. The GM gets the quick Intel editor in HUD's Ctrl row: hold Ctrl and click the brain to edit a creature's intel.
- **PF2e HUD integration: Recall Knowledge.** A Recall Knowledge check rolled from PF2e HUD now runs through Combater's own Recall Knowledge: the roller picks what to recall, then the GM gets the same intel window, with attempt counting, the lockout after a failure, false information on a critical failure and Dubious Knowledge.
- **Exploit Vulnerability feeds Intel.** An Exploit Vulnerability check, from the character sheet, PF2e HUD or PF2e Exploit Vulnerability, records what it learns. The GM picks the outcome against the standard DC for the creature's level, with the likely outcome suggested (with PF2e Exploit Vulnerability, its own roll decides). A success reveals the creature's highest weakness, a critical success all its weaknesses, resistances and immunities, and the roller is shown what they learned. The GM isn't asked when there's nothing new to reveal.
- **Intel window: request banner and free-text details.** The GM's intel window shows what the player asked to recall, and each creature has a details note the GM can write and reveal.

### Fixed

- **Companions' squares count as taken.** Animal companions, familiars, eidolons and other creatures off the encounter tracker were invisible to movement, so a Stride or Auto-fill could end on their square. They now block landing squares like any ally.

## [2.6.26]

### Fixed

- **Auto-fill no longer adds Raise a Shield after Shields of the Spirit.** Shields of the Spirit already Raises your Shield, but auto-fill didn't know that and planned a wasted Raise a Shield alongside it. Combater now treats any action whose text says "You Raise your Shield" (or "You Raise a Shield") as raising it: auto-fill won't pair it with Raise a Shield in either order, and it counts as a raised shield for anything that needs one (such as Take Cover behind a tower shield).

## [2.6.25]

### Fixed

- **Maul only targets a creature the combatant grabbed itself.** Combater read a grabbed-target rule only from an ability's Requirements line, so Maul ("two claw Strikes against a creature it has Grabbed") could target anyone. It now reads "a creature it has grabbed" and "grabbed by it" from the effect text too (Maul, Constrict and the like), and counts only the combatant's own grab: the grabber PF2e records on the condition, or, when none is recorded, a grabbed creature within its reach. A creature an ally or another creature grabbed is not a target.

## [2.6.24]

### Fixed

- **Auto-fill no longer casts Forbidding Ward on yourself.** Auto-fill aimed every defensive action at the caster, which suits Raise a Shield but not Forbidding Ward, which can only ward an ally. It now plans the ally in range it helps most, and no target at all when no ally is in range.

## [2.6.23]

### Fixed

- **Healing Hands rolls Heal with d10s.** After a spell was cast, Combater rolled its healing or damage itself from the spell's formula, so feats that change the dice (like the cleric's Healing Hands) were skipped. It now rolls through the card's own Roll Healing / Roll Damage, the same as clicking it, so the caster's feats and rules apply.

## [2.6.22]

### Fixed

- **Elixir of Life is no longer listed under Attacks.** The browser counted any action with a damage roll as an attack, including a healing roll. Healing items now go under Items, and items that deal damage, like Alchemist's Fire, stay under Attacks.

## [2.6.21]

### Fixed

- **An empty crossbow (or other reload weapon) offers Reload again.** Combater treated a weapon as loaded whenever ammunition was attached to it, even a spent bolt left at 0 or a magazine with no uses left. It now counts loaded rounds the way PF2e does, so the browser offers Reload and the Strike knows it must reload first.

## [2.6.20]

### Fixed

- **Picking an action from the browser on your turn runs it again.** With a token targeted, the pick was only added to the plan since 2.6.17: the run check read the plan from before your target was saved. The minimal bar's play button had the same problem.

## [2.6.19]

### Fixed

- **Browser descriptions name your own target too.** With a token targeted in Foundry, an action's description no longer names the creature Combater would have picked ("Fear can control Kimerus Federys"); it names your target instead.

## [2.6.18]

### Fixed

- **The browser names your own target.** With a token targeted in Foundry, the browser's header says "Your target" with its name instead of "Best target", and actions that need a target no longer read "vs" the creature Combater would have picked. Success odds worked out against a different creature are left out; odds against your target stay.

## [2.6.17]

### Fixed

- **Actions you add yourself run only on your own target.** An action picked from the browser could run on the browser's suggested target (its "vs …" creature) even when you had targeted someone else or no one. Only Auto-fill picks targets now: an action you add runs on your Foundry target, and with nothing targeted it waits for one. Shift-click "use best target" still works when you ask for it.
- **A target you pick by hand is never swapped.** Combater no longer replaces a hand-picked target it thinks is down (an NPC at 0 HP) with the nearest living enemy.

## [2.6.16]

### Fixed

- **Picking an action from the browser on your turn now really runs it.** The own-turn check read whose turn it was from the panel's combat snapshot, which doesn't carry it, so picks were only ever added to the plan.
- **Assisted Recovery rolls a real PF2e flat check.** Its card now shows the DC and "Result: Success/Failure by N" like PF2e's own persistent damage recovery, titled "Assisted Recovery: Persistent Damage (…)", and follows PF2e's metagame settings for showing DCs and results to players.
- **DCs stay hidden from players when PF2e hides them.** With PF2e's "show DCs" metagame setting off, the Assisted Recovery dialog no longer lists each damage's DC to players, and the no-GM notices for Aid and Assisted Recovery don't name the DC.
- **Assisted Recovery says "Waiting for the GM" only while the GM decides,** not while you're still choosing in its dialog.

## [2.6.15]

### Fixed

- **Assisted Recovery follows the Player Core rules.** A creature gets its benefit once per round: a second attempt that round is refused, and undoing the step gives the chance back. The GM can also rule that suitable help ends the damage outright (like jumping into a lake to end persistent fire), with no flat check; a GM helping picks that ruling from a list. You can also help yourself by targeting your own token.

## [2.6.14]

### Added

- **Assisted Recovery.** Helping an ally put out persistent fire (or stop a bleed) couldn't be planned: Aid doesn't apply, since ending persistent damage is a flat check, not a skill check. Assisted Recovery is a new 2-action general action that targets an ally. You pick which persistent damage and say at the table how you help. The flat check uses that damage's own DC (usually 15); the GM rules whether the help counts, is especially fitting (DC 10, like dousing a fire with water), or isn't allowed. It rolls the ally's extra flat check and ends the damage on a success. Auto-fill never picks it; add it from the action browser. Thanks to Kimerus for the question.

## [2.6.13]

### Added

- **ⓘ in the minimized bar's right-click menu.** A plan chip's menu now starts with an ⓘ that opens the step's action details, for steps still to run and ones already run.

## [2.6.12]

### Fixed

- **The tile ⓘ opens details instead of adding the action.** Foundry turns off clicks on everything inside a button, so a click on the ⓘ landed on the tile and added the action to the plan. The ⓘ also stays on the name's last line instead of wrapping below it.
- **The minimized bar's run chip uses the step's planned target when nothing is targeted.** It showed "Target a token in Foundry first." even though the step already had a target, the one its hover shows. Your Foundry target still wins when you have one.
- **Prepare to Aid's details open PF2e's Aid.** Opening its details posted a generic chat card; it now shows the Aid action's rules.

## [2.6.11]

### Added

- **Picking an action from the browser on your turn runs it.** When it's the creature's own turn, the action is next in the plan, and it needs nothing more (a target, if needed, is your current Foundry target; it never runs on a Best-target guess), it runs as soon as you pick it. Otherwise it's only added to the plan, as before. Turn it off with the "Run browser picks on your turn" setting.
- **Compact browser tiles have an ⓘ beside the name.** It opens the action's details; clicking the rest of the tile still adds it.

### Fixed

- **The minimized bar's target chip shows the run icon.** A step that runs on your current target in one click still showed a crosshair, as if a choice were missing.

## [2.6.10]

### Fixed

- **Prepare to Aid rolls Aid and gives the bonus.** It only posted a chat line. The prepared Aid now waits in the turn controls like a readied action: an Aid button that spends your reaction, until you use it or your next turn starts. You pick the check that fits the help: a skill, Lore, Perception (marked as the GM's call, since Aid is normally a skill check or attack roll), or one of your Strikes when helping an attack. The GM then sets the DC (15 is filled in) or refuses the help; without a GM it uses DC 15. You also say which of the ally's checks you're helping (an attack roll, a skill, or Perception as the GM's call); it defaults to match your own check. The roll puts PF2e's Effect: Aid on the ally, applying only to that check, with the bonus the roll earned (+1, +2 to +4 on a critical success by proficiency, −1 on a critical failure). A player who doesn't own the ally needs an active GM to place it.

### Changed

- **One click runs a step on your current target.** In the minimized bar, a step without a target took two clicks: one to take your Foundry target, another to run it. Now the click does both. Shift-click still uses the Best target, and the target tool in the right-click menu still only sets the target.
- **Prepare to Aid is no longer offered in the Ready dialog.** Readying it would spend the reaction Aid itself needs. Plan it on your turn instead (Strike, Strike, Prepare to Aid); it now holds the Aid for you.

## [2.6.9]

### Added

- **Prepare to Aid.** Aid is a reaction, but it takes an action on your turn to get ready, so a turn like Strike, Strike, Aid couldn't be planned. Prepare to Aid is now a 1-action general action that targets an ally. Running it tells the table who you're ready to help; Aid itself is still rolled from PF2e when that ally acts. Auto-fill never picks it, you add it yourself. It can also be chosen in the Ready dialog. Thanks to Kimerus for the suggestion.

## [2.6.8]

### Fixed

- **2-action Heal rolls its extra healing.** The cast card showed the right variant, but the auto-rolled healing came from the base spell: 1d8 instead of 1d8+8. Auto-rolled damage and healing now come from the variant actually cast, heightened to its rank.
- **Auto-rolled healing posts a healing card.** Heal's roll came out as a damage card, so it could only damage its target. Healing spells now roll as healing, with PF2e's heal buttons. Thanks to Kimerus for both reports.

## [2.6.7]

### Changed

- **Sustain a Spell tells other modules it is a sustain.** The re-posted spell card is flagged `flags.pf2e-combater.sustain`, so animation modules can tell it from a new cast. With Animater 2.2.21, sustaining Spiritual Armament keeps its hovering weapon instead of replaying the cast.

## [2.6.6]

### Fixed

- **No more blurred strip beside the minimal bar.** UI modules such as Carolingian UI (glass effect) blur behind the whole window, not only its content. In minimal mode the window is a transparent strip wider than the bar, so the canvas around the bar was blurred. The minimal window no longer blurs anything. Thanks to patatecherie for the report and the fix.

## [2.6.5]

### Fixed

- **Choose between a spell's area and the other template it offers.** Spout is a 5-foot cube, but its description also offers a 5-foot burst (centered in water). Combater only offered a choice when a description had two or more templates, and ignored the spell's own area, so Spout went straight to the cube. Place template now asks which one, the spell's own area first.

## [2.6.4]

### Fixed

- **Cube areas are placed square on the grid.** Placing a cube like Spout's turned the square to face the caster and hung it off a corner of where you placed it, so the outline didn't match the squares it hit. A cube now snaps to the grid like PF2e's own placement (centered on a square, a grid vertex or an edge), touching the squares under it, and can't be turned, and the creatures it plans to hit are the ones in those squares. With PF2e Aztec's Template Wizard installed, placing a template sometimes didn't register; it now always does, and the placement square no longer stays behind on the canvas.
- **An area spell's damage follows its card and hits what the area covers.** When the spell card was slow to post, or another module posted a message during the cast (Fireball, Spout), Combater rolled the damage first, and the damage went to whoever was targeted before (the Blue Dragon) instead of the creatures in the area. Combater now waits for the spell card, and the area's creatures, or nobody, replace the earlier targets. The damage card lists every creature in the area too, not just the one the step had planned.
- **An area hits every creature it touches.** A creature counted only when the area covered its middle, so a cube on a Huge dragon's corner square missed the dragon. Any square a creature occupies now counts.

## [2.6.3]

### Fixed

- **Intel is shared by every token of the same creature.** What the party learned about one Goblin Warrior (Recall Knowledge, the GM's Intel edits, a Strike it was seen making) stayed with that one token, because each unlinked token keeps its own copy of the actor. Intel now lives on the actor itself, so every Goblin Warrior shows it. Intel already learned by a single token still shows on it, and moves to the shared Intel the next time that creature's Intel is saved.

## [2.6.2]

### Fixed

- **Built-in Slowed reduces actions correctly.** Creatures such as the Zombie Shambler now show two actions and Slowed 1 in the HUD, and Auto-fill uses the same reduced budget. Conditions granted by PF2e abilities are now recognized alongside stored conditions, including in next-turn forecasts.

## [2.6.1]

### Fixed

- **Players see only their own creatures in the combat tracker.** With "Show actions in the combat tracker" on, players saw every creature's actions and reaction, enemies included. Now a player sees the glyphs only on creatures they own; the GM still sees everyone's.

## [2.6.0]

### Added

- **Setting: Auto-fill at turn start.** Off by default, per user. When on, a turn that starts and is yours to plan (your character; for the GM, a creature no active player controls) gets Auto-filled automatically, as if you clicked Auto-fill. A plan you already made is kept, and it respects "Hide Auto-fill from players".
- **Setting: Reactions before a creature's first turn.** On by default (every creature can react from the start of the encounter). Turn it off for tables that rule a creature gets its reaction only when its first turn starts: until then its tracker shows "No reaction until its first turn", a reaction card doesn't spend it, and the planner doesn't fear Reactive Strikes from enemies that haven't acted yet.
- **Setting: Show actions in the combat tracker.** Off by default, per user. When on, Foundry's combat tracker and PF2e HUD's tracker show the current creature's remaining actions (and a quickened one) and every creature's reaction, used or blocked, using the same tracking as the Combater panel, beside each row's controls. They update as actions are spent, and the GM can click them as on the panel: click spends an action or the reaction, right-click gives it back. A creature whose turn it isn’t shows its next-turn forecast in blue, and the diamonds’ tooltip lists the Slowed or Stunned conditions behind the count, with their icons. For a guardian with PF2e Guarder, the reaction glyphs show Guarder’s pool (a gold glyph per guardian-only reaction) and spend or restore through Guarder.

### Fixed

- **Heal can harm undead again, and isn't mislabeled.** 2.5.18 took Heal's two 2-action variants for a range choice and showed it as "Heal (vs. Living)". Heal now offers two modes like Harm: "Heal" for allies, and "Heal — vs. Undead" against undead enemies, which casts PF2e's Heal (vs. Undead). The variant picker only weighs variants that do the same thing.
- **A Strike whose target went down retargets.** A planned Strike at an enemy an earlier Strike dropped no longer stops with "Target a token in Foundry first.": it attacks the nearest living enemy it still reaches. With none in reach, it says the target is down and asks for another.
- **A Stride that closes on a target flanks it when it can.** Of the squares next to the target, the Stride now prefers one that flanks it with an ally, so the Strike is against an off-guard target. Auto-fill then drops the later Stride to Flank that would only have moved you there, which frees an action.
- **The Quickened bolt stays inside the minimal bar’s tracker.** It spilled past the tracker onto End turn; it’s now a bare bolt inside the tracker, and End turn no longer breaks onto two lines. A full bar never pushes the expand button out past its edge.

## [2.5.21]

### Fixed

- **No more freeze after a token move on maps with many walls.** Rebuilding the plan checked every line against every wall from scratch, so on a big map (a thousand walls) each rebuild froze the screen for one to three seconds, right after a token landed. Combater now reads the walls once and skips the ones nowhere near a line: the same rebuild takes a few dozen milliseconds, with the same results (doors still count as open or closed the moment they change).

## [2.5.20]

### Fixed

- **Moving a token in combat no longer stutters the GM's game.** Each move rebuilt Combater's plan twice: once for the move and once for the effects other modules change in answer to it (cover, flanking). At a big table each rebuild froze the screen for about a second. A move and those follow-up changes now rebuild the plan once, after the token has landed.
- **No more deprecation warning when old plans are cleared.** Removing plans from finished encounters used a form of deletion that Foundry 14 warns about in the console; it now uses the one Foundry 14 expects (Foundry 13 is unchanged).

## [2.5.19]

### Fixed

- **Planning no longer stutters everyone else's game.** A player's plan is saved on their character so the GM sees it, and Combater rewrote it on almost every click even when nothing in it had changed. Foundry redraws every connected screen's combat tracker for each such change, so with a busy tracker every click froze the other screens, the GM's most of all, for a moment and paused their animations. An unchanged plan is no longer saved again or re-sent to the GM; a real change still is, once.
- **Auto-fill no longer comes up empty.** When the best suggestion was a Step to the square you already stand on, Auto-fill filled the turn with nothing and still sent that empty plan to the GM. It now takes the next suggestion that does something, and when there is none it says so instead of clearing your plan.

## [2.5.18]

### Changed

- **Run steps stay in the minimal bar.** A step you've run no longer disappears from the minimized plan: it stays as a dimmed chip with an undo badge, and clicking it (or Undo in its right-click menu) reverts it.

### Fixed

- **Attack spells roll their attack.** Casting a spell that targets AC (Hand of the Apprentice, Ignition, and the like) only posted its card, so you still had to click Attack. Combater now rolls the spell attack from that card, at the step's multiple attack penalty like a Strike, and undoing the step removes the attack too. Damage is rolled from the card after a hit, as with a Strike.
- **Attack spells show their attack bonus with MAP.** A planned attack spell's row shows its spell attack bonus next to the MAP, like a Strike's ("+12 MAP 0", then "+7 MAP -5"), and the MAP you pin is the one it rolls at.
- **A planned step runs at its planned target.** An auto-filled step like Electric Arc on the adjacent creature asked "Choose target at execution" even though it already showed its target. When you haven't chosen one, it now runs at the target it was planned against; a target you pick or have targeted still wins, and it only asks when there's neither.
- **Use best target sticks.** Shift-clicking a step's target button to use its best target was ignored, so the step kept asking for a target.
- **Electric Arc and other multi-target spells plan every target they can.** A spell for "1 or 2 creatures" was planned against one. Combater now also plans the nearest other enemies in the spell's range, and Run casts at all of them. An applied plan stores each target's token id and uuid; those count as one creature, so the step no longer asks for a target.
- **No Stride to Flank when you already flank.** A creature already standing opposite its ally, within reach of the target, was offered a 0-foot Stride to Flank. It now goes straight to the Strike.
- **Spells with a ranged and a melee variant cast the right one, and say so.** Ignition was planned and cast as plain "Ignition". Combater now picks the variant that reaches the target and hits hardest: "Ignition (Melee)" with its d6s when the target is adjacent, the ranged one otherwise. The step shows the variant's name, and that variant is the one cast and attack-rolled.

## [2.5.17]

### Fixed

- **Shield Block works with Glass Shield and any raised shield.** Combater only recognized the Shield spell's effect, so Glass Shield never offered Shield Block. It now reads PF2e's own shield state: any raised shield allows Shield Block, and a shield from a spell (Shield, Glass Shield) adds Shield Block to the Reactions tab.
- **Using a reaction spends it, even off your turn.** Posting a reaction (Shield Block from the character sheet, or one Combater runs) now marks that creature's reaction used in the tracker, as the reaction glyph does. When PF2e Reaction Checker or Sundry already tracks reactions, Combater leaves their cards to them.

## [2.5.16]

### Fixed

- **NPC ability damage really comes from its card now.** 2.5.15 missed the card an NPC action posts (PF2e returns it on its own, not wrapped), so it still rolled its own damage and PF2e Toolbelt's saves stayed on the ability card. Combater now finds that card and clicks its damage link, so the saves and damage/half/double/triple land on one card.

## [2.5.15]

### Fixed

- **An NPC ability's damage is rolled from its own card.** For abilities like Launch Metal, Combater now clicks the card's damage link the way a GM would. PF2e applies the weak or elite adjustment (2d6-2 for a weak creature) and the creature's damage bonuses, and PF2e Toolbelt's Target Helper puts the saves on that damage card, so damage, half, double and triple apply in one place. When the card isn't on screen, Combater rolls the damage itself, now with the weak/elite adjustment.

## [2.5.14]

### Fixed

- **A creature's own emanation no longer targets it.** Running an ability like Launch Metal ("all creatures adjacent to the skink") targeted the user too. It now targets only the creatures around it; areas meant for the user or its allies still include it.

## [2.5.13]

### Fixed

- **"All creatures adjacent to" abilities hit everyone around the creature.** An ability with no area template, like the Magnetic Skink's Launch Metal ("all creatures adjacent to the skink"), was read as a single target, so Run targeted one creature. It is now a 5-foot emanation around the user and targets every creature in it.

## [2.5.12]

### Fixed

- **Undoing a recharge ability makes it ready again.** Resetting a step like Launch Metal or a Breath Weapon deletes its card, and now also clears the "Recharging" countdown and the GM's recharge note. Deleting the card by hand does the same.
- **An area ability targets everyone its placed area covers.** Running an emanation such as Launch Metal now targets the creatures inside the region Foundry drew, using the scene's grid and diagonal rules and every square of a large creature. Before, a creature two squares away on a diagonal could be left out.

## [2.5.11]

### Fixed

- **A Stride run by Combater really costs one action now.** The 2.5.9 fix was undone right after the step finished: the panel saved the Stride a second time and dropped the move it had matched, so the token's movement was counted again and a 30-foot Stride still cost 2 actions.

## [2.5.10]

### Fixed

- **The best Stride square is shown as reachable.** The square Combater recommends (usually the one closest to your target, often the last one in range) was left out of the green boxes, so a square exactly at your Speed could look unreachable. Every reachable square now gets its box.

## [2.5.9]

### Fixed

- **A Stride run by Combater costs one action.** A 30-foot Stride (the creature's full Speed) could be charged 2 actions: Combater's own receipt, plus the same move counted again from the token's movement history when Foundry committed it under a different id. Any movement made while Combater runs a step now belongs to that step.

## [2.5.8]

### Fixed

- **A spell after Reach Spell no longer reads "can't be done any more".** Picking Reach Spell and then Electric Arc from Browse worked, but the Electric Arc step was re-checked at its normal range and flagged "No target within 30 feet". A spell step right after a planned Reach Spell is now checked at its extended range.

## [2.5.7]

### Fixed

- **Reach Spell brings spells back into range.** With Reach Spell as a planned step, the spells it puts in range (Electric Arc against a target just past 30 feet, for example) now show up for the next step in Browse and the plan bar, and Auto-fill uses it when filling the rest of the turn.
- **Heals stay available when someone is only lightly hurt.** Heal, Battle Medicine and other heals vanished whenever nobody in reach was below half HP. They now stay listed whenever someone in reach is hurt at all. Auto-fill still saves them for real injuries ("Nobody is badly hurt yet").
- **NPC Strikes have icons in the compact browser and plan.** An NPC's attacks (Longsword, Shortbow) use PF2e's generic attack icon, which the compact views hid, leaving name-only tiles. They now show the art of the weapon they're linked to, or the creature's weapon of the same name, and otherwise the generic attack icon.

## [2.5.6]

### Fixed

- **Minimal bar out of combat.** With a creature selected and no encounter running, the bar now says "Out of combat · Name" next to its plan tools, instead of "No active encounter".
- **No blurred strip beside the minimal bar.** The empty space to the right of the bar blurred the map behind it (Foundry's dark theme blurs behind window contents). That blur is now off for the minimal bar.

## [2.5.5]

### Fixed

- **Moving tokens no longer slows down big scenes.** Every time any token redrew, Combater read its reaction-marker setting and built a position snapshot for that token, even when no combat was running and the Combater window was closed. On large maps a single move triggers hundreds of token redraws, so this cost frames during every move. Both checks now skip immediately when there is nothing for them to do.

## [2.5.4]

### Fixed

- **Glass Shield no longer rolls damage when cast.** Combater auto-rolled damage for every spell with a damage formula. Spells with no target and no area, like Glass Shield or Fire Shield, deal their damage later (when the shield breaks, or when a creature touches you), so their damage is now left to the card's Roll Damage button.

## [2.5.3]

### Fixed

- **Kip Up stands you up for free.** Standing up with a free action such as Kip Up (or any free action that says "You stand up") no longer charges an action when Prone is removed afterwards. Other free actions still aren't tracked.

## [2.5.2]

### Added

- **Standing up takes an action.** Removing Prone on a creature's own turn (token HUD, character sheet, condition panel) now spends a Stand in the action tracker. A Stand already counted (Combater's own Stand, or PF2e's Stand card) isn't counted twice, and removing Prone outside the creature's turn costs nothing.
- **Clear the plan from the minimal bar.** A red trash button next to the plan tools clears every step that hasn't run yet, and turns into Undo clear right after. It hides with "Plan steps" in Customize minimal bar.

## [2.5.1]

### Fixed

- **Players can end their turn from Foundry's combat tracker again.** Ending a turn from the tracker or carousel no longer fails with "User lacks permission to update Combat". Combater was adding its own bookkeeping to the player's turn change, which only the GM may write. With a GM online, the player's End turn is now handed to the GM, who ends the turn with Combater's tracking intact.
- **NPCs no longer plan moves into occupied squares.** Combater remembered which squares a creature could move to, and which squares it could strike from, without noticing when other creatures moved. After someone stepped into one of those squares (or the target moved), Auto-fill could still send the NPC there. These lists now refresh whenever a creature moves.
- **No more duplicate "Reaction Used" effects.** With PF2e Sundry counting off-turn attacks as Reactive Strikes, using a readied Strike also reported the reaction to Sundry a second time, which could leave two effects. Combater now leaves those to Sundry.

## [2.5.0]

### Added

- **Compact browser.** A grid button in the action browser's toolbar switches to a small window of tiles (icon with the name under it): tabs show only their cost glyph and count, click a tile to add it (Shift-click adds it as uncounted, even when you're out of actions), hover for its name, target, reason and odds, right-click to star it; starred actions sit in a row at the top. Each layout remembers its own window size.
- **Customize minimal bar.** A new *Customize minimal bar* button in Combater's settings lets each user choose which parts the minimal bar shows: Auto-fill, Browse, plan setup, plan choice, plan steps, action tracker, readied action, Delay, upcoming turns and End turn.
- **Plan tools in the minimal bar.** Small buttons at the bar's left edge: Auto-fill, Browse, plan setup (tactic, intel, resources, turn intent, loadout), Auto-fill's plan cycle (‹ 1/33 ›, shown once Auto-fill has filled the plan). Right-click Auto-fill for Why this plan. Build and tune a plan without opening the full window.
- **Tidier minimal bar.** Its tooltips open upward, so they no longer cover a right-click row below the bar. The upcoming-turns carousel shows portraits only (the next creature is ringed in green); names and rounds are in each portrait's tooltip.
- **Stride to Flank shows boots.** A Stride that sets up a Strike uses Stride's art instead of the weapon's.
- **Art for basic actions.** Stride, Step, Recall Knowledge, Learn a Spell, Treat Wounds, Drop Prone, Raise a Shield, Interact and Delay show a real icon instead of the generic action diamond (PF2e's own action art first, then a core Foundry icon), in the plan and the compact browser.
- **MAP on plan chips.** Later attacks in the minimal bar show their multiple attack penalty (−5, −10) in the chip's corner.
- **Grouped steps in the minimal bar.** Steps of one activity, like Flurry of Blows' two Strikes, sit together on a tinted plate the same height as the other chips, joined by "+"; hover the plate for "Flurry of Blows · 2 steps". Each Strike still runs on its own.
- **Step options on right-click.** Right-click a plan chip in the minimal bar for a tiny row of that step's buttons: target, square, template, items, summon, MAP, run and remove.
- **Plan in the minimal bar.** Left of the action glyphs, each step still to run is a small chip (its icon, with the next step outlined in green). Click any chip to run that step, in any order. If the step still needs something, the chip's badge shows it and the click does that instead: choose target, choose square (Stride), place template, choose items or choose summon. Hover a chip to see the step and target, preview it on the canvas, and light the glyphs it spends.

### Fixed

- **Sudden Charge and other move-and-Strike activities.** Their Strike step no longer turns into "Action is no longer available" when the board changes after planning (for example the target steps up next to you). The activity is re-matched from where it starts, and if the target is out of reach from the planned squares, the Strike now says "No target in range." so you know to re-pick the squares or Auto-fill again.

## [2.4.0]

### Added

- **Tracker only mode.** A new *Combater mode* setting (Tracker only / Full planner) switches off the planner and keeps the small bar: action tracker, End turn, Delay and Ready. The GM sets the default for players with *Default Combater mode for players*; each player can still pick their own mode.
- **Jump in from Delay.** Once you've delayed, Delay becomes **Jump in**: in the ▾ turn menu, or as the bar button when you don't have the menu. It queues your delayed turn right after the current creature's turn, the way Delay works at the table. The current turn still ends normally.

### Changed

- **One-click Delay.** Delay no longer asks whose turn to return after; jump back in whenever you like. If your own turn comes round again first, the delayed turn is lost and you start a fresh one. Shift-click Delay still lets you pick the creature up front.
- **Delay in the minimal bar.** The minimal bar now shows that you're delaying and the **Jump in** button.
- **GM Jump in.** The GM's "Bring in now" (which ended the current turn at once) is now **{name} · Jump in**: it queues a waiting creature after the current turn, like a player's Jump in. It's hidden for the creature you're viewing, which has its own Jump in.

## [2.3.7]

### Fixed

- **Empty minimal bar.** With no encounter running, the minimal bar now says "No active encounter" instead of showing an empty strip.

## [2.3.6]

### Fixed

- **Sundry reaction effect.** Spending a reaction in Combater no longer adds Sundry's "Reaction Used" effect while Sundry's own reaction tracking is set to off.
- **Delay / Ready reasons.** A blocked Delay or Ready now names the condition ("Confused prevents Ready.") instead of "This condition".

## [2.3.5]

### Added

- **Can't react.** The reaction glyph is struck through in red when the creature can't use reactions: confused, dying, paralyzed, petrified, stunned or unconscious, or a spell effect such as Laughing Fit (Hideous Laughter), Uncontrollable Dance, Roaring Applause, Infectious Comedy or Faerie Dust. Hover it to see what's blocking it. Auto-fill no longer fears a Reactive Strike from an enemy that can't react.

### Changed

- **Action tracker.** The full panel shows the reaction glyph next to the action glyphs and drops the "Actions left 3/3" / "Next turn 3 actions" text; the tracker is only as wide as its glyphs. The adjust menu is gone: the GM clicks a glyph to spend an action and right-clicks to refund it. A small bolt button lets the GM edit a Quickened creature's allowed actions.
- **Window options.** Refresh and Minimal mode are now two buttons in the toolbar instead of a "⋯" menu.

### Fixed

- **Condition icons.** The minimal bar shows Slowed/Stunned on the next-turn forecast too, and drops a condition as soon as it leaves the token.

## [2.3.4]

### Fixed

- **Press actions.** Auto-fill now respects the press trait: a press feat (Brutish Shove, Certain Strike, Combat Grab, etc.) is only planned after another attack this turn, and always ordered after it. A press step drafted before any attack shows a warning.

## [2.3.3]

### Added

- **Readied actions in minimal mode.** A readied action now shows in the minimal bar as a compact pill: the bullseye plus its change-destination, Use and discard buttons. Hover the pill for the action's name. When the bar is crowded, the next turn drops its "Next turn" caption so the creature's name stays readable.

## [2.3.2]

### Changed

- **Clearer spent actions.** Spent action glyphs now look like a used reaction glyph (grey and half-faded) instead of a slightly darker green, so it's easy to see what's left.
- **Glyphs match the tracker on other creatures' turns.** When the tracker shows a creature's next-turn forecast (blue), its action glyphs are blue too instead of the live green.

## [2.3.1]

### Changed

- **Minimal bar: conditions as icons.** Slowed and Stunned show as PF2e's condition icons with a value badge instead of text chips, so the turn carousel keeps its room. Hover for the full text.
- **Minimal bar: carousel fills the row.** The next turn keeps its full name; after it, the rest of the round follows as avatars up to End turn, fading out at the edge if they don't all fit.

### Added

- **Slowed/Stunned gained mid-turn.** These only cost actions the next time the creature regains them, so the minimal bar now shows them as a dimmed icon with a dashed ring (like the pending Quickened bolt), and the full panel adds a "Slowed 1 · next turn" line.

## [2.3.0]

### Added

- **Minimal mode** replaces compact mode. The panel becomes a flat, see-through floating bar: action glyphs, the reaction glyph, a Slowed/Stunned chip when one applies, the next turn (portrait and name) followed by the later turns as avatars, End turn, and a button that opens the full Combater. It has no window frame, turns solid on hover, and you can drag it anywhere by its background; each mode remembers its own position. Switch to it from the panel's "…" menu or the "Minimal mode" button on the empty-plan card. The "Minimal mode by default" client setting (formerly "Compact by default") picks the starting mode.
- **GM: click the glyphs to adjust the tracker.** Left-click an action glyph to spend an action, right-click to refund one (the quickened glyph adjusts the quickened action), with no adjust menu needed. In the minimal bar, left-click the reaction glyph to mark it used and right-click to give it back; giving it back also clears Reaction Checker's flag and Sundry's "Reaction Used" effect. Players keep the adjust menu.

## [2.2.1]

### Added

- **GM: auto-open only on NPC turns** (client setting). The panel opens by itself on NPC turns and puts itself away on turns of player-owned creatures, unless you opened it yourself. For tables where players plan their own turns without Combater.
- **Show spent-reaction badge on tokens** (client setting, on by default). Turn it off if another module already shows used reactions (such as Sundry's "Reaction Used" effect), so the two don't stack.
- **Animater finishers on synthetic strikes.** Fist, the basic unarmed attack and rule-element strikes (Jaws, Claw) have no item to resolve, so their plan steps showed no "Finisher animation" pill. They now pass Animater a strike `{ actor, name, slug }`, which keeps the pick on the actor; the pill shows and picks on these steps, and the GM still sees the union of the owning players' finishers. A rule-element strike no longer resolves to its feat.

## [2.2.0]

### Added

- **Animater finishers.** With Animater active, a plan step whose weapon, spell, feat or action has finishers shows a "Finisher animation" pill in its drawer. Pick one of the finishers the GM gave you, or None. Animater stores and checks the pick and plays it.
- The picker only appears on items of player-owned actors, since Animater plays the GM's own finishers on NPC items. The GM sees the finishers of the players who own the actor.

## [2.1.1]

### Added

- **Tower shields.** A creature holding a tower or fortress shield plans Raise a Shield, then Take Cover behind it (+4 AC). Nothing that moves or attacks is planned after Take Cover, since either ends the cover.
- Take Cover is always in Browse so you can add it yourself when you're behind cover. Auto-fill still only plans it from cover it can see: prone, or a tower shield.

### Fixed

- Buttons that need your input on a step (Choose target, Place template, Choose square, Choose items, Choose summon) wrapped their label into a narrow column; they now fit their text. Choose items stays visible in the compact panel.
- The Choose target button showed its full tooltip as its label.
- The Combater token-tools button stayed highlighted after the window was closed.
- "Learn Intel from what the party sees" didn't learn anything while the GM was viewing a different scene from the fight. The setting's hint now says it works during combat.

## [2.1.0]

### Added

- **PF2e Commanderer integration.** With PF2e Commanderer active, a commander's tactics are planned from its real state: only prepared tactics (including PF2e Dailies preparations), only when the banner aura is up for tactics that need it, and valued by what the squadmates who can answer actually do (Pincer Attack counts enemies next to them, Strike Hard needs one in reach, Gather to Me needs someone outside the aura). A character answers only one tactic per round, so plans no longer stack tactics the squad can't follow. Issuing a tactic goes through Commanderer's own order and responder workflow.
- **Summoners and eidolons.** An eidolon on the board counts as manifested. Act Together plans what the eidolon does with its action, and the eidolon's own Strikes are offered on the summoner's shared actions (and shared multiple attack penalty). Boost Eidolon, Evolution Surge, Lifelink Surge and the other eidolon spells target the eidolon only.
- **Intel learned from what the party sees** (new world setting, on by default). When an enemy makes a Strike or uses an ability in plain view, it is recorded in that creature's Intel. A Strike made outside its own turn marks its Reactive Strike as known. Abilities posted only to the GM are not learned.
- **More Intel.** Actions, passives, skills, languages, senses and Strikes (with reach) can be revealed. The highest and lowest value in each category is marked, an info button opens an ability's description, and identity includes the creature's level. Players only see categories they know something about.
- **Recovery checks.** A dying character's plan is its recovery check, rolled through PF2e.
- **Recharge Spellstrike.** PF2e doesn't track it, so Combater does: Spellstrike is spent when used and recharged by Recharge Spellstrike (offered while spent) or a conflux spell. Auto-fill never plans a spent Spellstrike without recharging first.
- **Ranged Spellstrike** for Starlit Span magi, at the range of the ranged weapon.
- Upcoming turns are colored by disposition (friendly, hostile, neutral; secret only for the GM).
- The player's Recall Knowledge question dialog has a proper card layout with the target and attempt.

### Changed

- **Survival.** A character near death next to an enemy heals or gets out instead of attacking. Healers treat an ally one hit from dropping almost as urgently as a dying one, and dying allies weigh more.
- **Defenders hold the line.** Champions and guardians favor ending next to a threatened ally (casters and hurt allies first) within reach of the attacker, where their reactions protect.
- **Spell slots.** Top-rank slots are saved when the known foes are well below the caster's level (cantrips handle goblins).
- **Focus fire.** Wounded enemies rank much higher as targets, including for multi-attack activities like Double Slice.
- **Magus.** Spellstrike is valued for the spell it delivers, and the magus closes in to use it instead of casting from the back line.
- **Summoners** cast and support on their own turn instead of swinging a staff.
- **Weapons.** Characters with weapons stowed draw their best weapon (the rapier, not the main-gauche), can Draw and then Strike twice with it, and Sudden Charge and Quick Draw land with the drawn weapon instead of a fist.
- **Prone characters stand** before attacking when an enemy is next to them.
- **Movement.** Characters keep closing in over several Strides when the enemy is still out of reach (around walls), instead of moving once and stopping.
- Thaumaturges Exploit Vulnerability before anything else; mindless creatures and immunities only change plans once the party knows about them; an enemy's reach is only used when it's known.
- Kineticists plan Channel Elements into Elemental Blast from a cold start.
- **Area spells.** An area spell that would catch nobody is never planned; creatures immune to its damage don't count as hits; a caster can Stride into position first so a short cone or burst reaches.
- **Healing.** Hit-point healing goes to the dying before anyone else, a healer Strides toward a dying ally out of reach, and "additional Hit Points" spells aren't treated as heals. A creature heals itself when it's under a quarter of its HP.
- **Buffs.** Caster-only spells go on the caster; "each ally" spells only count allies who qualify; Haste and other multi-target buffs are worth more for every extra ally they reach; conditions every target already has are not reapplied.
- **Summons.** The first summon of a fight is favored, and spells that summon several creatures are recognized.
- **Overkill.** Big spells and slots aren't spent on a foe that's almost down (the GM sees exact HP; players only see "badly hurt").
- **Recall Knowledge** is valued by how much the party still doesn't know about the creature, and comes before the attacks it informs.
- **Setups that don't pay off are dropped.** Feint and Create a Diversion only count when the following Strike is on the same target; Bespell Strikes needs a Strike after it; Drain Bonded Item needs a slotted spell after it; a Draw needs an attack with that weapon.
- **Danger and the next turn.** The enemy's turn is weighed by how many enemies can reach you where the plan ends (more for casters and supports, and for PCs near death); ending a turn already in reach for next turn is worth more.
- **Flanking.** Moving into a flank for a Strike is worth more, and the off-guard it grants carries to the following attacks in the plan.
- **Plan ranking** is consistent: plans are compared by a stable tier and score, and a plan that leaves actions unused only wins when it's clearly better.
- **Weapons.** A reload weapon that starts unloaded is reloaded before its first shot; a thrown weapon is only drawn again after it was thrown; a Draw is only planned when a hand is free.
- **Gating.** Earthbind only targets flyers, Dispel Magic only targets an enemy with a spell effect, actions that need an item (or something you own) check for it, and Seeing an Unseen creature is planned when it matters.
- Grab after a Strike applies grabbed automatically; a planned attack whose target has dropped asks for a new target instead of failing.
- Players' plans use only the reach and abilities the party has seen or learned; the GM's plans see everything.
- The plan toolbar (Auto-fill, plan cycling, Browse) hides while nothing is planned; the empty-plan card offers the same buttons.
- Planning is noticeably faster for high-level creatures and casters.

### Fixed

- Cantrips and focus spells were valued at their base rank instead of their heightened rank.
- Spells that force a save could be previewed against "DC 0".
- Stabilize failed with "PF2e action API is not available" and could target the caster; it now runs as Administer First Aid on the dying ally.
- An unconscious character that wasn't dying still planned actions.
- Elemental Blast had no damage estimate before the kinetic aura was up; Base Kinesis is no longer auto-filled.
- Runesmiths invoked a rune on a creature they hadn't traced.
- Several Strikes, spells and reloads planned against creatures already down, out of reach, or with the wrong weapon in hand.
- Mental effects were planned against mindless creatures, and fully immune creatures were attacked with damage they ignore (now only once the party knows).
- Identical actions against different targets were merged into one option, hiding the alternatives.
- A follow-up Strike after a move was checked against straight-line distance instead of the grid.
- A thaumaturge drew a weapon too late, a fist was treated as a weapon that made drawing a real one pointless, and drawing a weapon was priced with the fist's damage.
- An encounter with no combatants left counted as a fight in progress.
- A locked Auto-fill target that was an enemy wasn't found.
- The first chip in the upcoming-turns strip sat higher than the others.

## [2.0.11]

### Changed

- **Planning a move is obvious.** Adding a Stride from Browse goes straight to picking the square on the map, and the step shows a "Choose square" button until one is set. Planned moves say where they end ("Ends next to Hobgoblin", "Ends 20 ft from Ed").
- **What a step needs is on the step.** Choose square, Choose target, Place template, Choose summon and Choose items sit on the row (highlighted until set) instead of the "..." menu, which now only holds optional tweaks. Remove stays visible in compact mode.
- **A clear start.** An empty plan says what to do next, with Auto-fill and Browse buttons right there. The action badge reads "2 actions left to plan" / "All actions planned" instead of "0 normal actions left".
- **Broken steps are flagged.** When a planned step can't be done any more (spent slot, recharging, target gone), a notice above the plan offers Remove it / Auto-fill again.
- **Haste goes to someone who can use it:** a martial ally rather than a wizard with no Strikes, and only to allies in range (Auto-fill moves or adds Reach Spell first when the best one is farther).
- **Casters keep their distance:** when a caster or archer moves up, it stops at spell or weapon range instead of walking into melee.
- **Focus fire:** enemies your allies are already fighting rank higher as targets.
- Drain Bonded Item waits until one of your top two slot ranks is spent instead of filling spare actions.
- The panel now opens full-size for anyone who hasn't chosen a size yet (the "Compact by default" setting is off by default).

### Fixed

- Stride and Step showed "No valid enemy target" when nothing was targeted; a plain move is always plannable.
- A creature outside the running encounter (on another scene, or exploring) saw no allies or enemies and planned in a vacuum.
- Plans saved for deleted encounters were never really removed from actors and piled up; they are cleaned up now, including old ones.
- Animals and other handless creatures planned Grapple and Disarm; mindless creatures planned Disarm, Feint and Demoralize.

## [2.0.10]

### Changed

- **Remove a step in one click.** Each step that hasn't run has an X next to its Run button; Remove is no longer hidden in the step's "..." menu.
- **Clear the plan.** A Clear button next to Run next / Run all removes every step that hasn't run (executed steps stay). Right after clearing, Undo clear puts them back.

## [2.0.9]

### Added

- **"Why this plan?" card.** A scale button next to the plan selector opens a small card: the plan this one beat and by how much, what it does that the other doesn't, what it skips, and how the turn ends (next to more enemies, provoking a Reactive Strike, saving a Stride next turn).
- **Recharge countdown in Browse and the Clock.** A recharging Breath Weapon stays listed in Browse with the rounds left, and the Clock counts it down to the round it's back.

### Changed

- The plan selector's tooltip is just the click hint; plans that only group the same actions differently ("Stride -> Longsword" vs "Stride, Longsword") are no longer compared as alternatives.

### Fixed

- Recharge abilities are now tracked however they're used (Combater, the sheet or a macro), including before the encounter is started.

## [2.0.8]

### Added

- **Auto-fill thinks about the enemy's turn.** Plans that end next to more enemies cost more (more so at low HP or with a cautious temperament), and plans that step out of reach are worth something. Striding away from an enemy with Reactive Strike counts its free attack.
- **Auto-fill looks one turn ahead.** A plan that ends where you can attack next round beats one that leaves you Striding again.
- **"Why this plan?"** The Plan cycle tooltip says which plan this one beat and by how much, and whether it ends near or away from enemies.
- **Breath weapons recharge.** When an NPC uses an ability that "can't be used again for 1d4 rounds", Combater rolls the delay, whispers the GM when it's back, and Auto-fill won't plan it until then.
- **Wounded creatures retreat.** A cautious or cowardly creature below 40% HP can Stride out of every enemy's reach after attacking.

### Changed

- **Moves use real squares.** A planned Stride ends on an actual square next to its target, so distances, danger and the draft's destination all match the map.
- **Area damage is valued per creature caught.** Dragons breathe on a cluster and bite a lone target; Fireball weighs everyone it hits.
- **Draconic Frenzy** and other "two claw Strikes and one wing Strike" abilities count as all their Strikes, including for the multiple attack penalty.
- **Swarms** fly onto their enemies and use Swarming Bites (and similar) every action; they only hit creatures in their own space.
- **Ranged creatures that back off** shoot the best target in range, not the one they stepped away from.
- Characters with sheathed weapons plan to draw one instead of punching; NPCs never spend actions drawing weapons.
- Self-defence (Raise a Shield, Take Cover), Trip and Grapple are valued by how many enemies threaten you and by the party's follow-up.
- Out-of-range spells and Strikes get a fair look when the planner considers moving first.

### Fixed

- Trip, Shove, Grapple and other maneuvers aimed at a distant caster instead of someone in reach.
- Grab, Knockdown and Push planned after a Strike that doesn't list them, counting toward the multiple attack penalty, or ordered before the move that brings them in reach. NPC Knockdown is no longer mistaken for the fighter feat.
- Swallow Whole planned on creatures too big to swallow.
- Swarms and troops making Athletics maneuvers; untrained NPC skills (a Basilisk's Demoralize) used for trained-only actions.
- A Healing Potion making the fighter the party "healer" for enemy targeting.
- Bursts ignoring the caster's own square.
- Large and bigger creatures' attack squares were measured half a square off.
- In the panel: the Strike of a Stride -> Strike showing as "Sheathe", steps after a Stride warning "No target in range", and a swarm's destination drawn as blocked.
- The NPC tactic window couldn't scroll with Fine-tune on.

## [2.0.7]

### Changed

- **Auto picks the right role for player characters.** Auto now reads the class, the best ready weapon (ignoring the basic Fist and stowed weapons) and what the character's spells and impulses do, instead of words in feat and gear descriptions. Fighters, barbarians and rogues come out Melee Striker, gunslingers and alchemists Ranged Striker, champions and guardians Defender, clerics Healer, bards Buffer, witches Debuffer.
- **Tactics understand what actions do.** Move-and-Strike activities and Strike feats count as melee or ranged by their weapon; Debuffer recognises control spells and condition effects (Slow, Grease, Daze); area spells only count as area damage when they deal damage; Heal never counts as damage; Kineticist impulses count as spells. A plan mixing on- and off-role steps gets both the bonus and the penalty, and only options usable this turn count.
- **Skirmisher** gets "Strike -> Step Away"; Support favours Aid and Bon Mot.
- **Healer** heals allies below 75% HP and leaves a healthy party alone; heals spread across hurt allies, respect range, Stride to a distant patient, and the 3-action Heal is valued by how many it reaches. Heal beats Stabilize on a dying ally.
- **Melee characters close the distance** when nothing can attack from where they stand, instead of padding the turn.
- Planning is about twice as fast.

### Fixed

- Plans with a plain Draw that nothing used, Strides padded with skill actions, buffs recast while active, Lingering Composition with no composition after it, and Reach Spell before a spell that already reaches.
- Double Slice, Sudden Charge and other multi-Strike or move-and-Strike activities planned when they can't reach; move-and-Strike assumed to end adjacent however far the target was.
- Crossbows firing twice without reloading; bombs and thrown weapons thrown twice without drawing another; Power Attack and Vicious Swing counting as one attack for MAP; two flourishes or two compositions in one turn.
- Trip on a prone target, Demoralize on a target already frightened 2, Trip with no free hand, Heal Animal on non-animals, Guidance recast on an immune ally, Taunt with no range, once-per-day items used as filler.
- "Take Cover" planned after knocking an enemy prone; casters shooting adjacent enemies point-blank; Skirmish Strike treated as a Stride; a re-targeted step executing on its old target.
- Reach Spell can now bring an out-of-range spell into range; the last spell slot of a rank isn't spent on nearly defeated enemies; preference learning no longer treats cantrips as spending a slot.

## [2.0.6]

### Changed

- **Recall Knowledge outcome redesign.** The GM's verdict window shows who recalls about whom, the question, attempt and d20; the standard, broad Lore and specific Lore DCs as cards; and only the checks that apply, best first, each with a coloured button per DC it can be checked against. Click the DC that applies and the suggested outcome follows. Skills that don't apply fold into one line, and the window is 620 px wide instead of nearly full screen.

### Fixed

- Auto-fill suggested Reach Spell before spells that already reach their target (e.g. a 500 ft Blast of Air). Reach Spell is now only planned when the spell after it needs the extra 30 ft, or is a touch spell.

## [2.0.5]

### Added

- **Learning from your choices.** Auto-fill learns which actions and kinds of action you prefer for each character, from thumbs up/down on plans and from your edits to Auto-filled plans (removing a suggested step, adding your own action). Learned preferences can move an action by up to ±20, show in the "Why" text ("You usually skip Recall Knowledge −7"), and are listed in the Tactic window with **Forget** and **Forget all**.

### Changed

- Learned preferences are stored with your Foundry user, so they follow you between browsers; existing ratings move over automatically. Only the 80 most recent ratings and edits are kept, so old habits fade.

### Fixed

- Rating a plan never taught Auto-fill anything about its individual actions: ratings were recorded against the draft's display names, which never matched the actions Auto-fill scores.

## [2.0.4]

### Added

- **Ready skill actions.** The Ready dialog lists single skill actions you can ready (Trip, Grapple, Shove, Disarm, Reposition, Demoralize, Feint, Create a Diversion, Tumble Through, Recall Knowledge, Seek, Sense Motive, Hide, Sneak, Take Cover, Command an Animal, Steal, Palm an Object, Force Open, Escape), with a search box. Disarm and Feint need training. Using a readied skill action rolls the real PF2e check.
- **Save a turn as a planner test (GM).** A flask button in the plan footer saves the turn's Auto-fill input and your verdict to `tests/recorded-turns/`; the planner quality lab replays every saved turn.
- **Thrown Strikes.** A held dagger, spear or javelin also offers its thrown (or melee) usage, e.g. "Dagger (Thrown)".
- **Finished turn.** Done steps collapse to a ✓ with their target, the footer says "Turn complete" with a progress bar and Reset, and the End turn button pulses.

### Changed

- **Auto-fill simulates the turn step by step.** Each step is re-scored against the board the earlier steps leave: a Stride brings the target into reach, a Trip leaves it prone, a Demoralize leaves it frightened. Out-of-range actions can be planned after a move (Stride → Strike, Stride → Demoralize).
- **Strikes are scored by hit chance.** Damage is weighed by the chance to hit, using the target's AC when known (or a typical AC for your own level), lowered by off-guard, frightened, clumsy and sickened. Fatal adds critical value, and shots past the first range increment pay the −2 per increment.
- **Multiple attack penalty** is dealt in the cheapest order (the big hit first, the agile one second); a third attack at −10 loses most of its value.
- **Setup actions earn their keep.** Feint and Create a Diversion are valued by the attack they set up; Demoralize scales with the size of your party; Recall Knowledge is worth less on each repeat and blocked after a failure.
- **Melee Striker** no longer counts Demoralize or Aid as ranged, and only demotes a ranged plan when a melee option was actually available.
- Ranged weapons reach six range increments. Haste's extra action can pay for the Stride in a Stride → Strike.
- Target labels use a crosshair pill, and ranges a ruler icon.

### Fixed

- Auto-fill didn't plan Strikes for a character holding a melee weapon and a ranged one (e.g. rapier and pistol): the in-range pistol hid the Stride → Rapier option. The same applied to drawing a sheathed melee weapon and to reach-weapon hit-and-run.
- Auto-fill no longer plans a Stride, Create a Diversion or Feint that nothing in the turn pays off.
- "Stride → Strike" picks the cheapest target to reach and your hardest-hitting weapon, not the first one listed; Step → Strike now gets its follow-up Strike.
- Creatures' real reach (reach weapons, Large and bigger) is used for retreat, hit-and-run and flanking; a reach-15 Strike is no longer treated as ranged; Hunted Shot no longer walks into melee.
- Trip, Grapple and other maneuvers check every enemy in reach, not just your current target, and use the right reach.
- Flanking recognizes diagonal (opposite-corner) positions and ignores downed allies; drawing a weapon checks free hands.
- The "→ →" double arrow on targets and in the step tooltip.

## [2.0.3]

### Added

- **Sundry reaction tracking.** A creature with Sundry's "Effect: Reaction Used" shows the "Reaction used" pill and the ↺ token badge. Using a readied action also reports the reaction to Sundry, so its effect and counter stay in step.

### Changed

- The End turn button has a muted red tint.

## [2.0.2]

### Added

- **Change a readied destination.** A readied Stride or Step shows a ⌖ button on its banner that reopens the destination picker; the new route replaces the old one.
- **Hover to preview a readied route.** Hovering the "Readied · Stride" banner draws the stored path and destination on the canvas, like hovering a planned move.
- **Reaction-used token badge.** Tokens that spent their reaction show an orange ↺ badge (top-left) until their next turn, visible to everyone for player characters and to the GM for GM creatures.
- Reactions recorded as spent by PF2e Reaction Checker also show the badge and the "Reaction used" pill, including reactions used outside Combater.

### Changed

- "Reaction used" sits beside the creature's name instead of on its own row.

### Fixed

- Readying Stride or Step now lets you pick the destination; a background panel refresh no longer cancels the picker immediately. The picker shows the reachable area, path preview and hover ghost like planned movement.

## [2.0.1]

### Added

- **Ready dialog cards.** Ready now shows the actions as cards with their art (weapon images for Strikes, PF2e icons for basic actions) and the attack penalty as three cards with the Strike's real bonus at each step (e.g. +14 / +9 / +4, agile −4 / −8).
- **Readied Stride and Step keep a destination.** After choosing Stride or Step, pick the square on the canvas with the same picker and reachable area as planned movement. **Use** moves the token along that route off-turn and spends its reaction.
- **Card pickers everywhere.** Swap Items, Tactic role and temperament, Turn Intent's "Must include" (now searchable), Choose template, and Sustain a Spell use image/icon cards instead of dropdowns or plain buttons.
- **Quickened allowed actions** are toggle cards (Strike, Stride, Step, Raise a Shield, Interact, Sustain and the creature's own single actions) instead of a typed list; unusual actions can still be typed in.

### Fixed

- Clicking a creature in the turn-order strip no longer reports "token not visible on the current scene" when the token is on the scene. The GM can always pan to it.
- The Ready option in the End turn menu shows the two-action glyph instead of a plain "2".
- The action diamonds' step numbers no longer crowd the "planned" text.
- Long action names on Ready cards wrap to two lines instead of being cut off.
- Missing English strings for nested keys (for example swap items, sustain and effect clock labels) are now included.

## [2.0.0]

A redesigned Combater: a live action tracker, turn controls with Delay and Ready, and a cleaner layout for the panel and every window.

### Added

- **Live action tracker.** **Actions left** counts recognized PF2e chat cards and action rolls alongside actions executed through Combater, and Auto-fill and Browse plan against the remaining budget. Damage rolls, saves, rerolls, free actions and reactions spend nothing. Spend/refund controls correct reference-only or unposted cards, and deleting a tracked card removes its spend. Receipts survive panel closes and reloads.
- **Canvas movement counts as actions.** Dragging a token spends actions from Foundry's recorded path cost and the actor's Speed (35 feet at Speed 25 costs two actions). Continuing the same path shares its allowance, native undo refunds it, and displacement or teleport distance is not a Stride.
- **Condition-aware turn budget.** Slowed, stunned and quickened shape the pool. Newly applied valued stunned spends remaining actions (the restricted quickened action first) and reduces its value by what was actually lost. Haste gained mid-turn shows **Quickened · next turn**, and Auto-fill can add one allowed recommendation for it.
- **Quickened restrictions.** Haste automatically allows Strike or Stride; for other sources the GM sets the allowed actions per Quickened condition. Players can spend and refund but not change restrictions.
- **Next-turn forecast.** Outside its turn, a creature's tracker shows the expected action total for its next turn, and Auto-fill plans against it.
- **Turn controls.** **End turn** sits in the panel header with a **▾** menu for **Delay** and **Ready**. Each option explains in place why it is unavailable. Player turn controls require socketlib and a connected GM.
- **Delay.** At turn start, choose a creature to return after; Combater moves initiative, advances combat, and keeps the plan and remaining actions for the return. The GM can **Bring in now** any waiting creature. PF2e turn effects run only once.
- **Ready.** Spend 2 actions to prepare a Strike, Stride, Step, Raise a Shield, Interact or a custom action, then end the turn. A readied Strike keeps the MAP it had when readied. Fleeing and Confused prevent Ready.
- **Readied token marker.** A readied creature's token shows an amber ring and bullseye badge until its next turn. Player characters' markers are visible to everyone; GM creatures' only to the GM.
- **Use readied action.** **Use** rolls a readied Strike at its stored MAP (or announces another action) and marks the creature's reaction as used until its next turn; **Discard** spends nothing. When PF2e Reaction Checker is active, its reaction state is updated as well.
- **Turn-order strip.** The next two creatures appear under the header, following initiative and Delay; click one to pan to its token.
- **Show turn navigation** client setting to hide the turn-order strip and turn controls.
- **Run next / Run all** footer in the panel. Run all executes remaining steps in order and stops at the first step that needs a choice, waits for the GM, or fails.
- **False facts as chips.** In the Intel editor, **+ False fact** opens an inline editor; **+** adds the planted fact as an orange chip next to that category's real facts. The GM can show or hide each one to players from the editor.

### Changed

- **Panel plan:** steps are numbered, and the action diamonds in the budget bar (now the PF2e action glyph) carry the same numbers; hovering a step lights the actions it uses. A "planned" count warns when the plan exceeds the budget.
- **Panel steps:** Strikes show their attack bonus (e.g. +14) with MAP underneath; only decision-relevant traits (Agile, Nonlethal, Reach…) stay inline, the rest collapse into a "+N" chip; a target shared by every step is shown once above the plan; plan scores show as 1–3 stars with the top reason. Secondary step tools (target, weapon, movement, duplicate, remove) moved behind **⋯**.
- **Panel header:** Tactic, resources, Intel, Intent and Loadout are one plan-setup dropdown; alternative plans read **‹ Plan N of M ›** with previous/next arrows; budget spend/refund controls moved into an **Adjust** popover; End turn is no longer red.
- **Action browser:** tabs show counts and stay usable while searching; one budget line replaces the per-row "Not enough actions remaining" warning, and the shared best target is shown once; actions are one-line rows with a success-chance column and an **+** button, and clicking a row reveals its details plus **Add as uncounted**, **Hide from Auto-fill** and **Open sheet**; empty Favorites is a one-line hint; a **Best / A–Z** sort and a labelled **Hidden** toggle were added.
- **Intel (GM):** the creature is a header row with revealed-fact progress and an **Exact DCs / Bands** switch; each category is one row with a select-all checkbox and plain fact pills; "None" reads "No weaknesses" and similar; **Save** counts pending changes; **Reveal all** and **Reset RK attempts** moved to the footer.
- **Intel (players):** every topic is listed, and unknown ones read **Unknown**.
- **Tactic:** priorities use −3…+3 step scales labelled Avoid / Preset / Prefer; **Fine-tune priorities** is a switch; one **Save** with a **This token / All tokens of this actor** scope replaces the separate token and actor save buttons.
- **Turn intent:** one column of switch cards; the keep-between-turns lock is a labelled **Keep** pill, dimmed until its rule is on; **Apply** counts active rules; "Preserve final action" is now **Save an action**.
- **Loadout:** the top pick shows a **Best** badge instead of a fit score, each swap reads as one line (old item struck through → new item), and the button reads **Add swap to plan**.
- **Effect clock:** the first group is **This turn**, rows within a group share one list, and the repeated summary line is gone.
- All windows drop the large title banner for one line of help text, and window titles name the creature.

## [1.5.8]

### Fixed

- AOE suggestions recognize explicit enemies-only spell wording, including remastered Divine Wrath. Allies inside these areas no longer reduce placement scores, and automatic template targeting excludes allies, the caster, and neutral creatures. Ordinary damaging spells retain friendly-fire avoidance.

## [1.5.7]

### Fixed

- AOE recommendations and automatic template previews use the caster's position after preceding planned movement. Editing or reordering movement refreshes suggestions while preserving manual template placement.
- Damaging area placements prioritize hitting fewer allies, then enemy value. Cycling recommendations keeps placements with the least friendly fire, and Auto-fill rejects areas that hit no enemies.
- Planned movement precedes offensive save spells as well as attack rolls, allowing short-range areas to become useful after a Stride.
- Sure Strike is included in Auto-fill only before a later attack roll. Save spells and attack-trait skill checks no longer count as valid follow-ups.

## [1.5.6]

### Fixed

- Flexible Spell Preparation only offers spells selected for the daily collection, preserving their available heightened ranks.
- Electric Arc and other spells with multiple explicit targets retain all planned targets through native casting. Target selection guidance reflects the allowed target count, and missing or excess targets require reselection.

## [1.5.5]

### Fixed

- Supported summon spells no longer add a separate Combater sustain effect when Summons Assistant is active, including casts without a preselected creature. Combater retains its tracking when Summons Assistant is unavailable.
- Summon preplanning offers level sorting with alphabetical name ties, spell-specific trait filtering, and Summons Assistant's default artwork filter setting.

## [1.5.4]

### Fixed

- Sustained spell execution avoids adding a duplicate tracking effect when PF2e Sustain Reminder handles the cast. Combater retains its own tracking when that module is unavailable or cannot handle the cast.
- Opening or refreshing Combater no longer throws an invalid flag scope error when Summons Assistant is inactive or uninstalled. Stored summon ownership remains available.

## [1.5.3]

### Fixed

- Players can switch the Combater window by selecting an owned actor token, including eidolons, summons, and other creatures outside the combat tracker. Planning also works for owned selected tokens outside combat.

## [1.5.2]

### Fixed

- Spells available at multiple ranks remain separate choices in Browse and Auto-fill instead of being merged as duplicates. Adding a spell preserves the selected rank through planning and casting, including prepared and spontaneous signature spells.
- The same spell in separate spellcasting entries retains each entry's slot resources. Expending one rank no longer removes other usable ranks.

## [1.5.1]

### Fixed

- Restrained creatures start Auto-fill with Escape. Movement execution checks current actor conditions, so a planned Escape cannot allow movement while the creature remains restrained.
- Strikes and spell attacks account for known Armor Class when selecting targets. Much easier targets can outrank heavily armored threats; save spells and skill actions continue to use their relevant defenses.

## [1.5.0]

### Added

- Plan a creature and placement for supported summon spells with PF2e Summons Assistant. Execute reuses both choices through native summoning, without reopening the creature picker or placement prompt.
- Hide actions per actor from player Browse and Auto-fill. GMs see a **Hidden for players** indicator and retain normal Add, Uncounted, and Auto-fill access. Hidden actions can be restored with the eye control.

### Fixed

- Player Uncounted actions remain visible in the compact planner and can be added after the normal action budget is exhausted.
- Fortify Summoning is recommended only when the caster has a living summoned creature within range.
- Summon planning loads creature traits and rarity into the picker. Executing a planned summon no longer starts a second summon flow; a failed summon after casting does not make the spent spell retryable.

## [1.4.0]

### Added

- Auto-fill and Shuffle use revealed party knowledge from Bestiary Tracking's v1 API alongside Combater Intel. Supports traits, numeric saves and Perception, IWR, known Reactive Strike, and numeric AC for attack preflight. Bestiary updates refresh the open panel; hidden and vague/custom values remain unavailable for numeric scoring.

## [1.3.7]

### Fixed

- Auto-fill preserves Strike action identities in Ready Weapon -> Stride -> Strike plans. Drawing a weapon no longer makes the final Strike unavailable by resolving it as another equipment action.
- GMs can Auto-fill and add Browse actions for player characters without player owners, including GM-only games. Plans owned by connected players remain read-only for the GM.

## [1.3.6]

### Fixed

- Slowed consumes Haste's restricted quickened action before normal actions. Slowed 1 with Haste now leaves three normal actions for Browse and Auto-fill; recasting Haste cannot restore the lost extra action.

## [1.3.5]

### Fixed

- Auto-fill respects one-action Harm's touch range and weighs adjacent ranged attacks against ready melee Strikes, including reach, attack bonus, deadly, and Dooming Touch. Tomb Giants now favor Claw followed by Scythe over retreating to throw Rocks at a nearby target.
- Execute casts the PF2e spell variant matching the planned action count, including Harm's touch, 30-foot living or undead, and emanation variants.

## [1.3.4]

### Fixed

- Flanking rule cards respond to clicks after Foundry rebuilds the settings form.

### Changed

- Removed the Opposite arcs flanking rule. Worlds using it return to the PF2e default rule.

## [1.3.3]

### Added

- Standalone GM settings for large-creature flanking, Defend shield raising, and Quick-Tempered Rage. They run without the Combater panel; enabled Visioner settings migrate once and reset there to prevent duplicate automation.
- Restored the five SVG flanking diagrams in Foundry's Combater settings; selecting a diagram updates the flanking rule dropdown.

## [1.3.2]

### Fixed

- **Auto-fill no longer recommends dropping prone.** Drop Prone remains available through Browse
  for situations where scene geometry makes it useful, but Combater no longer manufactures a
  speculative `Drop Prone -> Take Cover` plan without that tactical context.

## [1.3.1]

### Fixed

- **Auto-fill no longer recommends sheathing a held weapon.** Sheathe remains available through
  Browse for manual selection but cannot contradict a plan that closes distance to Strike with that
  weapon.

## [1.3.0]

### Added

- **A live Foundry test engine now covers every Combater feature family.** The automated browser
  suite runs isolated GM and player sessions against a disposable world, records screenshots and
  structured evidence for 39 feature cases, and includes interrupted-run recovery and cleanup.

### Fixed

- **Disabling player access now removes Combater's token-toolbar control immediately.** Re-enabling
  access restores the control without requiring a reload, and scene-control active state refreshes
  reliably after the panel changes.

## [1.2.6]

### Fixed

- **Auto-fill now uses a creature's fastest generally available movement Speed.** Creatures with a
  faster fly Speed now plan and execute Fly movement instead of spending extra actions on their
  slower land Speed, including companion and minion subturns. Terrain-dependent movement modes
  remain available for manual selection.

## [1.2.5]

### Added

- **Japanese localization is now available.** The module now includes a complete Japanese
  translation and exposes Japanese in Foundry's language selection.

## [1.2.4]

### Added

- **NPC tactic overrides can now be applied to multiple selected tokens at once.** When two or more
  NPC tokens are selected, the tactic editor can save or reset their token overrides together while
  excluding PCs and preserving the separate actor-default control.

### Fixed

- **Command an Animal now stays tied to the acting character's companion.** Companion detection
  requires the PF2e minion relationship, matching non-GM ownership, and an allied disposition, so
  hostile companions and other players' companions are no longer recommended.
- **Battle Medicine now respects its free-hand and reach requirements.** Auto-fill rejects it when
  both hands are occupied, ignores injured allies outside the actor's reach, and selects a reachable
  injured recipient when one is available.
- **Auto-fill no longer targets defeated creatures.** Enemies at 0 Hit Points or carrying the dead
  or destroyed condition are excluded from attack recommendations without removing them from
  corpse-specific context.
- **Reload 1 weapons now require Reload between repeated shots even when multiple weapons look
  identical.** Plans retain the strict `Strike -> Reload -> Strike` sequence requested for these
  attacks.
- **NPCs with unknown training and a negative skill modifier no longer receive that skill action in
  Auto-fill.** Clearly unusable options such as a negative-Intimidation zombie's Demoralize are
  rejected before plan search.

## [1.2.3]

### Added

- **Turn Intent choices can now be locked individually across turns.** Each checked intent option
  exposes a compact lock inside its card. Locked choices persist for that combatant while unlocked
  choices still reset next turn, and every intent lock clears automatically when the encounter ends.

## [1.2.2]

### Fixed

- **NPC reload-1 weapons no longer turn a planned Reload into another Strike.** Auto-fill now keeps
  the linked PF2e weapon identity when it expands repeated attacks, so plans such as Sling correctly
  remain `Sling -> Reload -> Sling` after the draft rerenders. Reload stays hidden from Browse while
  the weapon is loaded but remains available internally for plan execution.

## [1.2.1]

### Fixed

- **NPC reloadable weapons now keep their loaded state between plans.** Combater keys each attack
  to its PF2e linked weapon, treats untracked weapons as initially loaded, marks them unloaded after
  a successful Strike, and makes Browse and Auto-fill offer Reload only when it is needed. Reload
  and Strike state changes participate in conflict-safe Undo, while PC weapons retain PF2e's native
  ammunition handling.

## [1.2.0]

### Added

- **Area Placement 2.0 now offers up to three ranked tactical placements.** Bursts search legal grid
  centers within casting range, while cones and lines sweep their possible directions. Placement
  scoring respects walls, creature footprints, friendly fire, visible targets, and disclosed PF2e
  defenses and damage adjustments. An `AOE 1/3` control cycles the offered locations directly on the
  plan row, while manual placement remains available.
- **Movement steps now offer up to three recommended landing locations.** Recommendations use the
  selected tactical route goal and include any required corner waypoints. The destination control
  cycles forward on click and backward on right-click without reopening the canvas picker.
- **Turn Intent controls now constrain Auto-fill and Shuffle for the current turn.** Players can lock
  selected targets, require a specific action, forbid ranked spell slots, stay at range, end in cover,
  or preserve their final action. Intent is displayed in the panel header and resets automatically
  when the combatant, round, or turn changes.
- **Loadout Advisor now recommends battlefield-aware equipment swaps.** It compares currently held
  weapons and shields with drawable gear using target distance, known defenses and damage responses,
  expected weapon damage, reload, occupied hands, nearby threats, and current HP. Each recommendation
  explains its fit score on hover and can add the exact legal Swap Items choice to the plan.
- **Effect Clock now collects PF2e timing events in one turn-aware view.** Finite and encounter-long
  effects are grouped by urgency using PF2e's native remaining duration, while persistent damage and
  Frightened expose their normal turn-end events. The header reports urgent events, effect names open
  their native sheets, and player views omit hidden effect information.

### Changed

- **Sustained spells and Effect Clock now have separate responsibilities.** The existing Sustained
  spells section remains the single place to see active sustained casts and add Sustain a Spell,
  while Effect Clock focuses on timed effects, conditions, and turn-boundary reminders. Sustained
  spell names are now clickable and open their native PF2e spell sheets.
- **Interactive panel planning now avoids repeated exhaustive searches.** Auto-fill alternatives and
  remaining-budget continuations are cached for the current target, intent, resource horizon, and
  projected plan state. Interactive refreshes skip Browse-only coverage backfills and redundant
  projected searches, while Browse still retains exhaustive legal-action coverage.

### Fixed

- **Non-area sustained spells now create a native PF2e tracking effect when successfully cast.**
  Summons such as Phantasmal Minion retain their exact spell identity, appear in the Sustained spells
  section on later turns, avoid duplicate trackers when an area already created one, and remove the
  created effect through Safe Undo.
- **Auto-fill, Shuffle, Remove, target, route, and equipment controls no longer stall on duplicate
  planner work.** Local draft writes suppress their own actor-update echo, panel-only renders reuse
  prepared candidates and plans, and gap filling recalculates only when its real tactical inputs
  change.
- **A single recommended area placement no longer hides the AOE control.** Rows with one valid
  recommendation show `AOE 1/1`, allowing the preferred placement to be restored after manual edits.
- **Effect Clock no longer repeats valued condition names.** Frightened now displays once as, for
  example, `Frightened 1` instead of `Frightened 1 1`.

## [1.1.11]

### Added

- **Planner quality now has a deterministic scenario lab.** Martial turns, condition setup/payoff,
  low-confidence quarantine, shared resources, wide candidate pools, and alternative diversity run
  through the real planner and report coverage, completeness, search cost, and exact failures in
  human-readable or JSON form.
- **Auto-fill now has Conserve, Normal, and Burst resource horizons.** The selected mode changes how
  plans value cantrips, focus points, ranked spell slots, consumables, innate uses, and limited
  encounter/daily abilities using remaining uses and current encounter pressure. Normal preserves
  the existing tactical scores.
- **Strides now offer tactical route goals.** Cycle each movement step between Approach, Shortest,
  Safest, Seek Cover, Flank, and Escape. Route previews score exposure across the full path while
  Foundry and PF2e remain responsible for final measurement and movement execution.
- **Installed-version compatibility now has its own smoke test.** The test checks the local Foundry
  v14 and PF2e runtime contracts used for movement, actions, spells, slots, and item macros before a
  release.
- **Authenticated engine checks now have a safe live runner.** It verifies the loaded PF2e action and
  socketlib GM round trip, while a GM-only opt-in check measures and executes multi-waypoint movement,
  observes movement hooks, history, and regions, then restores the token through recorded Undo.

### Changed

- **Safest, Seek Cover, and Escape routes now measure exposure by movement segment.** Long,
  diagonal, and difficult-terrain segments under melee threat or open enemy lines count
  proportionally, while compressed and detailed representations of the same route produce the same
  score.
- **Movement now uses Foundry v14's native movement transaction from preview through Undo.** A route
  is measured by PF2e, executed once with a stable movement ID, recorded in Foundry's movement
  history, and reverted through that same native history instead of rebuilding token movement.
- **Auto-fill planning is safer and more varied.** Normalized action facts prevent uncertain actions
  from being automated unless an exact rule explicitly trusts them. Planner search now removes
  equivalent states, fills incomplete turns, explores useful tail actions, and preserves tactically
  different alternatives instead of returning near-duplicate plans.
- **Every action source now passes through ActionFacts v2 before planning or scoring.** One immutable
  representation normalizes attack/check/save resolution, critical-failure risk, targets, range,
  areas, conditions, movement, duration, action/resource cost, sequencing, classification confidence,
  and Auto-fill safety. Requirements, native preflight, scoring, resource policy, and planner rules no
  longer reinterpret those raw classifier fields independently.
- **Auto-fill now carries one projected turn state through search and manual gap filling.** Position,
  MAP, Strike count, actor and target conditions, shield state, effect durations, and shared
  resources advance together. Search pruning compares that full state instead of treating plans
  with different tactical consequences as equivalent.
- **Displayed PF2e odds and Auto-fill scoring now share the same native Roll Context result.** Only
  disclosed results influence ranking, approximate revealed information receives reduced weight, and
  the adjustment stays bounded so tactical value remains primary. Ranking now values all four PF2e
  degrees, including critical hits, basic-save damage, stronger critical failures on save effects,
  risky skill-action critical failures, and incapacitation's native one-degree shift.
- **Foundry/PF2e integration now passes through one runtime adapter.** Version-sensitive movement,
  action, spell, slot, and item-macro access is centralized and contract-tested against Foundry
  14.361-14.364 and PF2e 8.3.0.

### Fixed

- **Auto-fill no longer spends the same last resource multiple times in one simulated turn.** Planner
  search now reserves shared spontaneous/flexible spell slots, focus points, prepared copies,
  consumable stacks/uses, innate uses, and frequency-limited abilities. Manual draft steps reserve
  first when Auto-fill completes the remaining action budget. Flexible prepared entries now also
  read PF2e's shared slot values instead of looking for fixed prepared copies.
- **Gap filling no longer resets combat state after a manually planned action.** Existing draft
  Strikes seed MAP and the per-turn Strike cap, while the last action and projected target conditions
  remain available to legal immediate follow-ups before Auto-fill searches the remaining actions.
- **Enemy conditions no longer leak onto the acting creature during draft projection.** Trip,
  Grapple, Demoralize, and other targeted effects update their selected target; self effects such as
  Drop Prone, Stand, Escape, Raise a Shield, and Shield remain on the actor.
- **Undo no longer overwrites newer movement or resource changes.** Before restoring movement,
  item uses, frequencies, or spell slots, Combater verifies that current state still matches what it
  produced. Conflicts preserve the newer state and leave a recovery warning on the plan step.

## [1.1.10]

### Changed

- **Action builder and tactical scoring code are now organized into smaller, focused modules.** The
  action builder is split into dedicated modules for tab/draft assembly, area/destination
  projection, and composite-action atomization instead of one large file, and the retch decision
  dialog now lives alongside the module's other GM dialog helpers. Per-role, per-slug, and
  per-class tactical scoring now dispatch through lookup tables instead of long sequential checks.
  These are internal reorganizations verified to produce identical Auto-fill and Browse behavior.

## [1.1.9]

### Added

- **Swap Items is now available in Browse as a single Interact action.** When the actor has both a
  held physical item and a worn weapon, shield, piece of equipment, or consumable, the player can
  choose which item to put away and which one to draw. The swap updates both items atomically,
  restores the original item if drawing fails, and supports Undo without entering Auto-fill.

### Changed

- **Class and subclass tactic definitions are now easier to keep consistent.** Repeated tactical
  profiles now expand from shared templates for Animist apparitions, Barbarian instincts, Druid
  orders, Exemplar epithets, Oracle mysteries, Psychic minds, Sorcerer bloodlines, Summoner
  eidolons, Witch patrons, and Wizard schools while preserving their existing tactical weights.
  Specialization labels across Alchemist, Barbarian, Bard, Cleric, Druid, Inventor, Investigator,
  Kineticist, Ranger, Rogue, Swashbuckler, and Thaumaturge were also normalized to cleaner,
  consistently capitalized names.
- **Auto-fill performs less repeated tactical work.** Best-target ranking now calculates each
  target's defense and offensive value once per sort, and automatic NPC tactic-personality
  inference is reused throughout the same planning context instead of rescanning the actor's kit
  for every action/target combination.
- **Boss-role Auto-fill now stays focused on the boss's own combat kit.** Generated Boss plans
  exclude skill actions such as Demoralize, Recall Knowledge, Seek, Feint, and Athletics maneuvers,
  favoring owned boss actions, spells, and normal attacks instead. Skill actions remain available
  in Browse for deliberate manual selection.
- **Shared planning behavior now comes from common helpers and constants.** Hard-rejection scores,
  Multiple Attack Penalty values, slug and numeric normalization, minion-step naming, and movement
  option handling were consolidated so scoring, execution, movement, and minion-plan UI paths use
  the same rules. Normal-plan and uncounted-action insertion now share the same composite-action
  atomization path while retaining their separate permissions and action-budget behavior.
- **Project documentation now describes the current planner in depth.** The README was expanded
  with current Auto-fill and Shuffle behavior, spell items, composites, favorites, uncounted
  actions, Recall Knowledge and misinformation, preference learning, roll-context previews, Best
  target, execution/undo, player/GM workflows, tactic weighting, settings, and worked examples.
- **Package metadata now matches the project.** The npm package declares the GPL-3.0 license and a
  concise PF2e Combater description, with its development dependency list normalized.

### Fixed

- **Battle Medicine and Bon Mot now choose only legal tactical targets.** Battle Medicine explicitly
  targets the actor or an ally, while Bon Mot targets enemies and enforces its 30-foot range when
  Auto-fill and Best target select a recipient.
- **Auto-fill no longer double-counts several tactical bonuses.** Sudden Charge uses the shared
  move-and-Strike scoring path once; debuffs no longer receive a second unconditional target bonus;
  and buffs or stealth defenses no longer reapply recipient value and already-active penalties that
  were already included by recipient scoring. This prevents those options from crowding out better
  plans for inflated reasons.
- **Undo warnings remain visible on the reset plan step.** If an executed effect needs manual
  cleanup or a revert operation fails, the warning is stored on the pending step after Undo instead
  of disappearing when the notification closes; the step can still be executed again.
- **Player-facing Best target explanations no longer include GM-only aggro reasons.** Aggro role
  details are now added only when the resolved aggro profile is explicitly GM-only, keeping player
  explanations limited to information they are allowed to use.
- **Movement-region coordinate handling is more defensive.** Missing or malformed region points
  are normalized before geometry checks instead of propagating invalid numeric values into movement
  cost calculations.
- **Reload 1 weapons can no longer fire consecutive shots without reloading.** PF2e generated Strike
  placeholders now defer to the backing weapon's real reload value, so pistols and similar weapons
  plan and display repeated attacks as Strike, Reload, Strike.
- **Move-and-Strike activities now account for their own movement before adding separate Strides.**
  Boar Charge is preserved as two intrinsic Strides followed by its tusk Strike instead of appearing
  as one Stride or being replaced by standalone movement. Rush and similar activities can gain one
  preceding Stride when their built-in movement alone cannot reach, while keeping correct action
  costs and grouped rows.
- **Twin Takedown now requires two distinct held melee weapons.** Worn unarmed attacks, ranged
  weapons, and missing second weapons no longer satisfy its requirement, and an unavailable Twin
  Takedown cannot leave misleading indented fallback actions in the plan.
- **Free-hand combat maneuvers now respect what the actor is holding.** Disarm, Trip, Grapple,
  Reposition, and Shove are unavailable when both hands are occupied, including by a two-handed
  weapon. Valid PF2e alternatives still work, such as a held weapon with the matching maneuver trait
  or Reposition against an already grabbed or restrained target.
- **High-risk attack-trait skill actions are now attempted before later attacks.** Disarm, Trip,
  Grapple, Reposition, and Shove are ordered ahead of ordinary follow-up Strikes so their major
  critical-failure consequences are not made worse by an unnecessary Multiple Attack Penalty.
- **Tiny creatures now correctly use 0-foot melee reach.** Explicit zero reach is preserved through
  actor and Strike reading, scoring, movement planning, previews, and execution; a Tiny attacker can
  route into and share its target's square instead of being treated as if it had 5-foot reach.
- **NPC shields now enable Raise a Shield planning.** Held PF2e shield data is recognized for NPCs,
  allowing Auto-fill to spend a suitable remaining action on Raise a Shield while broken or
  destroyed shields remain ineligible.
- **Hazards and loot no longer open or appear in Combater.** Active turns, controlled tokens,
  player-owned combatant lookup, panel opening, planning contexts, and target pools consistently
  skip non-plannable actor types.
- **GMs can now open Combater outside an active encounter.** Selecting a plannable scene token and
  using the token toolbar or keybind opens a full exploration planning context with zero spent
  actions and other scene tokens available as tactical targets. Switching controlled tokens updates
  the open panel, while players remain limited to active encounters.
- **NPC two-action save abilities now retain their real targeting and remain usable by Auto-fill.**
  Foundry's `@Check[type:will|dc:...]` syntax is recognized, recharge dice are no longer mistaken for
  attack damage, and single area templates are preserved. Self-centered emanations such as Funereal
  Dirge now automatically create the correct actor-centered template without a target or manual
  template button.

## [1.1.8]

### Fixed

- **Single-target save spells now auto-target like Strikes.** If a save cantrip or spell row has a
  selected target, execution now applies that token as the active Foundry target before PF2e casts
  the spell, so the spell card/roll uses the same target shown by the Combater plan.
- **Explicit PC Healer role keeps healing options visible even when everyone is healthy.** The
  normal Auto-fill guard still hides healing when nobody needs it, but a player who deliberately
  chooses Healer now treats healthy-party healing as low-priority preference content instead of a
  hard rejection. Hard gates such as missing Medicine training still apply.

## [1.1.7]

### Fixed

- **Player Combater windows now follow the currently selected owned token.** The live selected token
  now wins over stale panel combatant state, and copied/alternate owned tokens can resolve to the
  matching unique combatant by actor identity when their token IDs differ. Switching between owned
  characters now updates the player-side Combater window on refresh instead of staying on the
  previous actor or falling back to the active tracker combatant.
- **Players can now steer Auto-fill with focused tactical roles.** The tactic chip is available for
  character actors too, with PC-facing roles for Melee Striker, Ranged Striker, Spell Damage,
  Healer, Buffer, Debuffer, Defender, Support, and Skirmisher. Each role now changes final plan
  ordering, not just individual action scores: melee roles can promote Stride-into-melee plans over
  higher raw-score bow plans, spell damage prefers offensive spells over weapon attacks, and support
  roles stay separated between healing, buffing, debuffing, defense, and general support. Player
  sheets no longer show NPC-only roles such as Boss, Lieutenant, Minion, Brute, Artillery, or
  Controller, and they also hide/ignore NPC temperament and custom sliders. NPCs keep the full NPC
  tactic list with temperament controls.
- **Reload 0 weapons no longer add a fake free Reload action.** Bows and other reload-0 ammunition
  weapons reload as part of firing, so the action list stays focused on real choices instead of
  showing a confusing zero-action Reload row.
- **Player-side plans no longer enter GM-only readonly Player plan mode.** Local player drafts strip
  leaked shared-plan metadata on read/write, preventing missing execution controls after the plan is
  mirrored to the GM.
- **Thumbs-down plan ratings now move that exact plan to the end of the Auto-fill queue.** The
  learned preference still contributes its capped scoring adjustment, but an explicitly disliked
  visible plan is no longer kept near the front just because its tactical score is high.
- **Force Barrage and other targeted player actions show their target button on player clients.**
  Player local drafts stay editable/executable, so required target choices remain available before
  pressing play.
- **Compact player plans now keep required choice buttons visible.** Target, destination, and area
  pickers no longer disappear in compact mode while the action is still waiting for that choice.
- **Basic movement stays visible in Browse even when it has no tactical target or path.** Step and
  Stride can still be added manually unless a condition such as grabbed, restrained, or immobilized
  blocks movement.
- **Movement pathfinding now distinguishes allies from enemies.** BFS routes can pass through
  ally-occupied squares, but enemy-occupied squares still block traversal and occupied landing
  squares remain invalid.
- **Auto-fill no longer stacks duplicate holds on the same target.** Grapple and NPC Grab-style
  actions that would apply grabbed/restrained to the same creature now conflict, so generated plans
  do not spend extra actions trying to hold a target already held earlier in the same plan.
- **Grab-required follow-ups now stay after the Grab setup.** Activities such as Worry that require
  a grabbed creature are dependency-ordered after the planned Grab/Grapple effect that satisfies
  their requirement.
- **Single-target spells now respect wall-blocked line of effect when choosing targets.** Direct
  spells such as Force Barrage no longer treat an in-range enemy behind a wall as a valid target;
  movement or another legal line must open the shot first. Area effects keep their separate area
  targeting behavior.
- **Spellshape actions now follow PF2e sequencing.** Reach Spell, Conceal Spell, and other
  Spellshape actions must be immediately followed by the non-Spellshape spell they modify; they can
  no longer appear after a spell, at the end of a plan, standalone, or chained into another
  Spellshape action.
- **Quick Alchemy Why text now stays Alchemist-specific.** Quick Alchemy no longer inherits Wizard
  arcane-school or arcane-thesis spellcasting reasons from multiclass/archetype actors, and its
  setup explanation now describes creating a short-lived alchemical tool instead of stronger
  follow-up attacks.
- **Auto-fill plan cycling now collapses duplicate visible plans.** Plans with the same ordered
  actions, target, rank, MAP, destination, and area placement no longer appear again later in the
  numbered queue just because they came from a different generated source or search path.
- **Thumbs-down demotion now follows regenerated versions of the same visible plan.** If Auto-fill
  rebuilds a disliked plan with different internal candidate IDs, the same action sequence still
  moves to the end of the queue instead of reappearing near the front.
- **Auto-fill and Shuffle no longer re-resolve player tactics for every generated plan.** Plan-level
  role scoring now caches the resolved tactic once per planning pass, avoiding the FPS drop that
  could happen after player role weighting was added.
- **Battle Medicine no longer appears in Auto-fill when nobody needs healing.** Healing actions now
  require a badly injured, dying, or bleeding self/ally target before they can enter generated plans,
  instead of showing a contradictory "No ally is badly injured" reason while still being selected.
- **Battle Medicine execution now uses the right roll path.** If PF2e Workbench's "Treat Wounds and
  Battle Medicine" macro exists, Battle Medicine executes that macro; otherwise it falls back to
  PF2e's Treat Wounds action because PF2e has no native Battle Medicine action API.
- **Reloading weapons now show repeated shots as separate actions.** A second firearm/crossbow shot
  now renders and persists as Strike, Reload, Strike instead of showing the follow-up shot as a
  misleading 2-action attack row.
- **Stances no longer repeat in generated plans.** Stance actions are blocked when the actor already
  has an active stance effect, and Auto-fill will not place a second stance action later in the same
  plan even if it came from a different generated action source.

## [1.1.6]

### Added

- **Critical Recall Knowledge failures can now deliver structured false information through the NPC
  Intel editor.** Every Intel category has a GM-only false-information section using PF2e creature
  traits, damage and condition types, named saves, Perception, and numeric DC/amount fields. False
  records can be prepared before play, edited or deleted, and retain their source actor/question/
  attempt metadata. Prepared records remain GM-only until a Critical Failure opens the matching
  category, where the GM chooses which misinformation to reveal; saving ordinary Intel never exposes
  dormant false facts. Revealed misinformation appears with warning styling to GMs but as ordinary
  truth to players, with no false marker. False records remain separate from learned facts so
  Auto-fill, Best target, and planner scoring never treat them as real knowledge. Numeric
  misinformation follows the selected reveal style: Exact mode shows its entered DC or amount,
  while Bands only converts it to Low, Mid, or High.

### Changed

- **Best target tooltips now explain why that combatant ranked first.** They use compact bullet
  lists and cite applicable revealed weaknesses, saves, traits, success chances, immediate threats,
  and finisher priorities. Player explanations use only revealed Recall Knowledge; when no revealed
  fact affects ranking, the tooltip says so instead of implying hidden Intel was used.
- **Native Roll-Context Preflight tooltips now use compact bullet lists**, clearly separating the
  resolved check, modifier breakdown, approximate-Intel warning, and informational-only notice.
- **Aggro priority explanations now show ordered roles as an arrow chain** (`healer -> caster ->
  main-attacker`) instead of an ambiguous comma-separated list.
- **The curated PF2e spell review now covers 386 entries.** Expanded overrides distinguish combat
  roles, rank-specific variants, Browse-only utility, context-gated remedies, movement, protection,
  healing, save damage, transformations, summons, and other complex tactical cases more accurately.

### Fixed

- **Combater plan windows are scrollable again when an expanded plan exceeds the viewport.** Short
  plans still size naturally; long and composite plans keep every action and rating control reachable.
- **GMs can create and edit a disconnected player's shared combat plan.** The plan remains attributed
  to that player and persists for their return, while connected-player plans stay read-only to avoid
  competing edits.
- **Best target ranking now compares PF2e skill actions against the correct known defense.** Grapple,
  Reposition, and Shove use Fortitude; Trip and Tumble Through use Reflex; Feint and Create a
  Diversion use Perception. Target-dependent setup actions are ranked instead of taking the first
  valid enemy.
- **Hunt Prey now respects PF2e's native Token Mark state and retargeting rules.** Already-hunted prey
  is never offered redundantly, retargeting is strongly deprioritized while living prey remains, and
  normal priority returns after that prey dies or is destroyed.
- **Why explanations remove semantic duplicates.** Native preflight replaces repeated skill-vs-DC
  lines, while specific Stride-and-Strike explanations replace equivalent generic movement text.
- **Shift-click Best target works for nested spell recommendations such as Force Barrage.** Nested
  target metadata is now resolved instead of producing a false “No Best target” warning.
- **Sure Strike is now ordered before movement and the attack it improves.** This preserves its
  next-attack benefit and avoids suggesting a concentrate action only after entering melee reach.
- **Reload is included only when the same weapon is fired later in the plan.** An unused bow or
  firearm can no longer consume an action in an unrelated unarmed or spell routine.
- **Five-foot approaches to melee Strikes and Flurry-style activities now use Step instead of
  Stride** when Step is legal, avoiding unnecessary movement-triggered reactions. Explicit
  abilities that require Stride and movement longer than 5 feet remain unchanged.

## [1.1.5]

### Added

- **Deterministic Preference Learning lets each user teach Auto-fill which complete turn plans they
  prefer.** Use the thumbs-up or thumbs-down buttons under the visible plan to rate that exact
  ordered sequence; pressing the active button again removes the rating. Future Auto-fill and
  Shuffle rankings receive a capped, predictable adjustment for similar actions, roles, action
  costs, resource use, plan length, and ordering. Feedback is stored locally per user and actor, so
  it changes recommendations without changing actor data, PF2e rules, or another user's choices.
- **Native Roll-Context Preflight shows what PF2e's live check context says before an action is
  rolled.** GMs always see supported previews, regardless of settings. A GM-controlled world
  setting only controls whether players see them and is disabled by default. Supported action
  details show a distinct violet PF2e chip with Hit, Success, target-failure chance, or the named
  check modifier, using the actor's contextual PF2e modifiers and only target information that user
  is allowed to know. For GMs, the preview can use the creature's actual defenses. For players, an
  exactly revealed save or Perception fact produces a chance calculated against the revealed value;
  a Low/Mid/High reveal instead uses that band's level-scaled representative DC, producing an
  estimate whose tooltip is explicitly marked as approximate. If the required defense is still
  unrevealed, the chip stops at the named modifier and shows no target DC or success chance.
  Revealed identity and trait facts can supply matching PF2e roll-context traits, while unrevealed
  traits stay excluded. The plain-language tooltip shows the check and modifier breakdown.
  Preflight remains informational only: it audits the recommendation but does not change its score
  or expose hidden enemy data.
- **Action cards now identify the scored Best target.** A dedicated chip names the combatant used by
  recommendation scoring and Native Roll-Context Preflight. Normal target-button clicks still use
  the current Foundry target, while Shift-click commits the scored Best target directly. Self-only
  and targetless actions omit the chip and target control. When an existing draft already contains
  movement, Best target is evaluated from the projected position where the appended action will
  occur, not the token's current square.
- **Recall Knowledge now uses one player-rolled secret d20 and a GM adjudication workflow.** The
  player chooses what they want to learn, then their client rolls once; that same die is combined
  with every standard skill and Lore modifier and sent only to the GM. The GM sees applicable
  skills, standard/broad/specific Lore DCs, and color-coded PF2e degrees of success in both the GM's
  dialog and blind chat card (including natural 20/1 adjustments), then chooses the final result
  instead of making a second roll. Success or critical success opens the recalled target's full
  Intel editor with basic identity and creature category already selected, while the player's
  chosen focus guides the additional facts. The GM can adjust learned facts and reveal style before
  saving; failures preserve failed-attempt and Dubious Knowledge handling without exposing hidden
  DCs or the secret outcome to the player client.
- **Recall Knowledge follow-up attempts now progress per recalling actor and NPC.** Attempt numbers
  persist correctly, and later checks use PF2e's system-provided increasing standard, broad Lore,
  and specific Lore DC progressions. A failed check makes further attempts against that creature
  fruitless. GMs can use Reset RK Attempts in the NPC Intel editor to restore first-attempt DCs and
  remove failure blocks for every actor that has tried to identify that NPC.

### Changed

- **Curated spell-review overrides now capture 102 reviewed PF2e spell entries.** Reviewed roles and
  combat-use policies distinguish buffs, defenses, debuffs, transformations, summons, healing,
  exploration utility, Browse-only choices, and context-only choices. Rank-specific handling keeps
  low-rank utility forms out of Auto-fill while allowing their later battle-form versions where
  appropriate, and condition-aware remedies can enter Auto-fill only when their supported context
  is present.
- **The GM Recall Knowledge editor now uses two independent, full-width category stacks without
  blank grid gaps.** Its global Reveal all control handles every fact, and each category's title icon
  toggles all chips in that category on or off.
- **Recall Knowledge result tables now inherit PF2e's degree-of-success and proficiency colors.**
  Applicable standard skills and broad/specific Lore DCs carry their calculated outcome colors in
  both GM adjudication and blind chat, while Untrained through Legendary labels use the matching
  PF2e rank colors.
- **The GM Recall Knowledge adjudicator now highlights outcomes calculated from the secret roll.**
  A summary names the matching skill and DC for each result, and matching degree buttons receive a
  prominent PF2e-colored outline and d20 icon. When standard and Lore applicability produce
  different results, every matching button is highlighted instead of guessing which check the GM
  will use; the GM can still choose any final degree.

### Fixed

- **Native preflight now treats Athletics maneuvers as skill checks instead of AC attacks.** Trip,
  Disarm, and Tumble Through preview against Reflex DC; Grapple, Shove, and Reposition preview
  against Fortitude DC. Their PF2e `attack` trait still supplies roll options without changing the
  defense used by the check.
- **Demoralize's 30-foot limit now reaches target scoring and the action UI.** The generic action's
  PF2e range is propagated into targeting metadata, so Best target and preflight exclude creatures
  beyond 30 feet from the action's current or projected origin, and the UI can show its real range.
- **Drop Prone is always treated as self-only and targetless.** Stale enemy recommendation metadata
  can no longer add a Best target chip or target-selection control to the action.
- **Reset RK Attempts now fully clears tracked progress and stale failure blocks.** Resetting removes
  both current and legacy per-target attempt keys instead of allowing Foundry's nested flag merge to
  preserve deleted history, so the next check reliably returns to attempt 1.
- **PF2e's pure-blue Success color is now readable in the dark Recall Knowledge adjudication
  dialog.** The dialog derives a muted dark surface and lighter blue text/borders from the system
  color, improving contrast without replacing PF2e's outcome palette or changing light chat cards.

## [1.1.4]

### Added

- **Recall Knowledge Intel is now tracked on NPC actors and survives future combats.** GMs can mark
  individual discovered facts such as traits, Fortitude/Reflex/Will saves, Perception, weaknesses,
  resistances, and immunities. Revealed data is saved to the actor so the same NPC keeps its known
  facts when it appears again.
- **Players can open a styled Known Intel window for enemy combatants.** Player-facing Intel follows
  the combat tracker/token display name, so hidden NPC actor names stay hidden until Foundry itself
  reveals them. The window refreshes while open when names or revealed facts change.
- **GMs can reveal either exact values or level-scaled bands.** Exact mode shows real DCs and
  amounts; banded mode shows Low, Mid, or High to players while GMs still see the actual numbers in
  the editor.
- **Auto-fill and Shuffle now respect player knowledge.** GM planning can use full NPC defenses,
  while player-side scoring only uses Recall Knowledge facts the GM has revealed, so hidden saves,
  weaknesses, resistances, immunities, and Perception no longer leak into player recommendations.
- **Command an Animal now supports companion/familiar subturn planning.** The action shows nested
  minion steps in the Combater panel and follows PF2e's Minion trait: one command action grants the
  minion its two-action turn.
- **Shift-click Auto-fill can now replace the current plan with a complete recalculated plan.** This
  gives players a fast way to discard a partial/manual draft and rebuild the whole turn from the
  current battlefield state.

### Changed

- **Companion detection now works for canvas-only animal, construct, and undead companions.** These
  companions do not need to be in the combat tracker and do not need PF2e's `minion` trait to feed
  Command an Animal substeps; eidolons remain excluded because they use the shared-action rules.
- **Command an Animal substeps now use full execution controls.** Movement substeps get a destination
  picker, executed minion substeps get their own revert button, and familiar Attack Roll substeps
  track their executed state independently of the parent command row.
- **Minion Stride substeps now show and use the companion or familiar's own movement modes.** The
  panel reads live PF2e movement data such as land, fly, swim, and climb speeds; the movement button
  can cycle modes when more than one mode is available, and destination picking, hover preview, and
  execution all use the selected mode.
- **Intel and tactic UI layout was tightened.** Long tactic labels wrap instead of widening the
  header, player NPC Intel avoids duplicate text, and GM/player Intel windows use purpose-built
  controls instead of generic dialogs.

### Fixed

- **Self-buff spells such as Agile Feet no longer get enemy targets just because their text mentions
  an offensive or movement action.** These spells now score and display as caster-focused buffs
  instead of pointing at the selected enemy.
- **The Combater panel now scrolls internally when the planned turn grows taller than the window.**
  The actor header and toolbar stay fixed while the plan list scrolls, so nested composite and
  companion turns no longer run off the bottom of the window.
- **Minion movement buttons now update reliably even for older drafts that only stored Walk.** The
  click handler refreshes from the live companion/familiar actor before cycling, so pressing Walk can
  switch to Fly or another available movement mode instead of doing nothing.

## [1.1.3]

### Added

- **NPCs can now have GM Tactic Personality profiles that steer generated turns.** A GM-only
  tactic chip appears in the Combater panel for NPC turns. GMs can choose a role preset such as
  Boss, Lieutenant, Minion, Brute, Skirmisher, Artillery, Controller, Defender, or Support, then
  combine it with a temperament such as Aggressive, Cautious, Opportunist, Berserker, or Coward.
  These profiles bias recommendations without changing PF2e stats, actions, traits, or legality.
- **The Auto role and Auto temperament now infer how an NPC should behave from its sheet and combat
  context.** Ranged strikes and combat spells lean Artillery, healing and ally buffs lean Support,
  heavy melee and grab tools lean Brute, shield/guard tools lean Defender, level gaps can imply
  Boss or Minion, and low HP or aggressive melee pressure can infer temperament. Explicit presets
  still override the inferred result.
- **Tactic profiles support actor defaults, token overrides, and an optional Custom layer.** Saving
  an actor default gives every token of that NPC the same baseline behavior, while saving a token
  override lets a single battlefield copy act differently. Custom action and target sliders stay
  hidden until Customize is enabled, and preset-only profiles now stay preset-only instead of
  silently applying slider values.

### Changed

- **Auto-fill and Shuffle now apply NPC tactic personality weights when ranking plans and choosing
  targets.** Bosses lean toward high-impact turns and valuable reactions, aggressive creatures
  press damage, cautious creatures value defense, and custom target priorities can push behaviors
  such as finishing wounded enemies, pressuring casters/healers/controllers, punishing immediate
  threats, avoiding hard defenders, preferring nearest reachable enemies, or favoring objective
  targets.
- **Long inferred tactic labels now wrap to two lines and the toolbar stacks below the actor
  identity** so "Auto: Artillery / Aggressive" and similar combinations no longer force the
  Combater header wide enough to hide actor status elements.

## [1.1.2]

### Fixed

- **A generic melee maneuver (Grapple, Trip, Disarm, Shove, Reposition) drafted after a preceding
  move could wrongly show "No enemy in reach" even when it genuinely reached the enemy it was
  committed to.** These maneuvers check reach against the user's current target reticle rather than
  their own committed enemy, so a step aimed at one enemy (e.g. Calder, correctly in reach after a
  Stride) was validated against whichever enemy happened to be reticle-targeted at the time (e.g.
  Ezren, out of reach) instead. The step's own committed target is now re-checked directly, the same
  fix already applied to Strike steps.
- **Auto-fill could pair a move-and-strike combo (e.g. "Stride -> Tentacle") with a second,
  independent Strike or maneuver (Grapple, Trip, Disarm, Shove, Reposition) that could no longer
  reach its target once the Stride landed.** This included a DIFFERENT enemy that was only in range
  before the move, and also the SAME enemy when the extra action's own reach is shorter than the one
  the move was sized for (e.g. a 5-ft Grapple paired with a Stride that only closed to a 10-ft
  Tentacle's reach). The check now applies regardless of which action is added to the plan first.
  Plan-building now recognizes this conflict and looks for a workable alternative (such as a repeat
  attack on the same enemy the move already reaches) instead of drafting an action doomed to miss.
- **A Strike step could silently show as ready (or wrongly flagged "No target in range") against
  the wrong enemy once the board changed after it was drafted** — e.g. an earlier Stride in the
  same turn executes and repositions the actor, and a different enemy happens to be conveniently in
  range now. The step's own already-committed target is now re-checked directly, so its
  available/in-range status always reflects the enemy it's actually labeled for and will attack.
- **A "Stride into reach and Strike" combo (e.g. "Stride -> Tentacle") could land on a square that
  looked in reach but wasn't, leaving the Strike unable to connect.** The attack-square search used
  an approximate reach-distance formula that disagrees with Foundry's real diagonal-movement rule
  for a diagonal approach; it now checks the same real distance the game itself uses, so the
  destination it picks is always genuinely within the Strike's reach.

## [1.1.1]

### Summary

- **Auto-fill is now safer around partial plans, shuffle, selected targets, and spell utilities.**
  Manual steps stay locked when filling the rest of the turn, generated fill steps can still be
  reshuffled after deletes, and Browse-only/context-only spells no longer leak into generated plans.
- **Spell catalog work is now split between runtime tactics and audit data.** Runtime catalogue
  entries add Combater-specific tactical meaning on top of PF2e system spells, such as whether a
  spell is safe for Auto-fill, Browse-only, context-only, or never-Auto-fill. The dev audit scans
  every local system spell into full Markdown and JSON buckets so future recataloguing can target
  weak utility, context-only, and curated override gaps directly.

### Added

- **A spell catalog audit can now scan the local PF2e system spell pack and bucket spells by combat
  use.** `scripts/dev/run-spell-catalog-audit.mjs` writes `docs/spell-catalog-audit.md` and JSON.
  This report is not runtime behavior; it is the recataloguing map for finding weak utility,
  context-only, low-confidence, and missing curated override gaps. The Markdown report lists every
  spell in each bucket instead of truncating rows behind "... more" placeholders.

### Fixed

- **Pressing Auto-fill with already-selected steps keeps those steps locked in place and fills only
  the remaining action budget.** The selected target still steers the appended recommendations.
- **The Auto-fill shuffle button stays available after refilling a deleted step.** Generated fill
  steps are tracked separately so later Auto-fill/shuffle presses can replace that generated tail
  instead of treating the turn as fully locked manual content.
- **Auto-fill no longer spends actions on object-only utility spells like Mage Hand.** These spells
  remain manually selectable in Browse, but exploration utility and low-confidence utility fillers no
  longer enter shuffle/Auto-fill plans.
- **Auto-fill and shuffle now honor runtime spell-catalog combat-use metadata.** Runtime catalogue
  entries can override generic spell heuristics for tactical planning, so Browse-only, context-only,
  or never-Auto-fill spells are filtered from generated plans even if they have a high score.

## [1.1.0]

### Added

- **Auto-fill now uses the combat targets you already selected before pressing the button.** If the
  selected token is one of the acting combatant's current combat targets, Auto-fill rebuilds the
  plan from that live selection instead of using the panel's previous fallback target.
- **A project architecture context document was added** so future refactors can preserve the module's
  domain language, boundaries, and release intent instead of rediscovering them from scratch.
- **Self-test coverage is now split into modules.** The old monolithic runner now loads a dedicated
  source-architecture assertion suite and a runtime behavior suite, keeping the same `npm test`
  command while making the tests easier to navigate.

### Changed

- **The engine was split into focused action, execution, planner, scoring, and revert modules.**
  Action budget, action text parsing, action requirements, builder projection, execution state,
  target handling, chat/revert envelopes, native PF2e item use, damage rolling, movement execution,
  conditions, equipment, Strike/System Action/Sustain/Teleport execution, and spell-slot/resource
  revert logic now live behind smaller module boundaries instead of the old executor/revert
  monoliths.
- **The planner and scorer were decomposed by responsibility.** Planner rules, projections, and
  conflict checks now live under `scripts/engine/planner/`; scoring facts, gates, targets, buffs,
  skills, spells, role tactics, activity tactics, and shared tactic helpers now live under
  `scripts/engine/scoring/`.
- **Action reading was reorganized into reader families.** Generic actions, item actions, weapon
  actions, elemental blasts, defensive/recovery actions, action reach, shared action-reader helpers,
  and positional tactics now each have their own module, with positional stride, retreat, flank,
  kite, and tactic helper files separated under `scripts/readers/positional/`.
- **Panel UI behavior was moved out of `CombaterPanel` into workflow modules.** Context preparation,
  draft mutation/Auto-fill, destination/target/area picking, execution/revert controls, render event
  binding, and display view-model shaping now live under `scripts/ui/panel/`, while action
  categories, action details, and action preview live under `scripts/ui/action/`.
- **Shared Foundry, canvas, token, target, actor, area, and movement helpers now have explicit
  modules.** The refactor consolidates collection/system-value unwrapping, token geometry, canvas
  geometry, area region math, target pools, actor context access, movement routes, and movement-cost
  handling so execution, preview, planning, and readers use the same primitives.
- **Files with a common prefix were gathered into matching folders.** The `action-*`, `area-*`,
  `spell-*`, UI action, reader action, and positional tactic families now use folder structure
  instead of flat `x-*` filenames.

### Fixed

- **Auto-fill no longer has to rely on stale panel target state when a valid combat target is
  selected immediately before filling.** The draft workflow now refreshes combat context, rebuilds
  candidates, and regenerates Auto-fill plans at button press time before writing the draft.
- **Cycling Auto-fill alternatives now refreshes area template placement against the live selected
  target.** A stale cycled plan can no longer keep an old cone aimed at another enemy, such as
  Expel Infestation staying on Celdar after Ezren was targeted.
- **Fill-gap Auto-fill now remaps stale shuffled plans through the selected-target candidate
  search too.** Manual draft actions no longer make the remaining-budget fill fall back to an
  unfocused plan when a target is selected.
- **NPC area actions using PF2e's shorthand template embeds now auto-place and preview correctly.**
  Actions like Expel Infestation (`@Template[cone|distance:30]`) are parsed as cones instead of
  falling back to a generic area/burst that still required manual placement.
- **Projected movement and reach calculations now share token-footprint and route helpers instead
  of duplicating geometry math** across action builder, movement preview, destination picker,
  combat context, and execution paths.

## [1.0.12]

### Added

- **Stride/Crawl destination previews now show a translucent ghost of the actor's own token art**,
  sized to match how it actually renders (including Dynamic Token Rings and any manual Image Scale),
  instead of only a colored box.
- **A live preview now follows the cursor while picking a destination**, showing the ghost and
  remaining-range readout before you even click — including mid-waypoint-path — without interrupting
  or redrawing the reachable-area grid underneath it.

### Fixed

- **Hovering toward a destination could show it as reachable (green) even when it wasn't**, once at
  least one waypoint was already placed — the preview measured straight-line range from the starting
  square instead of the actual route through the waypoint, so clicking that same square then correctly
  warned "beyond movement range." Both the highlighted grid and the specific hovered square now account
  for the full routed path.
- **Drop Prone's scoring assumed the old, pre-remaster rule** that ranged attacks against a prone
  target take a penalty and melee attacks gain a bonus. Prone actually grants a flat Off-Guard penalty
  against every attacker alike, so it's now scored as a pure downside on its own, with the real
  defensive payoff (Take Cover's ranged bonus) scored separately when actually taken.
- **"Stand, Stride into reach, and Strike" could incorrectly ask the player to pick a target** — its
  internal enemy-direction marker (used only to choose which way to Stride) was mistaken for an attack
  target.

## [1.0.11]

### Added

- **A GM can now disable PF2e Combater for players entirely** via a new "Disable PF2e Combater for
  players" world setting. Toggling it immediately hides the panel and toolbar button from every
  connected player — and closes an already-open panel — with no reload needed; the GM's own access
  is never affected.
- **Wands, scrolls, and spell gems with a stored spell now show up as real, castable spell actions**,
  pulling the same curated damage/targeting data known spells use, instead of only appearing as a
  generic, undifferentiated "use item." Casting one goes through the item's own charge/quantity
  consumption (matching the sheet's own "Use" button) and picks whichever spellcasting entry can
  actually cast it.

### Fixed

- **Selecting a hazard or loot token switched the panel to it**, even though neither can take a
  turn. Clicking one now leaves the panel showing whatever combatant it already had.
- **Grapple, Shove, Trip, Disarm, and other non-Strike attack actions never applied their Multiple
  Attack Penalty to the actual roll**, even though the planner had already calculated it — the
  system only tracks MAP automatically for weapon Strikes, so these needed it passed in explicitly.
  The roll now carries the real, already-computed penalty.
- **A token's footprint for the movement-preview overlay and its destination-occupancy check could
  balloon on some Foundry setups** — the same root cause as the 1.0.3/1.0.4 fixes, recurring in this
  file's own footprint math: it preferred the live placeable's rendered pixel width/height over its
  document's grid-unit size. For a non-Medium actor this could read a distant, unrelated creature as
  blocking every nearby square.
- **Clicking a destination inside the highlighted reachable area could still be rejected as
  "beyond movement range."** The overlay is driven by a real pathfinding search that can route
  around difficult terrain, but picking a destination checked cost along a straight line only — so a
  square only reachable via a cheaper detour around terrain showed as reachable, then got refused.
  Picking a destination now reuses the same routed cost the overlay already found.
- **Browse listed every spell a prepared caster knew, not just the ones actually prepared for the
  day.** The 1.0.9 fix that kept rejected/unavailable actions visible in Browse was too broad and
  surfaced every rejected action, not just the ones worth explaining — so a wizard's whole
  spellbook showed up looking addable. Browse now only shows a rejected action when the rejection
  is itself useful (blocked movement, Elemental Blast); unprepared spells and other routine
  unavailability stay hidden again.

## [1.0.9]

### Fixed

- **A move-and-strike composite (e.g. a monster's Rush) could show its Strike atom with a "free
  action" glyph and no indentation.** Auto-fill dropped the composite's mandatory Stride atom
  whenever it "didn't improve position," which silently lost the whole ability's action cost and
  orphaned the Strike atom from its group. The Stride atom is now kept even when it's a zero-distance
  no-op, so the composite renders as a group header carrying the real action-cost glyph with its
  Stride and Strike nested underneath.
- Indented actions inside a group no longer show their own action-cost glyph — the group header
  already carries the composite's real cost, so repeating it per atom looked like each step was free.
- **Move-and-strike composites (Rush, Sudden Charge, and the like) never appeared in Browse**, even
  when perfectly usable, because a manual "+" add had no way to split them into their Stride/Strike
  parts. Adding one now atomizes it the same way Auto-fill does, so nothing the planner can use is
  ever hidden from the list — including rejected/unavailable actions, which now show with their real
  reason in red instead of vanishing.
- **Take Cover was suggested just for standing near any wall**, even one behind the actor or
  bounding an unrelated room with no enemy it actually blocked. It's now only offered after Drop
  Prone, which is the only case this module can reliably call real tactical cover.

## [1.0.10]

### Fixed

- **Auto-fill would suggest Drop Prone on round 1 even with an enemy standing right next to the
  actor.** Scoring never checked whether the current threat was adjacent melee (where prone is a
  pure downside — no attack-roll penalty applies to an adjacent attacker, but the prone actor still
  eats flat-footed and its own worse attacks) versus a ranged-only threat (where prone is the
  actual defensive upgrade it was designed for). Drop Prone now scores accordingly for each case.
- **Auto-fill would use Drain Bonded Item (or similar "you already cast this today" resource
  recovery) on round 1 with a fully rested caster**, even though nothing had been cast yet to
  recover — it was treated as always available. It now checks the actor's real spellcasting data
  (a prepared slot's expended flag, or a spontaneous slot below its max) and is only offered once
  something has genuinely already been cast.
- **The main panel's action list could grow taller than the screen and get silently clipped**, with
  no way to see the rest. The plan body (draft sequence, sustained spells, and uncounted actions)
  now scrolls on its own while the header stays pinned, and the window is capped to the viewport
  height.
- **Clicking Auto-fill after manually picking some actions wiped out those picks** and replaced the
  whole draft with a fresh recommended turn. Auto-fill now leaves manual steps alone and only fills
  the remaining action budget around them (cycling through Auto-fill alternates does the same once
  manual steps are present).

## [1.0.8]

### Fixed

- Socket was turned off in module json

## [1.0.7]

### Fixed

- **A self-centered ally-buff emanation (e.g. the bard's Courageous Anthem) incorrectly asked you to
  pick a target.** It auto-affects every ally in its own area, the same way an enemy-affecting
  emanation like Dirge of Doom already worked, but the buff-spell classifier didn't check for that
  case — any ally-buff spell was treated as needing a manually-picked target, area or not. It now
  resolves the same auto-centered area marker Dirge of Doom uses and never prompts for a target.
- **Executing a feat or action with no special handling (e.g. the alchemist's Quick Alchemy) just
  posted its description to chat**, instead of doing what the sheet's own "Use" button does —
  spending Frequency, opening an embedded crafting ability's formula picker, applying a self-effect.
  It now routes through the same system entry point real hotbar "Use" macros call, so abilities like
  Quick Alchemy actually open their crafting prompt instead of silently no-opping.
- **Placing an emanation-shaped area (e.g. the bard's Courageous Anthem, Dirge of Doom) failed
  outright** with an "Area template preview failed" error — "emanation" isn't a real Foundry region
  shape, unlike burst/cone/line, so the game engine rejected it. It now resolves to a correctly-sized
  circle, and on Foundry 14.353+ uses the engine's own token-attachment API so the region genuinely
  follows the caster if they move, instead of staying behind as a snapshot.
- **A self-centered emanation still forced you to press "Place template"** even though there was
  never a real choice to make — it's always centered on the caster. Manually adding one from the
  browser now pre-fills its placement the same way Auto-fill already did, the placement button no
  longer shows for it at all, and execution auto-resolves the placement on its own even for older
  drafts added before this fix.
- **Not every emanation is centered on the caster, and this module had assumed they all were** —
  Circle of Protection and Ymeri's Mark are both "Range touch" spells whose emanation radiates from
  whoever you touch, not from the caster or a fixed point. These now correctly ask you to pick a
  target instead, and anchor (and, on Foundry 14.353+, attach) the area to that target once chosen.
- **Auto-fill could sequence Lingering Composition after the composition cantrip it's meant to
  extend**, where it does nothing — its own rules text is forward-looking ("if your next action is
  to cast a cantrip composition with a duration of 1 round..."). It's now sequenced immediately
  before any cantrip composition (detected by the actual "composition" trait, so this covers Dirge
  of Doom and Rallying Anthem too, not just the previously-curated Courageous/Vigorous Anthem), the
  same way Quickened Casting is sequenced before the spell it discounts.

## [1.0.6]

### Added

- **Plan steps can now be reordered by drag-and-drop** instead of clicking up/down buttons. Each
  step gets a drag handle; dropping it onto another step swaps their positions (a grouped composite
  ability, e.g. Double Attack, always moves and receives drops as one block, never split apart).
  Works in both the counted-steps list and the uncounted-actions list, independently.
- **The action browser's search box now searches every action-cost tab at once**, not just the
  currently active one. Matches from other tabs show a small tab tag so you can tell where each
  result comes from; the tab strip is inert while a search is active (clear the search to go back to
  browsing by tab) and picking a result works in place without switching tabs.

## [1.0.5]

### Added

- **The panel can now be collapsed into a compact mode** via a new toggle button in the header, next
  to Browse/Refresh. Compact mode keeps the actor identity, action-pool count, and each step's
  Play/Remove controls visible while hiding secondary editing tools (target/destination/area
  pickers, MAP/movement/weapon cycles, reorder, revert) and the sustained-spells/uncounted-actions
  cards, so a finished plan takes up less screen space — handy on smaller/laptop screens once you're
  done planning and are just clicking through to execute.
- **Plan steps can now be duplicated with one click.** Each step's tool cluster gains a duplicate
  button that clones it (including its target, weapon, MAP, and other overrides) and inserts the
  copy right after the original — a quick way to add another instance of the same action (e.g. a
  second longsword Strike) without reopening the action browser. Works for any step type, not just
  Strikes; not shown on the individual atoms of a grouped composite ability (e.g. Double Attack),
  since those must stay paired.
- **Quickened Casting now actually reduces the next spell's action cost.** Previously it was
  recognized as a setup action but had no mechanical effect. Casting an arcane spontaneous spell
  immediately after Quickened Casting in the draft now costs 1 fewer action (minimum 1) — both in
  the plan builder and in Auto-fill, which also now sequences Quickened Casting directly before the
  spell it discounts instead of placing it arbitrarily.
- **A ranged Strike now shows its range as a visible label** (e.g. "Range increment 60 ft") next to
  its target, instead of only on hover over a small crosshair icon. **A Strike's "Additional Attack
  Effects" (Grab, Knockdown, etc., when checked on for that specific attack) now show as chips**
  alongside its real PF2e traits — previously only the formal traits were shown, so an attack with no
  traits of its own (common for many NPC Strikes) looked like it carried no information at all.

### Fixed

- **Auto-fill offered "Reload" for a firearm/crossbow that was already loaded.** Any held weapon
  with a reload value got a Reload step unconditionally, regardless of whether it currently had a
  round chambered. It now checks for an actual loaded round (the same embedded-ammo state the PF2e
  sheet shows) before offering to reload it.
- **Executing "Reload" from the panel didn't actually reload the weapon** — it only posted a
  reminder message, so the weapon still showed empty on the sheet afterward. It now attaches a
  compatible round from inventory to the weapon (the same mechanism the sheet's own reload button
  uses), consuming it from your ammo stack; reverting the step detaches it again. Falls back to the
  reminder only when there's no compatible ammo on hand to load automatically.
- **Executing a Frequency-limited feat or action (e.g. "3/day") from the panel never actually spent
  its use**, so the same ability kept showing as available no matter how many times it was played.
  The panel's fallback execution path was posting the ability's chat card directly instead of going
  through PF2e's own use-and-spend flow. It now spends one use itself when nothing else already did,
  and reverting a step restores it.
- **Grab (and similar "grapple after a Strike" abilities) could target a creature the actor never
  attacked.** After a multi-target attack like a Kraken's Double Attack, the follow-up grapple was
  inheriting a generic "best target" guess instead of one of the creatures actually struck that
  turn, so it could latch onto an untouched bystander instead. It now always targets one of the
  creatures the preceding attack actually hit.
- **Auto-fill's "Stride into reach and Strike/multi-attack" combos left the Stride's destination
  blank**, always requiring a manual pick at execution even though a legal square had already been
  found while building the suggestion. Splitting the combo into its separate Stride and Strike steps
  discarded that pre-validated square; it's now carried onto the last Stride before the attack (an
  earlier Stride in a 2-Stride approach, or a retreat Stride after the attack, still has no fixed
  square and stays manual). Separately, when a Stride still had to fall back to guessing a
  destination toward a plain Strike's target, that target was often only a sanitized display
  reference with no position attached, silently defeating the fallback — it now resolves the live
  token on the canvas instead.

## [1.0.4]

### Added

- **Multi-attack feats and abilities (Flurry of Blows, Twin Takedown, Twin Feint, Hunted Shot, and
  any matching uncurated ability) now get a "Stride into reach" combo option**, the same treatment a
  single Strike already had. Previously one of these was only ever suggested while already adjacent
  to an enemy — out of reach, it scored far too low to compete with unrelated single-action options,
  so Auto-fill would recommend something else entirely instead of closing the distance first.

### Fixed

- **A token's footprint for reach and occupancy checks was inflated on some Foundry setups**, using
  the live placeable's rendered pixel width/height instead of its document's grid-unit size — the
  same root cause as the "collision-free movement path" fix in 1.0.3, recurring in the candidate
  scoring engine's own reach calculations this time. The inflated footprint made every reachable
  square look occupied by another creature, silently preventing any move-then-attack combo from ever
  being suggested for the affected actor.
- **A "Stride, then multi-attack" combo was scored as if no enemy were in reach**, checking the
  actor's position before the Stride instead of after it. It always lost out to a lower-value
  single-Strike combo that got the correct after-the-move reach check, so Auto-fill would suggest one
  weaker attack instead of a feat granting two.
- **"Raise a Shield" no longer shows a "No shield equipped" reason when a shield is actually
  equipped** and the action is available.
- **A "Stride, then multi-attack" combo no longer merges the Stride's cost into the attack's own
  group.** It now shows as a standalone 1-action Stride followed by the multi-attack ability as its
  own 1-action group with its Strikes nested underneath — matching how a bare Flurry of Blows (or
  similar) already displays — instead of a single "Stride" header covering all of it with an
  inflated combined cost.

## [1.0.3]

### Added

- **Command an Animal now recognizes non-familiar companions.** Auto-fill previously only detected
  a bonded familiar (via the system's Master link); it now also recognizes animal, construct, and
  undead companions through trait and ownership signals, so Command an Animal correctly shows as
  available for those actors too.
- **Area and template spells now auto-place, like targets and Stride destinations already did.**
  When Auto-fill already knows where a burst, cone, or line will land best (the same placement
  behind reasons like "can hit 4 enemies near X"), that placement is filled in automatically instead
  of always prompting "Choose area at execution." Falls back to manual placement whenever there's no
  good spot to suggest, or for area shapes this doesn't cover yet (cube/square, ring).
- **A monster's multi-strike abilities (e.g. a Kraken's Double Attack) now roll as real attacks and
  show as a grouped step.** Previously these showed as a single generic, non-rollable strike; each
  attack now resolves to one of the creature's actual weapons, and the plan groups them under one
  shared header with independently movable and removable children.
- **The GM can pick which weapon backs each attack of a multi-strike ability.** A new control on
  each grouped strike cycles through the creature's other ready Strikes (e.g. Arm, Tentacle, Beak)
  instead of always defaulting to its hardest-hitting one.
- **Draft steps now show each action's PF2e traits.** Small trait chips (agile, finesse, reach,
  magical, etc.) appear next to the target, for a quick glance without opening the step.
- **Move-and-strike abilities (Sudden Charge, Flying Kick, and similar) now roll a real attack.**
  Previously these showed as a single step with descriptive text only; the Stride(s) and Strike now
  show as a grouped step, the same way a monster's multi-strike ability already does, with the
  Strike resolving to one of the actor's real weapons.
- **Twin Takedown, Twin Feint, Flurry of Blows, and Hunted Shot now roll real attacks.** Twin
  Takedown and Twin Feint each borrow the actor's two actually-held weapons, one Strike per weapon;
  Flurry of Blows and Hunted Shot borrow a single weapon restricted to the right class (unarmed, or a
  drawn ranged weapon with no reload). All four correctly escalate the multiple attack penalty
  between their own two strikes, matching their real rules text — unlike a monster's Double Attack,
  which shares one penalty tier across both strikes instead.
- **Uncurated abilities with matching rules text now get the same real-attack treatment
  automatically**, without needing to be specifically added to the module. Auto-fill recognizes an
  ability's own requirements wording (e.g. "wielding two melee weapons, each in a different hand," or
  "make two unarmed Strikes") and applies whichever borrowed-weapon and multiple-attack-penalty
  behavior it calls for.
- **Auto-fill now pre-fills a target and destination for every actor, not just GM-run monsters.**
  Any drafted step Auto-fill already has a good answer for — who to hit, where to Stride — is filled
  in immediately instead of prompting "Choose target/destination at execution," regardless of whether
  a player or the GM is using it. A GM who doesn't want this for players can already turn Auto-fill
  off for them entirely.
- **Clicking "Set destination" again while already picking a Stride/Step destination now cancels
  it**, instead of tearing down the in-progress pick and immediately starting an identical one.

### Fixed

- **Players clicking Shuffle no longer get stuck resetting to the first plan.** A background sync
  echo was mistaken for a real change and reset the pinned plan on every click.
- **A Stride's move-range highlight now shows the actor's real Speed.** It previously capped at
  roughly a 3-square radius no matter how fast the actor actually was, making a normal 20-foot Speed
  look like only 10 feet on the map.
- **Draft steps no longer occasionally resolve to the wrong action after Auto-fill.** A Stride could
  intermittently pick up another action's leftover state (e.g. showing a false "Actor is Prone"
  warning, or losing its grouping under Sudden Charge) when re-matched against the current action
  list.
- **Auto-fill no longer suggests dropping a weapon for no reason.** Releasing a held weapon was being
  scored as a mildly attractive free action whenever nothing else filled that slot, even though
  leaving a weapon on the ground has no benefit; it's still available to pick manually if it's ever
  actually wanted.

- **Auto-fill no longer scores unreachable spells and abilities as usable.** When no enemy was
  actually within an action's range, it could still be recommended at full value and displayed as
  though the caster were targeting itself — several such actions had become the engine's top-ranked
  recommendation. Range is now checked consistently for spells the same way it already was for
  other actions.
- **"Raise a Shield" is no longer misapplied to unrelated actions** that merely mention it as an
  option, such as an ability that grants an ally an extra action usable on several different things.
- **Follow-up actions that retarget mid-plan now show the correct reasons and difficulty class** for
  their actual target — a Grapple chained after a Strike no longer displays leftover text describing
  whichever enemy the action originally preferred before the retarget.
- **Attacks against a hidden target now account for the required flat check**, instead of being
  scored as if they reliably connect.
- **Multi-Stride follow-up attacks on the GM side no longer lose movement.** A composite plan like
  Stride, Stride, Strike previously collapsed to a single Stride, sending the attack short of its
  target.
- **Weapon-channeled attack spells are recognized as real damage options** instead of being scored
  as generic utility — Hand of the Apprentice and similar spells now show up when they're the best
  play.
- **Drop Prone is scored on its own merits** instead of sharing one flat bonus with unrelated
  reaction-based defenses, and is discounted for actors with a ranged weapon equipped, since going
  prone also penalizes their own ranged attacks.
- **Poison-category consumables no longer describe themselves as an instant "force a save" attack.**
  They now correctly describe setting up a stronger follow-up Strike, matching how applying poison
  actually works.
- **Opening item details for Stand, Crawl, Drop Prone, and Retch** now links to the correct
  condition item instead of failing to resolve.
- **Feint now correctly displays the enemy being feinted**, instead of the actor performing it. The
  actual scoring and decision-making were never affected — only what was shown as the target.
- **Auto-fill no longer plans a Stride onto a square another creature already occupies.** A
  multi-Stride follow-up attack could land directly on top of its own target or an unrelated
  creature; destinations now skip occupied squares in both the scoring engine and the interactive
  movement preview, without blocking legitimate movement through an ally's or enemy's space.
- **Step and Stride no longer falsely report "No collision-free movement path" when the
  destination is actually open.** The occupancy check above computed a token's own footprint from
  the live placeable's width/height instead of its document's grid-unit size — on some Foundry
  setups the placeable's own value is pixel-space, inflating the footprint far past the token's
  real size and making it read as blocked by any other creature on the map, however far away.
- **A monster's multi-strike ability no longer double-counts its action cost** against the actor's
  remaining actions.
- **A multi-strike ability's own attacks no longer escalate the multiple attack penalty against each
  other.** Both attacks now correctly share one MAP tier, while MAP still advances normally for
  whatever comes after the ability.
- **Grab now rolls a real Athletics check against the target** instead of only posting descriptive
  text with nothing to click.
- **Reverting a step that used up a potion, scroll, wand, or other consumable now restores it.** Its
  quantity is put back, or the item itself is recreated if it was fully consumed, instead of the
  consumed item simply staying gone.
- **Multi-strike abilities that require different targets now actually target different
  creatures.** A Kraken's Double Attack ("each limb targeting a different creature"), a Marilith's
  Bladestorm, and other abilities shaped like them previously resolved every strike against the
  same single target. Auto-fill now recognizes "different creature/enemy/foe" phrasing (not just
  "different target(s)"), reads each ability's real strike count from its own text instead of
  assuming two, and splits it into one Strike per distinct target when enough enemies are in
  range — falling back to repeating the best target when fewer are available.
- **Those same multi-strike abilities no longer double-count their action cost.** Splitting a
  1-action ability like Double Attack into two separate per-target Strikes had it charging 2 of
  the turn's 3 actions instead of 1; only the first Strike now carries the ability's real cost,
  with the rest correctly free.
- **Hovering a Strike or other attack action now highlights its target on the canvas**, matching
  the highlight ranged spells already showed. Self-targeted actions like Drop Prone and Raise a
  Shield never highlight anything, even if a token could technically be resolved for them.
- **The target highlight no longer balloons into a scene-covering rectangle for non-Medium
  creatures.** It computed a token's footprint from the placeable's own width/height instead of
  its document's grid-based size, which on some Foundry setups is a pixel value rather than a
  grid-unit count — for a Large-or-bigger target this produced a rectangle thousands of pixels
  across instead of a normal token-sized box.
- **Hovering an individual attack inside a grouped multi-target ability (e.g. Arm or Tentacle under
  a Kraken's Double Attack) now highlights its own target**, matching the highlight a plain Strike
  already gets. Each split-off attack's resolved target was missing the internal marker that flags
  it as an enemy, so the highlight silently never appeared even though the correct target already
  showed in the step's own label.
- **Auto-fill's alternate-plan cycle no longer permanently excludes viable actions ranked outside
  the top dozen or so.** The planner narrows its candidate pool and caps how many plan combinations
  it searches for performance; an actor with many legal actions (several spells, cantrips, item
  actions, etc.) could have some genuinely useful ones structurally unable to ever appear in any
  generated plan, no matter how many alternatives were cycled through. Every currently available
  action is now guaranteed to show up in at least one alternative plan.

## [1.0.2]

### Added

- **Action coverage reports.** Added generated PF2e system-item coverage reports for actions,
  spells, feats, and features so classifier gaps can be audited against real system data.
- **Expanded Auto-fill documentation.** The README now explains source buckets, scoring weights,
  GM-only target picking, action scoring examples, and the limits of automatic tactical planning.

### Changed

- **Aggro and target scoring are smarter.** GM NPC planning now weighs enemy roles more accurately,
  including healer/controller/main-attacker signals, spell effectiveness, and main-defender status
  based on creature level, High AC benchmarks, and relative AC inside the current fight.
- **Connected-player plan mirroring is stricter.** The GM read-only player-plan view now only applies
  while a non-GM owner is actually online; if that player disconnects, the GM can Auto-fill, edit,
  and execute that character's plan for the session.
- **Shared player plans survive socket gaps.** Player draft updates are mirrored to the owned actor
  flag, so the GM can still see the newest player plan, clear stale shared plans, and execute the
  shared draft on the player's behalf when needed.
- **Prone affects attack scoring.** Attack-roll actions are now penalized while the actor is prone,
  so Auto-fill prefers standing or legal prone follow-ups when those are better choices.
- **Release packaging includes localization files.** The module archive workflow now includes the
  bundled language files.

### Fixed

- **Draft controls use the correct revert button class.** Revert controls on completed draft steps
  are wired to the expected UI class again.
- **Auto-fill now respects action prerequisites and planned conditions.** The planner no longer
  recommends payoff actions like Arcane Slam unless the target is actually grabbed or a valid setup
  action is planned first.
- **NPC Grab is preferred over generic Grapple when appropriate.** Creature abilities that use the
  monster's Grab rider now chain from a real melee Strike on the same target, while ranged Strikes
  and stale trigger events no longer unlock impossible Grab chains.
- **Ranged follow-up turns fill remaining actions better.** After moving into range for a ranged
  Strike, Auto-fill can spend the last action on another Strike at the correct MAP, and far targets
  with no selected token get closing Strides instead of defensive filler.
- **Prone and cover follow-ups stay legal.** Drop Prone can be followed by Take Cover when prone
  enables it, but replacement Auto-fill no longer leaks stale prone state into a new draft or pairs
  Stand with Crawl / prone-only Take Cover.

## [1.0.1]

### Fixed

- Release workflow

## [1.0.0]

### Added

- **Teleport spells place a destination.** Teleportation spells (e.g. Translocate) now prompt for a
  destination like a Stride — pick the space (bounded by the **spell's range**, not movement speed),
  and executing casts the spell (spending its slot/focus) and moves the token there **instantly, with
  no movement animation**. Reverting the step undoes the teleport along with the chat card and spent
  slot.
- **Strikes apply the multiple attack penalty.** A strike now rolls the PF2e variant matching its
  position in the turn — full bonus for the first attack, MAP −5/−4 for the second, MAP −10/−8 for
  the third and beyond — instead of always rolling at full bonus. The penalty is derived from the
  plan order (manual or auto-filled, plan steps then uncounted).
- **Per-strike MAP control.** Each strike has a MAP button that cycles its penalty
  (auto → MAP 0 → −5 → −10 → auto), letting you pin a level for abilities that keep MAP flat across
  consecutive attacks. A pinned level overrides the position-derived default for that strike.
- **Per-Stride movement type.** When the acting creature has more than one Speed, a Stride shows a
  movement-type button that cycles through its available speeds (walk → fly → burrow → swim →
  climb). The chosen speed sizes the reachable range when picking a destination and is the movement
  the token uses when the step executes; creatures with only a land Speed see no extra control.
- **Vertical movement for fly & burrow.** When Striding on a fly or burrow Speed, hold **Shift** and
  scroll while picking a destination to raise or lower the elevation of the waypoint you're placing
  (plain scroll still zooms the canvas). Shift-click a waypoint, scroll to set its height, then place
  the next waypoint (or double-click to finalize) to lock it in — each waypoint keeps its own height,
  so a path can climb, level off, then dive. Every leg's vertical distance counts against Speed (so
  the reachable area shrinks as you climb), the elevation is shown on the waypoint, the token follows
  those heights on execute, and reverting unwinds them.
- **"Hide Auto-fill from players" setting (GM).** A world toggle that removes the Auto-fill button
  for every player so they plan their own turns instead of taking the generic recommendation; the
  GM keeps Auto-fill. Enforced in the executor too, not just hidden in the UI.
- **Localization (i18n) support.** All panel text, dialogs, notifications, generated action
  names, and tactical reasons are localized under the `PF2E_COMBATER` namespace with a bundled
  English language file; PF2e proper nouns (traits, saves, conditions, basic action names) reuse
  the system's own translations. Adding a new language is now just a matter of dropping in a
  translated lang file.
- **GM-adjudicated Retch.** When a player executes Retch, the GM sets the effect's Fortitude
  save DC, the player rolls the save against it, and the GM rules on the result (no reduction /
  reduce sickened / reduce by 2, pre-selected from the rolled degree). The exchange runs over
  **socketlib** (now a required dependency); the player's step shows a **Waiting for the GM…**
  indicator while pending and falls back to a local prompt when no GM is connected.
- **Revert executed steps.** Undo a completed draft step's real game-state effect, not just
  its status: movement returns the token to where it started, Stand re-applies prone, a
  successful Retch restores sickened, and area actions delete the template they placed.
  Chat messages and consumed spell slots are cleaned up on a best-effort basis, with a
  warning when an effect (e.g. a condition applied to a target) must be undone by hand.
  Each completed step gets a revert button, and **Reset** reverts every executed step in
  reverse order.
- **Auto-expiring area templates.** Placing a lingering area (e.g. Darkness, clouds, walls)
  now creates a linked PF2e effect on the caster as a visible countdown and removes the
  template automatically when its duration ends — in encounter or exploration. Sustained
  areas gain a max-duration cap, dismissing the effect early clears the template, and
  reverting the step removes both.
- **Uncounted actions.** A manually-managed list below the plan for real, executable
  actions (e.g. Sudden Charge's "Stride, Stride, Strike") that run alongside the plan but stay
  off the action-economy budget, the planner's scoring, and slot tracking. Add to it with the
  "Add to: Plan / Uncounted" toggle; each chip executes and reverts like a plan step, and
  the header Reset reverts both lists together.
- **Weapon and position manipulate actions.** Each sheathed weapon gets a 1-action **Draw**,
  each held weapon a free-action **Release** (drop to the ground), and reloadable weapons a
  **Reload** action costing the weapon's reload value — reload-0 ammunition weapons (e.g. bows)
  show a _free_ Reload step that doesn't draw from the action budget. A 1-action **Drop Prone**
  is offered when the actor isn't already prone (and lacks its own Drop Prone). Draw and Release
  update the weapon's carry state and can be reverted.

### Changed

- **Clearer execution status in the draft panel.** Completed steps show a **Done** badge
  (failed steps show **Failed**) and dim once finished; per-step controls switch to
  revert + remove after execution; an **X/Y done** progress counter sits beside the
  execution controls; and the raw destination pixel coordinates are no longer displayed.
- Haste and other extra-action buffs now read **"grants quickened"** instead of naming a
  specific ally.
- Action rows and draft chips now show the **item image** beside each action name (spells,
  strikes, feats, items), with a generic PF2e action icon for image-less actions.
- Action-cost is now drawn with the **PF2e action-cost icons** (1/2/3 actions, reaction,
  free) instead of plain diamonds.
- The **window now follows the selected token** for both the GM and players — selecting a
  combatant's token shows its plan, and a turn change refreshes the open window in place instead
  of jumping to the active combatant. (Players can only control tokens they own, so this never
  exposes a plan they aren't allowed to see; with nothing selected it falls back to their own
  combatant.)
- A combatant's **execution plan now persists through its whole turn** and is cleared only
  after the turn ends, instead of resetting at the start of each round.
- **Action damage now rolls after the chat card.** A spell's or strike's own chat message
  posts first, then its damage message lands beneath it instead of racing ahead.
- **Sustaining a spell re-posts its card to chat.** Executing a Sustain step posts the
  spell's chat card again so you can re-use its data (re-apply effects, re-roll damage); the
  re-posted message is removed when the step is reverted.
- **Sustained-spell cleanup only prompts from the next turn.** A spell cast this turn is no
  longer offered for end-of-turn cleanup — you can't sustain it until your next turn, so the
  prompt waits until then.

### Removed

- The standalone **Sustain a Spell** action no longer appears in the action tabs; the
  dedicated sustained-spells section on the panel handles sustaining.

### Fixed

- **Teleport destination picking now shows an overlay, and revert works.** Picking a teleport
  destination (e.g. Translocate) drew nothing — the preview only handled stride-type movement — so
  there was no indication of range and no marker for the chosen space. Teleports now show a **range
  ring** at the spell's actual range plus a destination marker. (The ring replaces a per-square grid
  that was capped at the nearest ~48 squares, which made a long range like 120 ft look far shorter.)
  Spell ranges given as a bare number are read correctly too. Revert also captures the take-off
  position **before** the spell is cast, so even a teleport that repositions the token itself can be
  undone back to where it started.
- **Executing a Stride no longer lags.** Validating the move at execution reused the hover-preview
  code, which flood-fills the entire remaining reachable area (a BFS with per-cell wall-collision
  checks) and runs an A* path search — work only the on-canvas overlay needs. Execution now does a
  cheap legality check (path/range + visibility) and lets Foundry's move API arbitrate collisions,
  so the token moves immediately on click. The canvas overlay (stride path/range) is also cleared the
  instant the step runs, rather than lingering through the move animation and the re-render after it.
- **Executed steps keep their name when the action stops being available.** A draft step stored
  only its action key and re-resolved the name each render; after drawing a weapon (which removes
  the now-pointless Draw action) the step had nothing to resolve and showed its raw key (e.g.
  `draw-weapon-Kf9Fu…`). Steps now persist a display name so they stay readable after execution.
- **No more false "Spell could not be cast (no slot available)" warning.** Cast success was read
  from `entry.cast()`'s return value, but current PF2e resolves it to `undefined` even on a
  successful cast — so every spell (cantrips and focus spells included, neither of which uses a
  slot) was flagged as a failed cast. Castability is now checked from the actual resource _before_
  casting — a focus point (`resources.focus.value`), a remaining spell slot, or none for a
  cantrip — and a cast is only treated as failed when that resource is genuinely empty.
- Action damage now lands **reliably** after its spell/strike chat card: the damage message is
  stamped just after the card so the chat log always orders the card first, even when the card's
  creation resolves a tick later.
- **GM "player plan" view now keys off ownership, not the character type.** A combatant was treated
  as a player's plan whenever its actor was a `character`, so GM-run character NPCs/allies were
  wrongly made read-only. It now counts only actors a non-GM user actually owns.

### Dependencies

- **socketlib** is now required. It carries the player↔GM hand-offs (Retch adjudication and
  shared-plan sync); Foundry will offer to install it automatically when you enable the module.
