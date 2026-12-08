# Projects Users Badge Clipping Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Users column badges in Settings > Administration > Projects management fully visible, with no clipping by the Actions column.

**Architecture:** Layout-only fix. The table is `table-fixed` (`ProjectsManagementFull.tsx:773`), so header `headClassNames` set column widths and browsers ignore `min-width` on cells. The badge is `w-[68px]` and header and body cells add `px-4` each side (32px), so the Users column needs at least 100px. Percentages like 7-8% give about 77-88px at a 1100px table and still clip. Set Users to a fixed pixel width (e.g. `w-[100px]`) and leave `ResourceCounterBadge.tsx` and `Table.tsx` untouched.

**Tech Stack:** React 18, TypeScript, Tailwind, shared `Table` component.

**Spec:** None (inline requirements, EPMCDME-17864). Technical analysis: `technical-analysis.md` in this directory.

Commit per task using the repository's existing convention. Commit subject: `EPMCDME-17864: Fix user count badge clipping in projects table`. Do not stage `.codemie/codemie-cli.config.json`.

## Acceptance criteria

- Users column badges (icon plus count) are fully visible and readable, with the icon visible in both light and dark themes.
- Users and Actions columns do not overlap, and badge content is not clipped.
- Name, Cost center, Budgets, Created, Assignments columns and the row controls render without regressions.

## Global Constraints

- Do not modify `ResourceCounterBadge.tsx` (used by Budgets, CostCenters, MCPResourceCounters, ProjectResourceCounters), `Table.tsx` or `user.svg`; change only the column width classes and the Users icon import.
- Verify with cost centers and budget management both on and off: locally both are off, which hides two columns and gives Users more width than in the ticket's environment.
- Do not use `min-w-*` on the column classes; it is ignored in `table-fixed`.
- Keep Users a fixed pixel width (at least 100px) so a new column cannot push it below 100px.
- EPMCDME-17826 adds an "AI Attribution" column to the same table and space is already short. Agree the Users/Actions widths with that ticket's owner before merge; whichever change lands second rebalances the percentages.
- Below `lg` (1024px) the table becomes cards (`useIsMobileLayout`, `Table.tsx:390-397`), so 1024px is the narrowest width the table renders.
- No new unit tests: jsdom has no layout. Existing `ProjectsManagementFull.*.test.tsx` must keep passing.

### Task 1: Reproduce and capture baseline

**Files:**
- Read: `src/pages/settings/administration/projectsManagement/ProjectsManagementFull.tsx:127-162`
- Write (not committed): `docmie-dev/tickets/EPMCDME-17864/repro.md` in the workspace root's local notes folder

Test-first: no — layout-only; jsdom cannot detect clipping, so evidence is browser screenshots.

- [ ] Follow `.ai-run/guides/testing/local-verification.md` to open Projects management in a browser. At 1024, 1280, 1440 and 1920px widths, screenshot the Users/Actions columns and note where the badge is clipped. Save findings and screenshots to `repro.md` in that folder. If clipping is not reproducible, stop and report instead of changing code.

### Task 2: Set fixed Users width and rebalance

**Files:**
- Modify: `src/pages/settings/administration/projectsManagement/ProjectsManagementFull.tsx:160-161`

Test-first: no — Tailwind width classes only, no testable behavior change; verified visually and by the existing suites.

- [ ] Change the `users` column `headClassNames` from `w-[5%]` to a fixed pixel width of at least `w-[100px]`. Adjust `actions` (`w-[6%]`) only if Task 1 shows it is clipped itself. If the unsized Budgets column visibly shrinks, reduce `assignments` (`w-[21%]`) by the same share.
- [ ] Re-capture the same screenshots at 1024, 1280, 1440 and 1920px. Confirm the badge is fully visible, no overlap with Actions, and other columns and row controls look unchanged.
- [ ] Run `npx vitest run src/pages/settings/administration/projectsManagement` and confirm PASS.

### Task 3: Make the Users badge icon visible

**Files:**
- Modify: `src/pages/settings/administration/projectsManagement/ProjectsManagementFull.tsx:25`

Test-first: no — icon asset swap, no behavior change; verified visually.

Repro (`repro.md`) found the user icon invisible in the light theme at every width: `src/assets/icons/user.svg` hard-codes `fill="white"`, so the badge shows only the count. `BudgetsManagementPage.tsx:25` already renders the same users badge with `user-outline.svg`, which uses `currentColor`.

- [ ] Change the import `UserSvg from '@/assets/icons/user.svg?react'` to `'@/assets/icons/user-outline.svg?react'`. Do not edit `user.svg`: `src/a2ui/renderers.tsx` also uses it and is out of scope.
- [ ] Re-capture the 1280px and 1920px screenshots in both the light and the dark theme. Confirm the icon is visible next to the count and the badge still fits the column from Task 2.
- [ ] Run `npx vitest run src/pages/settings/administration/projectsManagement` and confirm PASS.
- [ ] Commit: `EPMCDME-17864: Show user icon in projects table users badge`.
