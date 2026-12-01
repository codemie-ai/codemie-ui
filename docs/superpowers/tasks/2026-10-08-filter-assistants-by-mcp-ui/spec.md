# Spec: Filter Assistants by MCP (frontend) - EPMCDME-15649 (rev 2: panel multi-select)

Story: `docs/stories/2026-10-07-filter-assistants-by-mcp/story.md`. Contract: `technical-analysis.md` section 9 (D1-D6) and 10. Rev 2 follows the user's gate request: add an MCP multi-select dropdown to the Assistants side panel.

## Goal

1. Clicking the Assistants count on an MCP row opens the Assistants All tab with that MCP selected.
2. A new "MCP servers" section in the Assistants filter panel, directly below the Categories section, lets users select several MCP servers.
3. `mcp_config_id` behaves exactly like `project`: a panel-driven, persisted filter (URL plus per-user localStorage, URL wins).

## How the Project section is built (reuse map)

In `pages/assistants/components/AssistantList/AssistantFilters/AssistantFilters.tsx`, Project is one entry in `filterDefinitions` of type `FilterDefinitionType.Multiselect`. Its config sets `filter: true`, `onFilter` (debounced server search through `useDebouncedApply`, 1000 ms), `loading` and `maxSelectedLabels: 3`. Options come from `useProjectOptions` (`userStore.getProjects`). `useResolvedProjectOptions` adds options for selected values that are missing from the loaded list. The generic `<Filters>` component renders the control and calls `handleFiltersApply` with all panel values.

The MCP section copies this shape:
- A new `useMcpOptions` hook with `loadMcpOptions(search)` and a `useResolvedMcpOptions` hook, mirroring the two project hooks. Option label is the MCP `name` and option value is the config `id`.
- A new definition `{ name: 'mcp_config_id', label: 'MCP servers', type: Multiselect }`, inserted immediately after the Categories definition. It is shown on the All tab only; the other tabs omit it.

## Options source and availability

- The list comes from `GET v1/mcp-configs?search=&page=0&per_page=<n>`, first page only, as Project does. The call is made directly through `api` into hook-local state. `mcpStore.indexConfigs` is not used, because it overwrites `mcpStore.configs`, `pagination` and `loading`, which the MCP admin page and the assistant-form marketplace modal (`useMarketplaceModal.ts:88`) share.
- Availability: the MCP admin page is behind `FeatureGuard` [MCP_CONNECT, ENTERPRISE_EDITION] (`router.tsx:601`). The same list endpoint is already called from the assistant form's MCP marketplace modal. Whether the backend serves the list to every authenticated user cannot be confirmed from this repo (see open_risks).
- When MCP Connect is disabled (`useFeatureFlags.ts:73`), the section is hidden and the key is not sent on requests. This keeps stale stored values from filtering a list through a control the user cannot see.
- When the list call fails, log with `console.error` like `useProjectOptions`, show no toast and leave options empty. Selected values still render through name resolution.

## Name resolution

`useResolvedMcpOptions(options, selectedIds)` adds an option for every selected id that is absent from the loaded options. Its label comes from `GET v1/mcp-configs/{id}`, a direct `api` call with `skipErrorHandling`, cached in hook-local state. If the call fails (for example a 404 for a deleted config), the label is the raw id and no toast is raised. `mcpStore.getConfig` is never used.

## Behavior

1. **Deep link.** The Assistants badge in `MCPResourceCounters.tsx` is always a link, also at count 0, with the target built like `ProjectResourceCounters.buildTo`: route `assistants-project`, query `mcp_config_id=<id>`. Skills and Workflows badges are unchanged.
2. **Preselect.** The single URL param is read through the `multiple` type of `knownFilterKeys` into a one-element list, and that server is preselected in the dropdown.
3. **Registration.** `mcp_config_id` is added to the `multiple` list in `knownFilterKeys` (`utils/filters.ts`) and to `FILTER_INITIAL_STATE` (`constants/assistants.ts`) and the `AssistantFilters` interface, following `project` and commit `ec742a73b`. URL form is the repeated key (`mcp_config_id=a&mcp_config_id=b`), the same as `project`. Storage form is an array.
4. **Request.** `scope=visible_to_user`, with no scope override. `filters.mcp_config_id` is always an array, even for one server (`["id1","id2"]`). Selecting several servers is **OR**: assistants with an enabled link to ANY selected server (contract 9.2, a list is OR). Other filters combine with AND.
5. **Persistence.** Same as `project`: URL plus per-user localStorage `filters_assistants.visible_to_user`, with the URL winning. A plain visit to `/assistants` restores the selection.
6. **Deselect or clear.** Deselecting the last server (or the panel Reset) removes the key from state, URL and storage. Other filters stay.
7. **Tabs.** All tab only. The key is ignored on Marketplace, Templates and Favorites, and switching tabs drops it, consistent with the existing scope reset in `useAssistantFilters`.
8. **Unknown or deleted id.** The backend returns 200 with an empty list. Reuse the existing "No assistants found." state (`AssistantGrid.tsx:55-61`). The dropdown shows the raw id as a selected value, which can be deselected.
9. **Indicator.** The multi-select dropdown is the only indicator of the active filter. Deselecting a server (or the panel Reset) is the clear action.

## What the panel makes unnecessary or still needed (vs rev 1)

- **Dropped:** carrying `mcp_config_id` over in `handleFilterChange`. The panel now emits the key in `values`, so replace-on-apply keeps it just as it does for `project`.
- **Dropped:** a custom `updateUrlWithFilters` branch. The key is a registered `multiple` key, so the rebuilt query already includes it.
- **Still needed:** add `mcp_config_id` to `USER_VISIBLE_FILTER_KEYS` (`areFiltersEmpty`), because otherwise the panel Reset appears disabled when only this filter is active. Also check the `isReset` logic in `useAssistantFilters.ts:113-119` and treat the key like `project`.
- **Still needed:** gating by tab, and by the MCP Connect feature flag.

## Acceptance criteria and evidence (tests required)

- AC1: the MCP row Assistants badge links to `/assistants/project?mcp_config_id=<id>`, also at count 0 (new `MCPResourceCounters` test).
- AC2: the dropdown is present below Categories in its own "MCP servers" section on the All tab (`AssistantFilters` unit test for definition order and tab gating).
- AC3: the dropdown is multi-select. Selecting several servers sends `filters.mcp_config_id` as a list, meaning OR (integration, decoded request URL).
- AC4: the deep link preselects the server in the dropdown, and the request has `scope=visible_to_user` plus `mcp_config_id: [id]` (integration).
- AC5: the selection persists like `project`. A plain `/assistants` visit restores it, and the request includes it (integration).
- AC6: deselecting or clearing removes the key from the request, URL, state and `filters_assistants.visible_to_user`, and other filters stay (integration).
- AC7: search and panel apply keep the selection (unit plus integration).
- AC8: an unknown id gives the empty state with the raw id as a selected value, and no toast on a 404 lookup (integration).
- AC9: with MCP Connect disabled the section is hidden and the key is not sent (unit).

## Non-goals

- No changes to EPMCDME-15629 badges or counts, the Skills/Workflows drill-down, or MCP usage/delete logic.
- No scope override, no dedicated query param, no camelCase `mcpConfigId`.
- No use of `mcpStore.indexConfigs` or `mcpStore.getConfig` for the panel, and no new error state.
- No separate active-filter badge or clear control outside the dropdown.
- No pagination or infinite scroll in the dropdown (first page plus server search, like Project).
- No backend changes. The backend must ship first, because an older backend ignores the key and returns the full list.
- No marketplace/templates/favorites support, no new feature flag, and no Jira changes.

## Risks

See open_risks in the digest: story/spec contradictions, endpoint availability, and complexity.

## Decisions

- Chip dropped by the user at spec.approved (2026-10-08); departs from the Jira ticket wording 'filter chip', multi-select dropdown shows and clears the selection.
