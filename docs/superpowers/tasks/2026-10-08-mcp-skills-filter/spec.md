# Spec: Filter Skills by MCP catalog entry, linked from MCP management

**Ticket**: EPMCDME-15653 (frontend only)
**Date**: 2026-10-08

## Problem

A platform user managing MCP server configurations has no way to see which Skills reference a
given MCP catalog entry. EPMCDME-15629 added a Skills count badge per MCP row; this ticket makes
that count actionable (navigate into a filtered Skills list) and adds the underlying filter to
Skills management so it can also be applied directly.

## Approach

Two independent, additive changes, each following an existing pattern in the codebase rather than
introducing a new one:

1. **New `mcp_config_ids` filter on Skills list.** Add an "MCP SERVERS" multiselect filter
   definition to `SkillsFiltersComponent` (`src/pages/skills/components/SkillsFilters.tsx`),
   positioned after `categories` and before `created_by`, built the same way the `categories`
   filter is: a `FilterDefinitionType.Multiselect` entry whose options are loaded in a
   `useCallback` + `useEffect` pair, sourced from the MCP catalog (`mcpStore`) rather than
   `skillsStore.getSkillCategories()`. Add `mcp_config_ids: string[]` to the `SkillsFilters` type
   (`src/types/entity/skill.ts`) and to `SKILL_FILTER_INITIAL_STATE`, so `useSkillsFilters`'s
   merge-with-persisted-state logic carries it the same way it carries `categories`. No change is
   needed to `skillsStore.indexSkills` or the backend call shape — the whole filters object is
   already serialized as one JSON query param, and the backend (`GET /v1/skills`) already accepts
   and fully implements `mcp_config_ids`.

   Because the MCP catalog is paginated server-side (`mcpStore.indexConfigs`), the multiselect's
   option list must not assume the first page is the whole catalog — load enough to cover
   realistic catalog sizes for the dropdown (mirroring however `categories`/other option sources
   in this file already handle their own list size; do not introduce a new fetch-all mechanism
   beyond what the existing option-loading pattern already does).

2. **MCP row Skills badge becomes a link.** In `MCPResourceCounters.tsx`, pass a `to` prop into
   the Skills `ResourceCounterBadge` call (the component already renders `<Link to={to}>` when `to`
   is set — no changes needed in `ResourceCounterBadge` itself). The target URL is the Skills
   management route with `mcp_config_ids` set to `[config.id]`, expressed as a URL query parameter
   using the project's existing filter-URL mechanism (`src/utils/filters.ts`,
   `src/hooks/useSearchParams.ts` — "Variant B" in `routing-patterns.md`), so the filter survives a
   refresh the same way `categories`/`created_by` do today. `columnRenderers.tsx`'s `assignments`
   renderer already has the full `MCPConfig` row (`item.id`) in scope and passes it through
   unchanged.

   On mount, `useSkillsFilters`/`SkillsListPage` hydrates `mcp_config_ids` from the URL into filter
   state through the same `getFilters` path other persisted filters use — no new hydration
   mechanism. This deliberately uses native `<Link>`/URL query params end-to-end rather than the
   legacy `useVueRouter`/`router.push` idiom: the badge's `to` prop is already a native `Link`, and
   the Skills side already has a URL-based filter-persistence mechanism that outlives a page
   refresh, so introducing `router.push` with params here would add a second navigation idiom for
   no benefit. `SkillsListPage`'s own internal navigation (pagination, row actions) keeps using
   `useVueRouter` unchanged — only the entry hand-off uses `Link`/URL params.

## Unknown or inaccessible MCP id

The backend silently excludes an unknown `mcp_config_ids` entry from matching (zero results, no
error), so a zero-result response alone cannot distinguish "this MCP legitimately has no linked
Skills" from "this MCP id does not exist or isn't accessible to this user." When
`mcp_config_ids` is active on mount, resolve the id against the MCP catalog (`mcpStore.getConfig`
or `getCachedConfig` — the same lookup already used elsewhere for a single catalog entry) in
addition to loading the skills list. If that lookup fails, `SkillsGrid` renders a distinct message
(e.g., "This MCP server could not be found or you no longer have access to it") instead of the
generic "No skills found" state, and the page does not fall back to an unfiltered list. If the
lookup succeeds, the normal flow applies, including the case where it legitimately returns zero
skills (generic empty state).

## Acceptance criteria

- Activating the Skills count for MCP row R navigates to Skills management with the
  `mcp_config_ids` filter set to `[R]`.
- With that filter active, every visible Skill's catalog MCP attachments include R, and the set is
  consistent with the badge count shown for that user.
- Skills referencing R that the current user cannot otherwise see are excluded, consistent with
  the badge count.
- Search while the filter is active searches only within the already-MCP-filtered set.
- Clearing the filter restores the default unfiltered Skills list and removes `mcp_config_ids`
  from the URL/persisted filter state.
- An unknown or inaccessible MCP id shows the distinct empty/error state described above, never a
  silently unfiltered list.

## Non-goals

- No Assistants or Workflows drill-down from their respective counts (separate tickets).
- No change to EPMCDME-15629's badge counting/display logic itself.
- No change to MCP delete rules or any other MCP management behavior.
- No inline asset picker — the only interaction is navigation into Skills management.
- No backend changes — `mcp_config_ids` filtering is already fully implemented server-side.
- No change to `useVueRouter`/legacy navigation anywhere in Skills management other than accepting
  the new URL-carried filter on mount.

## Testing notes

Extend `SkillsFilters.test.tsx` with the new MCP multiselect definition, `columnRenderers.test.tsx`
with the `assignments` renderer's new `to` wiring, and add new coverage for: `ResourceCounterBadge`'s
`to`-link branch (currently untested), `MCPResourceCounters` passing `to` through, and the
mount-time hydration + unknown-id empty-state path on the Skills side (currently no page-level test
scaffolding exists for either page — this is net-new, not an extension).
