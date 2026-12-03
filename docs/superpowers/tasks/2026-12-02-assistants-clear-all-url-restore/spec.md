# Assistants list: post-load page sync must not restore cleared filters (EPMCDME-18258)

## Problem

After an Assistants list load, `updateURL` (`src/pages/assistants/hooks/useAssistantsList.tsx:66-85`) rebuilds the whole query from `router.currentRoute.value.query`. That object is a per-render snapshot (`src/hooks/useVueRouter.tsx:193-212`) captured in the closure of the render that started the load. "Clear all" or removing a filter option rewrites the URL at once through `updateUrlWithFilters` -> `replace`; when the GET returns, the older snapshot is merged back and the cleared parameters reappear (technical-analysis, Trace for Clear all).

Why the snapshot is stale (from code trace, not a browser run): react-router 7.18.4 `RouterProvider` applies router state inside `React.startTransition` (`chunk-GR4NQCSD.js:9702-9710`), while the filter state update is a normal update, so the filter render and the load effect still see the old location.

Other writers ruled out by trace (not a browser run):
- The `?project=` link (`ProjectResourceCounters.tsx:47-53`) is a plain link with no `filters_only` marker.
- The saved-filters restore effect (`useAssistantFilters.ts:125-133`) depends on `user?.userId` and `getSavedFilters` (scope only). `loadUser` runs once at app start (`useInitialDataFetch.tsx:34`), so Clear all re-runs neither dependency. Clear all also empties the saved filters (`setFilters(key, {})`), so even a re-run would write nothing.
- `store/assistants.ts:310` writes filters only when `saveFilters` is true and no caller passes it. `clearUrlFilters` runs only on sidebar navigation.
- `updateURL` in `useAssistantsList.tsx` is the only remaining URL writer after a load.

## Approach

Minimum fix, no new mechanism. The only code change is `updateURL` in `useAssistantsList.tsx`:

1. `updateURL` reads the query from the live location at write time (`getRouter().state.location.search`, the same live read already used at `useAssistantsList.tsx:91,118`) instead of `router.currentRoute.value.query`. It drops `page`/`per_page`, adds them back with the existing rules (page only for 2+, per_page only when not the default), and `replace`s with the full resulting query. Every other parameter in the live address is kept as is. (story AC5, D3)
2. Overlapping loads: only the most recent load may write the address. A request counter held in a `useRef` inside `useAssistantsList`; each `loadAssistantsList` call takes a number and skips `updateURL` if a newer call started meanwhile. (story AC6)
3. The request counter is the primary guard for AC1-AC3 (it stops the stale write altogether); the live read is the secondary guard (it makes a write that does happen harmless).
4. `getPageFromURL` stays unchanged: it is read when a load is triggered, not after an await.
5. The Templates tab is not touched: `updateTemplatesURL`, `templatesRequestRef` and `handleTemplatesPageChange` stay as they are. (story AC7, D2, NG5)

Ruled out: reordering so `updateUrlWithFilters` owns page/per_page (touches shared `utils/filters.ts` and Workflows); a "last synced" ref like `useUrlFilterSync.ts` (second mechanism); changing `useVueRouter` snapshot semantics (256 consumers).

## Acceptance criteria

- AC1: Opened with an MCP filter, "Clear all" then 2 s wait: no `mcp_config_ids` in the address, list unfiltered. (story AC1)
- AC2: Opened from Projects management with `?project=<name>`, "Clear all" then 2 s wait: no project parameter, list unfiltered. (story AC2)
- AC3: Removing the MCP server in the "MCP servers" filter leaves no `mcp_config_ids` in the address after the reload. (story AC3)
- AC4: Reload after AC1/AC2 shows an unfiltered list. (story AC4)
- AC5: With a filter applied and page 2 or a non-default page size, a load keeps filter, page and page size in the address. (story AC5)
- AC6: A response of an earlier main-list request does not write the address after a newer request started or filters were cleared. (story AC6)
- AC7: Templates tab unchanged: no code change and no test beyond not touching it. (story AC7)
- AC8: Skills and Workflows code is untouched and behaves as before. (story AC8)

## Verification

Automated (Vitest, `renderHook`, per `.ai-run/guides/testing/testing-patterns.md`; tests are in scope because the user asked for them):
- `src/pages/assistants/hooks/__tests__/useAssistantsList.test.tsx`: the `useVueRouter` mock has a static `query: {}` (`:25-29`) and cannot tell snapshot from live reads. Make the `@/routerInstance` mock's `state.location.search` controllable. Cases: (a) snapshot holds `mcp_config_ids`, live search is empty at write time -> `replace` query has no `mcp_config_ids`; (b) live search has extra params plus page 2 / per_page -> all kept, page and per_page correct; (c) two overlapping loads resolved out of order -> only the newest writes; (d) existing cases (navigated away, favorites) still pass.
- No Templates tests are added or changed.

Browser check (verifies AC1-AC6): run the app, open Assistants with `?mcp_config_ids=<id>`, click "Clear all", and repeat with `?project=<name>` and with removal of the option in the MCP servers filter. Pass criterion: the address has no cleared parameter 2 s after "Clear all" and still has none after a reload. Also confirm page 2 / page size survive a load. If the stale snapshot is not reproduced before the fix, record that, since the live read is still correct.

## Non-goals

- NG1: No changes to MCP usage counts, the MCP filter or the MCP management page. (story NG1)
- NG2: No changes to the Skills and Workflows lists. (story NG2)
- NG3: No change to which filters are saved between visits. (story NG3)
- NG4: The harness UI test `xfail` for the MCP count badge case is not updated. (story NG4)
- NG5: No changes to the Templates tab of the Assistants list. (story NG5)
- No change to `useVueRouter` snapshot semantics, `utils/filters.ts` or `updateUrlWithFilters` (including its dropping of page/per_page on filter change).
- No change to the saved-filters restore effect in `useAssistantFilters.ts:125-133`.

## Decisions

- Live location read at write time over fixing the shared router snapshot: the question was where the stale query comes from; the hook already reads live state.
- Page and page size merged into the live address after the load over moving ownership to `updateUrlWithFilters`. (story D3)
- Request counter ref in `useAssistantsList` over a "last synced" ref or abort of the earlier request: the question was how to stop overlapping loads writing the URL.
- Templates tab not covered, no code or test change. (story D2) — user
- Saved-filters restore effect left unchanged over fixing it: the trace shows it is not involved in the `?project=` case. — user
- Not a MCP-specific defect; the fix is generic to the Assistants list. (story D1, D4)
- Page-read helpers left unchanged over converting them to live reads: they run at trigger time.
- Tests cover the main-list hook only over adding Templates tests: Templates is out of scope.

## Open risks

- The stale-snapshot cause is established by code trace only; the browser check confirms it.
- The Templates tab keeps its own post-page-change address write unchanged; if it shows the same symptom it needs its own ticket (story NG5).
