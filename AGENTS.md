# Magix — agent instructions

## Mission
Refresh the existing Hearthstone-like PHP/JavaScript game client for the professor's recurring tournament. Preserve gameplay compatibility while improving reliability, responsive layout, animation quality and maintainability. The professor owns the remote backend; this repository is the client, not the game rules engine.

## Working agreement
- Read PROJECT_CONTEXT.md and ROADMAP.md before substantial work. Inspect the actual working tree: these documents are a handoff, not a substitute for source code.
- Work on the user's existing feature/magix-refresh branch. Check `git status` first; preserve uncommitted changes. Never reset, overwrite unrelated work, switch branches, commit or push without permission.
- The user's standing instruction authorizes committing and pushing a step to feature/magix-refresh after they validate it. Keep the next step uncommitted until they validate it.
- Explain the intended approach briefly, implement small coherent changes, and summarize changed files, rationale, checks and remaining risks. The user is learning and wants to understand the code.
- Prefer direct edits and reusable modules over replacement ZIPs, large rewrites or per-card animation functions. Keep vanilla JS/PHP/CSS; do not introduce frameworks, bundlers or dependencies without agreement.
- Do not change server contracts or invent action types, card stats or server behavior. Treat server snapshots as authoritative; animations only affect presentation.
- Preserve existing public interfaces, script load order, CSS class contracts and animation sequencing unless explicitly changing them. Classic scripts use globals; dependencies must load first.
- Avoid logging credentials, session keys or personal data. Do not send live game actions or use authenticated sessions without permission. Do not run destructive commands.

## Validation
- Local Windows development: PowerShell, VS Code, PHP 8.3, Firefox. From repository root: `php -S localhost:8000`. PHP must have OpenSSL enabled. No npm build is required for the known client.
- Run `node --check` on changed JS and `php -l` on changed PHP when available. Prefer small deterministic fixture tests for pure state/ability logic. Syntax checks are not browser tests.
- User tests against AI in the browser. Ask for targeted logs only when necessary; explain what to test and what success looks like. Do not claim live tests you did not run.
- Regression priorities: attacks, shield, Deathrattles, reveal/summon order, stat holds, multi-action snapshots, victory/defeat, responsive board, targeting and hand drag.
- Update ROADMAP.md and PROJECT_CONTEXT.md when significant behavior or architecture changes; distinguish confirmed behavior from hypotheses.

## Architecture rules
- GameState owns snapshots; GameEvents deduplicates actions; StateDiff reports observed changes; AbilityInterpreter attributes changes conservatively; GameAnimations orchestrates; AnimationQueue sequences; AnimationOverrides holds presentation stats; AnimationEffects renders visuals; AnimationCombat handles attacks; BoardRenderer reconciles DOM.
- Register pending removals/summons and stat holds synchronously before rendering the new snapshot. Do not insert an await before preparation. Always release holds and clean up pending elements even on errors.
- Never assume a missing minion died, an HP increase is healing, or a snapshot belongs to a single action. Avoid double animation when legacy and generic paths overlap.
- Prefer generic effect families and observed deltas. Keep fallback behavior for ambiguous batches and verify real API behavior with fixtures or user logs.
