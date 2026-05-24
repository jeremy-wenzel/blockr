---
name: "popup-suspension-runtime-sync"
description: "Keep popup-controlled suspension background-owned and storage-coherent"
domain: "browser-extension"
confidence: "medium"
source: "earned"
---

## Context

Use this when an extension popup or internal page needs to change suspension state that the background worker also reads during navigation interception.

## Pattern

1. Let the UI send narrow runtime messages for suspension read, set, and clear operations.
2. Validate allowed popup durations in the background before mutating storage.
3. Return normalized suspension state from the background, and clear expired state there before responding.
4. Have the popup refresh on `chrome.storage.onChanged` for the relevant local and sync keys while it is open.
5. Keep navigation interception reading the same background-owned suspension helper so all tabs observe one contract.

## Why it helps

- MV3 workers should own browser-side mutations instead of each surface writing storage directly.
- Storage-backed refreshes keep open popups and tabs coherent without relying on worker-global memory.
- Narrow runtime contracts make suspension flow easier to debug than scattered storage writes.

## Anti-patterns

- Writing popup suspension state directly from UI code while the background worker separately interprets it.
- Letting popup duration options drift from the background validator.
- Assuming an open popup will stay fresh without listening for storage changes.
