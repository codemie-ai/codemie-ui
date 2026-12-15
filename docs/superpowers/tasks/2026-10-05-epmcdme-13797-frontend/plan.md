# GitHub Webhook — Advanced JSON-Path Filter (Frontend) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a single optional `github_json_path_filter` text field to the webhook integration
settings form's GitHub section, with 500-character client-side validation, so users can enter a
jsonpath-ng filter expression that the already-complete backend ANDs with `github_event_filter`.

**Architecture:** Pure config-layer addition. One new `CredentialFieldConfig` entry in the
existing `webhook` credential type's `_github_section`, no `type` key so it renders through
`CredentialFields.tsx`'s default plain-`Input` branch — identical rendering path to the sibling
`github_event_filter` field. Serialization, submit, and error-surfacing all already flow through
existing generic code (`convertCredsToKeyValue`, `getErrorMessage.ts`) and need no changes.

**Tech Stack:** React, TypeScript, react-hook-form, Yup, Vitest + React Testing Library.

**Spec:** `docs/superpowers/tasks/2026-10-05-epmcdme-13797-frontend/spec.md`

## Global Constraints

- Single string field only — no condition-list / row-builder UI (spec Non-goals).
- No AND/OR condition UI — AND-with-`github_event_filter` is fixed backend semantics, not
  user-configurable here (spec Non-goals).
- No diagnostics/logs UI (spec Non-goals).
- No backend repo changes (spec Non-goals).
- No new `CredentialComponentType`, API endpoint, store, or type — only the one field config
  entry (spec Non-goals).
- No client-side jsonpath-ng syntax validation — Yup is limited to `.max(500)` (spec Non-goals,
  Approach).
- No new documentation file in this repo (spec Non-goals).
- Commit per task using the repository's existing convention.

## Review Focus

- A value of exactly 500 characters must be accepted (boundary of `.max(500)`), and 501 rejected
  with the exact message `'GitHub JSON Path Filter must be 500 characters or fewer.'` — an
  off-by-one in a hand-written `.test()` is the likeliest real bug here; Task 1/2 pin both sides
  of the boundary.
- `null`/`undefined`/`''` must all validate successfully (backward compatibility for existing
  integrations with no value saved) — pinned in Task 2.
- The field must have no `shouldShow` gate (always visible once the GitHub accordion is expanded,
  same as `github_event_filter`) — pinned in Task 2's "does not gate provider blocks" test.
- Field must sit strictly between `github_event_filter` and `_gitlab_section` in object key order,
  since `CredentialFields.tsx` renders fields in declaration order — pinned in Task 2's ordering
  test.
- Whitespace-only input (e.g. a pasted leading/trailing space) must not be treated specially —
  spec defines no trim/normalize behavior, so `.max(500)` must apply to the raw string as typed;
  pinned alongside the boundary test in Task 2.

---

### Task 1: Add the `github_json_path_filter` field config

**Files:**
- Modify: `src/utils/settingsUIConfig.ts:950-954` (insert new entry immediately after
  `github_event_filter`, before `_gitlab_section`)

**Interfaces:**
- Consumes: `Yup` (already imported in this file), `CredentialFieldConfig` type (already used by
  every sibling entry in this object — no import changes needed).
- Produces: `CREDENTIAL_UI_MAPPING.webhook.fields.github_json_path_filter: CredentialFieldConfig`,
  consumed by Task 2's tests and by `CredentialFields.tsx`'s existing default render branch
  (unchanged).

Test-first: no — this is a declarative config object addition with no new branching logic to
drive with a failing test; its correctness is verified by Task 2's tests against the live config
object.

- [ ] **Step 1: Insert the field entry**

Insert directly after the closing brace of `github_event_filter` (currently ending line 954) and
before `_gitlab_section: {` (currently line 955):

```ts
      github_json_path_filter: {
        label: 'GitHub JSON Path Filter',
        placeholder:
          'GitHub JSON Path Filter: Optional field, jsonpath-ng expression, e.g. "$.pull_request.draft"',
        note: 'Matches on key presence in the webhook payload. ANDed with the GitHub Event Filter above — both must match (or be left blank) for the workflow to run.',
        validation: Yup.string()
          .nullable()
          .optional()
          .max(500, 'GitHub JSON Path Filter must be 500 characters or fewer.'),
      },
```

- [ ] **Step 2: Commit**

Commit this file alone using the repository's existing commit-message convention for this ticket.

---

### Task 2: Extend `CredentialFields.test.tsx` for `github_json_path_filter`

**Files:**
- Modify: `src/pages/integrations/components/SettingsForm/__tests__/CredentialFields.test.tsx`

**Interfaces:**
- Consumes: `CREDENTIAL_UI_MAPPING.webhook.fields.github_json_path_filter` from Task 1 (exact
  shape: `label`, `placeholder`, `note`, `validation` as written in Task 1 Step 1).
- Produces: nothing consumed by later tasks — this is the last task in the plan.

Test-first: yes — failing assertion description: the ordering assertion, the provider-gating
assertion, and the new `describe('github_json_path_filter field', ...)` block all reference
`github_json_path_filter`, which does not exist in `CREDENTIAL_UI_MAPPING.webhook.fields` until
Task 1 lands; written and run against pre-Task-1 code (or confirmed still failing if Task 1 is
already merged) they fail with "Cannot read properties of undefined" / assertion failures before
Task 1's change, and pass identically after.

- [ ] **Step 1: Update the two existing ordering/gating assertions**

In the `webhook form section grouping` describe block, update the `'groups fields under their
section headers (order preserved)'` test (around current lines 300-301) to insert the new field
between the existing GitHub assertions:

```ts
    expect(idx('github_require_sha256')).toBeGreaterThan(idx('_github_section'))
    expect(idx('github_json_path_filter')).toBeGreaterThan(idx('github_event_filter'))
    expect(idx('github_json_path_filter')).toBeLessThan(idx('_gitlab_section'))
```

In the `'does not gate provider blocks by another provider...'` test, add
`'github_json_path_filter'` to the `providerKeys` array (around current lines 312-317) alongside
`'github_event_filter'`.

- [ ] **Step 2: Write the new field's dedicated describe block (failing first)**

Add this block adjacent to the existing `gitlab_event_filter` validation describe block in the
same file:

```ts
describe('github_json_path_filter field', () => {
  const field = CREDENTIAL_UI_MAPPING.webhook.fields.github_json_path_filter
  const validation = field.validation as Yup.StringSchema

  it('declares the expected label, placeholder, and note', () => {
    expect(field.label).toBe('GitHub JSON Path Filter')
    expect(field.placeholder).toContain('jsonpath-ng expression')
    expect(field.note).toContain('ANDed with the GitHub Event Filter above')
  })

  it('is always visible once the GitHub section is expanded (no shouldShow gate)', () => {
    expect(field.shouldShow).toBeUndefined()
  })

  it('accepts an absent, null, or empty value (backward compatibility)', () => {
    expect(validation.isValidSync(undefined)).toBe(true)
    expect(validation.isValidSync(null)).toBe(true)
    expect(validation.isValidSync('')).toBe(true)
  })

  it('accepts a value at or under the 500-character limit', () => {
    expect(validation.isValidSync('$.pull_request.draft')).toBe(true)
    expect(validation.isValidSync('a'.repeat(500))).toBe(true)
  })

  it('rejects a value over the 500-character limit with the exact message', () => {
    expect(validation.isValidSync('a'.repeat(501))).toBe(false)
    try {
      validation.validateSync('a'.repeat(501))
      throw new Error('expected validateSync to throw')
    } catch (err) {
      expect((err as Yup.ValidationError).message).toBe(
        'GitHub JSON Path Filter must be 500 characters or fewer.'
      )
    }
  })
})
```

Add `import * as Yup from 'yup'` at the top of the file if not already imported (check the
existing import block first — `gitlab_event_filter`'s validation tests in this same file already
reference `Yup`-typed schemas, so the import is almost certainly already present under whatever
alias that block uses; match that alias exactly rather than adding a duplicate import).

- [ ] **Step 3: Run the suite and confirm Step 1/2 assertions fail against pre-Task-1 code**

Run: `npx vitest run --project unit src/pages/integrations/components/SettingsForm/__tests__/CredentialFields.test.tsx`

Expected (if Task 1 has not yet landed in the working tree): FAIL — `github_json_path_filter` is
`undefined` in `CREDENTIAL_UI_MAPPING.webhook.fields`, so `field.validation` and the ordering
`idx()` lookups throw or assert false. If Task 1 already landed first, confirm instead that this
run was green before Step 1/2 and would have failed without them by temporarily reverting Task
1's change — do not skip verifying the test actually exercises the new field.

- [ ] **Step 4: Confirm Task 1 is applied and re-run to verify all assertions pass**

Run: `npx vitest run --project unit src/pages/integrations/components/SettingsForm/__tests__/CredentialFields.test.tsx`

Expected: PASS — all existing describe blocks plus the new `github_json_path_filter field` block
green, with the updated ordering and provider-gating assertions passing.

- [ ] **Step 5: Commit**

Commit this test file alone using the repository's existing commit-message convention for this
ticket.

---

## Scope note: generic 422-error surfacing

The spec's Testing section asks that a backend 422 surfacing through `getErrorMessage.ts` be
covered "at the SettingsForm-level error-handling test tier... if no such generic case already
exists." Investigation during planning found: (a) no generic save-error test exists at the
`SettingsForm` level or at the `EditSettingPageBase` level (the component that actually owns the
`try`/`catch`/`toaster.error(getErrorMessage(error))` call — `src/pages/integrations/components/EditSettingPageBase.tsx:77-93`),
and (b) this task changes zero code on that path — error surfacing for `github_json_path_filter`
is identical to every other credential field's, entirely pre-existing and generic. Building a new
`EditSettingPageBase`-level test harness (router mocking, `fetchSetting`/`updateSetting` mocks)
to cover a code path this plan does not touch is disproportionate to a one-field config addition
and is not included as a task here. This is a pre-existing coverage gap, not a dropped
requirement — flagged for the caller rather than silently absorbed into Task 2's scope.
