# Technical Research

**Task**: mcp assignments badges counters
**Generated**: 2026-10-07
**Research path**: codegraph

---

## 1. Original Context

task_context: Add unit tests (Vitest + React Testing Library, project `unit`) for the badges newly added on branch EPMCDME-15629_mcp-assets-count: the Assignments column in the MCP list (MCPManagementPage / columnRenderers.tsx), the MCPResourceCounters component (assistants/workflows count badges, incl. the Workflows count badge and zero/undefined count behaviour). Use `git diff main...HEAD --stat` to find all new/changed badge-related production code. The user explicitly requested tests, overriding the earlier plans' "tests not requested (AGENTS.md)" Test-first: no decision. Research: exact components/props, how counts are rendered, existing sibling test files and patterns to mirror (.ai-run/guides/testing/testing-patterns.md), mocking needs, test file locations.
feature_area: mcp assignments badges counters
run_dir: docs/superpowers/tasks/2026-10-07-mcp-assignments-badges-tests

---

## 2. Codebase Findings

Note: no shell was available, so `git diff main...HEAD --stat` was not run. The file set below was derived from codegraph and recent commit titles (Assignments column, Workflows badge, column widening).

### Existing Implementations
- `src/pages/settings/administration/components/MCPResourceCounters.tsx` — `default FC<{ config: MCPConfig }>`. Renders `<div class="flex flex-wrap gap-2 items-center">` with three `ResourceCounterBadge`, in order:
  1. icon `AssistantSvg` (`@/assets/icons/assistant-alt.svg?react`), `count={config.linked_assistants_count}`, tooltip "Assistants"
  2. icon `SkillsSvg` (`lightning.svg?react`), `linked_skills_count`, tooltip "Skills"
  3. icon `WorkflowSvg` (`workflow.svg?react`), `linked_workflows_count`, tooltip "Workflows"
  No `to` prop is passed, so the badges are non-links.
- `src/pages/settings/administration/projectsManagement/ResourceCounterBadge.tsx` — props `{ icon, count: number | undefined, tooltip: string, to?: string }`. Renders `<span class="ml-2">{count ?? 0}</span>`. Without `to` it is a `<div aria-label={tooltip} data-tooltip-id="react-tooltip" data-tooltip-content={tooltip}>`. With `to` it is a react-router `<Link>` with the same attributes (so it needs a Router). The div has no role, so `getByLabelText('Assistants')` is the query for non-link badges (not `getByRole('link')`).
- `src/pages/settings/administration/utils/columnRenderers.tsx` — `createColumnRenderers({ handleEditServer, handleDeleteServer, handleViewDetails })` returns renderers `name, categories, description, assignments, is_public, is_active, actions`. `assignments: (item) => <MCPResourceCounters config={item} />` (line 61). Renderers are plain functions `(item: MCPConfig) => JSX`.
- `src/pages/settings/administration/MCPManagementPage.tsx` — `columnDefinitions` has `{ key: 'assignments', label: 'Assignments', type: Custom, headClassNames: 'w-[24%]', fullWidthInCard: true }` (name 20, categories 15, description 16, assignments 24, visibility 10, status 10, actions 5). Passes `items={configs}` from `useSnapshot(mcpStore)` into `@/components/Table`. Returns null until `useMcpEnabled()` reports `[enabled, isConfigLoaded]`, and navigates to `/settings/administration` when loaded but disabled. Wrapped in `SettingsLayout` (globally mocked).
- `src/types/entity/mcp.ts` — `MCPConfig` has optional `linked_assistants_count?`, `linked_skills_count?`, `linked_workflows_count?`; required `id, name, categories: string[], required_env_vars, user_id, project, is_public, is_system, usage_count, is_active`.

### Architecture and Layers Affected
Presentation layer only, under `src/pages/settings/administration/` (page, util renderer map, component). Data comes from `mcpStore.configs` (Valtio, `src/store/mcp.ts`).

### Integration Points
`MCPManagementPage` → `useMCPManagement` hook, `useMcpEnabled` (`@/hooks/useFeatureFlags`), `Table`, `MCPServerModal`, `MCPServerDetails`, `SettingsLayout`. `columnRenderers` → `MCPResourceCounters`, `MCPServerActions`, `mcpServerNameId` (`@/utils/ariaIds`), `displayValue` (`@/utils/utils`). `MCPResourceCounters` → `ResourceCounterBadge`, which also serves `ProjectResourceCounters`.

### Patterns and Conventions
Badge reuse from the projects-management area. Files carry the Apache licence header. Imports are ordered external, then `@/`, then relative, as in the sibling tests.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/testing/testing-patterns.md` (read). Key points:
- Tests live in a co-located `__tests__/` folder. `*.test.tsx` runs in the `unit` project.
- Always `afterEach(cleanup)` (the guide's rule; the sibling tests shown rely on auto-cleanup and omit it).
- `vi.mock` only at module level.
- Prefer role queries, then `getByText`, with `getByTestId` last.
- Vitest 5: `vi.fn(function(){...})` or a class when the mock is called with `new`. Reset `vi.fn()` state with `mockReset`/`resetAllMocks` between tests.
- `SettingsLayout` and `useVueRouter` are mocked globally in `setupTests.tsx`. Do not re-mock them.
- Unit setup `src/setupTests.unit.ts` mocks `@/utils/api`, `@/utils/storage`, and `valtio` (`useSnapshot` returns the store itself, synchronous).
AGENTS.md: run `npm ci` before trusting results. Quote the `Test Files` line of the output. Do not write summary documents.

### Architectural Decisions
None specific. The earlier plans' "tests not requested" decision is overridden by the task.

### Derived Conventions
Sibling tests for this area:
- `.../projectsManagement/__tests__/ResourceCounterBadge.test.tsx` — wraps in `MemoryRouter`, uses a `TestIcon` (`<svg data-testid="icon" {...props}/>`), asserts `getByText('7')`, `getByText('0')` for undefined, and link name/href. It only covers the `to` (Link) variant.
- `.../components/__tests__/MCPServerActions.accessibility.test.tsx` — mocks svg icons with `vi.mock('@/assets/icons/x.svg?react', () => ({ default: () => <span /> }))`, builds `makeServer(overrides)` and casts `as any`.

---

## 4. Testing Landscape

### Existing Coverage
- `ResourceCounterBadge`: unit test, Link variant only. The no-`to` div variant (the one MCP uses) is untested directly.
- `MCPServerActions`: one accessibility test.
- `src/store/__tests__/mcp.test.ts`: store.
- `MCPResourceCounters`, `columnRenderers` (`createColumnRenderers`) and `MCPManagementPage`: no tests. Codegraph reports "no tests found within 3 caller hops" for `MCPManagementPage`.
- There is no `src/pages/settings/administration/utils/__tests__/` directory yet.

### Testing Framework and Patterns
Vitest 5 + React Testing Library + jest-dom (matchers typed via `src/types/jest-dom-vitest.d.ts`). The `unit` project mocks `useSnapshot` to return the raw store. So a `MCPManagementPage` unit test can set `mcpStore.configs = [...]` directly, but needs `vi.mock` for `@/hooks/useFeatureFlags` (`useMcpEnabled` → `[true, true]`), `react-router` `useNavigate`, and probably `useMCPManagement`, `MCPServerModal`, `MCPServerDetails`, and `@/components/Table` if Table internals are unwanted. Badges render with no Router when no `to` is passed. A real `Table` may need Router or tooltip context (unverified).

### Coverage Gaps
All badge-related production code listed in section 2 except the Link variant of `ResourceCounterBadge`. Candidate target files (placement follows the guide's co-located rule):
- `src/pages/settings/administration/components/__tests__/MCPResourceCounters.test.tsx`
- `src/pages/settings/administration/utils/__tests__/columnRenderers.test.tsx`
- `src/pages/settings/administration/__tests__/MCPManagementPage.test.tsx` (the guide shows the sibling `__tests__` location. The existing `ProvidersManagementPage.test.tsx` there is store-only, not a render test.)

---

## 5. Configuration and Environment

### Environment Variables
None for the feature area.

### Configuration Files
`vite.config.ts` (`test.projects` unit/integration, fake-timer and hook-sequence pins, `maxWorkers` cap). Run a single file with `npx vitest run --project unit <path>`. Package scripts include `test:unit:slnt`.

### Feature Flags and Deployment Concerns
The page is gated by the `useMcpEnabled` feature flag (`@/hooks/useFeatureFlags`). Tests must mock it to render the page.

---

## 6. Risk Indicators

- The svg `?react` imports (`assistant-alt`, `lightning`, `workflow`): the sibling test mocks these; whether the global setup stubs them is not verified. Mocking them per file is safe and also lets tests assert which icon rendered.
- `ResourceCounterBadge` without `to` is a role-less div with `aria-label`. Use `getByLabelText`, not `getByRole('link')`.
- Page-level test (`MCPManagementPage`) is heavier: Table, modal, details, flag hook, router, `useMCPManagement` (calls `mcpStore.indexConfigs` on mount, and `@/utils/api` is mocked in unit setup). Higher flake and mocking risk than the component and renderer tests.
- Counts sit in sibling `<span>`s, so `getByText('2')` can match multiple badges when counts repeat. Scope with `within(getByLabelText('Skills'))`.
- `git diff main...HEAD --stat` was not run, so other changed badge files could exist (for example MCPServerDetails). Verify before finalising scope.
- Speculative: asserting header text "Assignments" or the `w-[24%]` class would require rendering a real Table. `columnDefinitions` is not exported from `MCPManagementPage.tsx`, so it can only be checked through the rendered page.

---

## 7. Summary for Complexity Assessment

The change is test-only. It touches three small production units, all presentational and under `src/pages/settings/administration/`: `MCPResourceCounters` (3 `ResourceCounterBadge` children), the `assignments` entry in `createColumnRenderers`, and the `assignments` column definition in `MCPManagementPage`. The expected new surface is 2 to 3 test files under co-located `__tests__/` folders. None of the three units has a test today. Only the `to`/Link variant of the shared `ResourceCounterBadge` is tested.

There is no technical novelty. The patterns to mirror exist in `ResourceCounterBadge.test.tsx` (TestIcon, count and undefined-to-0 assertions) and `MCPServerActions.accessibility.test.tsx` (svg `?react` mocks, `makeServer` factory). The component and renderer tests need no router, store or API. Only the page-level test has real mocking weight (feature flag hook, `useNavigate`, Table, modals, `useMCPManagement`).

Key risks: the page test's mocking cost, ambiguous count queries across the three badges, role-less badge divs needing label queries, and an unverified diff scope because `git diff` was unavailable.

---

## 8. External References

None named by the task (the guide `.ai-run/guides/testing/testing-patterns.md` was read, findings in section 3).
