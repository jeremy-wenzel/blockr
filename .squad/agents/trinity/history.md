# Project Context

- **Owner:** Jeremy Wenzel
- **Project:** Microsoft Edge extension that blocks configured sites, either outright or behind a confirmation step, with temporary suspension support
- **Stack:** Microsoft Edge browser extension stack (tooling and language still TBD)
- **Created:** 2026-05-22T12:06:45.372-07:00

## Learnings

- Initial team hired on 2026-05-22T12:06:45.372-07:00.
- Trinity owns settings UI, confirmation UI, blocked-state UX, and suspension controls.

### 2026-05-22T15:40:59.534-07:00 — Rules UX refinement + popup suspension

- Active rule rows are easier to scan when hostname, behavior tag, and saved date live in one compact row, with client-side filters and hostname-aware search above the list.
- Popup suspension should stay popup-only for this pass; the quick timer uses the existing runtime/storage contract instead of adding new options-page semantics.
- Shared query helpers in `src/shared/rules.ts` now back options search so pasted subdomain URLs still surface parent-domain rules that runtime matching would apply.
- Popup pause feedback works best as two layers: live announcements for start/stop/error state, and a separate visual countdown that updates every second without re-announcing.
- Key files for this pass: `src/pages/options.ts`, `src/pages/popup.ts`, `src/shared/rules.ts`, `src/shared/messages.ts`, `src/styles/surfaces.css`.

### 2026-05-22T22:40:59.534Z — UX Refinement Implementation Complete

**Scribe:** Session log written for ux-refinement-build, orchestration logs created.

- Implemented compact rule rows (hostname primary, inline type pill, muted date)
- Added filter bar (All / Hard block / Confirm first) with local hostname search
- Refactored add-rule cards to side-by-side layout with left-aligned radios
- Removed stale suspension note from options page
- Implemented popup suspension UI with 5–60 minute duration picker
- Integrated with shared helpers from Cypher and runtime messages from Link
- Build verification passed (`npm run check`)
- All dependencies resolved for cross-team integration testing



### MVP Design Session (2026-05-22T12:16:03.885-07:00)

**Design Decisions:**
- Three surfaces for first build: Popup, Options page, Blocked overlay
- Four primary user flows: Add rule, Confirm-before visit, Hard block, Suspension
- ~550 lines total UI code (HTML + CSS) for MVP
- Safe-path-first principle: ESC/Go Back always blocks by default

**Key Flows:**
- Add rule: popup → options form → list (no edit in MVP)
- Confirm-before: interstitial with proceed/back → optional daily suppression
- Hard block: interstitial with manage link only (no proceed)
- Suspend: inline confirmation → countdown in popup → auto-resume

**Principles Embedded in UX:**
- Suspension requires confirmation (prevent accidental multi-hour disables)
- Blocked overlays show rule context (when/why rule created)
- Copy neutral, not judgmental ("confirm visit" not punishment language)
- Popup gives quick 1-hour suspend without settings drill-down

**Open Questions for Team:**
- Suspension duration: hardcoded 1 hour vs user-configurable? (Cypher)
- Confirm-before retention: per-site or global daily suppression? (Cypher)
- Edit rules in MVP: include in popup or defer? (Link)
- Dark mode required for MVP? (Link)

---

### 2026-05-22T19:16:03.885Z — Team Coordination (Scribe)

**Morpheus Output:** Stack & Architecture finalized (TypeScript + Vite + @crxjs/vite-plugin + MV3). Navigation interception via `webNavigation` (not DNR). Storage split: sync for rules, local for suspension. Slice 1 scope = Hard-block + Confirm (Suspend deferred).

**Switch Output:** Two-Behavior Slice adopted. Acceptance criteria documented. Test playbook ready for review. High-risk behaviors identified: navigation interception, modal speed, hard-block un-bypassability, persistence, graceful failure.

**Cross-Team Notes:** All decisions merged to `decisions.md`. Ready for implementation kickoff after architecture sign-off.

### 2026-05-22T12:16:03.885-07:00 — Slice 1 UI implementation

- Popup stays focused on quick state + navigation: counts, rule preview, Add Rule deep-link to `options.html#add-rule`, and Manage Rules entry point.
- Options page now owns the MVP rule workflow against the shared storage contract in `src/shared/rules.ts`: add rule, list active rules, delete rule, duplicate prevention, and graceful handling when saved rule data is malformed.
- Confirm and blocked interstitials now share a neutral, safe-path-first UI in `src/pages/interstitial-page.ts`; Escape and the primary action both go back, while proceed/manage remain secondary.
- Temporary suspension remains deferred in UI until the shared contract is ready; only an explanatory note is shown in options so we do not promise a control the runtime cannot honor yet.
- Key files: `src/shared/rules.ts`, `src/pages/popup.ts`, `src/pages/options.ts`, `src/pages/interstitial-page.ts`, `src/styles/surfaces.css`.
