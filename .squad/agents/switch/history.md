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


---

### Session 2026-05-22T15:40:59.534-07:00 — Slice 2 UX Refinement Test Strategy

**Task:** Turn UX refinement request into updated acceptance criteria and edge cases for filtering, searching, denser active rows, horizontal behavior choices, and timed suspension in the popup.

**Outcomes Delivered:**

1. **Updated Acceptance Criteria (`.squad/switch-ux-refinement-gates.md`)**
   - 7 features defined: denser rows, rule filtering, text search, improved add-rule layout, popup suspension control, combined state coherence, accessibility & mobile
   - 53 acceptance criteria across features with explicit pass/fail conditions
   - Comprehensive edge-case table with 9 high-priority scenarios
   - Quality gates assigned to each team member (Trinity, Cypher, Link, Morpheus)
   - No-fail items: responsiveness, data integrity, timer accuracy, mobile UX, accessibility

2. **Highest-Risk Behaviors Documented (`.squad/decisions/inbox/switch-ux-refinement-risks.md`)**
   - 8 critical and high-risk behaviors identified
   - Root-cause analysis for each risk (what can go wrong, why)
   - Explicit acceptance boundaries (what must work)
   - Test strategy for each risk (how Switch will verify)
   - Handoff clarity (which team member owns the fix if failed)

3. **Team-Relevant Decisions (Inbox)**
   - Search scope decision: hostname-only (not type-matching) for Slice 2
   - Suspension reset behavior: show "Expired" state (not auto-dismiss) for clarity
   - 5 open questions requiring team resolution before implementation

**Key Risks Called Out:**
- Search + Filter incoherence (users see contradictory results)
- Suspension timer drift >2 seconds (rules don't re-engage on time)
- Filter stickiness breaks rule visibility (newly added rules don't appear in filtered view)
- Search false positives ("reddit" matches "preddit.com")
- Suspension state not synced across tabs (bypass works in one tab, not another)
- Rapid toggling causes race conditions (filter state becomes inconsistent)
- Mobile touch targets <44px (users can't accurately tap buttons)
- Search latency is noticeable (>200ms, causes lag perception)

**No-Go Criteria:** Implementation is rejected if any of the 7 critical/high-risk items fails.

**Questions for Team:**
1. Search: hostname only or hostname + type? (Recommended: hostname only)
2. Mobile: Do filter chips wrap or compress? (Affects usability at 320px)
3. Suspension: Global (whole extension) or per-tab? (Affects testing strategy)
4. Popup messaging: Direct message or periodic poll to background worker?
5. Scope: Is "Allow this once" a Slice 2 or Slice 3 feature?

**Architecture Notes:**
- Rule filtering happens before search (filter first, search second, not independently)
- Suspension state is persisted in `chrome.storage.local`, validated on extension load
- Suspension timer is checked on EVERY rule evaluation, not cached
- Search is debounced internally to avoid thrashing DOM, but updates within 200ms
- Mobile layout requires ≥44×44px touch targets for all clickable elements

**Key Files:**
- Test acceptance: `.squad/switch-ux-refinement-gates.md` (comprehensive, 7 features, 53 AC, no-fail items)
- Risk assessment: `.squad/decisions/inbox/switch-ux-refinement-risks.md` (8 risks, handoff clarity)

**Next Steps (Morpheus/Coord):**
1. Review team decisions in `.squad/decisions/inbox/` (search scope, suspension reset, open questions)
2. Morpheus confirms Slice 2 scope locked (no new features like "Allow this once")
3. Link clarifies suspension architecture (global or per-tab)
4. Trinity confirms mobile breakpoints and touch target sizes
5. Cypher confirms search algorithm and filter composition logic
6. Implementation kickoff with test gates locked

**Test Strategy Summary:**
- Automated: Search logic, filter composition, suspension timer calculation, rule normalization
- Manual E2E: Denser layout (multiple breakpoints), filter + search interaction, suspension timer accuracy, keyboard navigation, screen reader, mobile touch
- NOT automated: Visual design, cross-browser rendering, performance load testing (100+ rules)

---

### 2026-05-22T22:40:59.534Z — UX Refinement Implementation Approved & Logged

**Scribe:** All decisions merged to `decisions.md`. Orchestration logs written. Session log created.

- UX refinement design review completed by Morpheus (contract finalized)
- Three-part work split across Trinity, Cypher, Link confirmed
- All agents reported successful outcomes and passed build checks
- Acceptance criteria and quality gates updated
- Cross-agent dependencies satisfied
- Ready for integration testing and edge-case validation

