# Scheduler edit: resolve stored Resource name (EPMCDME-19169) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On the scheduler edit form the Resource dropdown shows the stored assistant's name even when it is outside the current 12-item search page.

**Architecture:** `useResourceOptions` gains an optional 5th argument `selectedId`. For `resourceType === 'assistant'`, when `selectedId` is non-empty and absent from the fetched page, the hook resolves it once by id (`assistantsStore.getAssistantOptions('', { ids: [selectedId] }, ASSISTANT_INDEX_SCOPES.ALL)`, the `AssistantMultiSelectField.tsx:58-100` precedent), keeps it in a separate state and merges it into the returned options, so search changes never drop it. Fallback label is the id. Return shape `{options, loading}` is unchanged.

**Tech Stack:** React, TypeScript, Valtio stores, Vitest + Testing Library.

**Spec:** none (inline requirements, Jira EPMCDME-19169).

Commit per task using the repository's existing convention (ticket key EPMCDME-19169).

## Acceptance criteria

- Edit form with a stored assistant `resource_id` outside the first 12 results shows that assistant's name, not "null" or the raw id.
- The resolved option stays present after the search text changes.
- Changing Resource Type or Project (which clears `resource_id`) does not leave a stale option selected.
- `useResourceOptions` still returns `{options, loading}`; the 6 test files that mock it need no change.
- Workflows are out of scope (see Task 1 note); datasources unaffected (fetch up to 10000).

## Global Constraints

- Surgical change: only `useResourceOptions.ts`, the one call in `CredentialFields.tsx`, and tests.
- Hook signature stays backward compatible: `(resourceType, project?, search?, perPage?, selectedId?)`.

## Review Focus

- Stored assistant deleted/inaccessible: by-id fetch returns nothing; option falls back to label = id, no crash.
- By-id fetch rejects: swallowed, fallback label = id, listing options still shown.
- Stored id already in the fetched page: no extra by-id request, no duplicate option.
- `resource_id` cleared on type/project change: pinned option disappears.

---

### Task 1: Resolve stored assistant in `useResourceOptions`

**Files:**
- Modify: `src/pages/integrations/components/SettingsForm/hooks/useResourceOptions.ts:25-86`
- Test: `src/pages/integrations/components/SettingsForm/hooks/__tests__/useResourceOptions.test.ts`

**Interfaces:**
- Produces: `useResourceOptions(resourceType: string, project?: string, search?: string, perPage?: number, selectedId?: string): { options: ResourceOption[]; loading: boolean }`

**Test-first:** yes — with `getAssistantOptions` mocked to return page items not containing `selectedId='a-99'` for the search call and `[{id:'a-99', name:'Stored'}]` for the call with `ids`, `result.current.options` must contain `{label:'Stored', value:'a-99'}`.

- [ ] **Step 1: Write failing tests** in the existing test file (follow its mock setup), named:
  - `includes stored assistant outside the first page` — asserts the by-id call args `('', { ids: ['a-99'] }, ASSISTANT_INDEX_SCOPES.ALL)` and the merged option.
  - `keeps the stored option when search changes` — rerender with new `search`; option still present, by-id fetched once.
  - `does not fetch by id when stored id is in the page` — assert one `getAssistantOptions` call and no duplicate option.
  - `falls back to the id as label when by-id returns nothing or rejects` — option `{label:'a-99', value:'a-99'}`.
  - `drops the pinned option when selectedId becomes empty`.
  - `does not resolve by id for workflow or datasource types`.
- [ ] **Step 2: Run** `npx vitest run src/pages/integrations/components/SettingsForm/hooks/__tests__/useResourceOptions.test.ts` — expect the new tests FAIL.
- [ ] **Step 3: Implement** in `useResourceOptions.ts`: add `selectedId?: string` param; add `pinned` state (`ResourceOption | null`). A separate effect keyed on `[resourceType, selectedId, isCoreOn]` clears `pinned` when type is not `assistant`, core is off, or `selectedId` is empty; otherwise, if `pinned?.value !== selectedId`, calls the by-id fetch (with a `cancelled` flag, try/catch to fallback label = id) and sets `pinned`. Return `options` as the fetched list plus `pinned` appended when `pinned.value === selectedId` and no fetched option has that value (a `useMemo`). Do not add `selectedId` to the search effect's deps, so the by-id fetch happens once per id, not per search. Keep the file's existing style; import `ASSISTANT_INDEX_SCOPES` from where `AssistantMultiSelectField.tsx` imports it.
- [ ] **Step 4: Re-run** the same command — expect PASS. Skip the by-id request when the stored id is already among fetched options (compare after the search fetch resolves, or accept one extra request only if the test in Step 1 for "no by-id fetch" is relaxed to "no duplicate option"; prefer skipping).
- [ ] **Step 5: Commit** (EPMCDME-19169).

Note (workflows): `workflowsStore.getWorkflowOptions` (`store/workflows.ts:311-325`) has no ids parameter and backend ids support is unverified; recorded as out of scope / follow-up in the digest, no store change.

### Task 2: Pass the stored value from `CredentialFields`

**Files:**
- Modify: `src/pages/integrations/components/SettingsForm/CredentialFields.tsx:156-160`
- Test: `src/pages/integrations/components/SettingsForm/__tests__/CredentialFields.test.tsx` (resourceSelect block near `:599-626`)

**Interfaces:**
- Consumes: `useResourceOptions(..., selectedId?: string)` from Task 1.

**Test-first:** yes — render `CredentialFields` (unmocked hook, mocked stores, as the block at `:599-626` does for its setup) with default `resource_id: 'a-99'`, resource_type `assistant`, search page lacking `a-99`; expect the dropdown to display the stored name.

- [ ] **Step 1: Write the failing test** `shows stored assistant name when resource_id is outside the first page`; where the existing block mocks the hook, use the store mocks instead for this one test.
- [ ] **Step 2: Run** `npx vitest run src/pages/integrations/components/SettingsForm/__tests__/CredentialFields.test.tsx` — expect FAIL.
- [ ] **Step 3: Modify** the `useResourceOptions(resourceType, project, debouncedSearch)` call at `:156-160` to pass the current `resource_id` field value (as string, `''` when null/undefined) as 5th argument; use the form value already available in that component (same source as `field.value` at `:343-356`; use `watch`/`useWatch` as the file already does for resource_type/project). Do not touch the reset effect at `:144-147` or `SettingsForm.tsx:611-623`.
- [ ] **Step 4: Run** the test file and the other five hook-mocking suites: `npx vitest run src/pages/integrations/components/SettingsForm` — expect PASS.
- [ ] **Step 5: Commit** (EPMCDME-19169).
