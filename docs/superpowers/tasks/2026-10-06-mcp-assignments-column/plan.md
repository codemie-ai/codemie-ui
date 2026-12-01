# MCP Assignments Column Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Add an "Assignments" column (Assistants and Skills count badges) to the MCP management list.
**Architecture:** Make `ResourceCounterBadge` `to` optional (non-link variant), compose two badges in a new `MCPResourceCounters`, wire a column and renderer.
**Spec:** `spec.md` in this directory. Commit per task using the repository's existing convention.

## Global Constraints
- Badges are not links: no navigation, no `cursor-pointer`, no hover opacity.
- Exactly two badges, no combined total; missing count renders `0`.
- Apache license header on new files; icons via `*.svg?react`.

---

### Task 1: Optional `to` on ResourceCounterBadge
**Files:** Modify `src/pages/settings/administration/projectsManagement/ResourceCounterBadge.tsx:19-42`
- [ ] Make `to?: string`. With `to`, render the existing `<Link>` unchanged. Without it, render a `<div>` with the same classes minus `cursor-pointer hover:opacity-70 transition-opacity`, keeping `data-tooltip-id`, `data-tooltip-content`, `aria-label`, icon and `{count ?? 0}`. Share the inner content between both branches.

Test-first: no — tests not requested (AGENTS.md)

### Task 2: Type and MCPResourceCounters component
**Files:** Modify `src/types/entity/mcp.ts:41` (`MCPConfig`); Create `src/pages/settings/administration/components/MCPResourceCounters.tsx`
- [ ] Add optional `linked_assistants_count?: number` and `linked_skills_count?: number` to `MCPConfig`.
- [ ] Create the component (props `{ config: MCPConfig }`). Mirror `projectsManagement/ProjectResourceCounters.tsx` wrapper `flex flex-wrap gap-2 items-center` with two `ResourceCounterBadge`s without `to`: `@/assets/icons/assistant-alt.svg?react`, tooltip "Assistants", count `config.linked_assistants_count`; `@/assets/icons/lightning.svg?react`, tooltip "Skills", count `config.linked_skills_count`.

Test-first: no — tests not requested (AGENTS.md)

### Task 3: Column definition and renderer
**Files:** Modify `src/pages/settings/administration/MCPManagementPage.tsx:35-63`; `src/pages/settings/administration/utils/columnRenderers.tsx`
- [ ] Add after description: `{ key: 'assignments', label: 'Assignments', type: DefinitionTypes.Custom, headClassNames: 'w-[18%]', fullWidthInCard: true }`. Rebalance widths: name 20, categories 15, description 22, is_public 10, is_active 10, actions 5.
- [ ] In `createColumnRenderers`, add `assignments: (item: MCPConfig) => <MCPResourceCounters config={item} />`.

Test-first: no — tests not requested (AGENTS.md)

## Negative-constraint check
No link/navigation (Task 1 non-link branch, Task 2 passes no `to`); no total badge (Task 2); Projects unchanged (Task 1 keeps Link branch); store and details sidebar untouched.
