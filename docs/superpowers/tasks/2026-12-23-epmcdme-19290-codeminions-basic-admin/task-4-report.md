status: DONE
task_id: task-4
commit: e9efc29ba
files: src/hooks/useScopedTableSelection.ts, src/hooks/__tests__/useScopedTableSelection.test.ts, src/pages/settings/administration/codeminions/urlFilters.ts, src/pages/settings/administration/codeminions/__tests__/urlFilters.node.test.ts
tests: src/hooks/__tests__/useScopedTableSelection.test.ts, src/pages/settings/administration/codeminions/__tests__/urlFilters.node.test.ts
test_command: npx vitest run --project jsdom src/hooks/__tests__/useScopedTableSelection.test.ts && npx vitest run --project node src/pages/settings/administration/codeminions/__tests__/urlFilters.node.test.ts
summary: Implemented useScopedTableSelection (eligible current-page toggling, cross-page persistence, scope:'filtered' all_matching without excluded_ids, filterKey reset, Table/TableColHeader/BulkActions props) and pure URLSearchParams per-tab codecs in urlFilters.ts (0-indexed page/per_page normalization, Sessions/Snapshots codecs without codeminion on Snapshots, tab-switch cleanup, AC4 session_id jump isolation). Both test suites (20 tests), Biome, and pre-commit hooks passed.
