# EPMCDME-18306 MCP management shared badges Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkboxes.

**Goal:** Render Categories, Visibility and Status in the MCP management table with shared badge components.

**Architecture:** Add one optional prop to the directory `StatusBadge` that drops `role="status"`. Then swap the three renderers in `columnRenderers.tsx` to `StatusBadge` (Status, Visibility) and `SkillCategoryBadge` (Categories).

**Tech Stack:** React, TypeScript, Tailwind, Vitest + Testing Library.

**Spec:** `spec.md` in this directory. Commit per task using the repository's existing convention (ticket EPMCDME-18306).

## Global Constraints

- Import `@/components/StatusBadge/StatusBadge` (full path, directory copy). Never the bare `@/components/StatusBadge`.
- Do not change the look or default behaviour of `StatusBadge`, `SkillCategoryBadge`, `DataSourceStatus`. Do not merge the two StatusBadge copies.
- No change to column order, widths, sorting or data in `MCPManagementPage.tsx`.
- No ad-hoc badge classes (padding, radius, border, colour) left in the three renderers. Only the `flex flex-wrap gap-1` wrapper and the weight override are allowed.
- The marketplace cards and `MCPServerDetails` are untouched.

## Review Focus

- Server with `categories` undefined or `[]`: empty cell, no placeholder (Task 2 test).
- Many or long category names: wrapper keeps `flex-wrap` (Task 2 test).
- `aria-label` and visible text stay on the role-less badge (Task 1 test).

### Task 1: StatusBadge optional prop to disable the live region

**Files:**
- Modify: `src/components/StatusBadge/StatusBadge.tsx:31-75`
- Test: `src/components/StatusBadge/__tests__/StatusBadge.test.tsx`

**Interfaces:**
- Produces: `StatusBadge` prop `disableLiveRegion?: boolean` (default `false`). When true, the root div has no `role`. `aria-label` is unchanged.

- [ ] **Step 1: Failing tests** in the existing test file: (a) default render still has `getByRole('status')`. (b) with `disableLiveRegion`, `queryByRole('status')` is null and the visible `text` is still found by `getByText`.
- [ ] **Step 2: Implement.** Add the prop to `StatusBadgeProps` and render `role={disableLiveRegion ? undefined : 'status'}` on the root div (line 70). Leave everything else as is.
- [ ] **Step 3: Run** `npx vitest run src/components/StatusBadge` and confirm it passes.

Test-first: yes — a `disableLiveRegion` badge must not expose `role=status`, while the default still does.

### Task 2: Swap the MCP renderers to shared badges

**Files:**
- Modify: `src/pages/settings/administration/utils/columnRenderers.tsx:54-95` (plus imports)
- Test: `src/pages/settings/administration/utils/__tests__/columnRenderers.test.tsx` (extend the existing file, which only covers `assignments`)

**Interfaces:**
- Consumes: `StatusBadge`, `StatusEnum` from `@/components/StatusBadge/StatusBadge` and the Task 1 prop. `SkillCategoryBadge` (default export, props `{category, className}`) from `@/components/SkillCategoryBadge`. Check that export form when you import it.
- Produces: the unchanged `createColumnRenderers` keys `categories`, `is_public`, `is_active`.

- [ ] **Step 1: Failing tests** (render the cell with `render(renderers.is_active(item))` and so on, using the file's existing item and renderer setup):
  - `is_active` true shows "Active", false shows "Inactive". Neither has `role=status`. Both have a dot (the badge contains a 7px dot element). The badge has the `font-semibold` class.
  - `is_public` true shows "Public", false shows "Private". Both are dotless, with no `role=status`.
  - `categories` with `['a','b']` renders both labels, and the wrapper has `flex-wrap`. With `[]` and with `undefined` it renders no badge text and no children.
  - No rendered cell element contains `bg-in-progress-tertiary`.
- [ ] **Step 2: Run** `npx vitest run src/pages/settings/administration/utils` and confirm the new tests fail.
- [ ] **Step 3: Implement.**
  - Add two module-level constants with a comment each. `BADGE_WEIGHT_CLASS = 'font-semibold'` matches the Datasources tag weight. `VISIBILITY_STATUS = { public: StatusEnum.Pending, private: StatusEnum.NotStarted }` records that this is a colour choice, not a state, so a palette change does not recolour Public unnoticed.
  - `is_active`: `<StatusBadge status={Success | NotStarted} text="Active"|"Inactive" className={BADGE_WEIGHT_CLASS} disableLiveRegion />`.
  - `is_public`: the same with `showDot={false}` and the "Public"/"Private" labels.
  - `categories`: keep the `flex flex-wrap gap-1` div, map each category to `<SkillCategoryBadge key={cat} category={cat} />`. Do not render a placeholder when the list is empty.
  - Remove the old ad-hoc class strings.
- [ ] **Step 4: Run** the Step 2 command, then `npx vitest run src/pages/settings/administration`, and confirm the new tests and the existing MCP management tests pass. If a `getByRole('status')` query in an MCP page test breaks, report it rather than editing assertions silently.
- [ ] **Step 5: Layout check (implementer note, no extra task).** Confirm in code that "INACTIVE" and "PRIVATE" are `whitespace-nowrap` and that no width in `MCPManagementPage.tsx` changed. If the pills overflow the 10% columns, stop and raise it with the requester, because AC8 and NG4 conflict.

Test-first: yes — each of the three cells must render the shared badge (semibold, no live region, empty categories give an empty cell) and none may keep the in-progress blue chip classes.

## Notes for the MR description

- Marketplace cards and the details panel keep their own category chips on purpose.
- The directory `StatusBadge` gains `disableLiveRegion`, which the older `components/StatusBadge.tsx` copy lacks.
- Name an owner for the follow-up. Attach light and dark theme screenshots of the table.
- Negative-constraint pass: the "no change to widths or sorting" and "no look change to shared components" rules are honoured, because Task 1 is additive and Task 2 touches only the renderers.
