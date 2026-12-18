# Users management cognitive complexity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Bring `UsersManagementPage` (`UsersManagementPage.tsx:93`) from sonarjs cognitive complexity 16 to <= 15 with identical runtime behavior.

**Architecture:** Commit `1f6b967fa` added `!(isAdmin && selected.length > 0) && 'hidden'` inside `cn()` (+2). A local variable alone is score-neutral (the `&&` just moves to the declaration). So move the `&&` into a module-level helper (scored as its own function) and express the class as a `clsx` object entry, which has no logical operator.

**Tech Stack:** React, TypeScript, `cn` (twMerge + clsx, `@/utils/utils`), eslint-plugin-sonarjs.

**Spec:** none (requirements inline). Task dir: `docs/superpowers/tasks/2026-12-17-fix-users-management-cognitive-complexity/`.

Commit per task using the repository's existing convention (ticket key EPMCDME-18230).

## Acceptance criteria

- `npx eslint src/pages/settings/administration/UsersManagementPage.tsx` reports no `sonarjs/cognitive-complexity` error and no new lint errors.
- `UsersManagementFilters` still gets `hasSelection` = `isAdmin && selected.length > 0`; the bulk-actions wrapper has `hidden` exactly when that is false.
- No `nosonar`/`eslint-disable` marker, no new dependency, no test added.

## Negative constraints

Honored: no suppression markers (Task 1 uses a refactor only); no new tests (Task 1 runs existing ones only); no behavior change (same expression, same class).

### Task 1: Move the selection condition out of the component body

Test-first: no — behavior-preserving refactor; the gate is eslint plus the existing Users tests.

**Files:**
- Modify: `src/pages/settings/administration/UsersManagementPage.tsx:63-70` (add helper), `:93+` (declare flag near `isAdmin`/`selected`), `:516`, `:520-523`

- [ ] **Step 1: Add helper above the component (after `createCustomColumn`, before `AssignBudgetsIcon`)**

```ts
const hasBulkSelection = (isAdmin: boolean, selectedCount: number) => isAdmin && selectedCount > 0
```

- [ ] **Step 2: In the component, declare `const hasSelection = hasBulkSelection(isAdmin, selected.length)`** on a line after `selected` is defined (from `useTableSelection`) and before the `return` at ~506. Pass `hasSelection={hasSelection}` at line 516. Replace the `cn` argument at line 522 with `{ hidden: !hasSelection }`, keeping the `'flex shrink-0 items-center gap-4'` string first. Leave `{isAdmin && <UsersManagementBulkActions ... />}` (525) untouched.

- [ ] **Step 3: Verify the score.** Run alone: `npx eslint src/pages/settings/administration/UsersManagementPage.tsx`. Expected: no output for `sonarjs/cognitive-complexity` (component should score 14).

- [ ] **Step 4: Type-check as a separate gate** (per `.ai-run/guides/quality-gates.md`; command from `package.json` scripts). Expected: no new errors.

- [ ] **Step 5: Run existing Users tests only:** `npx vitest run src/pages/settings/administration/__tests__/UsersManagement` (and the `usersManagement/components/__tests__` folder). Expected: all pass; quote the `Test Files` line.
