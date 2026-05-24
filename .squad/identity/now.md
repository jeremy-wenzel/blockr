---
updated_at: 2026-05-22T15:40:59.534-07:00
focus_area: Rules UX refinement and suspension timer
active_issues: []
---

# What We're Focused On

Slice 1 shipped. The next active pass is options UX refinement plus popup-driven suspension control.

**Stack:** TypeScript + Vite + `@crxjs/vite-plugin` + MV3. No UI framework.

**Current goals:**
- Make active rules denser and easier to scan
- Add rule-type filters and text search
- Improve add-rule layout
- Add popup-controlled timed suspension (5-minute increments, 5 to 60 minutes)

**Needs coordination across:** Trinity (UI), Cypher (suspension state), Link (popup/background message wiring), Switch (acceptance updates)
