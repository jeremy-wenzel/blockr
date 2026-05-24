---
name: "hostname-rule-normalization"
description: "Store website rules as normalized hostnames with explicit precedence"
domain: "browser-extension"
confidence: "medium"
source: "earned"
---

## Context
Use this when a browser extension needs deterministic website rules but the product only needs site-level matching, not full URL pattern syntax.

## Pattern
1. Accept either a bare hostname or an `http(s)` URL from the user.
2. Parse with `URL`, lowercase the hostname, strip a single leading `www.`, and ignore path/query/hash when computing the stored key.
3. Persist rules by normalized hostname so duplicates are explicit instead of hidden.
4. Match exact hostnames first, then allow subdomain suffix matches with a dot boundary.
5. Sort candidate rules by hostname length descending so the most specific hostname wins.
6. Keep temporary suspension state separate in local storage as `{ suspendedAt, suspendedUntil }` and treat expired or future-corrupt values as inactive.
7. For options-page search, normalize the query with the same lowercase/scheme/`www.` cleanup but tolerate partial hostname fragments, then do substring matching against stored hostnames.

## Why it helps
- Users type messy inputs; hostname normalization turns them into one inspectable key.
- Longest-match precedence is simple enough to debug and flexible enough for later subdomain-specific rules.
- Separating suspension from sync-backed rules keeps temporary bypass state device-local and disposable.
- Search feels consistent when pasted URLs, hostnames, and fragments all collapse toward the same visible hostname.

## Anti-patterns
- Storing full input strings as the only matching key
- Letting `reddit.com` and `https://www.reddit.com/` create separate rules
- Using ambiguous first-match array order without defining specificity
- Syncing suspension timers across devices
- Treating rule search as a raw exact match against the user's unnormalized string
