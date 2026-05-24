---
name: "extension-interstitial-routing"
description: "MV3 pattern for redirecting navigations into extension interstitials without relying on persistent worker memory"
domain: "browser-extension"
confidence: "medium"
source: "manual"
---

## Context

Use this when an MV3 extension needs to intercept top-level navigation, show an internal extension page, and optionally resume the original navigation after explicit user action.

## Pattern

1. Register a single `chrome.webNavigation.onBeforeNavigate` listener filtered to `http` and `https` top-level frames.
2. Keep decision ownership in the background worker: suspension check, rule lookup, redirect target selection.
3. Redirect to packaged extension pages (`blocked.html`, `confirm.html`) rather than injecting UI into arbitrary sites.
4. For confirm flows, store a short-lived, tab-scoped bypass token in `chrome.storage.session` before navigating back to the target URL.
5. Let the bypass cover the first matching top-level navigation plus any same-host canonical redirects in that chain, then clear it when the navigation settles (`onCommitted` or terminal error).
6. Remove the bypass immediately on hostname mismatch, malformed targets, or expiry so reload/re-entry cannot reuse the prior proceed decision.
7. Let page buttons talk to the background with narrow runtime message types instead of each page owning browser API side effects.

## Why it helps

- MV3 workers can terminate between events, so storage-backed handoff is safer than process-local state.
- Runtime message contracts keep event flow deterministic and debuggable.
- Internal interstitial pages avoid site-specific DOM races and give UI owners a clean surface.

## Anti-patterns

- Holding proceed state in a service-worker-global `Map`
- Duplicating navigation side effects across multiple page scripts
- Using broad host permissions beyond the schemes the extension actually handles
