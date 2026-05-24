---
name: "storage-safe-extension-ui"
description: "Build extension UIs against a shared storage contract without crashing on malformed state"
domain: "browser-extension"
confidence: "medium"
source: "earned"
---

## Context

Use this when popup, options, or interstitial pages need to read and write extension state that is also consumed by background logic.

## Pattern

1. Put rule types, normalization helpers, and storage schema in a shared module that both UI pages and background code import.
2. Make UI-facing reads tolerant: malformed storage should render an empty or partial state, not crash the surface.
3. Keep UI writes on the established schema instead of inventing page-local formats.
4. When a runtime contract is not fully implemented yet, defer the control instead of shipping a dead button.
5. Use interstitial pages to make the safe action primary and let Escape follow that same path.
6. Keep temporary suspension controls in the popup first, where the user needs quick recovery, and keep the options page focused on durable rule management.
7. Reuse shared hostname-query helpers for rule search so pasted URLs, subdomains, and stored parent-domain rules stay aligned with runtime matching.
8. Put ticking countdown text outside live regions; only announce state changes like pause started, resume, or errors.

## Why it helps

- Shared helpers keep popup/options behavior aligned with interception logic.
- Graceful degradation protects the extension from bad storage state.
- Deferred controls reduce user confusion and keep MVP scope honest.
- Popup-only pause controls make the fast override obvious without bloating settings.
- Separate live feedback from countdown copy so assistive tech hears intent changes, not every second.

## Anti-patterns

- Creating a UI-only rule format that diverges from the background worker.
- Throwing page errors because one storage entry is malformed.
- Showing suspension or bypass controls before the contract can actually support them.
- Re-implementing hostname search in the page layer so it drifts from actual rule matching.
- Updating a countdown inside an `aria-live` status on every tick.
