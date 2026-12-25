status: DONE
task_id: task-5
commit: 91a3e2a6a
files: src/pages/settings/administration/codeminions/BulkOutcomePanel.tsx, src/pages/settings/administration/codeminions/SessionActionModal.tsx, src/pages/settings/administration/codeminions/SessionsTab.tsx, src/pages/settings/administration/codeminions/__tests__/BulkOutcomePanel.test.tsx, src/pages/settings/administration/codeminions/__tests__/SessionsTab.test.tsx
tests: src/pages/settings/administration/codeminions/__tests__/BulkOutcomePanel.test.tsx, src/pages/settings/administration/codeminions/__tests__/SessionsTab.test.tsx
test_command: npx vitest run --project jsdom src/pages/settings/administration/codeminions/__tests__/BulkOutcomePanel.test.tsx src/pages/settings/administration/codeminions/__tests__/SessionsTab.test.tsx
summary: Implemented target-agnostic BulkOutcomePanel (4 states, pending non-confirmed copy, literal plain-text reason, Retry unfinished), in-flight-guarded SessionActionModal (ConfirmationModal + InfoWarning), and SessionsTab (AC3 columns without task/config/events/approvals, debounced/abortable filters with 9 statuses + Revoked, scoped selection + BulkActions without Stop/Revoke all header buttons per PR-001, Auditor hiding, dual-role per-row can_stop/can_revoke, literal load error banner). All 19 unit tests, Biome, typecheck, license header, and secrets checks passed.
