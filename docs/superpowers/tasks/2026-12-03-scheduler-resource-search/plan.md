# Scheduler Resource Search Implementation Plan (EPMCDME-14801)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** In scheduler integration creation, let users specify the Resource either by typing an ID or by searching by name for the selected resource type.

**Architecture:** New field type `resourceIdWithSearch` rendered by a new `ResourceIdField` component: a `RadioGroup` (manual/search) over either the plain `Input` or the existing `MultiSelect` (singleValue, server-side debounced search) fed by `useResourceOptions`. A 3-char minimum is added to `useResourceOptions` as an opt-in parameter, so webhook `resourceSelect` is unchanged.

**Tech Stack:** React, react-hook-form, Valtio stores, Vitest + Testing Library.

**Spec:** none (inline requirements, ticket EPMCDME-14801). Commit per task using the repository's existing convention.

## Acceptance criteria

- Resource field shows two radios: "Enter ID manually" (default) and "Search and select".
- Manual mode is a plain text ID input; its value is submitted as `resource_id`.
- Search mode is unavailable (disabled) until a resource type is chosen.
- Search runs only after 3+ typed characters; the input has no max length.
- Results contain only resources of the selected type (Assistant, Workflow, Datasource).
- Single-select, scrollable list, no pagination UI; same MultiSelect look as the webhook resource selector.
- The selected resource's id is submitted as the integration `resource_id`; no navigation away.
- Switching mode at any time is allowed; changing resource type or project still clears `resource_id`.
- Webhook resource selection behavior is unchanged.

## Assumptions

1. Reuse the `resourceSelect` mechanism (MultiSelect singleValue, 300 ms debounce, `useResourceOptions`) as the AC6 visual/behavior reference; 3-char gating is opt-in so webhook is untouched.
2. Edit mode: mode always starts as "manual", showing the stored ID (no label lookup). Create mode defaults to manual.
3. Mode switch clears `resource_id` (incompatible value); existing reset on type/project change in `SettingsForm.tsx:590-609` stays intact.
4. Backend page size is outside this repo; render returned options in the scrollable MultiSelect panel, no pagination UI.
5. Datasource already exists in scheduler `resource_type` options (`settingsUIConfig.ts:944-948`) and in `useResourceOptions`; `RESOURCE_TYPE` (local constant for prompt visibility) is not changed.

negative-constraints: none stated beyond "no pagination" and "no max length" (honored in Tasks 1-2: no pagination UI, no `maxLength`).

## Review Focus

- Search text of 1-2 chars shows no options and fires no request (Task 1).
- Switching mode after selecting a value clears `resource_id` (Task 2).
- Resource type not chosen: search radio's select is disabled (Task 2).
- Webhook `resourceSelect` still fetches with an empty search (Task 1/3).
- Edit with stored ID shows manual mode with the ID prefilled (Task 3).

---

### Task 1: Opt-in minimum search length in `useResourceOptions`

**Files:**
- Modify: `src/pages/integrations/components/SettingsForm/hooks/useResourceOptions.ts:25-86`
- Test: `src/pages/integrations/components/SettingsForm/hooks/__tests__/useResourceOptions.test.ts` (create)

**Interfaces:**
- Produces: `useResourceOptions(type, project, search, minSearchLength?: number)`; when `minSearchLength` is set and `search.trim().length < minSearchLength`, returns `{ options: [], loading: false }` without calling any store. Omitted -> existing behavior.

- [ ] **Step 1: Failing tests** (mock the three stores, `renderHook`): `does not fetch below minSearchLength` (search `'ab'`, min 3 -> options `[]`, `getAssistantOptions` not called); `fetches at minSearchLength` (search `'abc'` -> called with search `'abc'`, options mapped); `fetches with empty search when minSearchLength omitted` (webhook behavior); one case per type routes to its own store (assistant, workflow, datasource).
- [ ] **Step 2: Implement** the early-return gate in the fetch effect (and clear options when gated) in `useResourceOptions.ts`.

Test-first: yes — `does not fetch below minSearchLength` fails because the parameter does not exist.

### Task 2: `ResourceIdField` component

**Files:**
- Create: `src/pages/integrations/components/SettingsForm/components/ResourceIdField.tsx`
- Modify: `src/types/settingsUI.ts:33` (add `resourceIdWithSearch` to `CredentialComponentType`)
- Test: `src/pages/integrations/components/SettingsForm/components/__tests__/ResourceIdField.test.tsx` (create; mock `useResourceOptions`)

**Interfaces:**
- Consumes: `useResourceOptions(..., minSearchLength)` from Task 1; `RadioGroup` usage pattern at `SettingsForm.tsx:1105`; `MultiSelect` props as in `CredentialFields.tsx:343-356`.
- Produces: `ResourceIdField: FC<{ name: string; label?: string; placeholder?: string; value: string; error?: string; resourceType: string; project?: string; onChange: (v: string | null) => void }>`.

- [ ] **Step 1: Failing tests**: `defaults to manual mode with a text input and no maxLength`; `typing in manual mode calls onChange with the typed id`; `search radio selects MultiSelect, disabled when resourceType is empty`; `search mode passes minSearchLength 3 to useResourceOptions`; `selecting an option calls onChange with its id`; `switching mode calls onChange(null)`; `manual mode shows the prefilled value`.
- [ ] **Step 2: Implement** the component: local `mode` state (`'manual' | 'search'`, default manual); `RadioGroup` with options "Enter ID manually" / "Search and select"; manual -> `Input`; search -> `MultiSelect singleValue` with own 300 ms debounced search state (reset on `resourceType`/`project` change, cleanup on unmount, same pattern as `CredentialFields.tsx:138-154`), `filterPlaceholder="Type 3+ characters to search"`, disabled when `!resourceType`. Style with existing Tailwind tokens only (styling guide).

Test-first: yes — `defaults to manual mode...` fails because the component does not exist.

### Task 3: Wire into form config and CredentialFields

**Files:**
- Modify: `src/utils/settingsUIConfig.ts:950` (scheduler `resource_id` -> `type: CredentialComponentType.resourceIdWithSearch`, keep placeholder `'Resource ID'`, label `'Resource'`, add required validation only if current config has none, keep existing)
- Modify: `src/pages/integrations/components/SettingsForm/CredentialFields.tsx:343` (add branch rendering `ResourceIdField` with `resourceType`, `project`, `field.onChange`, `error`, `onManualFieldEdit?.(name)` on manual typing)
- Test: `src/pages/integrations/components/SettingsForm/__tests__/CredentialFields.test.tsx`, `src/utils/__tests__/settingsUIConfig.scheduler.test.ts`, `SettingsForm.resourceReset.test.tsx`

**Interfaces:**
- Consumes: `ResourceIdField` (Task 2).

- [ ] **Step 1: Failing tests**: scheduler config `resource_id.type === resourceIdWithSearch`; CredentialFields renders both radios for scheduler and default manual input; edit values `{resource_id: 'abc'}` render manual mode with `abc`; webhook `resourceSelect` test still passes unchanged (no min length); resource type change still clears `resource_id` (existing reset test extended).
- [ ] **Step 2: Implement** the config change and the render branch.
- [ ] **Step 3: Update** `NewSchedulerPage.integration.test.tsx` / `EditSchedulerPage.integration.test.tsx` only where they assert the old plain `resource_id` input structure; submitted `credential_values.resource_id` stays a string.

Test-first: yes — scheduler config type assertion fails before the config change.
