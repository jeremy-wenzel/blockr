# Blockr MVP — Acceptance Criteria & Edge Cases

**Prepared by:** Switch  
**Date:** 2026-05-22T12:16:03.885-07:00  
**Status:** Test gates for first deliverable

---

## Overview

This document defines the behavioral contract for the first Blockr build. The extension must enforce three rule types (confirm, hard-block, suspend-temporary) with deterministic semantics and clear state transitions.

---

## MVP Scope: Three Core Behaviors

1. **Confirm-before-visit** — User explicitly visits a site; extension shows modal; user can proceed or cancel
2. **Hard-block** — User attempts to visit a site; extension blocks navigation outright (no override)
3. **Temporary suspension** — User activates 15-minute bypass for all rules; timer runs to zero and resets

---

## Acceptance Criteria by Feature

### Feature 1: Rule Storage & Matching

**AC 1.1 — Site rules persist to storage**
- ✓ User adds a rule (via popup or options page, TBD by Trinity/Link)
- ✓ Extension stores rule with site URL/pattern
- ✓ On browser restart, rule is loaded and active
- ✓ No loss of rules across restarts

**AC 1.2 — URL normalization is consistent**
- ✓ `example.com` and `https://example.com/path` map to same rule
- ✓ Subdomains follow a clear precedence rule (TBD: match subdomain-specific or not?)
- ✓ Duplicate rules are rejected or merged (behavior TBD by Cypher)
- ✓ Invalid URLs are rejected at input time, not silently ignored

**AC 1.3 — Rule types are distinct**
- ✓ A site has exactly one rule type (confirm, hard-block, or suspend)
- ✓ Rule type does not change mid-session unless explicitly edited
- ✓ Empty or corrupted rule data fails gracefully (no crash)

---

### Feature 2: Confirm-Before-Visit Behavior

**AC 2.1 — Modal appears and blocks navigation**
- ✓ User navigates to a confirm-rule site
- ✓ Extension intercepts navigation before page loads
- ✓ Modal appears with site name and two buttons: "Visit" and "Cancel"
- ✓ Modal is focused and dismissible only via button (not via Esc key or outside click, unless explicitly designed)
- ✓ Page does not partially load while modal is open

**AC 2.2 — User can proceed or cancel**
- ✓ Clicking "Visit" allows navigation to proceed
- ✓ Clicking "Cancel" redirects to a blank/safe page (TBD: new tab, previous tab, or blockr home?)
- ✓ No redirect loops (visiting the confirm site again does not get stuck)
- ✓ Confirm decision is logged for audit (TBD: logging scope)

**AC 2.3 — Confirm modal does not appear for non-confirm sites**
- ✓ Hard-block sites skip the modal and show block page
- ✓ Suspended sites skip all modals and proceed
- ✓ Unblocked sites proceed normally

---

### Feature 3: Hard-Block Behavior

**AC 3.1 — Hard-block prevents all navigation**
- ✓ User attempts to navigate to a hard-block site
- ✓ Extension shows a static block page (design TBD by Trinity)
- ✓ User cannot override the block via reload, back/forward, or direct URL entry
- ✓ Block page provides no clickable link back to blocked site

**AC 3.2 — Block page is clean and non-confusing**
- ✓ Block page clearly indicates the site is blocked
- ✓ Block page does not mimick a browser error or confuse user into thinking it's a site issue
- ✓ Block page allows user to navigate away (e.g., "Go Home" button)
- ✓ Hard-block does not trigger for confirm-rule sites

---

### Feature 4: Temporary Suspension

**AC 4.1 — Suspension timer starts and counts down**
- ✓ User activates "Suspend for 15 minutes" (via popup toggle or extension UI, TBD)
- ✓ Extension records suspension start time and end time
- ✓ All rules (confirm, hard-block) are bypassed for 15 minutes
- ✓ Suspension state persists across tab switches and page reloads

**AC 4.2 — Timer expires and resets**
- ✓ At 15-minute mark, suspension automatically ends
- ✓ Next navigation attempt to a blocked site applies rules again (no stale bypass)
- ✓ Popup UI shows "Suspended until [time]" and updates in real-time
- ✓ Suspension does not auto-restart on expiry

**AC 4.3 — Suspension can be canceled**
- ✓ User can manually disable suspension before timer expires
- ✓ Rules re-engage immediately
- ✓ No orphaned suspension state if extension is restarted

**AC 4.4 — Suspension affects all rules consistently**
- ✓ Both confirm and hard-block sites are bypassed
- ✓ Suspension does not selectively bypass only one rule type
- ✓ User cannot create a sub-suspension for a single site (all-or-nothing)

---

### Feature 5: Popup & Options UI (Minimal)

**AC 5.1 — Popup shows current state**
- ✓ Popup opens from extension icon
- ✓ Popup displays active site (if applicable)
- ✓ Popup shows suspension toggle with time remaining
- ✓ Popup displays rule count or quick access to options page

**AC 5.2 — Options page allows rule management**
- ✓ User can add a site and select rule type (confirm/hard-block)
- ✓ User can view all active rules
- ✓ User can edit or delete a rule
- ✓ Invalid inputs are caught before saving

---

## Edge Cases & Risk Table

### Risk Level: CRITICAL
**These behaviors MUST work; the product is unusable without them.**

| Edge Case | Expected Behavior | Risk | Reason |
|-----------|-------------------|------|--------|
| User navigates to blocked site via direct URL entry | Rule applies (confirm or hard-block) | User might think rule is broken if they can bypass via omnibox | Extension must intercept all navigation paths, not just clicks |
| User opens blocked site in new tab | Rule applies consistently | Inconsistent behavior across tabs undermines user trust | Background logic must be stateless and apply globally |
| Suspension expires while user is viewing a blocked site | Block should be re-engaged on next navigation | User might not realize suspension ended and bypass rules | Timer must be checked on every rule evaluation, not just at 15min |
| Rule added or deleted during active session | Change is reflected immediately | User edits rules, sees no effect, assumes extension is broken | Storage updates must not require restart |
| Confirm modal appears; user closes browser before clicking button | Modal state is cleared; next visit re-prompts | Orphaned modal state could cause extension to hang or crash | Modal state must be session-scoped, not persistent |

### Risk Level: HIGH
**These behaviors are important but have lower impact if slightly delayed or imperfect.**

| Edge Case | Expected Behavior | Risk | Reason |
|-----------|-------------------|------|--------|
| User adds `example.com` and later adds `www.example.com` | Behavior is defined and consistent (either merge, reject, or apply both) | Confusion if rules silently override each other | Cypher must document subdomain precedence early |
| User clicks "Cancel" on confirm modal repeatedly | Each click re-prompts the modal (no bypass after cancellation) | User learns they can click Cancel to "test" without consequence; rule loses meaning | Confirm modal must not cache decisions |
| Suspension timer hits zero while browser is closed | Suspension is ended; browser restart applies rules normally | User expects rules to be active after restart but they might still be suspended | Suspension expiry logic must run on startup, not rely on background process |
| User has 100 rules and extension is slow to evaluate | Extension still applies rules before page loads (no timeout) | User experiences flashing content or rules applied too late | Link must profile extension load time with realistic rule counts |
| Hard-block page is bookmarked by user | Bookmarking the block page does not create a bookmark to the blocked site | User bookmarks block page by accident; later clicks it and feels blocked again | Block page URL must be opaque or clearly labeled as a block page |

### Risk Level: MEDIUM
**These behaviors are good-to-haves but won't break the MVP.**

| Edge Case | Expected Behavior | Risk | Reason |
|-----------|-------------------|------|--------|
| User navigates between multiple blocked sites in quick succession | Each navigation prompts/blocks appropriately; no modal stacking | Multiple modals could confuse user or crash UI | Modal lifecycle must be clear; only one active at a time |
| User disables and re-enables the extension | All rules remain active; no state corruption | User fears losing their rules if they toggle extension off | Storage must survive disable/enable cycles |
| Popup is open and suspension timer expires | Timer display updates in real-time to show "Expired" or "0:00" | User sees stale timer and thinks suspension is still active | Popup must refresh or listen to timer events |
| User grants too-broad permissions during install | Extension is restricted to only necessary browser APIs | Extension gain more power than intended and becomes a security risk | Manifest should minimize permissions; Link must verify |

---

## Highest-Risk Implementation Behaviors (First Slice)

### 1. **Navigation Interception**
- **Why it matters:** If rules don't apply to ALL navigation paths (omnibox, back/forward, new tab, context menu), users will discover bypasses immediately.
- **What to prove in Slice 1:** Extension intercepts navigation from every entry point and evaluates rules before page load.
- **Test:** Attempt navigation via omnibox, context menu, new tab, and direct link. All should apply rules.

### 2. **Confirm Modal UX is Clear**
- **Why it matters:** If the modal is ambiguous, slow, or allows accidental bypasses, users will lose confidence in the rules.
- **What to prove in Slice 1:** Modal appears promptly, blocks page load, has clear buttons, and only proceeds on explicit user action.
- **Test:** Measure modal latency (<500ms), verify no page content loads, confirm buttons are obvious.

### 3. **Suspension Timer is Deterministic**
- **Why it matters:** If suspension expires unpredictably or doesn't reset correctly, users will bypass rules manually or disable the extension.
- **What to prove in Slice 1:** Timer starts, counts down, expires at exactly 15min, and re-engages rules on next navigation.
- **Test:** Trigger suspension, wait 15min (or mock time), verify rules re-apply.

### 4. **Rule Storage Survives Restart**
- **Why it matters:** If rules vanish after restart, users believe the extension is broken and uninstall.
- **What to prove in Slice 1:** Add rule, restart browser/extension, rule is still active.
- **Test:** Add rule, force restart, verify rule is loaded.

### 5. **No State Corruption on Crashes**
- **Why it matters:** If the extension crashes and loses or corrupts rules, users lose trust.
- **What to prove in Slice 1:** Extension handles malformed storage, missing data, and corrupt JSON gracefully (no crash, clear fallback).
- **Test:** Manually corrupt storage, restart, verify extension still functions.

---

## Quality Gates (Link, Cypher, Trinity, Morpheus)

Before Switch signs off on MVP Slice 1, the following must be verified:

- [ ] **Cypher:** Rule storage is normalized and validated. No duplicate or malformed rules in storage.
- [ ] **Link:** Background service-worker intercepts all navigation types. Manifest permissions are minimal.
- [ ] **Trinity:** Confirm modal is accessible, fast (<500ms), and prevents accidental page load.
- [ ] **Morpheus:** Slice 1 delivers one complete behavior (e.g., hard-block only, or confirm + suspend, but not all three).

---

## No-Fail Items (MVP Blockers)

1. **Extension must not crash on install, startup, or navigation.**
2. **Rules must apply before page content loads (no visible flashing).**
3. **Suspension timer must be accurate within ±2 seconds over 15 minutes.**
4. **Hard-block page must be un-bypassable (no reload, back/forward, or re-entry).**
5. **Confirm modal must not appear twice for the same navigation.**

---

## Deferred (Post-MVP)

- Logging/audit trail for user actions
- Temporary exceptions ("Allow this once")
- Rule scheduling (e.g., "Block only 9–5 on weekdays")
- Sync across devices
- Import/export rules

---

## Next Steps

1. **Morpheus:** Choose the first implementable slice (e.g., hard-block + storage, or confirm only).
2. **Link:** Design the manifest and service-worker interception strategy.
3. **Cypher:** Define the storage schema and rule-matching algorithm.
4. **Trinity:** Sketch the confirm modal and options UI (wireframes).
5. **Switch:** Write test plan for chosen slice and define automation strategy.
