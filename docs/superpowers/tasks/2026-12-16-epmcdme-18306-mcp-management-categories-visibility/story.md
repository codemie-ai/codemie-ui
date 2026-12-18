# MCP management table: shared badges for Categories, Visibility and Status — Story

**Date**: 2026-12-16
**Status**: Approved
**Architecture review**: intent, 2026-12-16, 57d733b98b3b
**Ticket**: EPMCDME-18306

---

## Context

- The MCP management table (Settings, Administration, MCP management) draws the Categories, Visibility and Status cells with its own rectangular badges (small corner radius, 12px text, per-value colours) in its column renderers. Categories are blue, Public is amber, Active is green, Inactive and Private are grey.
- The Datasources Status tag is a fully rounded pill with a coloured dot, uppercase 10px semibold text. It is built for indexing states (Queued, Fetching, Processing, Completed, Error) and cannot show Active/Inactive.
- A generic status pill with the same shape and colours already exists and is used in other admin tables (Users, Models). It is bold where the Datasources tag is semibold. Two copies of this component exist in the code base, and only one accepts extra styling.
- Datasources has no Public/Private pill. Its Shared column shows plain text Yes/No. The ticket's expectation "Visibility is shown the same way as on Datasources" has no visual to copy.
- The "standard category badge" named in the ticket exists as a component but is not used on any page. Datasources has no categories. The MCP marketplace card and the MCP details panel have their own, different category chips.
- No test covers the three MCP badge cells today.

---

## Complexity

**Size**: S (11/36) · **Recommended flow**: sdlc-light

Three renderers in one module plus one additive optional property on the shared status pill; single UI layer, patterns exist, all decisions closed (D1-D6).

---

## Story

**As an** administrator managing MCP servers, **I want** the Categories, Visibility and Status cells of the MCP table to look like the badges on the other list pages **so that** the admin UI is consistent and states are read at a glance.

---

## Background

The MCP management page was built with its own badge styling, so it looks different from Datasources and the other admin tables. Administrators who move between these pages see the same kinds of states (active, shared, category) in different shapes and colours. Aligning them removes the visual noise and reuses the shared components, so future theme changes apply to this page too.

---

## Acceptance Criteria

- [ ] AC1: Given the MCP management table with servers, when I look at the Status column, then Active is a fully rounded pill with a coloured dot and uppercase 10px semibold text, in the same success colours as the Completed tag on Datasources, and Inactive is the same pill in the neutral (not started) colours.
- [ ] AC2: Given a public and a private server, when I look at the Visibility column, then Public is shown as the same pill shape without a dot in the amber (pending) colours and Private as the same pill in the neutral colours, with the labels "Public" and "Private" in uppercase.
- [ ] AC3: Given a server with categories, when I look at the Categories column, then each category is shown with the shared category badge component, the badges wrap onto further lines inside the column and no blue in-progress chip styling remains.
- [ ] AC4: Given the table in light and in dark theme, when I compare Active/Inactive with the Completed/neutral tags on Datasources, then colours, shape, text size and weight match in both themes.
- [ ] AC5: Given the column renderers of the MCP table, when the change is complete, then the Categories, Visibility and Status cells contain no ad-hoc badge styling (own padding, radius, border and colour classes); they use shared badge components only.
- [ ] AC6: Given a server without categories, when the table renders, then the Categories cell is empty and shows no placeholder badge or stray spacing.
- [ ] AC7: Given a page of servers (the largest page size offered), when a screen reader walks the table, then the status and visibility pills are not announced as live updates on every row, and their text (Active, Inactive, Public, Private) stays readable to the screen reader.
- [ ] AC8: Given the new cells, when the table is narrower or the longest values are shown (Inactive, Private), then the pills stay on one line and do not overflow or overlap neighbouring columns.
- [ ] AC9: Given the change, when the unit tests run, then the three cells (Active/Inactive, Public/Private, categories incl. none) have tests, and the other MCP management tests still pass.

---

## Out of Scope

- NG1: Changing the look or behaviour of the shared StatusBadge, SkillCategoryBadge or DataSourceStatus components, or merging the two StatusBadge copies. One additive optional property on the directory StatusBadge (default unchanged, for example to switch off the live-region role) is allowed, with a test; it is the only change to a shared component.
- NG2: The category chips of the MCP marketplace card and the Active/Inactive text in the MCP details panel; they stay as they are.
- NG3: Adding a Public/Private pill to Datasources or other pages.
- NG4: Column order, widths, sorting or any data change in the MCP table.

---

## Decisions

- D1: Visibility look, since Datasources shows plain Yes/No and has no pill → shared pill without a dot: Public in amber (pending colours), Private in neutral colours — user
- D2: Status component, since the Datasources tag only knows indexing states → reuse the shared generic status pill with the semibold weight override so it matches the Datasources tag — proposed by PO: the Datasources tag cannot show Active/Inactive; the shared pill has the same colours and size (technical analysis, section 2)
- D3: Category badge → the shared category badge component named in the ticket, even though it is not used elsewhere yet — proposed by PO: the ticket names it explicitly; the developer checks how it looks next to the pills
- D4: Which StatusBadge copy to use and how to avoid a live region per row → use the directory copy, imported by its full path `@/components/StatusBadge/StatusBadge` (it accepts extra styling); the developer may add one optional, default-unchanged property to switch off the live-region role (NG1, AC7); the exact mechanism is left to the developer — proposed by PO: architecture review (AR-1)
- D6: Look of the category badge, which has no use in the app yet → the badge named in the ticket is the intended look (requester's own wording); the developer attaches a light and dark theme screenshot to the MR for the reviewer. The chips on the MCP card and details panel stay unchanged (NG2); aligning them is a separate follow-up for the team, not part of this story — proposed by PO: architecture review (AR-2)
- D5: Reference page for AC4 → the Datasources Status column for colours, shape and text; there is no reference for Public/Private, so AC2 follows D1 — proposed by PO: technical analysis

---

## Open Questions

- None

---

## Sources

- Jira EPMCDME-18306 (description and acceptance criteria)
- technical-analysis.md (this folder)
- Platform wiki: knowledge/capabilities/mcp-servers.md searched, no UI badge rules found
