# Filter Assistants by MCP (UI) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** MCP row Assistants badge deep-links to the Assistants All tab; the Assistants filter panel gets an "MCP servers" multi-select (below Categories) backed by a persisted `mcp_config_id` multiple filter, like `project`.

**Architecture:** Register `mcp_config_id` as a `multiple` filter key (URL + per-user localStorage). Two new hooks (options, name resolution) mirror `useProjectOptions`/`useResolvedProjectOptions` but call `api` directly, never `mcpStore`. One new `Multiselect` definition in `AssistantFilters.tsx`, All tab + MCP Connect only.

**Tech Stack:** React 18, TypeScript, Valtio, react-router 7, Vitest + RTL (`unit` / `integration` projects).

**Spec:** `docs/superpowers/tasks/2026-10-08-filter-assistants-by-mcp-ui/spec.md` (analysis: `technical-analysis.md` §9, §10).

Commit per task using the repository's existing convention (ticket key EPMCDME-15649 per `.ai-run/guides/standards/git-workflow.md`). Follow AGENTS.md and `.ai-run/guides`. No backend or Jira changes; EPMCDME-15629 behaviour (Skills/Workflows badges, counts) is untouched.

## Acceptance criteria

- AC1: MCP row Assistants badge links to `/assistants/project?mcp_config_id=<id>`, also at count 0.
- AC2: "MCP servers" section sits directly below Categories on the All tab only.
- AC3: Several selected servers send `filters.mcp_config_id` as a list (OR); always an array, even for one.
- AC4: Deep link preselects the server; request has `scope=visible_to_user` and `mcp_config_id: [id]`.
- AC5: Selection persists like `project` (URL wins, localStorage `filters_assistants.visible_to_user`); plain `/assistants` restores it.
- AC6: Deselect/Reset removes the key from request, URL, state and storage; other filters stay.
- AC7: Search and panel apply keep the selection.
- AC8: Unknown id shows "No assistants found." with the raw id as a removable selected value; 404 lookup raises no toast.
- AC9: With MCP Connect disabled the section is hidden and the key is not sent.

## Global Constraints

- URL/API key is `mcp_config_id` (snake_case); URL form is repeated key; storage form is array.
- No scope override; no `mcpStore.indexConfigs`/`getConfig`; no chip; no new error state; no pagination in dropdown (first page + server search, like Project).
- Name lookup `GET v1/mcp-configs/{id}` uses `skipErrorHandling`; fallback label is the raw id.
- Options failure: `console.error`, no toast, empty options.

## Review Focus

- Multiple-key URL serialisation: `mcp_config_id=a&mcp_config_id=b` round-trips via `getFilters`/`updateUrlWithFilters`; single deep-link param becomes a one-element array.
- localStorage restore: stale stored id (deleted config) yields empty state with raw id, removable; URL beats storage.
- MCP Connect off: section hidden AND key stripped from the request even if stored/in URL.
- No `mcpStore` side effects: `mcpStore.configs`/`loading` untouched by panel hooks.
- Fallback to raw id on 404 with no toast.
- All tab only: key dropped on Marketplace/Templates/Favorites and when switching tabs.
- Reset button enabled when only this filter is active.

---

### Task 1: Register the `mcp_config_id` filter key

Test-first: yes — extend `useAssistantFilters.test.ts` and a `utils/__tests__/filters` test: URL `?mcp_config_id=a&mcp_config_id=b` yields `filters.mcp_config_id === ['a','b']`, and Reset detection treats it as active; fails because the key is not in `knownFilterKeys`/`FILTER_INITIAL_STATE`.

**Files:**
- Modify: `src/utils/filters.ts:53-80` (add to `multiple` list, beside `project`)
- Modify: `src/constants/assistants.ts:200-220` (`FILTER_INITIAL_STATE`: `mcp_config_id: []`)
- Modify: `src/pages/assistants/hooks/useAssistantFilters.ts:28-38,113-119` (`AssistantFilters.mcp_config_id?: string[]`; `isReset` treats it like `project`)
- Modify: `AssistantFilters.tsx:41-48` (`USER_VISIBLE_FILTER_KEYS` += `mcp_config_id`)
- Test: `src/pages/assistants/hooks/__tests__/useAssistantFilters.test.ts`

**Interfaces:** Produces `AssistantFilters.mcp_config_id?: string[]`; key persisted via the normal `setFilters`/`getFilters` path.

- [ ] Write the failing tests (URL multi-key read, storage array, key kept on replace-apply, `isReset`/`areFiltersEmpty` with only this key).
- [ ] Run `npx vitest run --project unit src/pages/assistants/hooks/__tests__/useAssistantFilters.test.ts`; expect FAIL.
- [ ] Register the key in the four places above, following commit `ec742a73b` and `project`.
- [ ] Re-run; expect PASS. Commit.

### Task 2: `useMcpOptions` and `useResolvedMcpOptions` hooks

Test-first: yes — new hook tests fail because the hooks do not exist.

**Files:**
- Create: `src/hooks/useMcpOptions.ts`, `src/hooks/useResolvedMcpOptions.ts` (siblings of `useProjectOptions.ts`/`useResolvedProjectOptions.ts`)
- Test: `src/hooks/__tests__/useMcpOptions.test.ts`, `src/hooks/__tests__/useResolvedMcpOptions.test.ts` (model on `useProjectOptions.test.ts`)

**Interfaces:**
- Produces: `useMcpOptions(): { options: {label: string; value: string}[]; loading: boolean; loadMcpOptions(search?: string): Promise<void> }`
- Produces: `useResolvedMcpOptions(options, selectedIds: string[]): options` (same option type, selected-but-missing ids appended)
- Consumes: `api` from `@/utils/api`.

- [ ] Write failing tests: `loadMcpOptions('x')` calls `v1/mcp-configs?search=x&page=0&per_page=<n>` and maps `name`->label, `id`->value; failure logs `console.error`, options empty, no toast; `mcpStore` state unchanged. Resolver: id absent from options triggers one `GET v1/mcp-configs/{id}` (`skipErrorHandling`) and is labelled by `name`; cached (no repeat call on rerender); 404 gives raw id label; ids already in options trigger no call.
- [ ] Run the two files; expect FAIL.
- [ ] Implement with hook-local state; copy the `useProjectOptions` structure and per_page style. Never import `mcpStore`.
- [ ] Re-run; expect PASS. Commit.

### Task 3: "MCP servers" panel section with gating

Test-first: yes — extend `AssistantFilters.unit.test.tsx` and `useAssistantFilters.test.ts`: definition order Categories -> MCP servers on ALL tab; absent on other tabs and when MCP Connect is off; key stripped from request filters when off or off the ALL tab; fails because no definition exists.

**Files:**
- Modify: `AssistantFilters.tsx` (insert `{ name: 'mcp_config_id', label: 'MCP servers', type: FilterDefinitionType.Multiselect }` directly after Categories, with `filter: true`, `onFilter` via `useDebouncedApply` (same 1000 ms as Project), `loading`, `maxSelectedLabels: 3`; options = `useResolvedMcpOptions(useMcpOptions().options, values.mcp_config_id)`; initial `loadMcpOptions()` on mount only when enabled)
- Modify: `useAssistantFilters.ts:64-79` (in the `filters` memo drop `mcp_config_id` unless scope is `visible_to_user` and MCP Connect is enabled, next to the existing scope reset)
- Test: `AssistantFilters/__tests__/AssistantFilters.unit.test.tsx`, `hooks/__tests__/useAssistantFilters.test.ts`

**Interfaces:** Consumes Task 1 key and Task 2 hooks; MCP Connect flag from `useFeatureFlags` (`MCP_CONNECT`, see `hooks/useFeatureFlags.ts:73`).

- [ ] Write failing tests (order, tab gating, flag gating, key not sent, apply with search keeps selection).
- [ ] Run both files; expect FAIL.
- [ ] Implement as above; mirror the Project definition. Reuse existing hook mocking style for the flag.
- [ ] Re-run; expect PASS. Commit.

### Task 4: MCP row Assistants badge link

Test-first: yes — new `MCPResourceCounters` test asserts the Assistants badge `href` is `/assistants/project?mcp_config_id=<id>` at counts 5 and 0; fails because the badge has no `to`.

**Files:**
- Modify: `src/pages/settings/administration/components/MCPResourceCounters.tsx:31-35` (add `to` built with `router.resolve({ name: 'assistants-project', query: { mcp_config_id: config.id } })`, as `ProjectResourceCounters.tsx:44-58` `buildTo`); Skills/Workflows badges unchanged.
- Test: `src/pages/settings/administration/components/__tests__/MCPResourceCounters.test.tsx` (new)

- [ ] Write failing test (also asserts Skills/Workflows badges are not links).
- [ ] Run it; expect FAIL.
- [ ] Add the `to` prop.
- [ ] Re-run; expect PASS. Commit.

### Task 5: Assistants page integration tests

Test-first: no — behavior is already implemented by Tasks 1-4; this task adds end-to-end acceptance tests (they must pass on first run; if one fails, fix the owning task's code).

**Files:**
- Test: `src/pages/assistants/__tests__/AssistantsListPage.integration.test.tsx` (follow the `integration_type` pattern at :1119-1178: decoded `global.fetch` URL, `renderPage`, `mockAPI`)

- [ ] Add cases: deep link `/assistants/project?mcp_config_id=R` preselects R and request has `scope=visible_to_user` + `"mcp_config_id":["R"]` (AC4); two servers selected -> list of two (AC3); search keeps selection (AC7); persistence restore on plain `/assistants` (AC5); deselect last -> no key in request, URL and `filters_assistants.visible_to_user`, other filter kept (AC6); unknown id (config lookup 404, list empty) -> "No assistants found.", raw id shown as selected, no toast (AC8); section absent on Marketplace tab; MCP Connect disabled -> section hidden and key not in request (AC9).
- [ ] Run `npx vitest run --project integration src/pages/assistants/__tests__/AssistantsListPage.integration.test.tsx`; expect PASS. Commit.
