# Project Context

- **Owner:** Jeremy Wenzel
- **Project:** Microsoft Edge extension that blocks configured sites, either outright or behind a confirmation step, with temporary suspension support
- **Stack:** Microsoft Edge browser extension stack (tooling and language still TBD)
- **Created:** 2026-05-22T12:06:45.372-07:00

## Learnings

- Initial team hired on 2026-05-22T12:06:45.372-07:00.
- Morpheus owns scope, sequencing, architecture, and review gates.

### 2026-05-22T12:16:03.885-07:00 — Kickoff Design Review

**Stack decided:** TypeScript + Vite + `@crxjs/vite-plugin` + MV3. No UI framework for MVP.

**Architecture:**
- Navigation interception via `chrome.webNavigation.onBeforeNavigate` (service worker listener) — NOT `declarativeNetRequest`. Reason: DNR cannot redirect dynamically to confirm vs. block pages.
- `chrome.storage.sync` for rules (cross-device), `chrome.storage.local` for suspension state (per-device).
- Service worker must be stateless between events — always read from storage, never hold in-memory state.
- Hard-block and confirm-before-visit both redirect to internal extension HTML pages (`blocked.html`, `confirm.html?url=...`).

**Key file paths (to be created by Link in Slice 1):**
- `src/background/service-worker.ts` — navigation listener + redirect logic
- `src/rules/types.ts` — `BlockRule`, `RuleType`, `StorageSchema`
- `src/rules/storage.ts` — storage read/write helpers
- `src/rules/matcher.ts` — URL normalization + rule evaluation
- `src/pages/blocked.html` + `src/pages/confirm.html` + `src/pages/options.html`
- `manifest.json` — MV3 with `webNavigation` permission

**Slice 1 scope:** Foundation + Hard Block + Confirm-Before-Visit. Suspension deferred to Slice 2.

**Cancel destination ruling:** `history.back()`. If no history, open `chrome://newtab`.

**Trinity and Switch proposals reviewed:** Both were directionally correct. Switch's two-behavior slice recommendation adopted. Trinity's UI surfaces and flows adopted with minor deferrals (dark mode, edit-in-place, "don't ask today" all deferred to Slice 2).

**chrome.storage.sync quota:** 8KB per item / 100KB total. Cypher must keep rule objects lean (hostname string + rule type enum only for MVP).

---

### 2026-05-22T19:16:03.885Z — Team Coordination (Scribe)

**Trinity Output:** MVP Flow Design finalized—3 surfaces, 4 flows, ~550 lines UI code. Popup → Options → Blocked overlay pattern confirmed. Safe-path-first principle embedded.

**Switch Output:** Two-Behavior Slice adopted (Hard-block + Confirm in Slice 1; Suspend deferred to Slice 2). Acceptance criteria documented. Test playbook ready for review.

**Cross-Team Notes:** All decisions merged to `decisions.md`. Orchestration logs written. Session log created. Ready for implementation kickoff after Link + Cypher + Trinity + Switch sign-off on architecture.

---

### 2026-05-22T15:40:59.534-07:00 — Rules UX Refinement Contract

**Design review:** Current options rows are too tall for scanning, the add-rule radio control looks detached because it sits above the label copy, and the deferred suspension caption is now misleading.

**Architecture decisions:**
- Active-rule filtering and search stay local to the options page; they must not mutate storage or depend on background logic.
- Search should normalize user input like hostname rules do, but tolerate partial host fragments so full URLs and loose domain text both work.
- Timed suspension moves fully into the popup with 5-minute increments from 5 to 60 and a default of 5 minutes.
- Suspension stays in `chrome.storage.local`; rules stay in `chrome.storage.sync`.

**Parallel split:**
- Trinity owns `src/pages/options.ts`, `src/pages/popup.ts`, and `src/styles/surfaces.css`.
- Cypher owns shared timer/search helpers in `src/shared/rules.ts`.
- Link owns popup suspension message/background wiring in `src/shared/messages.ts`, `src/background/policy-gateway.ts`, and `src/background/service-worker.ts`.

**User preference surfaced in this pass:** Keep active rules denser, make rule type filtering/search explicit, put the add-rule radio affordance on the side instead of on top, remove confusing suspension copy, and let popup suspension default to 5 minutes with 5-minute increments up to 1 hour.

**Key file paths:** `src/pages/options.ts`, `src/pages/popup.ts`, `src/styles/surfaces.css`, `src/shared/rules.ts`, `src/background/policy-gateway.ts`, `src/background/service-worker.ts`, `src/shared/messages.ts`.

---

### 2026-05-22T22:40:59.534Z — UX Refinement Contract Finalized & Work Distributed

**Scribe:** UX refinement contract merged to `decisions.md`. Orchestration logs written.

- Design review: Current options rows too tall, add-rule radio control detached, deferred suspension caption misleading.
- Contract finalized with three-part split: Trinity (UI surfaces), Cypher (shared helpers), Link (runtime messaging).
- All agents reported outcomes: compact layout + filter/search implemented, shared helpers exported, popup suspension wired through runtime messages with storage-backed refresh.
- All agent checks passed (`npm run check` + successful builds).
- Cross-agent dependencies satisfied; ready for integration testing.

