# Technical Research

**Task**: mcp sort useMCPManagement store
**Generated**: 2026-12-09
**Research path**: filesystem

---

## 1. Original Context

Review the open threads on GitLab MR 2053 (https://gitbud.epam.com/epm-cdme/codemie-ui/-/merge_requests/2053, "EPMCDME-15540: Sort MCP servers by name", branch EPMCDME-15540_sorting-mcp-servers-by-name, head 67ba04019) and determine, per thread, whether it is valid against the code on this branch and what (if anything) should change. The MR adds Name sort to the MCP Servers admin list (backend-driven: `sort_by=name&sort_order=asc|desc` sent by `mcpStore.indexConfigs`; a companion backend MR adds those params, they are not on backend main yet).

Open threads:
1) [ac-gap] "Saving a server can leave it on the wrong page of a Name-sorted list" - useMCPManagement.ts:88. Claim: submit handler (~131-152) only saves and calls `handleModalClose()`; in store/mcp.ts create/clone use `this.configs.unshift(result)` (~:310, :346), rename replaces the row at its old index (~:389), so with an active Name sort the saved row can sit on the wrong page/position until next fetch. Misses AC "Given the MCP Servers list spans multiple pages, when the user sorts by Name, then the sort order is applied consistently across the full dataset, not just the currently displayed page." Recommendation: after a successful create/clone/edit, refetch via `fetchConfigs` in useMCPManagement with the active sort and page size, like `UsersManagementPage.refresh`.
2) [merge-blocker] "The Name sort control does not reorder servers until the backend is upgraded" - useMCPManagement.ts:78. Backend target-branch router declares neither `sort_by` nor `sort_order`; companion backend MR adds them. Recommendation: merge/deploy backend first and verify both directions are honored.
3) Sonar: "Quality Gate failed - 8 New Code Smells" on PR 2053 (project codemie-ui). Details not in the thread; derive from the MR diff if possible, check `.ai-run/guides/quality-gates.md` for running sonar locally. Do not run anything needing credentials you lack.

Resolved (not re-litigated): sort cycle reuses useTableFilters.onSort; mount effect resets page to MCP_DEFAULT_PAGE; `?? 'asc'` fallback never reached when sort cleared; console.log calls pre-exist on main.

Deliverable: per thread valid / invalid / partly valid with file:line evidence, minimal fix, MR scope. Stale run `docs/superpowers/tasks/2026-12-09-check-mr-comment-*` may be glanced at.

---

## 2. Codebase Findings

### Existing Implementations

Purpose A - keep the visible list consistent with the active sort after a save.
- `src/pages/settings/administration/hooks/useMCPManagement.ts:131-153` `handleModalSubmit`: calls `mcpStore.cloneConfigFromForm` / `updateConfig` / `createConfig`, shows placeholder-warning toast, then `handleModalClose()`. No list refetch. Deps `[editingServer, modalMode, cloneSource, handleModalClose]`. Only consumer: `MCPManagementPage.tsx:115,199` (`onSubmit`); tests at `hooks/__tests__/useMCPManagement.test.ts:123,247,267`.
- `src/store/mcp.ts:310` / `:346` `createConfig` / `cloneConfigFromForm`: `this.configs.unshift(result)`; `pagination.totalCount += 1` (`:311`, `:347`); `totalPages` not recomputed. Untouched by this MR: same lines on main (`git show main:src/store/mcp.ts` lines 253, 289).
- `src/store/mcp.ts:387-390` `updateConfig`: replaces row at its existing index (main:332, unchanged). `deleteConfig` `:457-458` filters row and decrements `totalCount`, no refill from next page (unchanged).
- `useMCPManagement.ts:73-82` `fetchConfigs(page, perPage, nextSort)`: the single loader used by mount (`:100`), sort change (`:88`), page change (`:106`). It is the function thread 1 proposes to call. Closed over nothing mutable (`useCallback([])`); `sort` and `pagination` are in scope in the hook (`:34`, `:66`).
- Analogue cited by the thread: `src/pages/settings/administration/UsersManagementPage.tsx:233-237` `refresh` = `loadUsers(pagination.page, pagination.perPage, effectiveFilters)`; used after edit/budget save (`:258`, `:550`, `:603`) and `refreshFromFirstPage` (`:303-307`) after create (`:558`).

Purpose B - send Name sort to the backend.
- `useMCPManagement.ts:73-82`: `sortKey==='assignments'` -> `sort_by_usage` filter (admin/maintainer only, `:69`) and no sort arg; any other key -> 4th arg `nextSort` to `indexConfigs`.
- `src/store/mcp.ts:107-114` `requestConfigPage`: `if (sort?.sortKey) { params.sort_by = sortKey; params.sort_order = sortOrder ?? 'asc' }`; query built at `:118-125`, GET `v1/mcp-configs`.
- `MCPManagementPage.tsx:91`: only `assignments` is gated by `canSort`; `name` (`:39-43`, `sortable: true`) is now sortable for every user (before: admin/maintainer only). Default sort `MCP_DEFAULT_SORT = {name, asc}` (`src/constants/mcp.ts:38`), so every mount sends `sort_by=name&sort_order=asc`.
- Backend, sibling checkout `C:/Dev/codemie-dev/codemie` (branch `EPMCDME-15540_sorting-mcp-servers-by-name`, HEAD 2f2f5d12f, merge of main): `src/codemie/rest_api/routers/mcp_config.py:163-164` declares `sort_by: MCPConfigSortBy | None` (name is the only value) and `sort_order: Literal["asc","desc"] = "asc"` (422 on other values, test `test_mcp_config_list_sort.py:100`); `mcp_config_service.py:881-882` says sort_by_usage wins when honoured, sort_order ignored without sort_by. Backend `main` router (`git show main:src/codemie/rest_api/routers/mcp_config.py`) greps only `sort_by_usage` (`:162`, `:186`, `:205`), no `sort_by`/`sort_order`.
- The branch's backend change set: 26 files incl. repository `_order_by` (lower(name), id tie-break), router, service, openapi baseline.

Purpose C - separate marketplace list from management list (other MR change): `mcpMarketplaceStore` (`mcp.ts:~517-543`), consumed by `MCPMarketplaceModal.tsx:88`, `useMarketplaceModal.ts:88,135`; `AssistantDetailsSidebarSections.tsx:97` still reads `mcpStore.configs`.

Other touched code: `MCPManagementPage.tsx` (`sort`/`onSort`/`handlePageChange` now from the hook); `mcp.ts` `fetchConfigList` (`:~133-176`, 7 parameters, shared by both stores via per-list seq counters `:96-97`).

### Decisions Already in the Code
- List mutation after save is optimistic-local (unshift / in-place replace), never refetched; same for all admin stores (`categories.ts:130`, `providers.ts:84`, `projects.ts:261` unshift). Alternative: `UsersManagementPage` refetches. Reason: none found.
- Sort is hook-local state, not in `mcpStore.filters` (`useMCPManagement.ts:64-66` comment: marketplace shares filters).
- Page resets to `MCP_DEFAULT_PAGE` on mount (`:98-100`) and on sort change (`:88`).
- Backend dependency is by query-string only; no feature flag or capability check in the UI (searched `sort_by`, `sort_order` across `src/` non-test: no gating).

### Task Statements Checked Against the Code
- T1 "submit handler only saves and calls handleModalClose" - holds (`useMCPManagement.ts:131-151`).
- T1 "create/clone use unshift (~:310, :346); rename replaces at old index (~:389)" - holds, line numbers exact; also holds on main (not introduced by this MR).
- T1 "saved row can sit on wrong page/position until next fetch" - holds mechanically: new row goes to index 0 of whichever page is shown (sorted order not consulted); renamed row keeps index; `totalPages` not updated on create.
- T1 "misses AC (sort applied consistently across full dataset)" - the AC is about the sort action; sort action does reload from page 0 with `sort_by` for the full dataset (`:84-91`). The post-save case is not covered by that code path. Partly holds.
- T1 "like UsersManagementPage.refresh" - holds (`UsersManagementPage.tsx:233-237`).
- T2 "backend target-branch router declares neither sort_by nor sort_order" - holds for backend `main` (see above); sibling checkout of the same-named branch declares both. Whether that backend MR is merged/deployed: unverified (needs GitLab/backend release state).
- T2 "line 78 passes `byUsage ? undefined : nextSort`" - holds.
- T3 "8 New Code Smells" - unverified: report not reachable (see Section 5/6).
- Resolved items: `?? 'asc'` at `mcp.ts:112` still present; console.log at `mcp.ts:~117,~130` moved from `indexConfigs` (main) into `requestConfigPage` - same statements, new location.

### Consumers of Changed Contracts
- `mcpStore.indexConfigs` gained 4th arg `sort`: callers non-test: `useMCPManagement.ts:78` only (marketplace moved to `mcpMarketplaceStore.indexConfigs`, 3 args). Others get `undefined` -> no `sort_by`.
- `useMCPManagement` return shape changed (removed `usageSort`, `loadConfigs`, `handleSort`; added `sort`, `onSort`, `handlePageChange`): consumer `MCPManagementPage.tsx:105-121` updated. No other importers found.
- `mcpStore` no longer used by marketplace modal; `mcpStore.configs` still read by `AssistantDetailsSidebarSections.tsx:97` (management list, not marketplace).
- `GET v1/mcp-configs` query contract: new `sort_by`/`sort_order` sent on every management fetch, including for non-admin users.

### Architecture and Layers Affected
Page (`MCPManagementPage.tsx`) -> hook (`useMCPManagement.ts`) -> Valtio store (`store/mcp.ts`) -> REST `v1/mcp-configs`; constants (`constants/mcp.ts`); marketplace modal components.

### Integration Points
Backend `GET /v1/mcp-configs` (companion MR); `useTableFilters` (`src/hooks/useTableFilters.ts:51-99`, controlled mode).

### Patterns and Conventions
Hook-owned fetch + store holds results; `// noinspection JSIgnoredPromiseFromCall` on floating promises; errors from the loader are logged, not thrown (`:79-81`), so a refetch failure would not fail a submit.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/quality-gates.md:61-67` (sonar gate), `:81-87` (opt-in pre-push). Other guides not consulted (not needed for these threads).

### Architectural Decisions
None found on post-save list refresh or backend-sort rollout order. Stale run `2026-12-09-check-mr-comment-*`: `implementation-notes.local.md` records only the mount-page-reset change (resolved thread); `code-review-brief.local.md` = approve, 0 findings (edge-case lens only). No prior conclusions on these three threads. The committed `docs/superpowers/tasks/2026-11-05-epmcdme-15540-*` files are part of the MR diff.

### Derived Conventions
Admin pages either optimistic-mutate (categories, providers, projects, MCP) or refetch (users).

---

## 4. Testing Landscape

### Existing Coverage
`hooks/__tests__/useMCPManagement.test.ts` (+150 lines; `handleModalSubmit` at `:123,247,267`), `store/__tests__/mcp.test.ts` (+329), `MCPManagementPage.sort.test.tsx`, `MCPManagementPage.sort.integration.test.tsx` (new, 122 lines), `MCPToolkit.test.tsx`. Framework: vitest (per AGENTS.md).

### Testing Framework and Patterns
Hook tests mock `mcpStore` methods; no assertion found that a save triggers a list refetch.

### Coverage Gaps
Post-save list position under an active sort: untested (and unimplemented). Tests not run in this analysis.

---

## 5. Configuration and Environment

### Environment Variables
`SONAR_TOKEN`: unset in this shell (checked with `${SONAR_TOKEN:+x}`, value not printed). `CODEMIE_PREPUSH_ENABLED` gates the pre-push sonar hook (`quality-gates.md:83`).

### Configuration Files
`sonar-project.properties`: `sonar.exclusions` includes `**/constants/**` (so `src/constants/mcp.ts` is not analysed); `sonar.test.inclusions=**/*.test.ts` (does NOT match `*.test.tsx`, so `MCPManagementPage.sort.integration.test.tsx`, `MCPManagementPage.sort.test.tsx`, `MCPToolkit.test.tsx` may be analysed as source); `sonar.cpd.exclusions` includes `**/__tests__/**`; ignore rules e1-e11 incl. S6606 everywhere, S2004/S5332/S4784 in `__tests__`. Local run: `npm run sonar-local` -> `scripts/sonar/run-local-sonar.mjs` (exists); it runs full coverage then uploads analysis for the branch and waits for the gate; skips (exit 0) when token unset or host unreachable.

### Feature Flags and Deployment Concerns
No UI flag for backend sort support. Backend `main` vs branch difference is the only rollout dependency.

---

## 6. Risk Indicators

Per-thread verdicts:

- **Thread 1 - partly valid.** Facts and line numbers are correct, but the behaviours (unshift `mcp.ts:310,346`; in-place edit `:389`) are identical on main and were not changed by the MR; the MR makes them visible because Name sort is now user-selectable (and `sort_by_usage` already had the same issue). The AC sentence is satisfied for the sort action itself (`useMCPManagement.ts:84-91` refetches page 0 with the sort); it is not satisfied for post-save position. Minimal fix if taken: in `handleModalSubmit`, after the store call succeeds and before/after `handleModalClose()`, call `await fetchConfigs(pagination.page, pagination.perPage, sort)` (create/clone could use `MCP_DEFAULT_PAGE` instead) and add `fetchConfigs, pagination.page, pagination.perPage, sort` to the deps (`:152`); update the three `handleModalSubmit` tests (`:123,247,267`) and add one asserting `indexConfigs` is called with the active sort. Side effects: table `loading` flicker; `fetchConfigs` swallows errors, so submit still succeeds. In MR scope: defensible either way (single-file, ~3 lines); it is a pre-existing gap, so a follow-up ticket is equally valid. The same gap exists after delete (`mcp.ts:457-458`, page left short) - not raised in the thread.
- **Thread 2 - valid as a release-ordering concern, not a code defect.** `useMCPManagement.ts:78` -> `mcp.ts:107-110` send the params correctly; the sibling backend branch honours them (`mcp_config.py:163-164`), backend main does not (declares only `sort_by_usage`). Against old backend: unknown query params are expected to be ignored (not verified against a running instance), so `asc` looks right only because the backend default is name order, and `desc` does not reorder; no error shown. Fix is process: merge/deploy backend first, state the dependency in the MR description; no UI change. Not in MR code scope. Backend MR merge state: unverified.
- **Thread 3 - cannot be verified here.** `SONAR_TOKEN` unset and the PR report needs auth, so the 8 smells cannot be listed; `npm run sonar-local` was not run (needs token, network, full coverage run, uploads analysis). `npx eslint` on the 6 changed non-test source files reports nothing, so the smells are Sonar-only rules. Candidates derivable from the diff, most likely first:
  1. `src/store/mcp.ts:~215-220` `sort: SortState | undefined = undefined` in `indexConfigs` (typescript:S4623, redundant undefined default). Fix: `sort?: SortState`. High confidence.
  2. Lines moved into `requestConfigPage`/`fetchConfigList` count as new code to Sonar: the two `console.log` calls and `catch (error: any)` / `(config: MCPConfig)` code that existed on main. Rule-dependent; low-medium.
  3. `fetchConfigList` (`mcp.ts:~133-176`): 7 parameters (S107 flags above 7, at the limit) and an estimated cognitive complexity of roughly 12-16 (nested `if` in try/catch/finally plus eight `??`), near the S3776 threshold of 15. Medium-low.
  4. `useMCPManagement` hook: added `&&`-chain and ternary in `fetchConfigs` (`:75-76`) on top of an already large function body; only flagged if the function crosses 15. Low.
  5. New `.test.tsx` files (not matched by `sonar.test.inclusions`) may be analysed as source. Low.
  Eight cannot be reached from the diff alone; to settle, open the PR dashboard (needs login) or run `SONAR_TOKEN=<token> npm run sonar-local` on a network that reaches the Sonar host.
- Speculative: if thread 1's refetch is added, rename/edit under `sort_by_usage` also reloads, which is the desired behaviour.

---

## 7. Summary for Complexity Assessment

Three review threads touching two files (`useMCPManagement.ts`, `store/mcp.ts`) in a page -> hook -> store chain. Thread 1 is the only potential code change: a ~3-line refetch in `handleModalSubmit` plus tests, built on the existing `fetchConfigs` loader; it addresses a behaviour that already exists on main. Thread 2 needs no code change (backend rollout order). Thread 3 is unresolved evidence: the smell list is not reachable without credentials; one concrete candidate (`= undefined` default) is a one-token fix.

Test posture: hook and store tests exist and were extended; no test covers post-save list position. Nothing was executed.

---

## 8. External References

None named by the task as a source of truth other than the MR/Sonar URLs, which were not fetched (no network/credentials). The sibling backend checkout `C:/Dev/codemie-dev/codemie` was read as evidence for thread 2 (see Section 2, Purpose B).
