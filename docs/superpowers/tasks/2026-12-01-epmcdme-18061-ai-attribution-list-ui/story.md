---
schema_version: 1
id: ai-attribution-list-ui
parent: 2026-11-25-ai-attribution-projects-list
repository: codemie-ui
depends_on: [ai-attribution-list-api]
---
# AI Attribution column and filter in the Project Management list — Story

**Date**: 2026-11-25
**Status**: Approved
**Ticket**: EPMCDME-18061 (sub-task of EPMCDME-17826)
**Parent**: ../../story.md
**Feature**: ai-attribution-projects-list

---

## Context

- The Project Management list (Settings › Administration › Projects) does not show the project's AI Attribution status (the per-project CLI Analytics setting). It is visible only after opening a project.
- The list data already carries the status, but only for viewers allowed to see it; for others it is absent, and the product treats "absent" as "not visible to you", never as "Disabled".
- The list already has filters (search, cost center, assigned budgets) that persist between visits, return the list to its first page when changed, and share one "Clear All" that resets only the search.
- An empty list shows a generic message ("No data available"). The list exists only when user management is enabled.

---

## Complexity

**Size**: S (14/36) · **Recommended flow**: sdlc-light

One page with precedents for both the column and the filter; the care is in showing "N/A" for hidden statuses and in the existing re-fetch wiring.

---

## Story

**As a** platform or project administrator managing projects, **I want** to see each project's AI Attribution status in the list and to narrow the list to projects with AI Attribution enabled, **so that** I can find them quickly without opening every project.

---

## Background

Administrators who need to know where AI Attribution is switched on open projects one by one. The list is where they already work, and the status is already known to the system.

---

## Acceptance Criteria

- [ ] AC1: Given I can see the AI Attribution status of a project, when the list is shown, then its row displays Enabled or Disabled.
- [ ] AC2: Given I am not allowed to see the status of a project, when the list is shown, then its row shows "N/A" with a tooltip "You don't have access to this setting", never "Disabled".
- [ ] AC2a: Given I can see the status on no project (a plain member or an auditor), when the list is shown, then neither the AI Attribution column nor the filter is shown, and the filter is not sent to the API even if a value was stored. A project admin keeps both and sees "N/A" only on projects they do not administer.
- [ ] AC3: Given the list has several pages, when I apply the AI Attribution enabled filter, then the list shows only projects with the status Enabled from all pages, starts from the first page, and its totals and page count match.
- [ ] AC4: Given the filter is applied, when I clear it, then the full list returns without an AI Attribution restriction, from the first page.
- [ ] AC5: Given a project's setting was changed, when the list is refreshed, then the displayed status and the filtered result show the current setting.
- [ ] AC6: Given no project matches the filter, when I apply it, then the list shows its empty-results state instead of a table.
- [ ] AC7: Given a search text or another filter is applied, when I apply the AI Attribution enabled filter, then the result satisfies all of them together.
- [ ] AC8: Given I leave the page with the filter applied, when I come back, then the filter is still applied, as it is for the other list filters.
- [ ] AC9: Given the `features:cliAnalytics` feature flag is off, when the list is shown, then neither the AI Attribution column nor the filter is shown, and the filter is not sent to the API even if a value was stored.
- [ ] AC10: Given the new column is added, when the list is shown on desktop and in the card layout, then it fits without horizontal scroll.

---

## Out of Scope

- NG1: Changing the AI Attribution setting from the list.
- NG2: A filter for projects with AI Attribution disabled or a three-way choice.
- NG3: Changing who may see the status of a project.
- NG4: The Python SDK and its test harness.
- NG5: Server-side filtering itself; it comes from the API story and this story starts after it.

---

## Decisions

- D1: Which setting is "AI Attribution"? → The per-project CLI Analytics setting, labelled "AI Attribution" in the list as the ticket does — user (parent D1)
- D2: What is shown where the viewer may not see the status? → "N/A" with the tooltip "You don't have access to this setting" (changed from "—" by the user), and the filter does not count those projects — user (parent D2)
- D3: How is the filter cleared? → By choosing "All projects" again, like the assigned-budgets filter — proposed by PO: parent D4
- D4: What does the empty result look like? → The list's existing empty message — proposed by PO: parent D5
- D5: Is the filter remembered between visits? → Yes, like the other filters of this list — proposed by PO: it mirrors the neighbouring filters in the same list (technical-analysis §2 UI filter pattern)
- D6: Do the column and filter follow the `features:cliAnalytics` flag? → Yes. `features:cliAnalytics` is the AI Attribution feature switch (it gates the Analytics tab). When it is off, the column and the filter are not shown, and the filter is not sent to the API even if a value was stored. Read it with `useFeatureFlag(FEATURE_FLAGS.CLI_ANALYTICS)` as the Analytics page does; no role gating on top — user (changed from "always shown" after the user found the flag is the AI Attribution feature switch)
- D9: Who sees the column and filter? → Admins, maintainers and users who administer at least one project (`canViewAiAttribution`), mirroring the backend read scope (`cli_analytics_policy.view_scope`); auditors and plain members see neither, instead of a column of "N/A" — user (reviewer feedback: N/A for everyone without access is poor UX)
- D7: Where is the control placed? → Outside `isBudgetManagementEnabled`, shown to everyone who sees the list while the D6 flag is on; a filtered result means visible-status projects only — proposed by PO: architecture review AR-1, parent D2
- D8: API parameter and call shape → the backend parameter is `cli_analytics_enabled=true` (EPMCDME-18060 D6, confirmed by the user); the store takes it in an options object, not a ninth positional parameter, and sends it only when on — proposed by PO: architecture review plan notes

---

## Open Questions

- None
