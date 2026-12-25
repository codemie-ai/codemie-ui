status: DONE
task_id: task-3
commit: 04c908f8d
files: src/types/entity/codeminionAdmin.ts, src/store/codeminionsAdminOperations.ts, src/store/__tests__/codeminionsAdminOperations.node.test.ts
tests: src/store/__tests__/codeminionsAdminOperations.node.test.ts (20 tests), src/store/__tests__/codeminions.node.test.ts (7 tests)
test_command: npx vitest run --project node src/store/__tests__/codeminionsAdminOperations.node.test.ts src/store/__tests__/codeminions.node.test.ts
summary: Added finalized CodeMinions admin types (9-status SessionStatus, AdminAccess, AdminSessionItem omitting task/config/events/approvals, snapshots, single/bulk operation contracts) and Valtio codeminionsAdminOperationsStore with skipErrorHandling, 30_000 ms withDeadline, /access re-probe lockout calling appInfoStore.refreshCustomerConfig(), opaqueredirect/401 auth expiry, count invalidation, and single-flight pauseWhenHidden bulk polling. All 27 node tests, Biome checks, and pre-commit hooks passed.
