# Technical Research

**Task**: users management administration settings
**Generated**: 2026-12-17
**Research path**: filesystem

---

## 1. Original Context

Fix the ESLint error in src/pages/settings/administration/UsersManagementPage.tsx (repo root: C:\Dev\codemie-dev\codemie-ui; the path in the original report, /workspace/source/source/src/..., is a CI checkout path of the same repo). Reported: "93:36  error  Refactor this function to reduce its Cognitive Complexity from 16 to the 15 allowed  sonarjs/cognitive-complexity". Goal: reduce the cognitive complexity of the function starting at line 93 col 36 to <= 15 without changing behavior. Branch EPMCDME-18230_fix already touches this page's Users toolbar layout (see recent commits), so check git log for that file to understand what raised the complexity. Note the line number may have shifted vs. the CI report; find the function by complexity, and check the eslint config (.eslintrc.cjs) for the sonarjs threshold.

---

## 2. Codebase Findings

### Existing Implementations

Purpose: get `UsersManagementPage` (the component, `UsersManagementPage.tsx:93:36`) to cognitive complexity <= 15, behavior unchanged.

- Lint rule: `.eslintrc.cjs:162` `'sonarjs/cognitive-complexity': ['error', 15]`; plugin `eslint-plugin-sonarjs` 2.0.4, eslint 8.57.1. Reproduced locally: the file yields exactly the one reported error, 93:36, 16 -> 15. Line numbers match the CI report (no shift).
- Measured breakdown (run with threshold 0 and `sonar-runtime`, per-function costs). The component body scores **16**; each nested arrow function is reported and scored **separately** and is not added to the component's score. Contributions (+1 each, line):
  - permission flags: 104, 105, 106, 111 (4)
  - `selection` ternary: 173; `if (pendingStatusChange)`: 191 (2)
  - `highlightedRowId` ternary: 316; `isSelectedMemberMissing` `&&`: 319 (2)
  - toolbar bulk-actions wrapper `cn(... !(isAdmin && selected.length > 0) && 'hidden')`: 522, two `&&` on one line (2)
  - `<Table>` props `canManageBudgets ? ... : undefined`: 557, 558, 559 (3)
  - `ConfirmationModal` ternaries on `shownStatusChange?.action`: 596, 603, 605 (3)
- Not counted by this plugin version: `||` at 98, `??` at 100-102, `&&` directly inside JSX expression containers and attributes (e.g. 516, 525, 537, 561, 587, 611, 621). The `&&` at 522 is counted because it sits inside a `cn(...)` call.
- Other per-function scores in the file (all <= 8, none over the limit): `confirmStatusChange` (266) 8, `actions` column renderer (425) 5, `handleOpenBudgetModal` 2, `projects` renderer 2, rest 1.
- What raised it: git history of the file. Before `dba89739c` the file produced no cognitive-complexity error (checked at `dba89739c~1`). `1f6b967fa` "Hide the empty Users bulk actions wrapper so it cannot wrap" (this branch) added `import { cn }` and `!(isAdmin && selected.length > 0) && 'hidden'` at line 522, which contributes +2 and moves the component from 14 to 16. `dba89739c` and `f2d6de876` changed only className strings.
- The same expression `isAdmin && selected.length > 0` appears twice: `hasSelection` prop to `UsersManagementFilters` (516, uncounted, JSX attribute) and the `hidden` condition (522). `UsersManagementFilters.tsx:55,62,176` consumes `hasSelection` only to hide the "Clear All" text.
- The wrapper `div` (519-534) contains `{isAdmin && <UsersManagementBulkActions .../>}`; `UsersManagementBulkActions` is at `usersManagement/components/UsersManagementBulkActions.tsx`.

Other touched code: none beyond `UsersManagementPage.tsx`. Sibling folders: `usersManagement/components/` (popups, bulkPopups, filters, bulk actions, spending/projects tables), `usersManagement/hooks/useUsersManagementFilters.ts`, `usersManagement/constants.ts`.

### Decisions Already in the Code
- Convention for splitting page logic: hooks live in `usersManagement/hooks/`, sub-components in `usersManagement/components/`, constants in `usersManagement/constants.ts`; the page already imports from all three.
- Convention: guide `.ai-run/guides/development/code-organization.md:245-259` lists "Cognitive complexity < 15 per function" and recommends extracting named sub-render helpers and custom hooks (line 271). The enforced limit is 15 inclusive (`.eslintrc.cjs:162`), not < 15.
- No `eslint-disable` for `sonarjs/cognitive-complexity` anywhere under `src/pages/settings/administration` (searched `cognitive-complexity|eslint-disable`; only `react-hooks/exhaustive-deps`, `import/order`, `no-script-url`, `no-await-in-loop` disables found). Guidelines in AGENTS.md ask before adding any `nosonar`/Sonar ignore marker.
- A local `const x = <same logical expr>` does not remove points by itself: a declaration at component level is scored (the plugin counts `&&` outside JSX), which is why pulling `isAdmin && selected.length > 0` into a variable moves the `&&` rather than removing it (the 104-111 flags show this already).

### Task Statements Checked Against the Code
- "93:36 ... from 16 to the 15 allowed": holds (reproduced exactly).
- "Line number may have shifted": contradicted; still 93:36 on this branch (clean tree, HEAD `6a499397f`).
- "Branch already touches the toolbar layout, check git log to see what raised the complexity": holds; commit `1f6b967fa` line 522 (+2).
- "Threshold in .eslintrc.cjs": holds, 15 (`.eslintrc.cjs:162`).
- "Without changing behavior": the `hidden` class on the bulk-actions wrapper (`1f6b967fa`, intent "so it cannot wrap" when empty) and the `hasSelection` prop to Filters depend on the same expression; no test found asserting the `hidden` class (grep of `hidden` in Users tests matches only create-button visibility tests).

### Consumers of Changed Contracts
- The task changes no exported contract. `UsersManagementPage` is the default export used as a route component; its props and rendered output are meant to stay identical.
- If the toolbar JSX or computed values are extracted: `UsersManagementFilters` (`hasSelection`, `canManageBudgets`, `filters`, `onFilterChange`) and `UsersManagementBulkActions` (`selectedUsers`, `refresh`, `onClearSelection`, `canManageBudgets`, `membershipLocked`) are the consumers of values computed in the component; `selected`/`clearSelection` come from `useTableSelection` (`src/hooks/useTableSelection`).

### Architecture and Layers Affected
Page component layer (`src/pages/settings/administration/UsersManagementPage.tsx`) only; possibly its sibling `usersManagement/components` or `usersManagement/hooks` layers if logic is moved out.

### Integration Points
Valtio stores `userStore`, `appInfoStore`; `useBudgetManagementEnabled`, `useRouter`, `useTableSelection`, `useUsersManagementFilters`; `Table`, `SettingsLayout`, `ConfirmationModal`, `BudgetAssignmentsModal`, popups.

### Patterns and Conventions
Valtio `useSnapshot`, `useCallback`/`useMemo` with explicit dependency arrays (react-hooks lint enabled), single quotes, no semicolons, `??` for defaults, `cn()` from `@/utils/utils` for conditional classes, `@/` import alias.

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `.ai-run/guides/development/code-organization.md` (Complexity Targets, Pre-Delivery Checklist) and `.ai-run/guides/quality-gates.md` (lint/type-check gates, run one at a time). `.ai-run/guides/components/component-patterns.md` for component extraction.

### Architectural Decisions
None recorded for this file's complexity.

### Derived Conventions
Page-specific pieces are split into `usersManagement/{components,hooks}`; extracted components are default exports with `@/` or relative imports.

---

## 4. Testing Landscape

### Existing Coverage
`src/pages/settings/administration/__tests__/`: `UsersManagementPage.createUserButton.test.tsx`, `UsersManagementPage.userStatus.test.tsx`, `UsersManagementDefaultProject.integration.test.tsx`, `UsersManagementExactMember.integration.test.tsx`, `UsersManagementSpending.integration.test.tsx`, `UsersManagementStatus.integration.test.tsx`. Component tests: `usersManagement/components/__tests__/` (BulkActions idp, Filters, spending/projects tables); `usersManagement/hooks/__tests__/useUsersManagementFilters.test.ts`.

### Testing Framework and Patterns
Vitest 5.0.2 with `unit` and `integration` projects (`npm run test:unit`, `test:integration`); tests only run when explicitly requested (AGENTS.md).

### Coverage Gaps
No test found for the `hidden` class on the bulk-actions wrapper or for the `Table` expand props gating (557-559) in these tests (searched `hidden`, `hasSelection` in Users test files).

---

## 5. Configuration and Environment

### Environment Variables
None relevant.

### Configuration Files
`.eslintrc.cjs` (`sonarjs/cognitive-complexity` 15, also `sonarjs/no-duplicate-string` threshold 9, `no-identical-functions`, `no-collapsible-if` as errors); `npm run lint` = `eslint . --ext ...`.

### Feature Flags and Deployment Concerns
`useBudgetManagementEnabled` feeds `canViewBudgets`/`canManageBudgets`, which feed 3 of the 16 points (557-559) and the permission flags; no deployment concern.

---

## 6. Risk Indicators

- Margin is 1 point: current 16 versus limit 15; any reduction by 1 passes, but later edits to the component are likely to re-trigger the error.
- `1f6b967fa` is the sole cause (+2 at line 522); it keeps an existing purpose (hide the empty wrapper) and shares the `isAdmin && selected.length > 0` expression with `hasSelection` (516). See Existing Implementations.
- Speculative: a plain local variable for the repeated expression is score-neutral (moves the counted `&&` from 522 to declaration level), so it would not by itself bring the score under the limit; the plugin does not score `&&` inside JSX containers.
- Speculative: moving code into nested arrow functions inside the component does not add to the component's own score in this plugin version, but those functions are scored separately against the same limit of 15.
- Spec must preserve the `hidden` wrapper behavior, since `1f6b967fa` (same branch/ticket EPMCDME-18230) depends on it for toolbar layout and no test covers it.
- Verification needs `npm run lint` (or `npx eslint` on the file) run alone, per quality-gates guidance; type-check as a separate gate.

---

## 7. Summary for Complexity Assessment

Single file, single layer: the page component `UsersManagementPage.tsx` is at cognitive complexity 16 against an enforced limit of 15. The overage is one point and traces to commit `1f6b967fa` on this branch, which added `!(isAdmin && selected.length > 0) && 'hidden'` inside a `cn()` call (+2). The component's 16 points are spread over permission flags (4), ternaries/ifs (2+3+3+2) and the toolbar wrapper expression (2); nested callbacks are scored separately (max 8).

No novel technology or schema, no config or dependency change. The expression in question is duplicated with the `hasSelection` prop passed to `UsersManagementFilters`. Existing sibling folders `usersManagement/components` and `usersManagement/hooks` show the project's way of moving page logic out.

Test posture: six Users page test files exist, plus tests for Filters, BulkActions and the filters hook, but nothing asserts the `hidden` wrapper class. The change is behavior-preserving and verifiable with eslint plus the existing Users tests.

---

## 8. External References

None named by the task
