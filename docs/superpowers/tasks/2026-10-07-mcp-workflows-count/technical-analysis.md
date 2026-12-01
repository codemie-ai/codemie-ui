# Technical Research

**Task**: mcp assignments resource counters workflows
**Generated**: 2026-10-07
**Research path**: codegraph

---

## 1. Original Context

Ticket EPMCDME-15629 (MCP list "Assignments" column showing linked assets counts for Skills and Assistants) was already implemented (see commits a75c5e643, 3fc200ba6, 2fa32f111, MCPResourceCounters component, ResourceCounterBadge). New clarification: also show Workflow usage — add linked workflows count to the MCP config list linked assets counts. Backend (../codemie) already returns `linked_workflows_count` property in the mcp object.

---

## 2. Codebase Findings

### Existing Implementations
- `src/pages/settings/administration/components/MCPResourceCounters.tsx` — renders a flex row of two `ResourceCounterBadge`s: Assistants (`AssistantSvg` = `assistant-alt.svg`, `config.linked_assistants_count`, tooltip "Assistants") and Skills (`SkillsSvg` = `lightning.svg`, `config.linked_skills_count`, tooltip "Skills"). No `to` link passed.
- `src/pages/settings/administration/projectsManagement/ResourceCounterBadge.tsx` — props `icon`, `count: number | undefined`, `tooltip`, optional `to`. Renders `count ?? 0`; fixed `w-[68px]`; plain div when no `to`.
- `src/types/entity/mcp.ts` — `MCPConfig` has `linked_assistants_count?: number` and `linked_skills_count?: number` (lines 57-58). No `linked_workflows_count` field exists.
- `src/pages/settings/administration/utils/columnRenderers.tsx` — `assignments` renderer returns `<MCPResourceCounters config={item} />`.
- `src/pages/settings/administration/MCPManagementPage.tsx` — `assignments` column defined with `headClassNames: 'w-[18%]'`, `fullWidthInCard: true`. Columns widths sum: 20+15+22+18+10+10+5 = 100.
- `src/pages/settings/administration/projectsManagement/ProjectResourceCounters.tsx` — precedent for a workflows badge: `import WorkflowSvg from '@/assets/icons/workflow.svg?react'`, tooltip "Workflows" (the `TOOLTIPS.WORKFLOWS` constant), count from `workflows_count`. `src/assets/icons/workflow.svg` exists.
- `src/store/mcp.ts` — `mcpStore.indexConfigs` supplies `configs: MCPConfig[]` to the page; response objects are typed as `MCPConfig` (no mapping layer observed in the shown portion).

### Architecture and Layers Affected
- Type layer: `src/types/entity/mcp.ts` (`MCPConfig`).
- Presentational component: `MCPResourceCounters` (admin settings), reusing shared `ResourceCounterBadge`.
- Page/table layer: `MCPManagementPage` column definitions and `columnRenderers` (already wired; observed unchanged surface).

### Integration Points
- `MCPManagementPage` -> `createColumnRenderers` -> `MCPResourceCounters` -> `ResourceCounterBadge`.
- `MCPConfig` has about 56 referencing symbols (marketplace modal, MCP toolkit, admin hooks, details sidebar); an optional field addition is non-breaking by type.
- Backend `../codemie` (outside repo) returns `linked_workflows_count`; not opened (task named it only as a statement, no file path).

### Patterns and Conventions
- Counts typed as optional numbers; badge defaults undefined to 0.
- SVG icons imported with `?react` suffix via `@/assets/icons/...`.
- Apache license header on every source file.

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `.ai-run/guides/` exists (components, testing, styling, etc.); relevant: `components/component-patterns.md`, `testing/testing-patterns.md`. Not read in detail; the prior task artifacts are at `docs/superpowers/tasks/2026-10-06-mcp-assignments-column/` (spec.md, plan.md, technical-analysis.md) and cover the original column.

### Architectural Decisions
- None found in code beyond the prior task's spec/plan.

### Derived Conventions
- Per-resource badge with icon + tooltip; tooltip text is the plural resource name.

---

## 4. Testing Landscape

### Existing Coverage
- No test found for `MCPResourceCounters` or `columnRenderers` (codegraph: "no tests found within 3 caller hops" for `MCPResourceCounters` and `MCPManagementPage`).
- Only MCP test in the admin area: `src/pages/settings/administration/components/__tests__/MCPServerActions.accessibility.test.tsx`.
- `ResourceCounterBadge` is covered indirectly via `projectsManagement/__tests__/ProjectsManagementFull.deleteEligibility.test.tsx`.

### Testing Framework and Patterns
- Vitest + React Testing Library, projects `unit` and `integration`. Tests are written only when explicitly requested (AGENTS.md).

### Coverage Gaps
- `MCPResourceCounters` has no direct test.

---

## 5. Configuration and Environment

### Environment Variables
- None relevant.

### Configuration Files
- None specific. Feature gate `useMcpEnabled` (`src/hooks/useFeatureFlags.ts`) governs the MCP management page.

### Feature Flags and Deployment Concerns
- MCP page redirects when the MCP feature flag is off.

---

## 6. Risk Indicators

- Speculative: the badge row now holds two 68px badges with `flex-wrap`; a third may wrap inside the `w-[18%]` column (`MCPManagementPage.tsx`) depending on viewport. Column widths may need review.
- Speculative: the `MCPConfig` type would need the new optional field so the property is typed.
- No direct tests for `MCPResourceCounters`; regressions would not be caught automatically.
- Icon choice: `workflow.svg` is used in `ProjectResourceCounters`; `node-sub-workflow.svg` is a different, editor-node icon.
- Backend contract (`../codemie`) was not inspected; field name taken from the task statement.

---

## 7. Summary for Complexity Assessment

The change sits in a very small surface: the `MCPConfig` type (`src/types/entity/mcp.ts`) and the `MCPResourceCounters` component, which currently renders Assistants and Skills badges via the shared `ResourceCounterBadge`. The table column, renderer and page wiring already exist. A precedent for a Workflows badge (icon `workflow.svg`, tooltip "Workflows") exists in `ProjectResourceCounters`.

Technical novelty is low; the pattern is a direct repeat of the prior two-badge implementation. The backend field is stated as already available. Test posture is thin: no direct tests for `MCPResourceCounters` or the column renderers.

Key risks are layout (a third fixed-width badge within an 18% column) and the unverified backend field name. File change surface is about 2 source files.

---

## 8. External References

None named by the task. (`../codemie` backend is mentioned only as a statement that it returns `linked_workflows_count`; no file path was given and it was not opened.)
