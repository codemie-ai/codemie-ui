# Smart Tool Upgrade (UI) — Spec

**Date**: 2026-10-21
**Status**: Approved
**Ticket**: EPMCDME-9163 (https://jiraeu.epam.com/browse/EPMCDME-9163)
**Parent epic**: EPMCDME-13289
**Scope of this spec**: the UI side (codemie-ui). Backend behaviour is referenced only where the UI must reflect it.

---

## Context

- The assistant model already carries a per-assistant Smart Tools flag (`smart_tool_selection_enabled`); it is saved with the assistant and returned when the assistant is loaded.
- The assistant form has a tools configuration area where users manually pick toolkits, tools, MCP servers, plugin tools and auto-credential lookups, with legacy selection limits.
- The Assistant details page has a right-side info bar. Before this ticket it did not show whether Smart Tools is on.
- Backend (per ticket comments): with Smart Tools ON the system searches all available tools per request, but narrowing is a no-op when the assistant has fewer tools than the backend threshold, and a global backend switch must be enabled for any selection to occur.
- Chat-level dynamic tools (for example Web Search) are separate request-time toggles in the chat UI and are not part of the assistant form.
- Sizing from the ticket's own assessment: L (22/36), backend and UI combined.

---

## Complexity

**Size**: L (22/36, combined backend + UI, from the ticket's assessment) · **Recommended flow**: sdlc-standard

UI-only slice is smaller; it touches the assistant form, the details sidebar and the Skill form copy.

---

## Story

**As an** assistant owner or viewer, **I want** to see and control whether Smart Tools is on for an assistant, and to be told that manual tool picks do not control the toolset when it is on, **so that** I understand how the assistant will choose tools and am not misled by selections that have no effect.

---

## Background

Smart Tools lets an assistant pick the relevant tools for each request instead of relying on a fixed manual selection. Without a visible indicator and clear form behaviour, users cannot tell which mode an assistant is in, and can spend effort on manual picks and limits that are ignored. The ticket asks the UI to make the state visible and to stop treating manual selection as authoritative while the mode is on, without changing anything when the mode is off.

---

## Acceptance Criteria

Visibility (Scenario 1)
- [ ] Given an assistant with Smart Tools ON, when the user opens its details page, then the right-side info bar clearly shows that Smart Tools is ON.
- [ ] Given an assistant with Smart Tools OFF (or the flag never set), when the user opens its details page, then the info bar shows Smart Tools as OFF (or not enabled) and never as ON.
- [ ] Given an existing assistant saved with Smart Tools ON, when the user opens it for editing, then the Smart Tools toggle in the form is already ON.

Control
- [ ] Given the assistant form, when the user switches the Smart Tools toggle ON or OFF and saves, then the new value is persisted and shown on the details page.

No tools limit (Scenario 2)
- [ ] Given Smart Tools is ON, when the user configures tools, then the legacy limit on the number of selectable tools is not applied.

Manual selection ignored (Scenario 3)
- [ ] Given Smart Tools is ON, when the user views the tools configuration, then manual tool controls (tool toggles, select-all, auto-lookup, MCP and plugin tool picks) cannot change the selection and the form states that manual picks do not control which tools are used.
- [ ] Given Smart Tools is ON, when the user attempts to change tools through any other entry point in the form (MCP tool selection, plugin toolkit picks), then the change is not applied.
- [ ] Given Smart Tools is ON, when the user picks or clears an integration on a tool that is already selected, then the integration is saved, but the tool list and the automatic-lookup decision do not change.
- [ ] Given Smart Tools is ON, when the user adds a new MCP server, then it defaults to using all of its tools and can be saved without picking tools.
- [ ] Given Smart Tools is ON for an assistant that has few tools, then the wording does not claim that tools are narrowed or chosen for every request.

Legacy unchanged (Scenario 4)
- [ ] Given Smart Tools is OFF, when the user configures tools, then manual selection, selection limits and auto-lookup behave exactly as before this change.
- [ ] Given a user turns Smart Tools ON and then OFF again without saving, when the form shows the manual controls, then they are editable again and the prior manual selection is intact.

Copy and quality
- [ ] Wherever the Smart Tools description appears (assistant form, Skill form), the copy is consistent with the behaviour above.
- [ ] The UI changes are covered by automated tests for each scenario above.

---

## Out of Scope

- Chat-level dynamic tool toggles such as Web Search: unchanged, stay enabled when the assistant has Smart Tools ON.
- Guaranteeing that a selected tool is actually invoked by the model (execution remains model-driven).
- Backend logic: flag handling, toolset composition, search and ranking, request routing, global enablement flag.
- Workflow step editors and admin tool cards (no Smart Tools awareness required by this ticket).
- User documentation and the end-to-end acceptance suite (tracked on the ticket, delivered separately).

---

## Decisions

- D1: Should chat-level tools (e.g. Web Search) be disabled when the assistant has Smart Tools ON? → No, leave unchanged — user.
- D2: Must Smart Tools ON guarantee a real tool invocation for web-extraction requests? → Out of scope for the UI spec; execution stays model-driven — user (backend runtime policy; the ticket's scenarios and criteria only cover composition and display; ticket comment 2 remains unanswered on the Jira side).
- D3: What happens to previous manual selections when Smart Tools is turned ON? → They are kept but inert, and become active again if the toggle is turned OFF — user (satisfies "no regression when OFF" without data loss; source: Scenario 4).

- D4: Should integration dropdowns stay editable while Smart Tools is ON? → Yes, like the Plugin panel; picks apply to already-selected tools without recording an automatic-lookup decision — user.
- D5: How does a new MCP server behave in Smart mode, where tool picks are frozen? → It defaults to "use all tools" so it can be saved — user.

---

## Open Questions

- None

---

## Sources

- Jira EPMCDME-9163 description and comments (read 2026-10-21)
- Related: EPMCDME-8870 (Smart Tool Selection Mechanism for Assistants)
- Branch artifacts consulted for context only: `docs/superpowers/tasks/2026-10-13-smart-tool-upgrade-frontend/`, `docs/superpowers/tasks/2026-10-21-smart-tools-backend-ui-gap/`
