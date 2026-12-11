# Magix — development instructions

## Scope and workflow

- Magix is the PHP/JavaScript client for the professor’s recurring tournament. The professor owns the remote backend. Preserve gameplay compatibility and treat server snapshots as authoritative.
- Read PROJECT_CONTEXT.md and ROADMAP.md before substantial work. Start with `git status --short --branch` and verify the actual code. Work on `feature/magix-refresh` and preserve local files and edits.
- The user authorizes committing and pushing a step after they validate it, unless they give different instructions. Keep the next step uncommitted until validation. Never reset, switch branches, overwrite unrelated work, or perform destructive actions without authorization.
- Explain the approach briefly, make focused changes, and use the roadmap step number. Summarize what changed, checks, remaining risks, and what to test. Give browser tests by ability or effect so the user can build a test deck quickly.
- Keep vanilla PHP, JavaScript, and CSS. Reuse client modules and effect families. Avoid new dependencies, bundlers, large rewrites, and per-card animation functions. Preserve existing public interfaces, CSS class contracts, and classic-script load order.
- Do not change server contracts or invent server actions, stats, or rules. Avoid logging credentials, session keys, or personal data. Do not send live game actions or use authenticated sessions without permission.

## Animation and validation

- Register pending removals, summons, hand slots, and stat holds synchronously before rendering a new snapshot. Always release the exact holds and clean up pending elements when playback ends or fails.
- Attribute effects from observed deltas and mechanic text. Treat departures, HP gains, and batched actions conservatively. Avoid double playback where legacy and generic paths overlap.
- Use `node --test tests`, `node --check` on changed JavaScript, and `php -l` on changed PHP. Prefer deterministic fixtures for snapshot attribution and sequencing regressions.
- The user validates live matches against AI in the browser. Keep local fixtures, visual checks, and live verification distinct. Ask for targeted logs only when necessary.
- Check combat, shields, Deathrattles, reveals and summons, holds, batched actions, lethal flow, layout, targeting and hand drag as relevant. Update PROJECT_CONTEXT.md for durable implementation details and ROADMAP.md for step status and verification.
