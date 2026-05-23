# Squad Decisions

## Active Decisions

---

### 2026-05-22T12:16:03.885-07:00: Slice 1 Scope

**By:** Morpheus

**What:** Slice 1 is "Foundation + Hard Block + Confirm-Before-Visit."

**Slice 1 Deliverables:**

| # | Owner | Deliverable |
|---|-------|-------------|
| 1 | Link | `git init` + project scaffold: `package.json`, `tsconfig.json`, `vite.config.ts`, `manifest.json` (MV3), directory structure |
| 2 | Link | Service worker skeleton: `webNavigation.onBeforeNavigate` listener, suspension check, rule lookup call, redirect logic |
| 3 | Cypher | TypeScript types: `BlockRule`, `RuleType` (`hard` \| `confirm`), `StorageSchema`, `SuspensionState` |
| 4 | Cypher | Storage module: `getRules()`, `saveRule()`, `deleteRule()`, `isSuspended()` — all backed by `chrome.storage` |
| 5 | Cypher | URL normalization: strip protocol/www/trailing-slash before matching |
| 6 | Trinity | `blocked.html` — hard block interstitial (Go Back + Manage Rules buttons) |
| 7 | Trinity | `confirm.html` — confirm-before-visit interstitial (Go Back + Proceed Anyway buttons) |
| 8 | Trinity | `options.html` — minimal options page: rule list (read + delete) + add-rule form |
| 9 | Switch | Test playbook: pass/fail criteria for hard block, confirm-before, rules persistence, graceful corrupt-storage handling |

**Slice 1 acceptance criteria (the extension passes when):**
1. Load unpacked in Edge — no console errors on startup
2. Add `reddit.com` as Hard Block in options page → navigate to reddit.com → see blocked.html
3. Add `nytimes.com` as Confirm Before → navigate to nytimes.com → see confirm.html → click "Proceed" → site loads
4. Confirm "Go Back" on confirm.html returns to previous page (or new tab if no history)
5. Restart browser → rules still present
6. Corrupt `chrome.storage.sync` (inject bad JSON via DevTools) → extension does not crash; shows zero rules

**Deferred to Slice 2:**
- Temporary suspension mode (confirmed by Switch — not blocking core value prop)
- Edit-in-place for existing rules (delete + re-add is acceptable for MVP)
- "Don't ask again today" session flag on confirm-before
- Dark mode
- Rule priority / conflict resolution

**Answers to Switch's open questions:**
- **Cancel destination:** `history.back()` on the confirm/blocked page. If `history.length <= 1` (no prior page), open `chrome://newtab` instead.
- **Hard-block page:** Internal extension page — `blocked.html` served from the extension package. No content script injection needed.
- **Rule management UI:** Yes, options page is in Slice 1. Users must be able to add rules to test the extension. Keep it minimal: list + add form. Edit deferred.

**Answers to Trinity's open questions:**
- **Suspension duration:** Hardcoded 1 hour for Slice 2. No configurability in MVP.
- **Confirm-before retention ("don't ask today"):** Deferred to Slice 2.
- **Edit rules:** Deferred to Slice 2 (delete + re-add sufficient for MVP).
- **Dark mode:** Deferred. Ship light-mode only in Slice 1.

**Why this scope:**
Switch is right — hard-block + confirm together prove the core value proposition. Suspension is insurance, not necessity. We ship something you can actually test and trust before layering on UX polish.

---

### 2026-05-22T12:16:03.885-07:00: Extension Stack & Architecture

**By:** Morpheus

**What:**
- **Language:** TypeScript
- **Bundler:** Vite with `@crxjs/vite-plugin`
- **Manifest Version:** MV3 (non-negotiable — Edge is aligned with Chrome's MV3 timeline)
- **Background:** Service Worker (MV3 requires this; no persistent background page)
- **UI framework:** None — vanilla TypeScript + HTML/CSS for all surfaces (popup, options, blocked page)
- **Storage:** `chrome.storage.sync` for rules (cross-device); `chrome.storage.local` for suspension state (per-device, timestamp-based)
- **Navigation interception:** `chrome.webNavigation.onBeforeNavigate` → redirect to internal extension page (`blocked.html` or `confirm.html?url=...`)
- **No** `declarativeNetRequest` for MVP — DNR is for static filters; we need dynamic per-rule redirect behavior

**Why:**
- TypeScript gives us typed chrome extension APIs (`@types/chrome`) and a typed storage schema — critical for Cypher's rule matching and Link's service worker wiring.
- Vite + `@crxjs/vite-plugin` handles MV3 manifest parsing, HMR in dev, and multi-entry HTML bundling. Minimal config overhead.
- No UI framework keeps the bundle small and the extension auditable. These screens are simple enough that React/Vue would add noise without value.
- `webNavigation` interception over DNR: DNR cannot dynamically redirect to a confirmation page. We need to read storage, evaluate rule type, and route to the right screen. A service worker listener is the only approach that supports this.
- `chrome.storage.sync` for rules means rules survive browser reinstall and roam to other devices — correct default for a productivity tool.
- `chrome.storage.local` for suspension: suspension is intentionally per-device and ephemeral. Sync would cause cross-device suspension, which is wrong.

**Constraints for team:**
- Service worker has no DOM access. All UI rendering happens in the injected pages (blocked.html, confirm.html), not the service worker.
- Service worker can be terminated between events. Do not hold state in memory; always read from storage.
- `chrome.webNavigation` requires the `"webNavigation"` permission in manifest — Link must include this.
- `chrome.storage.sync` has per-item size limits (8KB) and a total quota (100KB). Keep rule objects lean. Cypher must design the schema with this in mind.

---

### 2026-05-22T12:16:03.885-07:00: MVP Quality Gates & Slicing Strategy

**From:** Switch

**Category:** test-strategy

**Status:** awaiting-team-input

**The Question:** What behaviors MUST Slice 1 deliver, and what can we defer? What happens if we ship without proving all three rule types (confirm, hard-block, suspend)?

**The Stakes:**
- **If we defer hard-block:** Confirm alone doesn't prove the extension can actually stop users. Users won't trust a "soft" block.
- **If we defer suspend:** We lose the "I'm feeling wild" escape hatch. Some users will disable the extension rather than wait 15min. Not fatal.
- **If we defer both:** Confirm-only is a valid MVP, but it's the least dramatic behavior. Shippable but boring.

**Recommendation: Two-Behavior Slice**

Ship Slice 1 with: Hard-block + Confirm
- **Reason:** These two prove the core value proposition: the extension can block sites and let users override on a case-by-case basis.
- **Suspend:** Push to Slice 2. It's insurance, not necessity.
- **Risk:** Users will ask "Where's the temp bypass?" We document that as future work.

**Edge Cases That Must Work in Slice 1:**

1. **Navigation Interception:** Rules apply to ALL entry points (omnibox, context menu, new tab, link click).
   - **Why:** If users find a bypass path, they'll use it and the extension becomes useless.

2. **Confirm Modal is Unambiguous:** Modal must appear fast, block page load, and have clear "Visit" / "Cancel" buttons.
   - **Why:** If users accidentally click the button or the page starts loading, they'll distrust the extension.

3. **Hard-Block is Un-Bypassable:** No reload, back/forward, or re-entry can bypass the block page.
   - **Why:** Hard-block is a commitment. If users learn they can reload and proceed, it's useless.

4. **Rules Persist Across Restart:** Add a rule, restart the browser, rule is still there.
   - **Why:** If rules vanish, users think the extension is broken and uninstall.

5. **No Crashes on Bad Data:** If storage is corrupted, the extension should fail gracefully (no crash).
   - **Why:** Corrupt state is inevitable. The extension must survive it.

**Test Plan Hook:** I'm writing a separate test playbook with explicit pass/fail criteria.

---

### 2026-05-22T12:16:03.885-07:00: MVP Flow Design: First Build Slice

**By:** Trinity

**Status:** proposal

**What:** Three surfaces and four primary flows to ship a functional extension.

**Surface 1: Extension Popup (Icon Click)**

**Purpose:** Quick view and controls from browser toolbar.

**When shown:** Always available in toolbar.

**State A: Rules Active (Normal)**
```
┌─────────────────────┐
│ 🚫 blockr           │
├─────────────────────┤
│ Rules Active        │
│                     │
│ Blocked: 3 sites    │
│ Watch: 2 sites      │
├─────────────────────┤
│ [+] Add Rule        │
│ ⏸ Suspend (1 hr)    │
│ ⚙ Settings          │
└─────────────────────┘
```

**Interaction:** 
- `[+] Add Rule` → dismisses popup, opens settings panel focused on rule form
- `⏸ Suspend` → shows confirmation inline
- `⚙ Settings` → dismisses popup, opens options page

**State B: During Suspension**
```
┌─────────────────────┐
│ 🟡 blockr (paused)   │
├─────────────────────┤
│ Suspended           │
│ 59 min remaining    │
├─────────────────────┤
│ [Resume Now]        │
└─────────────────────┘
```

**Surface 2: Options Page (Settings Tab)**

**Purpose:** Configure rules, view history, manage extension behavior.

**Entry Points:**
- Click `⚙ Settings` in popup
- Manage Extensions → Options

**Persistent UI Elements:**

**Rule List Panel**
- Searchable list of all rules (hard blocks + confirm-before rules)
- Each rule shows: site, rule type, created date, action buttons (edit, duplicate, delete)
- Empty state: "No rules yet. Add your first rule."

**Rule Add/Edit Panel**  
- Form with fields:
   - Site URL (required, validation)
   - Rule Type: "Hard Block" | "Confirm Before Visit"
   - Tags/Category (optional, for future organization)
   - Priority (for conflicts, future)
- Buttons: Save | Cancel
- On save → clears form, adds to list, shows success toast

**Suspension Controls**
- "Currently Active" status badge
- Button: "Suspend all rules"
- If suspended: shows timer + "Resume" button

**Surface 3: Blocked-Site Overlay**

**Purpose:** Notify user of blocked site and allow confirm or escalate.

**When shown:** When user navigates to hard-blocked or confirm-before site.

**Hard Block**
```
┌──────────────────────────┐
│    🚫 ACCESS DENIED      │
├──────────────────────────┤
│ site.com is blocked      │
│                          │
│ Rule: Hard Block         │
│ Added: 3 weeks ago       │
├──────────────────────────┤
│ [Go Back] [Manage Rules] │
└──────────────────────────┘
```

**Confirm Before Visit (First Time)**
```
┌──────────────────────────┐
│     ⚠ CONFIRM VISIT     │
├──────────────────────────┤
│ You're about to visit:   │
│ site.com                 │
│                          │
│ Rule: Confirm Before     │
│ (set by you on date)     │
│                          │
│ [Go Back] [Proceed Anyway]
│                          │
│ □ Don't ask again today  │
└──────────────────────────┘
```

**Interaction:**
- Hard block: `[Go Back]` closes overlay, `[Manage Rules]` opens options page
- Confirm: `[Proceed Anyway]` allows visit (for this session), optional checkbox to suppress for remainder of day
- Both: ESC key defaults to blocking (safe path is default)

**Primary Flows:**

**Flow 1: Add a New Rule**
1. User clicks `[+] Add Rule` in popup → popup closes
2. Options page opens with rule form focused
3. User enters site URL (e.g., `reddit.com`)
4. User selects rule type (Hard Block | Confirm Before)
5. User clicks `[Save]`
6. Form clears, rule appears in list with success toast

**Flow 2: Encounter a Confirm-Before Site (First Visit)**
1. User clicks link to `confirm-site.com` → navigation to confirm interstitial
2. Interstitial shows: site name, rule info, two buttons
3. User reads warning → clicks `[Proceed Anyway]`
4. Site loads normally
5. Optional: user checks "Don't ask again today"

**Flow 3: Hard Block Scenario**
1. User clicks link to `blocked-site.com` → navigation to hard-block interstitial
2. Interstitial shows: "ACCESS DENIED" + rule info
3. User clicks `[Go Back]` → returns to previous page
4. User can edit/remove rule via `[Manage Rules]` if needed

**Flow 4: Temporary Suspension**
1. User clicks `⏸ Suspend (1 hr)` in popup
2. Inline confirmation appears: "Suspend rules for 1 hour?" + buttons `[Yes]` `[Cancel]`
3. User clicks `[Yes]`
4. Popup updates: shows "Suspended — 59 min remaining" + Resume button
5. After 1 hour, rules auto-resume (no user action needed)

**Minimum UI Surface Set for First Build:**

1. **Popup.html** (~100 lines UI)
   - States: active, suspended, loading
   - Controls: Add, Suspend, Settings links

2. **Options.html** (~200 lines UI)
   - Rule list (read/delete actions only for MVP)
   - Rule add form (new rules only; edit deferred to phase 2)
   - Suspension status display

3. **Blocked.html** (~150 lines UI)
   - Hard block interstitial
   - Confirm-before interstitial
   - Styling to feel intentional, not punitive

4. **Shared CSS** (~100 lines)
   - Blockr brand colors
   - Typography hierarchy
   - Interaction feedback
   - Accessibility support

**Total: ~550 lines of UI code (HTML + CSS combined)**

---

---

### 2026-05-22T12:16:03.885-07:00: Navigation plumbing scaffold

**By:** Link

**What:**
- Established the MV3 scaffold with `@crxjs/vite-plugin`, a module service worker, explicit `storage`, `webNavigation`, and `tabs` permissions, and `http`/`https` host permissions.
- Wired `chrome.webNavigation.onBeforeNavigate` to a background-owned decision flow: suspension check → rule lookup stub → redirect to `blocked.html` or `confirm.html`.
- Added a tab-scoped proceed bypass in `chrome.storage.session` so confirm interstitials can hand control back to the target URL without relying on in-memory worker state.

**Why:**
- The service worker can terminate between events, so ephemeral confirm state needs a storage-backed handoff rather than a process-local map.
- Keeping interstitial actions behind runtime messages gives Trinity stable page contracts while preserving Link-owned event flow in the background.
- `tabs` is included deliberately because the background owns navigation away from interstitials (`goBack` / fallback redirect) and direct tab URL replacement.

---

### 2026-05-22T12:16:03.885-07:00: Slice 1 UI surfaces and scope boundaries

**By:** Trinity

**Topic:** Slice 1 UI surfaces and scope boundaries

**Decision**

- The popup stays lightweight in Slice 1: quick counts, rule preview, Add Rule, and Manage Rules.
- The options page owns the real rule-management flow: add, read, and delete against the shared `rules` storage contract.
- Confirm and blocked pages use a safe-path-first layout where Go Back is primary and Escape also blocks by default.
- Temporary suspension remains deferred until the shared suspension contract is ready for a clean user-facing control.

**Why**

This keeps the safest action easiest under stress, gives Jeremy a real add-rule flow immediately, and avoids Trinity inventing separate rule semantics outside Cypher's shared contract work.

---

### 2026-05-22T12:16:03.885-07:00: Hostname normalization and precedence

**By:** Cypher

**What**

- Slice 1 website rules are stored as normalized hostnames, not as full URLs.
- Normalization accepts either a bare hostname or an `http(s)` URL, lowercases the hostname, strips a single leading `www.`, and ignores path/query/hash when producing the stored key.
- A rule matches the exact hostname or any deeper subdomain. If multiple rules match, the longest hostname wins.
- If a new rule normalizes to an existing hostname, Blockr rejects the duplicate and requires delete + re-add to change behavior.
- Suspension state is modeled as `{ suspendedAt, suspendedUntil }` in `chrome.storage.local`; expired or obviously corrupt future-start values are treated as inactive.

**Why**

- Hostname-only keys make `reddit.com`, `https://reddit.com/r/typescript`, and `https://www.reddit.com/` collapse to one explicit rule target instead of silently diverging.
- Longest-hostname precedence gives us deterministic subdomain behavior now and leaves room for more specific rules later without adding a separate priority system in Slice 1.
- Rejecting duplicates keeps conflict handling boring and inspectable while the UI is still MVP-grade.
---
date: "2026-05-22T12:16:03.885-07:00"
by: "Cypher"
category: "rule-behavior"
status: "proposed"
artifact: "Confirm bypass lifecycle"
---

# Confirm bypass must settle once, not linger by hostname TTL

## Decision

- The confirm interstitial's proceed bypass remains tab-scoped and keyed by normalized hostname.
- The bypass may survive same-host canonical redirects inside the immediate navigation chain.
- The bypass must be cleared as soon as that top-level navigation settles (`onCommitted`) or fails (`onErrorOccurred`).
- Reload, manual re-entry, or other later visits on the same hostname must show the confirm interstitial again.

## Why

- This preserves the intended one-time confirm semantics from Slice 1 without breaking `www` ↔ bare-host redirect handling.
- A pure hostname TTL is too permissive because it turns one explicit proceed click into a reusable same-host allowance window.

---

---
date: "2026-05-22T12:16:03.885-07:00"
by: "Switch"
category: "review-verdict"
status: "rejected"
artifact: "Slice 1 implementation"
---

# Reject: confirm bypass is reusable instead of one-shot

`npm run check` passed, but the implementation still fails a core reviewer gate.

## Defect

- `src/background/service-worker.ts` sets a pending bypass in `chrome.storage.session` when the user clicks **Proceed anyway**.
- `consumePendingBypass()` returns `true` on a hostname match but does **not** remove that stored bypass on the success path.
- Result: the same tab can reload or re-enter the same hostname for roughly 15 seconds without seeing the confirm interstitial again.

## Why this fails Slice 1

- It violates the explicit confirm expectation that blockr asks again on the next visit.
- It weakens the critical-risk gate around single-prompt semantics and makes the flow easier to bypass in normal browsing.

## Required revision owner

- **Cypher** must revise this artifact.
- **Link** is locked out of the revision cycle for the navigation-listener defect because Link owns the original interception implementation.

---

---
date: 2026-05-22T12:16:03.885-07:00
by: Switch
topic: confirm-before bypass re-review
status: approved
---

# Decision

Approve the revised confirm-before behavior for this artifact.

## Why

- The proceed bypass in `src/background/service-worker.ts` is still tab-scoped and same-host-only, but it now clears when the allowed navigation settles (`webNavigation.onCommitted`) or fails (`webNavigation.onErrorOccurred`).
- `hasPendingBypass()` still removes expired, malformed, and hostname-mismatch records before they can be reused.
- That combination closes the previously rejected path where reload or same-tab re-entry could reuse a "Proceed anyway" click for about 15 seconds.

## Evidence

- Reviewed: `src/background/service-worker.ts`, `src/background/policy-gateway.ts`, `src/shared/interstitial.ts`, `src/shared/messages.ts`
- Acceptance/risk references: `.squad/switch-mvp-acceptance.md`, `.squad/switch-critical-risks.md`
- Verification: `npm run check` passed (`tsc --noEmit` + `vite build`)

---
## Governance

- All meaningful changes require team consensus
- Document architectural decisions here
- Keep history focused on work, decisions focused on direction
---
date: "2026-05-22T15:21:35.689-07:00"
by: "Link"
category: "documentation"
status: "completed"
artifact: "README.md"
---

# Added comprehensive README for developer onboarding

## Decision

Created `README.md` at the repo root documenting:
1. Project purpose and value proposition (hard block + confirm interstitials)
2. Quick-start instructions (install deps, check, load unpacked)
3. Development workflow (dev server, build, test)
4. Full repo structure with entry point descriptions
5. Architecture overview (navigation flow, storage, hostname matching)
6. Troubleshooting guide

## Why

New contributors and external reviewers need a single source of truth for:
- What blockr does and why
- How to get from a fresh clone to a loaded extension in Edge
- Where to find specific extension features (service worker, pages, storage)
- How the navigation interception and confirmation flow works

The README is accurate to the current codebase (Slice 1 foundation + confirmed build output).

## Scope

- Documented entry points: service worker, popup, options, blocked/confirm interstitials
- Documented storage targets: `chrome.storage.sync` (rules), `chrome.storage.local` (suspension), `chrome.storage.session` (bypasses)
- Documented build commands verified against `package.json`
- Documented minimal Chrome version (114) and Node.js prereq (18+)

Not included:
- Slice 2 features (suspension UI, edit rules, dark mode) — deferred per `.squad/decisions.md`
- Test commands (no test runner shipped in Slice 1)
- Contribution workflow details (defer to squad conventions doc)

## Verification

- Ran `npm run check` successfully (typecheck + vite build)
- Verified all command examples against package.json
- Verified manifest version and permissions
- Verified directory structure matches current state

---

### 2026-05-22T15:40:59.534-07:00: User directive

**By:** Jeremy Wenzel (via Copilot)

**What:** Tighten active rule rows, add filtering and search for active rules, move add-rule choices to the sides instead of stacked radios, remove confusing temporary suspension copy, and add popup suspension controls with a default 5-minute timer selectable in 5-minute increments up to 1 hour.

**Why:** User request — captured for team memory

---

### 2026-05-22T15:40:59.534-07:00: Rules UX refinement contract

**By:** Morpheus

**What:**
- Fast review: the active-rule rows are visually tall because each item spends a full line on metadata, uses generous card padding, and isolates the delete action in its own block. The add-rule behavior cards also make the radio control feel detached because it sits above the label content instead of beside it.
- Contract for the options page:
  1. Add a local controls bar above Active rules with a search field plus a three-state filter (`All`, `Hard block`, `Confirm first`).
  2. Search is local-only and hostname-oriented: it must accept a fragment, hostname, or full URL; normalize by trimming, lowercasing, stripping a leading scheme, and stripping one leading `www.` before matching.
  3. Filtering and search only affect rendering in the options page. They do not write to storage, change rule order, or involve background logic.
  4. Active-rule rows become compact: hostname stays primary, the rule-type pill stays inline, created date stays muted/secondary, and delete remains the only row action in this pass.
  5. Add-rule behavior choices stay radio-backed, but the two cards move to a side-by-side layout on desktop with the radio aligned on the left side of each card. They may stack again on narrow mobile widths.
  6. Remove the stale caption about temporary suspension from the options page. Suspension now lives in the popup, so the options copy should stop advertising a deferral.
- Contract for popup suspension:
  1. Popup gets timed suspension controls in 5-minute increments from 5 through 60, defaulting to 5 minutes.
  2. Normal popup state shows the duration picker and a `Suspend rules` action.
  3. Suspended popup state shows that rules are paused, surfaces remaining whole minutes, and offers `Resume now`.
  4. No seconds countdown, no per-site suspension, and no sync-backed suspension. Timer state remains device-local.
- Parallel split:
  - **Trinity:** `src/pages/options.ts`, `src/pages/popup.ts`, `src/styles/surfaces.css` — dense rows, filter/search UI, add-rule layout cleanup, copy cleanup, popup control rendering.
  - **Cypher:** `src/shared/rules.ts` — shared duration options, tolerant search-query normalization helper, remaining-time helpers, and storage-safe suspension parsing.
  - **Link:** `src/shared/messages.ts`, `src/background/policy-gateway.ts`, `src/background/service-worker.ts` — runtime message contract for popup suspension (`suspension/get-state`, `suspension/start`, `suspension/clear`) and background handling.
- Working note: the requested source files were not present inside the dedicated worktree snapshot, so this review was anchored to the current repo-root source files with the same paths. No production code was changed in this pass.

**Why:**
This keeps the options experience fast and boring: search/filter stay local, rule rows get denser without adding new behaviors, and the popup becomes the only place that talks about temporary suspension. The file split is deliberate so Trinity, Cypher, and Link can work in parallel with minimal merge overlap while keeping timer authority auditable in storage and background code.

---

### 2026-05-22T15:40:59.534-07:00: Popup suspension runtime ownership

**By:** Link

**What:**
- Popup suspension now goes through narrow runtime messages: `suspension/get-state`, `suspension/set`, and `suspension/clear`.
- The background worker validates popup durations in 5-minute steps from 5 to 60, returns the normalized suspension state, and clears expired suspension before responding.
- The popup refreshes on `chrome.storage.onChanged` for `local.suspension` and `sync.rules` so the timer and rule preview stay coherent while the popup is open.

**Why:**
- This keeps pause mutations owned by `src/background/service-worker.ts` instead of spreading browser-side writes across popup code.
- Storage-backed refreshes keep MV3 behavior deterministic across tabs and popup instances without depending on service-worker memory.

---

### 2026-05-22T15:40:59.534-07:00: Trinity decision — popup suspension and rule filters

**By:** Trinity

**Decision**

Keep temporary suspension controls in the popup for this pass, and use the options page for dense rule management only: compact rows, behavior filters, and hostname-aware search.

**Why**

- The popup is the fastest place to pause blocking under stress.
- The shared contract already supports suspension timing without adding new options-page storage semantics.
- Search and filter work best when they align with shared hostname matching, including parent-domain rules that apply to pasted subdomain URLs.

**UI implications**

- Options removes the deferred-suspension note and keeps attention on durable rule management.
- Popup exposes a clear duration picker in 5-minute steps from 5 to 60, plus resume-now while paused.
- Countdown text stays separate from live announcements so assistive tech is not spammed every second.
