# Reaction trigger audit

Checks the reaction trigger engine (`scripts/reactions`) against every reaction in a system's compendiums.

1. `node scripts/dev/reaction-audit/extract.cjs pf2e` copies the system's packs and writes each reaction's name and
   trigger text to `.cache/` (compendium data, git-ignored). Repeat for `sf2e` and `dnd5e`.
2. `node scripts/dev/reaction-audit/sim.mjs pf2e` runs each unique reaction through the real matcher against a battery of
   trigger events (hits, misses, damage, drops to 0, spells, moves, saves, checks, turns) and prints how many prompt.

A bucket name as the second argument lists its reactions, e.g. `sim.mjs pf2e "not understood" 50` or
`sim.mjs pf2e "fires:ally casts a spell" 20 0 shuffle` to spot-check what answers one scenario.
