# EPMCDME-16492 - MCP per-type usage counts (UI sub-task D)

## Goal
Adapt the MCP admin UI to the final backend contract (backend branch EPMCDME-16640): three nullable per-type linked counts, no `usage_count`, delete refusal details, sortable Assignments. Builds on the 15629 work already on this branch (Assignments column, `mcp_config_ids` URL filters, `useMcpFilterValidation`, empty state). Assumption: this UI is released together with backend 16640, so the UI does not need to tolerate the old contract (`usage_count` present, counts absent).

## Behavior
1. **Counts.** `linked_assistants_count`, `linked_skills_count`, `linked_workflows_count` are typed `number | null` (`types/entity/mcp.ts:57-60`). The MCP list (`MCPResourceCounters`) and the details panel (`MCPServerDetails`, replacing `ServerUsageSection`) show all three. `null` renders "—", never 0; a real 0 renders 0. If all three are null, the cell shows a single "—".
2. **Shared badge.** `ResourceCounterBadge` accepts `number | null | undefined`. Only `null` renders "—"; `undefined` still renders 0, so Projects and Categories screens are unchanged. Only MCP passes null.
3. **usage_count removal.** Remove MCP `usage_count` outright from types, `MCPServerDetails` (:155-163,191), `MCPMarketplaceCard` (:181-191), mocks and tests (`store/__tests__/mcp.test.ts`, `MCPMarketplaceCard.test.tsx`, `useMCPManagement.test.ts`, `MCPServerDetails.test.tsx`). Skills and CLI-insights `usage_count` stay untouched.
4. **Filter links.** Clicking a count opens the matching list with `mcp_config_ids` as an array for all three; the workflows link (`MCPResourceCounters.tsx:56`) changes from a string to `[config.id]`. The filter keeps travelling in the JSON `filters` param as today; no change to list pages. A count link opens the list with only the MCP filter applied: it carries `filters_only=true`, which makes `getFilters` replace the saved filters of that list with the URL ones. The marker applies once.
5. **Visibility explanation.** One shared tooltip constant, attached only to numeric counts (never to "—"), in the MCP list and details panel. It states that the number counts all dependents while the filtered list shows only what the viewer can see. No note on the Assistants/Skills/Workflows lists. Counting rule (backend !4892): a resource counts when it has this server enabled with its catalogue id, custom copies included; disabled entries do not count. The same rule drives the filter, the usage sort and the delete guard.
6. **Delete 409, end to end.** `api.ts` toasts a generic error before the store catch unless `skipErrorHandling` is set (`utils/api.ts:99-140`), so `mcpStore.deleteConfig` passes `skipErrorHandling` and reads the error body from `error.parsedError` (`utils/api.ts:195`), not axios-style `response.data`. One pure formatter builds a single message from `parsedError`: when `details` carries `linked_*_count` it lists Assistants/Skills/Workflows counts; when `details` is a string or counts are absent (race-path 409) it uses `message`, else `help`. The message is built from numbers and rendered as plain text (no new HTML sink). The delete caller in `useMCPManagement` (`handleDeleteServer`, `handleDeleteFromDetails`) is the single place that catches the rethrow and shows that message once via `toaster`; no generic toast also fires. The confirm dialog and the details panel close only after a successful delete; on refusal the details panel stays open (when delete started from it) and the MCP stays in the list. The other axios-shaped catches in `store/mcp.ts` (index/create/clone/update) are left as is - a known leftover. Both delete entry points (row menu and details panel) confirm in one shared dialog, which sends one delete at a time and states that disabled entries are removed from other assets and disabled custom copies lose their catalogue link.
7. **Sortable Assignments.** The Assignments column becomes `sortable`. Sort state `{sortKey, sortOrder}` lives in `MCPManagementPage`/`useMCPManagement` (the page has none today). It is sent as `sort_by_usage=asc|desc` on every `indexConfigs` call, including pagination and refresh after edits, and is never written via `setFilters`/shared `this.filters`, so the assistant-editor picker is unaffected and it cannot outlive a role change. Changing the sort resets to the first page. Clicking Assignments cycles asc, desc, none (none = name order, the backend default); if `TableColHeader` cannot express the third state, the cycle is asc, desc only. The Name column's dead `sortable` flag is removed (the backend has no name sort). The column is sortable only for admin-or-maintainer viewers, matching when the backend returns counts and honors `sort_by_usage`; other viewers send no sort and stay name-sorted.
8. **Shared count rendering.** The details panel reuses `MCPResourceCounters` (or one shared helper) instead of its own copy, so null handling, links, all-null collapse and tooltip are defined once. `MCPResourceCounters` passes `linked_*_count` through untouched. A missing (`undefined`) count is treated as `null` here; the shared badge is unchanged.

## Acceptance criteria
- AC1: list row and details panel show three counts; null shows "—", 0 shows 0; all-null shows one "—".
- AC2: "Usage Count" is gone from the details panel and `MCPMarketplaceCard`; no MCP `usage_count` remains in types, mocks, tests.
- AC3: each count link opens its list with `mcp_config_ids` as an array (workflows included). Only the MCP filter is applied, whatever filters were saved before.
- AC4: tooltip explanation is on each numeric count in list and details, never on "—"; both use the same renderer.
- AC5: a refused delete (409) sets `skipErrorHandling`, shows exactly one message with per-type counts (message/help fallback for the string-`details` shape), keeps the MCP in the list and the details panel open, and raises no unhandled rejection; a successful delete closes the confirm and panel. The details panel deletes only after confirmation, and a double confirm sends one delete.
- AC6: the Assignments header sorts via `sort_by_usage` across pages and refreshes without leaking into shared filters; non-admin/non-maintainer viewers stay name-sorted; the Name header shows no sort affordance.
- AC7: `ResourceCounterBadge` null shows "—", undefined shows 0. In `MCPResourceCounters` a missing count shows "—".
- AC8: unit/component tests cover null vs undefined vs 0 (badge and `MCPResourceCounters`), removed Usage Count, array filter link, delete error (both shapes, one message shown), sortable column (sort kept on pagination/refresh), badge undefined vs null.
- AC9: an unknown `mcp_config_ids` link shows only the list's empty state (no error toast).
- AC10: with MCP Connect disabled (flags loaded), Skills and Workflows ignore a saved MCP filter and remove it from storage and the URL, as Assistants does.
- AC11: in the workflow editor, a server named by an unresolved `name` MCP issue is marked unavailable in the MCP section and the MCP Servers popup, even if its cached catalogue entry looks available.

## Non-goals
- Jira AC6 (report `disabled_mcp_servers` after assistant rollback / workflow restore) is deferred: the UI has no caller of either rollback endpoint, and no unused API methods or message components are added. Update the Jira ticket; add it in a later request that introduces the caller.
- Per-tab project/marketplace breakdown; Marketplace drill-down/filter; maintainer menu access; backend changes.
- Switching `mcp_config_ids` to a repeatable query param (backend reads it only from JSON `filters`).
- Changing Skills / CLI-insights `usage_count`; changing Projects/Categories badge behavior.
- A visibility note on the Assistants/Skills/Workflows lists.
- Reworking error handling of the store's index/create/clone/update catches.

## Decisions
- Keep `mcp_config_ids` in the JSON `filters` param over a repeatable query param (backend contract; 15629 already matches).
- Use backend `sort_by_usage=asc|desc` over client-side sorting (must work across pages).
- Remove MCP `usage_count` outright over tolerating its presence (UI ships together with backend 16640) — user
- Render delete counts from `parsedError.details.linked_*_count` with message/help fallback over showing the raw message only.
- Suppress the generic api toast with `skipErrorHandling` and show the message once in the hook over letting the store show it.
- Sort state held in the page/hook, not shared store filters, over `setFilters`.
- Remove the Name column's dead sortable flag over defining it as "clear usage sort".
- Reuse `MCPResourceCounters` in the details panel over a second renderer.
- Defer disabled_mcp_servers messaging, no dead code — user
- Only null shows "—"; undefined stays 0 on the shared badge — user
- Tooltip-only visibility explanation over list-page notes — user

## Risks
- Jira text says `usage_count` stays and `mcp_config_ids` is a repeatable param; backend differs. Jira should be corrected.
- Backend returns counts to maintainers too, though maintainer menu access is out of scope.
- Unverified: whether the table blocks header clicks while loading (stale list responses on quick sort changes; plan may add a request counter in `indexConfigs`) and whether `TableColHeader` supports a three-state cycle.
- Backend contract was read from a working tree, not diffed against main.
