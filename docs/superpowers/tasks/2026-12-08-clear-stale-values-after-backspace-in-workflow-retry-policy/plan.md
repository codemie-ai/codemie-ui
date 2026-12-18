# Retry Policy clear-on-Backspace Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Clearing a Retry Policy field (Initial, Backoff, Max interval, Attempts) shows empty immediately and removes the key on save, at node and workflow level.

**Architecture:** Node level: stop emitting `undefined` (RHF `get(formValues, name, default)` returns the mount-time default for `undefined`, see `node_modules/react-hook-form/dist/index.esm.mjs` ~l.360 useController/useWatch), emit `null` and normalize at the save boundary. Workflow level: strip nested nulls in `cleanFormValues` and always send an explicit `retry_policy` key so `updateAdvancedConfig` removes it. Shared `cleanObject` is NOT changed.

**Tech Stack:** React, react-hook-form, yup, Vitest + Testing Library (`@/test-utils`).

**Spec:** ticket EPMCDME-17400 (inline requirements; see `technical-analysis.md`).

Commit per task using the repository's existing convention (ticket key EPMCDME-17400; commits go through the orchestrator's WSL recipe).

## Global Constraints

- Never write `retry_policy: null`, nested nulls, `''`, or the placeholder 10; clear-all removes `retry_policy` entirely, clearing one key keeps the others.
- Do not touch other Advanced-tab fields' behavior (summarization, max_concurrency, recursion_limit, max_nesting_level) beyond shared code that cannot be avoided.
- Follow `.ai-run/guides/testing/testing-patterns.md`; run gates one at a time.

## Review Focus

- Partial clear at node level (one of four) keeps the other three values.
- Field populated from saved value, cleared, then retyped, saves the new number.
- Set-then-clear on a field that was empty at mount is not dirty (both levels).
- `workflow.retry_policy` fallback must not revive a cleared value in workflow defaults.
- Clear value `0` handling: `0` is a valid typed number (initial/max interval) and must not be treated as empty.

---

### Task 1: Node-level clear shows empty and saves without the key

**Files:**
- Modify: `src/pages/workflows/editor/configPanels/CommonStateFields.tsx:262-269, 328-339, 618-693`
- Modify: `src/pages/workflows/editor/configPanels/utils/formUtils.ts:34`
- Test: `src/pages/workflows/editor/configPanels/__tests__/CommonStateFields.test.tsx`

**Interfaces:**
- Produces: `normalizeRetryPolicy(rp?: RetryPolicy | null): RetryPolicy | undefined` exported from `formUtils.ts` (drops null/undefined/'' keys, `0` kept; returns `undefined` if nothing remains).

Test-first: yes — rendering with `retry_policy: { max_attempts: 5 }`, `userEvent.clear` on each of the four inputs must leave the input value `''` (fails today: stays 5).

- [ ] **Step 1: Write failing tests** (CommonStateFields.test.tsx, retry accordion block ~:142): (a) for each of the four fields, populated from saved value, `clear` -> `toHaveValue(null)`; (b) `ref.getValues()` then `buildCommonStateConfig` omits the cleared key and keeps the others; clear-all gives `retry_policy: undefined`; (c) set-then-clear on an empty-at-mount field: `ref.isDirty()` is false; (d) retype after clear saves the new number. Run `npx vitest run <file>`; expect (a)-(c) FAIL. This also confirms the RHF assumption empirically.
- [ ] **Step 2: Implement.** In the four handlers replace `: undefined` with `: null`. In the yup `retry_policy` shape add `.nullable()` to the four numbers (and `.transform` NaN-safe not needed). Widen `RetryPolicy` fields in `CommonNodeFieldValues` (:164) to allow `null` locally if types complain. Add `normalizeRetryPolicy` to `formUtils.ts` and use it at `formUtils.ts:34` (`retry_policy: normalizeRetryPolicy(commonValues.retry_policy)`), so the explicit-undefined-key convention drops the whole block on clear-all.
- [ ] **Step 3: Fix dirty (AC4).** `isDirty` at `CommonStateFields.tsx:335` becomes: RHF `isDirty` and (any `dirtyFields` key other than `retry_policy`, or `!isEqual(normalizeRetryPolicy(defaults.retry_policy), normalizeRetryPolicy(getValues('retry_policy')))`). Capture mount defaults in a ref; add `dirtyFields` to `formState` and deps.
- [ ] **Step 4: Run** the file's tests, expect PASS; also run `AssistantTab`, `CustomTab`, `ToolTab`, `TransformTab`, `SubWorkflowTab` test files under `configPanels/__tests__` to confirm no regressions.

### Task 2: Workflow-level clear removes the key from the merged config

**Files:**
- Modify: `src/pages/workflows/editor/configPanels/AdvancedConfigTab.tsx:235-261, 340-354`
- Test: `src/pages/workflows/editor/configPanels/__tests__/AdvancedConfigTab.test.tsx`

**Interfaces:**
- Consumes: `updateAdvancedConfig(config, update)` unchanged (`src/utils/workflowEditor/actions/config/updateAdvancedConfig.ts:27`).

Test-first: yes — with `config.retry_policy = {max_attempts: 5, initial_interval: 2}`: clear Max Attempts, `ref.save()`, apply `updateAdvancedConfig(config, onConfigChange.mock.calls[0][0])` and assert result `retry_policy` equals `{initial_interval: 2}` (fails today: has `max_attempts: null`); clear-all asserts result has no `retry_policy` key (fails today: old block kept); set-then-clear on empty-at-mount: `ref.isDirty()` false.

- [ ] **Step 1: Write failing tests** for all four fields: partial clear, clear-all, and `isDirty` after set-then-clear, using the existing ref/`save()` pattern and the direct `updateAdvancedConfig` import (already at test line 23). Run the file; expect FAIL.
- [ ] **Step 2: Implement.** In `cleanFormValues` (:239-244) first strip null/undefined/'' keys inside `retry_policy`, then delete it when empty (do not alter `cleanObject`). In `saveData` add an explicit `retry_policy: data.retry_policy` key next to `withContractDefaults` spread (same comment convention) so an absent block is sent as `undefined` and removed by the merge. Because `isDirty` uses `cleanFormValues` on both sides, AC4 follows; confirm via the test.
- [ ] **Step 3: Run** the file's tests, expect PASS.

### Task 3: Workflow defaults must not revive a cleared value

**Files:**
- Modify: `src/pages/workflows/editor/configPanels/AdvancedConfigTab.tsx:212-230` (retry_policy block only)
- Test: `AdvancedConfigTab.test.tsx`

Test-first: yes — render with `config` lacking `retry_policy` but `workflow.retry_policy = {max_attempts: 5}` after a save of a cleared value (rerender with updated `config` that has other advanced keys): the Max Attempts input must be empty.

- [ ] **Step 1: Write failing test** reproducing "after top-level Save the field shows 5 again" using rerender with the saved config and a stale `workflow` prop. If it already passes, record that in the digest and skip Step 2 (the fallback is then not a cause).
- [ ] **Step 2: Implement.** Use `workflow?.retry_policy` as fallback only when `config` contains none of the advanced keys (first-load case documented at :190-191); otherwise use `config?.retry_policy` alone. Leave the other fields' fallbacks untouched.
- [ ] **Step 3: Run** the file's tests, expect PASS.

### Task 4: Round-trip test (save -> reopen -> clear -> save -> refresh)

**Files:**
- Test: `src/utils/workflowEditor/actions/config/__tests__/updateAdvancedConfig.test.ts` (create) and round-trip cases in `AdvancedConfigTab.test.tsx` / `CommonStateFields.test.tsx`

Test-first: no — pure test addition over the fixes above (they must already pass).

- [ ] **Step 1:** Add `updateAdvancedConfig.test.ts` covering: omitted key keeps old, explicit `undefined` key removes, nested object replaced wholesale. Add a workflow-level round trip: set values -> save -> `updateAdvancedConfig` -> serialize/deserialize via the existing serializer/deserializer (see `serialization` tests for the entry points) -> remount with the result -> clear -> save -> merge -> serialize; assert YAML has no `max_attempts`/`retry_policy` as appropriate and never `null`. Add the node-level equivalent through `buildCommonStateConfig` and the state update used by AssistantTab (`actions.states.update`, `src/utils/workflowEditor/index.ts:265`), asserting a cleared key is absent after merge (this also verifies the untraced merge semantics for nested `retry_policy`; if the update merges nested objects instead of replacing, fix there minimally and note it).
- [ ] **Step 2:** Run the new and touched test files one at a time, then `npm run lint` and the type-check gate per `.ai-run/guides/quality-gates.md`; expect clean.

---

negative-constraints: honored — no `retry_policy: null`/`''`/10 (Tasks 1-2 normalize, Task 4 asserts); shared `cleanObject` untouched (Task 2); other Advanced fields unchanged (Task 3 touches retry_policy only); no unsaved-changes dialog on set-then-clear (Tasks 1-2 isDirty tests).
