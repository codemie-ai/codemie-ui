# Technical Research

**Task**: projects management table users actions column
**Generated**: 2026-12-02
**Research path**: filesystem

---

## 1. Original Context

EPMCDME-17864 (Bug). In Settings → Administration → Projects management, the user-count badges in the Users column are partially clipped/obscured by the adjacent Actions column. Expected: each badge fully visible and readable, no overlap from Actions column. Acceptance criteria: (1) badges fully visible and readable; (2) Users and Actions columns don't overlap or clip badge content; (3) no layout regressions in other table columns or controls.

---

## 2. Codebase Findings

### Existing Implementations
All under `src/pages/settings/administration/`:
- `projectsManagement/ProjectsManagementFull.tsx` - column definitions (~L140-162): `created_at` `w-[10%]`, `assignments` `w-[21%]` (fullWidthInCard), `users` `headClassNames: 'w-[5%]'`, `actions` `headClassNames: 'w-[6%]'`. `UsersCell` (~L184) renders `ResourceCounterBadge` with `UserSvg`, `item.user_count`, link to users. `actions` custom renderer ~L611.
- `projectsManagement/ResourceCounterBadge.tsx` - badge: `flex items-center border rounded-md px-2 py-1 border-border-structural w-[68px]`, icon `w-5 h-5`, count `ml-2`. Fixed 68px width.
- `projectsManagement/ProjectResourceCounters.tsx` - Assignments column, flex-wrap row of the same badge.
- Same badge also used in `BudgetsManagementPage.tsx`, `CostCentersManagementPage.tsx`, `components/MCPResourceCounters.tsx` (blast radius of any change to the badge itself).

### Architecture and Layers Affected
UI presentation only: page component (column config) and shared table component `src/components/Table/Table.tsx`.

### Integration Points
`Table.tsx` NESTED_CLASSES (L37-): `table-fixed`, `[&_td]:!py-3`. With `table-fixed`, column widths come from header classes; percentage widths of 5% and 6% leave narrow cells. A fixed 68px badge plus cell padding probably exceeds 5% of the table width at common viewports, so the badge overflows into the neighbouring Actions cell. (Inferred from code; not reproduced in a browser.)

### Patterns and Conventions
Column widths via `headClassNames` Tailwind classes; Tailwind utilities with `cn()` from `@/utils/utils`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (components/component-patterns.md, styling/styling-guide.md, testing/testing-patterns.md, testing/local-verification.md, quality-gates.md). Not read in detail. AGENTS.md says tests only when explicitly requested; bugs need a reproduction artifact first.

### Architectural Decisions
None found for this table.

### Derived Conventions
Percent widths on `headClassNames`; shared small components reused across admin pages.

---

## 4. Testing Landscape

### Existing Coverage
`projectsManagement/__tests__/ResourceCounterBadge.test.tsx`; many `ProjectsManagementFull.*.test.tsx` (initialLoad, search, pagination, editFlow, etc.) that render the table.

### Testing Framework and Patterns
Vitest + Testing Library (jsdom).

### Coverage Gaps
jsdom does no layout, so clipping/overlap cannot be unit-tested; no existing test asserts column width classes. Verification is visual (see local-verification.md).

---

## 5. Configuration and Environment

### Environment Variables
None relevant.

### Configuration Files
None governing this; widths are inline Tailwind.

### Feature Flags and Deployment Concerns
`FEATURE_FLAGS.DATASOURCES` affects the Assignments column badge count only.

---

## 6. Risk Indicators

- Speculative: the fix is a width change on the `users`/`actions` `headClassNames` in `ProjectsManagementFull.tsx` (low risk, one file). Changing `ResourceCounterBadge` instead would affect 4 other call sites.
- Widening Users/Actions takes space from other `table-fixed` columns; the sum of percentages and other columns' widths (earlier columns not fully read) need checking for AC3.
- Not reproduced in a browser; the exact viewport widths where clipping appears are unknown.
- Clipping cannot be covered by jsdom tests.

---

## 7. Summary for Complexity Assessment

One layer (UI presentation), most likely one file: `ProjectsManagementFull.tsx` column width classes, with the shared `ResourceCounterBadge` (fixed `w-[68px]`) and `Table.tsx` (`table-fixed`) as context. The Users column is 5% wide and holds a 68px badge, so the overflow into the 6% Actions column is plausible.

No technical novelty. Existing tests render the table but cannot detect layout, so verification is manual or browser-based. Main risk is rebalancing column percentages without regressing other columns, and not touching the badge used on three other pages.

---

## 8. External References

None named by the task.
