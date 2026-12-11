# Node Retry Policy Attempts Placeholder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An empty node-level Retry Policy Attempts field shows the applied workflow Max Attempts as its placeholder, else `DEFAULT_RETRY_MAX_ATTEMPTS`.

**Architecture:** Add an optional display-only prop to `CommonStateFields`. Each of the four tabs that render the Retry Policy section passes `config.retry_policy?.max_attempts` (the applied `WorkflowConfiguration` they already receive). Nothing is written into form values or node state.

**Tech Stack:** React, TypeScript, react-hook-form, Yup, Vitest, React Testing Library.

**Spec:** Ticket EPMCDME-17401 (inline requirements, no spec file). Technical analysis: `technical-analysis.md` in this folder.

Commit per task using the repository's existing convention. Test directory: `src/pages/workflows/editor/configPanels/__tests__/`.

## Acceptance criteria

(Not needed: inline requirements are reflected in the tasks below.)

- Empty node Attempts placeholder equals applied workflow Max Attempts when set, else 10.
- Placeholder reads `config` (applied), not unsaved workflow form input.
- Inherited value is never prefilled or saved into node state; changing `config` updates the placeholder.
- An explicit node Attempts value is unchanged.
- Assistant, Custom, Tool and SubWorkflow tabs pass the value. Transform is untouched.

## Global Constraints

- Keep the hint text at `CommonStateFields.tsx:682` unchanged (asserted verbatim in `CommonStateFields.test.tsx:383`).
- Do not touch `TransformTab` (`showAllFields={false}`, no Retry Policy section).
- Fall back to `DEFAULT_RETRY_MAX_ATTEMPTS` when the workflow value is undefined, null or less than 1.

## Review Focus

- Workflow `max_attempts` is `null` or `0`: placeholder is 10, not "null" or "0".
- `config` changes after mount (workflow Save): placeholder updates without remounting.
- Node Attempts left empty and saved: `retry_policy.max_attempts` stays `undefined` in saved state.
- Node Attempts explicitly set to 5 with workflow 3: the value stays 5.

### Task 1: CommonStateFields placeholder prop

**Files:**
- Modify: `src/pages/workflows/editor/configPanels/CommonStateFields.tsx:177-187` (props interface), `:284-285` (destructure), `:681` (placeholder)
- Test: `src/pages/workflows/editor/configPanels/__tests__/CommonStateFields.test.tsx` (near the existing retry tests at ~383-399)

**Interfaces:**
- Produces: optional prop `workflowMaxAttempts?: number | null` on `CommonNodeFieldsProps`. Tabs pass it in Tasks 2 and 3.

**Test-first: yes — with `workflowMaxAttempts={3}` the Attempts input has placeholder "3" (currently "10").**

- [ ] **Step 1: Write failing tests** in `CommonStateFields.test.tsx`, reusing the file's existing render helper and mocks:
  - `workflowMaxAttempts={3}` gives placeholder `"3"`.
  - Prop omitted, `null` or `0` gives placeholder `"10"`.
  - `rerender` with `workflowMaxAttempts={7}` changes the placeholder to `"7"`.
  - With `workflowMaxAttempts={3}` and `state.retry_policy` unset, the input `value` is `""`. After editing another field and calling the ref's `getValues()`, `retry_policy?.max_attempts` is `undefined`.
  - `state.retry_policy.max_attempts = 5` with `workflowMaxAttempts={3}` gives input value `"5"`.
- [ ] **Step 2: Run** `npx vitest run src/pages/workflows/editor/configPanels/__tests__/CommonStateFields.test.tsx`. Expected: the "3" and "7" tests FAIL.
- [ ] **Step 3: Implement.** Add the prop and use `placeholder={String(workflowMaxAttempts && workflowMaxAttempts > 0 ? workflowMaxAttempts : DEFAULT_RETRY_MAX_ATTEMPTS)}` at line 681. Do not add it to `getDefaultValues` or the Yup schema.
- [ ] **Step 4: Run the same file.** Expected: all PASS, including the existing hint and default-placeholder tests.

### Task 2: Wire AssistantTab and CustomTab

**Files:**
- Modify: `src/pages/workflows/editor/configPanels/AssistantTab.tsx:~425`, `CustomTab.tsx:~200` (add `workflowMaxAttempts={config.retry_policy?.max_attempts}` to the `CommonStateFields` element)
- Test: new `AssistantTab.retryPlaceholder.test.tsx`, new `CustomTab.retryPlaceholder.test.tsx` (or extend `CustomTab.test.tsx`)

**Interfaces:**
- Consumes: `workflowMaxAttempts` from Task 1.

**Test-first: yes — rendering the tab with `config.retry_policy.max_attempts = 3` shows Attempts placeholder "3"; without it, "10".**

- [ ] **Step 1: Write failing tests.** Copy the render setup from the existing tab tests (`AssistantTab.effort.test.tsx` mocks `CommonStateFields`). In the new files use a prop-capturing mock of `../CommonStateFields` that records `workflowMaxAttempts`, or the real component if the setup allows it. Assert that the prop equals 3 with the workflow value set and is `undefined` without it, for each tab.
- [ ] **Step 2: Run** the two new test files. Expected: FAIL (prop is `undefined`).
- [ ] **Step 3: Implement** the one-line prop in each tab.
- [ ] **Step 4: Run** the new files plus the existing `AssistantTab*.test.tsx` and `CustomTab.test.tsx`. Expected: PASS.

### Task 3: Wire ToolTab and SubWorkflowTab

**Files:**
- Modify: `ToolTab.tsx:~267`, `SubWorkflowTab.tsx:~163` (same prop as Task 2)
- Test: new `ToolTab.retryPlaceholder.test.tsx`; extend `SubWorkflowTab.save.test.tsx`, which uses the real component. Do not rely on `SubWorkflowTab.test.tsx`, whose mock ignores the prop.

**Interfaces:**
- Consumes: `workflowMaxAttempts` from Task 1.

**Test-first: yes — with `config.retry_policy.max_attempts = 3`, Tool and SubWorkflow tabs show Attempts placeholder "3"; saving with the field empty leaves the saved state's `retry_policy.max_attempts` undefined.**

- [ ] **Step 1: Write failing tests.** Placeholder with and without the workflow value for both tabs. In the SubWorkflow save test, render with workflow value 3, leave Attempts empty, trigger the existing save path, and assert the saved state has no `retry_policy.max_attempts`.
- [ ] **Step 2: Run** these files. Expected: the placeholder tests FAIL.
- [ ] **Step 3: Implement** the one-line prop in each tab.
- [ ] **Step 4: Run** `npx vitest run src/pages/workflows/editor/configPanels`. Expected: PASS, including `TransformTab.test.tsx` unchanged.

## Self-review notes

- negative-constraints: none stated in the ticket beyond "not unsaved form input", "never prefilled or saved" and "Transform out of scope". These are honored by Task 1 (no default value or schema change), Tasks 2 and 3 (read `config` only), and the Transform exclusion.
- The pre-save fallback to `workflow.retry_policy` (as in `AdvancedConfigTab`) is not replicated, because the node tabs only receive `config`. This is an assumption from the ticket.
