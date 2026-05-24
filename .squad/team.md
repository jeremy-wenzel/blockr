# Squad Team

> Microsoft Edge website-blocking extension with confirmable sites, hard blocks, and temporary suspension.

## Coordinator

| Name | Role | Notes |
|------|------|-------|
| Squad | Coordinator | Routes work, enforces handoffs and reviewer gates. |

## Members

| Name | Role | Charter | Status |
|------|------|---------|--------|
| Morpheus | Lead | `.squad/agents/morpheus/charter.md` | ✅ Active |
| Trinity | UI Dev | `.squad/agents/trinity/charter.md` | ✅ Active |
| Link | Extension Dev | `.squad/agents/link/charter.md` | ✅ Active |
| Cypher | Rules & Storage | `.squad/agents/cypher/charter.md` | ✅ Active |
| Switch | Tester | `.squad/agents/switch/charter.md` | ✅ Active |
| Scribe | Session Logger | `.squad/agents/scribe/charter.md` | 📋 Silent |
| Ralph | Work Monitor | — | 🔄 Monitor |

## Coding Agent

<!-- copilot-auto-assign: false -->

| Name | Role | Charter | Status |
|------|------|---------|--------|
| @copilot | Coding Agent | — | 🤖 Coding Agent |

### Capabilities

**🟢 Good fit — auto-route when enabled:**
- Bug fixes with clear reproduction steps
- Test coverage and small isolated features
- Boilerplate, scaffolding, and documentation updates

**🟡 Needs review — route to @copilot but flag for squad member PR review:**
- Medium features with clear acceptance criteria
- Refactoring with established patterns and test coverage

**🔴 Not suitable — route to squad member instead:**
- Architecture decisions and ambiguous requirements
- Security-critical or multi-surface extension behavior
- Cross-cutting work that needs team coordination

## Project Context

- **Project:** blockr
- **Owner:** Jeremy Wenzel
- **Stack:** Microsoft Edge browser extension stack (tooling and language still TBD)
- **Description:** Blocks configured sites, either outright or behind a confirmation step, with temporary suspension support.
- **Created:** 2026-05-22T12:06:45.372-07:00
