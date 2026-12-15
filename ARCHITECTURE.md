# blockr — Architecture

## Overview

**blockr** is a Manifest V3 Chrome/Edge browser extension that intercepts navigations to user-defined hostnames and either blocks them outright or asks for confirmation before proceeding. It is written in TypeScript and bundled with [Vite](https://vitejs.dev/) using the [`@crxjs/vite-plugin`](https://crxjs.dev/vite-plugin).

## Directory Structure

```
blockr/
├── manifest.json                  # Extension manifest (MV3)
├── vite.config.ts                 # Vite build config using @crxjs/vite-plugin
├── blocked.html                   # Hard-block interstitial page
├── confirm.html                   # Confirm-first interstitial page
├── options.html                   # Full rule-management page
├── popup.html                     # Toolbar popup
└── src/
    ├── background/
    │   ├── service-worker.ts      # MV3 service worker: navigation intercept + message bus
    │   └── policy-gateway.ts      # Re-exports rules API; adds findMatchingRule()
    ├── pages/
    │   ├── blocked.ts             # Entry point for blocked.html
    │   ├── confirm.ts             # Entry point for confirm.html
    │   ├── interstitial-page.ts   # Shared UI logic for blocked/confirm pages
    │   ├── options.ts             # Options page logic
    │   └── popup.ts               # Toolbar popup logic
    └── shared/
        ├── rules.ts               # Core domain: rule CRUD, suspension, normalization
        ├── messages.ts            # Runtime message type definitions
        └── interstitial.ts        # URL utilities shared by interstitial pages
```

## Core Concepts

### Block Rules

A **block rule** targets a normalized hostname (e.g. `reddit.com`) and has one of two types:

| Type | Behavior |
|------|----------|
| `hard` | Navigation is immediately redirected to `blocked.html`. The user can go back or open settings. |
| `confirm` | Navigation is redirected to `confirm.html`. The user can go back or proceed with a one-time bypass. |

Rules are persisted in `chrome.storage.sync`, so they roam across devices signed into the same browser profile.

### Suspension

Blocking can be **suspended** for a configurable duration (5–60 minutes in 5-minute increments). While suspended, all navigations pass through regardless of matching rules. The suspension state lives in `chrome.storage.local`.

### Hostname Normalization

All rule targets and navigation URLs are normalized to a bare hostname before comparison: lowercased, `www.` prefix stripped, trailing dots removed. Subdomain matching is supported for non-IPv4 hostnames — a rule for `example.com` also blocks `sub.example.com`.

---

## Navigation Intercept Flow

```
Browser navigation (http/https)
         │
         ▼
service-worker.ts — chrome.webNavigation.onBeforeNavigate
         │
         ├─ Not a top-level frame?        → pass through
         ├─ Pending bypass for this tab?  → pass through (one-time)
         ├─ Extension suspended?          → pass through
         │
         ▼
policy-gateway.ts — findMatchingRule()
         │
         ├─ No matching enabled rule?     → pass through
         │
         ▼
Redirect tab to interstitial page (blocked.html or confirm.html)
         │
         The interstitial page sends a runtime message back to the
         service worker to navigate back, proceed, or open options.
```

After a navigation commits or errors, the service worker also clears any settled bypass via `chrome.webNavigation.onCommitted` and `onErrorOccurred`.

---

## One-Time Bypass Mechanism

When the user clicks **"Proceed anyway"** on the confirm page, the confirm page sends a `navigation/proceed` message. The service worker records a short-lived **pending bypass** (15 s TTL) keyed by tab ID and target hostname in `chrome.storage.session` (falling back to `chrome.storage.local` on runtimes that lack session storage). The bypass is consumed on the very next navigation from that tab to the same hostname, then cleared.

---

## Runtime Message Bus

UI pages communicate with the service worker via `chrome.runtime.sendMessage`. Types are defined in `src/shared/messages.ts`.

| Message | Sender | Effect |
|---------|--------|--------|
| `navigation/proceed` | confirm page | Records a one-time bypass, then navigates the tab to the original URL |
| `navigation/go-back` | interstitial pages | Calls `chrome.tabs.goBack`, falling back to the new-tab page |
| `navigation/open-options` | blocked page | Opens the options page in a new tab |
| `suspension/get-state` | popup | Returns the current `SuspensionSnapshot` |
| `suspension/set` | popup | Activates a suspension for N minutes |
| `suspension/clear` | popup | Cancels any active suspension |

---

## Data Layer (`src/shared/rules.ts`)

All persistent data access is centralized in `rules.ts`. Both the service worker and the UI pages import from it directly — there is no secondary messaging layer for data reads.

| Storage key | Area | Contents |
|-------------|------|----------|
| `rules` | `chrome.storage.sync` | `PersistedBlockRule[]` — roams across devices |
| `suspension` | `chrome.storage.local` | `SuspensionState \| null` — device-local |
| `pending-bypass:<tabId>` | `chrome.storage.session` (or `local`) | `PendingBypass` — ephemeral, per-tab |

**`policy-gateway.ts`** re-exports most of the `rules.ts` API and adds `findMatchingRule()`, providing the service worker with a clean single import boundary and shielding it from importing directly from `../shared/rules`.

### Rule Storage Schema

Rules are stored sorted with longer (more specific) hostnames first. On read, the array is parsed defensively: unknown fields are ignored, malformed entries are skipped, and duplicate hostnames are deduplicated (last writer wins by Map insertion).

---

## UI Pages

| Page | Entry file | Purpose |
|------|-----------|---------|
| `popup.html` | `src/pages/popup.ts` | Quick rule overview, toggle enable/disable, manage suspension, live countdown |
| `options.html` | `src/pages/options.ts` | Full rule management: create, edit, delete, filter, search |
| `blocked.html` | `src/pages/blocked.ts` | Shown when a hard-block rule triggers; offers Go back or Manage rules |
| `confirm.html` | `src/pages/confirm.ts` | Shown when a confirm rule triggers; offers Go back or Proceed anyway |

`blocked.ts` and `confirm.ts` are thin entry points that both delegate to `mountInterstitial()` in `src/pages/interstitial-page.ts`, which renders the shared interstitial UI with mode-specific copy and wires up the action buttons.

---

## Build System

Vite with `@crxjs/vite-plugin` handles bundling. The plugin reads `manifest.json` directly and produces a loadable extension in `dist/`. Each HTML file is a separate Rollup entry point. TypeScript is transpiled by Vite's built-in esbuild transform.

---

## Permissions

| Permission | Purpose |
|------------|---------|
| `storage` | Read/write rules, suspension state, and bypass records |
| `webNavigation` | Intercept navigations before they commit |
| `tabs` | Redirect tabs to interstitial pages and navigate back |
| `host_permissions: http://* https://*` | Required to match navigations on all http/https sites |
