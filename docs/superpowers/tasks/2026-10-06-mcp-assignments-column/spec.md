# Spec: Assignments column in MCP management list (EPMCDME-15629, frontend)

## Goal
Show, per MCP config row in the MCP management list, how many Assistants and Skills use it, so admins see usage at a glance. Backend already returns `linked_assistants_count` and `linked_skills_count` (visibility-filtered, integers defaulting to 0) on `GET /v1/mcp-configs`.

## Behavior
- A new "Assignments" column in `src/pages/settings/administration/MCPManagementPage.tsx` (`columnDefinitions`), placed after Description, key `assignments`, `DefinitionTypes.Custom`, `fullWidthInCard: true` (same as Projects, `ProjectsManagementFull.tsx:149-155`).
- Each row renders exactly two compact bordered badges, in order: Assistants (`assistant-alt.svg`), Skills (`lightning.svg`); icon + count. Same icons, tooltips ("Assistants", "Skills") and look as `ProjectResourceCounters`. Badges are not links and have no hover/pointer affordance.
- No combined total. Zero renders as `0` with identical styling. Missing/undefined count renders `0`.
- Renderer is added to `createColumnRenderers` (`utils/columnRenderers.tsx`) under the `assignments` key.
- Counts are shown as received; no frontend filtering. Counts refresh whenever the list is re-fetched (existing `indexConfigs`).

## Design decisions
- Badge reuse: make `to` optional on `ResourceCounterBadge`. With `to` it renders exactly as today (Link); without it renders a non-interactive element with the same border, padding, width, icon and count classes, minus `cursor-pointer`/hover opacity, and keeps `aria-label` and tooltip attributes. Projects behavior must be unchanged.
- A small `MCPResourceCounters` component (beside the MCP page components) composes the two badges, mirroring `ProjectResourceCounters` wrapper layout (`flex flex-wrap gap-2 items-center`).
- Column widths (sum 100%): name 20, categories 15, description 22, assignments 18, visibility 10, status 10, actions 5.
- Types: add `linked_assistants_count?: number` and `linked_skills_count?: number` to `MCPConfig` (`src/types/entity/mcp.ts`), optional because ~54 usages and create/update responses are unverified.

## Acceptance criteria
1. Every row shows an Assistants badge and a Skills badge.
2. Assistants badge shows `linked_assistants_count`; Skills badge shows `linked_skills_count`.
3. Zero (or absent) count shows `0`, styled identically to non-zero.
4. Visual pattern matches the Projects Assignments column; no merged number.
5. Badges are not clickable and do not navigate.
6. MCP details page and Projects page behavior are unchanged.
7. Mobile card layout shows the Assignments field full width.
8. Counts are those returned by the backend after list refresh.

## Non-goals
- Combined total badge.
- Navigation or drill-down from badges.
- Counts for other asset types (workflows, datasources, etc.).
- Sorting or filtering by counts; pagination changes.
- Changes to the MCP details sidebar (`MCPServerDetails.tsx`).
- Store mapping changes in `src/store/mcp.ts`; frontend visibility filtering.
- Backend changes.
- Making Projects badges non-link or restyling them.

## Risks
- Create/update responses may omit counts; a just-edited row can show 0 until the next list fetch. Accepted; optional type and the `?? 0` fallback cover it.
- `MCPManagementPage` and `columnRenderers` have no tests today; `ResourceCounterBadge.test.tsx` should gain a no-`to` case if tests are requested.
