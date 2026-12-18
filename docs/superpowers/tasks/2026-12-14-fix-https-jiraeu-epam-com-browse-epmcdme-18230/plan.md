# EPMCDME-18230 Users management Bulk Actions clipping Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep the Bulk Actions button fully visible in the Users management selection toolbar by letting the toolbar row and filter group wrap instead of overflowing.

**Architecture:** Tailwind class edits only, local to the Users page and its Users-specific components. The shared `src/components/Table/BulkActions.tsx` (6 consumers) is not touched. The row already wraps below `lg` via `max-lg:`; the fix makes that wrapping apply at every width.

**Tech Stack:** React, TypeScript, Tailwind (`cn()` from `@/utils/utils`).

**Spec:** none (inline requirements, EPMCDME-18230). Analysis: `technical-analysis.md` in this folder.

Commit per task using the repository's existing convention (ticket key EPMCDME-18230).

## Acceptance criteria

- After selecting users, the Bulk Actions button stays fully visible and usable at supported viewport sizes.
- The selection toolbar adapts to the available width without clipping its controls.
- Search, filters and the user table show no layout regressions: the filter layout below `lg` is unchanged, and the Budget filter and Clear button still render in every combination.

negative-constraints: none stated in the ticket. Task instructions rule out editing the shared `BulkActions` and adding new unit tests. No task edits the shared component, and none adds tests.

Verification note: jsdom cannot compute layout, so there are no unit tests here. Visual verification is the browser harness stage owned by the calling flow. Tasks therefore carry `Test-first: no`.

---

### Task 1: Let the toolbar row wrap at every width

Test-first: no — layout-only class change; jsdom does not compute layout, covered by the browser harness stage.

**Files:**
- Modify: `src/pages/settings/administration/UsersManagementPage.tsx:498` (row) and `:505` (right-hand group)

- [ ] **Step 1: Edit the row classes at line 498.** Replace `h-[68px] max-lg:h-auto max-lg:flex-wrap` with `min-h-[68px] flex-wrap max-lg:min-h-0`. Keep `mt-4 flex items-end justify-between gap-4 pr-4 max-lg:pr-0` as is. A min-height keeps the current 68px look when everything fits and lets the row grow when it wraps.
- [ ] **Step 2: Edit the group at line 505.** Add `shrink-0` to `flex items-center gap-4` so the Bulk Actions group is never compressed below its content width.

### Task 2: Let the filter group wrap instead of overflowing

Test-first: no — layout-only class change; existing `UsersManagementFilters.test.tsx` asserts behaviour, not classes, and is expected to stay green unchanged.

**Files:**
- Modify: `src/pages/settings/administration/usersManagement/components/UsersManagementFilters.tsx:115`

- [ ] **Step 1: Edit the root div classes at line 115.** Change `flex gap-4 max-lg:grid max-lg:grid-cols-2 max-lg:w-full` to `flex flex-wrap min-w-0 gap-4 max-lg:grid max-lg:grid-cols-2 max-lg:w-full`. `flex-wrap` has no effect when `max-lg:grid` applies, so the below-`lg` layout is unchanged. The child widths (`w-48`, `w-36`) and the Clear button block (lines 173-179) stay as they are.

### Task 3: Keep the Bulk Actions shell on one line (Users-local)

Test-first: no — layout-only class change. The existing `UsersManagementBulkActions.idp.test.tsx` mocks `BulkActions`, so passing a `className` does not affect it.

**Files:**
- Modify: `src/pages/settings/administration/usersManagement/components/UsersManagementBulkActions.tsx:103`

- [ ] **Step 1: Pass `className="shrink-0 whitespace-nowrap"` to `<BulkActions>`** at line 103. The shared component already accepts and merges `className` via `cn()`, so the "N selected" text and the Bulk Actions button cannot be squeezed or broken, and no shared code changes.
