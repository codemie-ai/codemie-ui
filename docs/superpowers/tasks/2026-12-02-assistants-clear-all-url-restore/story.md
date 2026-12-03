# Assistants list: Clear all must not restore filters in the URL — Story

**Date**: 2026-12-02
**Status**: Approved
**Architecture review**: intent, 2026-12-02, 8269aed9fc9c
**Ticket**: EPMCDME-18258 (Sub-Bug of EPMCDME-15629; found while testing EPMCDME-16492, MR !2285)

---

## Context

- On the Assistants list, "Clear all" in the Filters sidebar empties the filters, the filter chips and the list request. The address bar loses the filter parameters at once, but about half a second later, when the list response arrives, the old parameters are written back. The URL and the list then disagree.
- The late write comes from the Assistants list's own page-number sync, which rebuilds the whole address from an older copy of the address after each list load. Any parameter present in that older copy comes back, so the defect is not specific to the MCP filter.
- The same behaviour was seen when opening Assistants from Projects management (project filter), so it existed before the MCP usage-count work (EPMCDME-15629 / EPMCDME-16492). The MCP drill-down only made it visible.
- The Skills and Workflows lists do not rewrite the address after a load and are not affected.
- The Templates tab of the Assistants list has a similar page-number sync, but it runs only on a page change, never after a filter change. The ticket does not report it and it was not reproduced, so it is left out of this story (see D2).
- The cause of the MCP case is supported by reading the code and is not yet reproduced in a browser. The project-filter case was observed by the user with the same symptom (see D4); its code path was not traced separately.

---

## Complexity

**Size**: M (15/36) · **Recommended flow**: sdlc-standard

One post-load address writer (the main list) is in scope, and the live-location read already exists in the hook, but the render-versus-navigation ordering is unverified in a browser and the saved-filters restore path is a second, untraced writer.

---

## Story

**As an** admin or user browsing the Assistants list, **I want** the address bar to always match the filters I have applied or cleared, **so that** reloading the page or sharing the link shows the same list I am looking at.

---

## Background

After a drill-down from MCP management or Projects management, a user who clears the filters sees an unfiltered list, but the address still carries the old filter. Reloading the page or sending the link silently re-applies it, so the user sees a shorter list than expected. It was reported as EPMCDME-18258 during testing of EPMCDME-15629 and blocks the sign-off of the "clearing the MCP filter restores the list" criterion (AC-105).

---

## Acceptance Criteria

- [ ] AC1: Given the Assistants list was opened from the MCP management counter with an MCP filter applied, when the user clicks "Clear all" and waits at least 2 seconds, then the address contains no `mcp_config_ids` parameter and the list stays unfiltered.
- [ ] AC2: Given the Assistants list was opened from Projects management with a project filter applied, when the user clicks "Clear all" and waits at least 2 seconds, then the address contains no project parameter and the list stays unfiltered.
- [ ] AC3: Given an MCP filter is applied, when the user removes the MCP server in the "MCP servers" filter, then the address no longer contains `mcp_config_ids` after the list reloads.
- [ ] AC4: Given the filters were cleared as in AC1 or AC2, when the user reloads the page, then the list is still unfiltered.
- [ ] AC5: Given a filter is applied and the user is on page 2 or has changed the page size, when the list loads, then the address keeps the filter, the page number and the page size as before.
- [ ] AC6: Given a list request is still running, when the user clears the filters, then no response of an earlier request writes the cleared filters back into the address.
- [ ] AC7: Given the Templates tab, when the user changes the page or the page size, then it behaves as before this change.
- [ ] AC8: Given the Skills and Workflows lists, when the user clears the filters, then their behaviour is unchanged.

---

## Out of Scope

- NG1: Changes to the MCP usage counts, the MCP filter or the MCP management page (EPMCDME-15629 / EPMCDME-16492).
- NG2: Changes to the Skills and Workflows lists.
- NG3: Changing which filters are saved between visits.
- NG5: Changes to the Templates tab of the Assistants list. The ticket does not report it; if it shows the same symptom later, it gets its own ticket.
- NG4: Updating the automated UI test in the test harness (the `xfail` on the Assistants "count badge opens list filtered by the MCP server" case); a follow-up for the QA owner once the fix ships.

---

## Decisions

- D1: Is this caused by the MCP feature? → No. The same behaviour was seen when opening Assistants from Projects management, so it is pre-existing and the fix is generic to the Assistants list — user (observation in the conversation of 2026-12-02), documented in a comment on EPMCDME-18258. See D4.
- D2: Does the fix cover the Templates tab? → No. The ticket does not mention it, its address write runs only on a page change and not after a filter change, and it was not reproduced (AC7 keeps it unchanged, NG5) — user (conversation of 2026-12-02). This replaces the earlier decision to cover it.
- D3: Who owns the address after a list load? → The page number and page size stay written after the load, but are merged into the address as it is at that moment, so a clear made during the load is never undone — proposed by PO: architecture review (two writers on one query, no owner named).
- D4: When Assistants is opened from Projects management (`?project=<name>`) and the user clears the filters, does the address come back too? → Yes, the same as for the MCP filter: the parameter disappears, then returns after a short time, leaving empty filters and an address that still holds the original parameter — user (observation in the conversation of 2026-12-02). This supports the shared cause; the saved-filters restore is not assumed to take part, and the browser check of AC2 still confirms it.

---

## Open Questions

- None
