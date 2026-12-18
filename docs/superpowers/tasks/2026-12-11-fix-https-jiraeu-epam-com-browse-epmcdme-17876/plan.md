# Clickable model-override sign (EPMCDME-17876) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The model-override sign in the project members table becomes a button that opens the existing User-Level Model Override popup for that row's user.

**Architecture:** Change one module-level cell renderer and its single call site in `ProjectMembersManager.tsx`. The popup, state, store, API and load-status guard already exist and are reused through `openModelOverrides([user])`.

**Tech Stack:** React, TypeScript, Tailwind, react-tooltip.

**Spec:** `docs/superpowers/tasks/2026-12-11-fix-https-jiraeu-epam-com-browse-epmcdme-17876/spec.md`

Commit per task using the repository's existing convention (ticket key EPMCDME-17876 on the commit).

## Global Constraints

- Only `src/pages/settings/administration/projectsManagement/ProjectMembersManager.tsx` changes.
- Do not touch `ProjectMemberModelOverrideModal`, `openModelOverrides` or its guard, `UserBudgetsCell`, `BudgetOverrideIndicator`, the column width, header or feature flag.
- Keep `renderModelOverrideCell` module-level. Do not extract a display-name helper.

### Task 1: Make the sign a button that opens the popup

**Files:**
- Modify: `src/pages/settings/administration/projectsManagement/ProjectMembersManager.tsx:330-342` (renderer) and `:939-940` (call site)

**Interfaces:**
- Consumes: `openModelOverrides(members: UserListItem[])` (`:833`) and `modelOverrideEnabled`. Both are already in the `customRenderColumns` `useMemo` deps (`:1047-1068`).
- Produces: `renderModelOverrideCell(user: UserListItem, hasOverride: boolean, onOpen: (members: UserListItem[]) => void)`.

Test-first: no — AGENTS.md writes tests only on explicit request and the spec's non-goals exclude new tests. No existing test covers the sign, and the modal and row-menu tests cover the reused path.

- [ ] **Step 1: Implement the change**
  - **Renderer:** keep the `!hasOverride` early return and the centered wrapper. Replace the tooltip `<span>` with `<button type="button">` around the same `AiGenerateSvg`.
    - `onClick` calls `e.stopPropagation()` and then `onOpen([user])`.
    - Keep `data-tooltip-id="react-tooltip"` and the existing tooltip text.
    - Add `aria-label` set to "Open model override for " followed by `user.name || user.email`, written inline.
    - Classes follow the budget button (`UserBudgetsCell.tsx:80`): `rounded p-1 cursor-pointer transition-colors hover:bg-surface-specific-dropdown-hover`. The `p-1` padding enlarges the hit area of the 16px icon in the `w-[4%]` column.
  - **Call site:** `modelOverride: (user: UserListItem) => renderModelOverrideCell(user, modelOverrideEnabled[user.id] ?? false, openModelOverrides)`.
- [ ] **Step 2: Check the cell in the mobile card layout.** Read `TableCardList` (used by `Table.tsx:428` when `isMobileLayout`) and confirm it renders `customRenderColumns.modelOverride` for a column with an empty label. If it drops or hides the cell, report that as a finding. Do not change the Table component in this task.

## Acceptance coverage

Spec criteria 1 to 4 map to Step 1: native button, `openModelOverrides([user])` with the popup titled by the user's name or email, and `stopPropagation`. Criterion 5 holds because nothing else is touched.
