# MCP Assignments Badges Unit Tests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Unit-test the Assignments badges (assistants/skills/workflows counts) added to the MCP list in EPMCDME-15629.

**Architecture:** Test-only change, no production edits. Two co-located Vitest + RTL files in the `unit` project; the production code already exists, so "failing" is proven by a temporary mutation of production code (revert afterwards).

**Tech Stack:** Vitest, React Testing Library, jest-dom.

**Spec:** inline requirements; research in `technical-analysis.md` (same dir).

Commit per task using the repository's existing convention (ticket EPMCDME-15629 prefix).

## Acceptance criteria

- `MCPResourceCounters` renders Assistants, Skills, Workflows badges with their respective counts; undefined and 0 both show 0.
- The `assignments` renderer from `createColumnRenderers` passes the row's three counts (missing fields -> 0).
- `npx vitest run --project unit <both files>` passes; Test Files line quoted.
- No production file is modified.
- Page-level `MCPManagementPage` test: out of scope (see Task 3).

## Global Constraints

- Each new file starts with the Apache licence header copied from `src/pages/settings/administration/components/__tests__/MCPServerActions.accessibility.test.tsx:1-15`.
- Mock svg icons per file: `vi.mock('@/assets/icons/assistant-alt.svg?react', ...)`, `lightning.svg?react`, `workflow.svg?react`; `vi.mock` at module level only.
- Query badges with `within(screen.getByLabelText('Assistants'))` (badges are role-less divs with `aria-label`; counts repeat across badges). No Router needed (no `to`).
- Do not re-mock `SettingsLayout`/`useVueRouter`. Do not write summary documents.

## Review Focus

- All three counts equal (e.g. 3/3/3): scoped queries must still attribute correctly (covered in Task 1 via distinct counts and a zero-vs-undefined mix).
- Config with all count fields missing: three badges showing 0 (Tasks 1, 2).
- A swapped field mapping (skills count shown under Workflows): distinct counts 1/2/3 pin it (Task 1).

### Task 1: MCPResourceCounters component test

**Files:**
- Create: `src/pages/settings/administration/components/__tests__/MCPResourceCounters.test.tsx`
- Tests target (exists): `src/pages/settings/administration/components/MCPResourceCounters.tsx`

**Interfaces:**
- Consumes: default export `MCPResourceCounters` (`{ config: MCPConfig }`); fields `linked_assistants_count?`, `linked_skills_count?`, `linked_workflows_count?`.
- Produces: `makeConfig(overrides)` local helper (cast `as MCPConfig`/`as any` like the sibling test).

Test-first: yes — failing test: `shows distinct counts 1/2/3 under Assistants/Skills/Workflows`; production code already exists, so verify RED by temporarily changing `count={config.linked_skills_count}` at `MCPResourceCounters.tsx` to the workflows field, confirm failure, then revert.

- [ ] **Step 1:** Create the file with licence header, icon mocks (`default: () => <span />`), `makeConfig`, and cases: (a) three labels Assistants/Skills/Workflows present; (b) counts 1/2/3 attributed via `within(getByLabelText(...)).getByText(...)`; (c) undefined counts all render `0`; (d) explicit `0` renders `0`; (e) badges are not links (`queryByRole('link')` is null).
- [ ] **Step 2:** Run `npx vitest run --project unit src/pages/settings/administration/components/__tests__/MCPResourceCounters.test.tsx`; expect all pass; quote the `Test Files` line.
- [ ] **Step 3:** Mutation check as above (RED), revert with `git checkout -- src/pages/settings/administration/components/MCPResourceCounters.tsx`, rerun to green.

### Task 2: columnRenderers `assignments` renderer test

**Files:**
- Create: `src/pages/settings/administration/utils/__tests__/columnRenderers.test.tsx`
- Tests target (exists): `src/pages/settings/administration/utils/columnRenderers.tsx:61`

**Interfaces:**
- Consumes: `createColumnRenderers({ handleEditServer, handleDeleteServer, handleViewDetails })` with `vi.fn()` handlers; `renderers.assignments(item)` returns JSX.
- Produces: none.

Test-first: yes — failing test: `assignments renderer shows row counts 4/5/6`; production code already exists, so verify RED by temporarily passing a different object/count in the renderer at line 61 (e.g. render with `{ ...item, linked_workflows_count: 0 }`), confirm failure, then revert.

- [ ] **Step 1:** Create the file with licence header and the same three icon mocks; also mock `@/components/...`/other imports only if the import of `columnRenderers` fails without them (e.g. `MCPServerActions` icons; mirror the mocks in the MCPServerActions sibling test). Cases: (a) `render(<>{renderers.assignments(item)}</>)` with counts 4/5/6 asserts scoped counts per label; (b) item with the fields missing shows 0 in all three badges.
- [ ] **Step 2:** Run `npx vitest run --project unit src/pages/settings/administration/utils/__tests__/columnRenderers.test.tsx`; expect pass; quote `Test Files` line.
- [ ] **Step 3:** Mutation check and revert (`git checkout -- src/pages/settings/administration/utils/columnRenderers.tsx`), rerun green.

### Task 3: Scope verification and final run

**Files:** none modified.

Test-first: no — verification only.

- [ ] **Step 1:** Run `git diff main...HEAD --stat`; confirm no badge-related files beyond `MCPResourceCounters.tsx`, `columnRenderers.tsx`, `MCPManagementPage.tsx`, `ResourceCounterBadge.tsx`; if others (e.g. `MCPServerDetails`) appear, report to the caller rather than expanding scope. Record the `MCPManagementPage` Assignments header/column test as out of scope (needs `useMcpEnabled`, router, `useMCPManagement`, Table, modal mocks; `columnDefinitions` is not exported) in the final report.
- [ ] **Step 2:** Run both test files together with `npx vitest run --project unit` on the two paths; quote the `Test Files` line; confirm `git status` shows only the two new test files.

## Negative-constraint pass

- "Test-only change (no production edits)": honored; mutation checks are reverted in Tasks 1-2, Task 3 confirms via `git status`.
- "tests only on explicit ask" (AGENTS.md): satisfied, the user asked.
- "Do not re-mock SettingsLayout" / no summary docs: honored.
- "Page test only if feasible without heavy mocking": Task 3 records it as out of scope.
