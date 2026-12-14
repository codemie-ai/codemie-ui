STATUS: DONE
commit: c744e71
repo: UI
test_command: npx vitest run src/pages/settings/administration/components/projectsManagement/__tests__/ProjectMembersBulkActions.test.tsx src/pages/settings/administration/components/projectsManagement/__tests__/BulkBudgetOverrideModal.test.tsx
changed: src/pages/settings/administration/components/projectsManagement/ProjectMembersBulkActions.tsx, src/pages/settings/administration/components/projectsManagement/__tests__/ProjectMembersBulkActions.test.tsx

## Files
- ProjectMembersBulkActions.tsx — clears removals via one bulkClearMemberOverrides call, ordered against set by shared budgets.
- ProjectMembersBulkActions.test.tsx — replaces the per-member test with five bulk-clear scenario tests.

## Renames
- none

## Reused
- bulkClearMemberOverrides, BulkMemberOverrideClearItem — projectBudgets store/types (U1) — consumed as-is.

## Tests
- RED: 5 new tests failed (EXIT=1), bulk clear never called.
- GREEN: both files pass, 53 tests (EXIT=0); tsc and eslint clean.

## Standards applied
- Test-first, no new comments, stage only task files — shared context.

## Concerns
- none
