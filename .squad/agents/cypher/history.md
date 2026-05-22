# Project Context

- **Owner:** Jeremy Wenzel
- **Project:** Microsoft Edge extension that blocks configured sites, either outright or behind a confirmation step, with temporary suspension support
- **Stack:** Microsoft Edge browser extension stack (tooling and language still TBD)
- **Created:** 2026-05-22T12:06:45.372-07:00

## Learnings

- 2026-05-22T12:16:03.885-07:00 — Shared rule storage and normalization now live in `src/shared/rules.ts`, so popup, options, and background all read the same contract.
- 2026-05-22T12:16:03.885-07:00 — Rule IDs are normalized hostnames; duplicate normalized targets are rejected, and matching uses longest-hostname precedence for subdomains.
- 2026-05-22T12:16:03.885-07:00 — Suspension state is modeled as `{ suspendedAt, suspendedUntil }` in `chrome.storage.local`, with expired or future-corrupt values treated as inactive.
- 2026-05-22T12:16:03.885-07:00 — `src/background/service-worker.ts` keeps confirm bypasses tab-scoped by normalized hostname for a short grace window, which survives same-site canonical redirects like `www` ↔ bare host.
- 2026-05-22T12:16:03.885-07:00 — Confirm bypasses now clear when the allowed top-level navigation settles (`onCommitted`/`onErrorOccurred`), so canonical same-host redirects still finish once but reload/re-entry prompts again.
- Initial team hired on 2026-05-22T12:06:45.372-07:00.
- Cypher owns rule matching, URL normalization, storage, and suspension semantics.

---

### 2026-05-22T19:16:03Z — Confirm Bypass Settlement Approved

**Scribe:** Decisions merged to `decisions.md`

- Cypher's proposed settlement rule documented: confirm bypass clears on `webNavigation.onCommitted` or `webNavigator.onErrorOccurred`
- Switch approved revised implementation after re-review
- One-shot confirm semantics now preserved while maintaining canonical redirect handling
- Inbox archived to canonical decisions log

