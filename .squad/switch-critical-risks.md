---
title: "Blockr MVP — Critical Risk Behaviors"
prepared_by: "Switch"
date: "2026-05-22T12:16:03.885-07:00"
status: "Test Gate Reference"
---

# The Five Non-Negotiable Behaviors

These are the behaviors that, if they fail in the first build, make the product unshippable. I will test against these explicitly.

---

## 1. Navigation Interception: Complete Coverage

**What must work:**
- User types URL in omnibox → rule applies
- User clicks link in another page → rule applies
- User uses context menu (open in new tab) → rule applies
- User clicks the back/forward button → rule applies (if clicking to a blocked site)
- User navigates via JavaScript (programmatic) → rule applies (if possible; TBD with Link)

**Why it's critical:**
Every time we miss an entry point, users find a bypass. After three bypasses, they uninstall.

**How I'll test it:**
- Create a test harness with 5 different navigation methods
- Navigate to a blocked site via each method
- Confirm the rule is applied (confirm modal or hard-block page appears)
- Any single failure = implementation rejected

**Questions for Link:**
- Which navigation APIs are we hooking? `webRequest`? `webNavigation`? Content script injection?
- Can we intercept programmatic navigation from the page itself?
- What's the latency? Must be <100ms from user action to interception.

---

## 2. Confirm Modal: Speed + Clarity + Single Prompt

**What must work:**
- Modal appears within 500ms of user attempting navigation
- Modal has two buttons: "Visit" (green/primary) and "Cancel" (gray/secondary)
- Button labels are unambiguous (not "OK" / "Cancel"; that's confusing)
- Page does NOT start loading while modal is open
- Clicking "Visit" proceeds to the site; clicking "Cancel" navigates away
- Navigating back to the same site shows the modal again (no "always allow" memory)

**Why it's critical:**
If users can't tell which button to click, or if the page loads behind the modal, they'll lose trust. If the modal is slow, they'll think the extension is broken.

**How I'll test it:**
- Measure time from navigation start to modal visibility
- Verify page load doesn't begin during modal display
- Test both buttons with different sites
- Confirm no modal caching (every visit re-prompts)
- Test with poor network (slow page load) to ensure modal still blocks

**Questions for Trinity:**
- What's the visual design? Can we make "Visit" and "Cancel" obviously different?
- Can we guarantee the modal is always on top (not behind iframes or other overlays)?
- Is the modal dismissible only via buttons, or can users close it with Esc/click-outside?

---

## 3. Hard-Block: Un-Bypassable Wall

**What must work:**
- User navigates to hard-blocked site → block page appears
- User clicks reload → block page appears (not the site)
- User clicks back/forward → block page appears or stays blocked
- User edits URL to the same domain → block page appears
- User cannot click through to the blocked site (no link, no button)
- Block page is clearly labeled "This site is blocked by Blockr" (or similar)

**Why it's critical:**
Hard-block is a commitment. If users learn they can reload and proceed, it's useless. If the block page is confusing, they'll think it's a browser error.

**How I'll test it:**
- Add a hard-block rule
- Navigate to site → confirm block page
- Reload 5 times → confirm block page each time
- Try back/forward → confirm no bypass
- Try editing the URL slightly (add query param, change path) → confirm block
- Verify block page has no clickable link back to blocked site
- Test with JavaScript disabled (block page should still work)

**Questions for Link:**
- Where does the block page live? Injected HTML? Intercepted response? Separate extension page?
- How do we handle frames/iframes on the blocked domain?
- Can we prevent the user from leaving the block page via developer tools?

---

## 4. Rule Persistence: Survive Restart

**What must work:**
- User adds rule "example.com" → hard-block
- Browser restarts (user closes and re-opens)
- Extension loads, and "example.com" is still blocked
- No manual re-enable, no "restore" button — rules just work
- User adds 50 rules, restarts → all 50 are still there

**Why it's critical:**
If rules vanish after restart, users assume the extension is broken and uninstall. Trust is fragile.

**How I'll test it:**
- Add 3–5 rules with different patterns (domain, subdomain, path)
- Restart browser (simulated and real)
- Navigate to each blocked site → confirm rule is applied
- Check storage backend (IndexedDB, localStorage, whatever Cypher chooses) and verify data is intact
- Corrupt the storage and restart → extension should fail gracefully (not crash)

**Questions for Cypher:**
- What's the storage mechanism? IndexedDB? Local storage? sync.storage?
- How do we validate rules on load? Any corrupted rule that fails to parse should be skipped, not crash the extension.
- Can we log which rules were loaded for debugging?

---

## 5. Graceful Failure: No Crashes on Bad Data

**What must work:**
- Storage is corrupted (JSON is invalid, missing fields, etc.)
- Extension starts up and loads rules
- Extension does NOT crash or show error page
- Extension loads whatever rules are valid; skips corrupted ones
- Popup opens and works (might show "1 valid rule, 1 skipped")
- User can still navigate and blocked sites are still blocked (assuming at least one valid rule)

**Why it's critical:**
Browser crashes happen. Storage corruption happens. If the extension crashes when it encounters bad data, users will disable it.

**How I'll test it:**
- Manually corrupt the storage (add invalid JSON, remove required fields, etc.)
- Restart extension and browser
- Verify no crash or error
- Verify valid rules still apply
- Verify popup and options page are still usable
- Add a new rule and verify storage recovers

**Questions for Cypher & Link:**
- How do we detect corrupted storage?
- Can we migrate corrupted rules to a "quarantine" area for user review?
- What's the fallback if storage is completely unreadable (empty, re-initialize)?

---

## Test Automation Scope

Once implementation is in progress, I will define automated tests for:
1. Navigation entry-point coverage (unit/integration)
2. Confirm modal latency and UI (component testing)
3. Hard-block coverage and re-entrancy (integration)
4. Rule persistence across restarts (e2e)
5. Corrupt storage recovery (e2e)

I will NOT automate:
- Full user flow (too flaky in headless browsers)
- Visual design (Trinity's domain)
- Performance beyond latency assertions

---

## Go/No-Go Checklist

Before I sign off on the first deliverable, I verify:

- [ ] Navigation interception works for all entry points (omnibox, links, context menu, back/forward)
- [ ] Confirm modal appears <500ms and blocks page load
- [ ] Hard-block page is un-bypassable (no reload, back/forward, or re-entry)
- [ ] Rules persist after browser restart and extension restart
- [ ] Corrupt storage does not crash extension; valid rules still apply
- [ ] Extension does not crash on install or startup
- [ ] No visible page content flashing before confirm modal or hard-block page
- [ ] Suspend timer (if included) is accurate within ±2 seconds

If any single item fails, implementation is rejected. No exceptions.
