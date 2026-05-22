# Project Context

- **Owner:** Jeremy Wenzel
- **Project:** Microsoft Edge extension that blocks configured sites, either outright or behind a confirmation step, with temporary suspension support
- **Stack:** Microsoft Edge browser extension stack (tooling and language still TBD)
- **Created:** 2026-05-22T12:06:45.372-07:00

## Learnings

- Initial team hired on 2026-05-22T12:06:45.372-07:00.
- Switch owns acceptance criteria, edge cases, reviewer gates, and regression concerns.

---

### Session 2026-05-22T12:16:03.885-07:00 — MVP Test Gates

#### Acceptance Criteria
- Three core rule types must be defined: confirm-before-visit, hard-block, temporary-suspend.
- Each rule type has deterministic behavior; no ambiguity in state transitions.
- Rule storage must persist across browser restarts and handle corrupted data gracefully.
- Extension must intercept navigation from all entry points (omnibox, context menu, links, new tabs).

#### Highest-Risk Behaviors
1. **Navigation interception:** If extension misses even one entry point (e.g., omnibox), users will discover bypass and distrust the product.
2. **Confirm modal UX:** Must appear fast (<500ms), block page load, and prevent accidental bypass.
3. **Hard-block un-bypassability:** No reload, back/forward, or re-entry can circumvent block page.
4. **Rule persistence across restart:** Any rule loss = product failure.
5. **Graceful failure on corrupt storage:** Corrupt JSON must not crash the extension.

#### Architecture Notes
- Cypher owns rule storage schema and matching logic; must normalize URLs and handle subdomain precedence early.
- Link owns background service-worker interception; must be stateless and apply globally.
- Trinity owns confirm modal and options UI; modal must be fast and accessible.
- Morpheus decides slice scope; recommend: Hard-block + Confirm in Slice 1, Suspend in Slice 2.

#### Key Files
- Test playbook: `.squad/switch-mvp-acceptance.md`
- Quality decision: `.squad/decisions/inbox/switch-mvp-quality-gates.md`

#### Test Strategy
- Test plan written and ready for team sign-off before implementation.
- No-fail items: No crash, no visible page flashing, suspend timer accurate ±2sec, hard-block un-bypassable, confirm modal single-prompt.
- No-fail items: No crash, no visible page flashing, suspend timer accurate ±2sec, hard-block un-bypassable, confirm modal single-prompt.
- Deferred post-MVP: Logging, temp exceptions, rule scheduling, device sync, import/export.

---

### 2026-05-22T19:16:03.885Z — Team Coordination (Scribe)

**Morpheus Output:** Stack & Architecture finalized. Navigation interception via `webNavigation` (not DNR). Storage split: sync for rules, local for suspension. Slice 1 scope confirmed = Hard-block + Confirm (Suspension deferred per Switch recommendation).

**Trinity Output:** MVP Flow Design finalized—3 surfaces, 4 flows, ~550 lines UI code. Safe-path-first principle embedded. No edit-in-place, no dark mode, no "don't ask today" in Slice 1.

**Cross-Team Notes:** All decisions merged to `decisions.md`. Two-Behavior Slice recommendation adopted by team. Ready for implementation kickoff after architecture sign-off.

---

### Session 2026-05-22T12:16:03.885-07:00 — Slice 1 Review Verdict

- Verified the current repo health gate is `npm run check`; it passed cleanly for this slice.
- Confirm proceed state is implemented in `src/background/service-worker.ts` with a tab-scoped bypass token in `chrome.storage.session`.
- The bypass token is not cleared after a successful consume, so same-tab reload/re-entry on the same hostname can skip the confirm screen for up to 15 seconds.
- Review evidence centered on `src/background/service-worker.ts`, `src/shared/rules.ts`, `.squad/switch-mvp-acceptance.md`, `.squad/switch-critical-risks.md`, and `package.json`.

---

### Session 2026-05-22T12:16:03.885-07:00 — Confirm bypass re-review

- Re-review target was the confirm-before proceed bypass path in `src/background/service-worker.ts`.
- Approved the revision because the tab-scoped bypass now clears on top-level `webNavigation.onCommitted` and `webNavigation.onErrorOccurred`, while expired, malformed, and hostname-mismatch entries are still purged before reuse.
- This closes the prior reload/re-entry loophole where a same-tab revisit could reuse "Proceed anyway" for roughly 15 seconds.
- Supporting review files were `src/background/policy-gateway.ts`, `src/shared/interstitial.ts`, `src/shared/messages.ts`, `.squad/switch-mvp-acceptance.md`, and `.squad/switch-critical-risks.md`.
- Repo verification for the artifact remains `npm run check` (`tsc --noEmit` + `vite build`), and it passed during this review.

---

### 2026-05-22T19:16:03Z — Slice 1 Implementation Approved

**Scribe:** Decisions merged to `decisions.md`

- Re-review of Cypher's confirm-bypass settlement approved; initial rejection satisfied
- One-shot bypass semantics now correct: clears on navigation settlement
- Reload/re-entry can no longer reuse stored bypass token
- Slice 1 implementation freeze post-approval; ready for next phase

