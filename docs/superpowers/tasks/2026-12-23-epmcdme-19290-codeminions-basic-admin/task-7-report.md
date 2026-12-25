status: DONE
task_id: task-7
commit: ba191f898
files: src/pages/settings/administration/codeminions/CodeMinionsAdminPage.tsx, src/router.tsx, src/pages/settings/administration/codeminions/__tests__/CodeMinionsAdminPage.test.tsx, src/pages/settings/administration/codeminions/__tests__/CodeMinionsAdmin.integration.test.tsx
tests: src/pages/settings/administration/codeminions/__tests__/CodeMinionsAdminPage.test.tsx, src/pages/settings/administration/codeminions/__tests__/CodeMinionsAdmin.integration.test.tsx
test_command: npx vitest run --project jsdom src/pages/settings/administration/codeminions/__tests__/CodeMinionsAdminPage.test.tsx && npx vitest run --project integration src/pages/settings/administration/codeminions/__tests__/CodeMinionsAdmin.integration.test.tsx
summary: Implemented CodeMinionsAdminPage gated on /access (mount/visibility/focus) with SettingsLayout allowUnmatchedRoute, useFeatureFlag(FEATURE_FLAGS.CODEMINIONS), loaded-only tab counts, PR-001 header Stop all/Revoke all bulk-all actions on sessions tab, static route wiring in src/router.tsx without FeatureGuard, 11 unit tests, and 4 unmocked SettingsLayout+Layout integration tests. All tests, biome check, and pre-commit typecheck/license/secrets hooks passed.
