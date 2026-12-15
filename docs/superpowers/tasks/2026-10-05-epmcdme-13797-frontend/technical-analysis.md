# Technical Research

**Task**: EPMCDME-13797 — Advanced filtering for GitHub webhook integration (frontend)
**Generated**: 2026-10-05T00:00:00Z
**Research path**: filesystem

---

## 1. Original Context

Ticket EPMCDME-13797: Implement advanced filtering for GitHub webhook integration.

IMPORTANT SCOPE NOTE: Only the FRONTEND part needs to be implemented in this repo (codemie-ui).
The backend part (API endpoints, filter evaluation logic, workflow execution gating) is already
complete and ready to use. Research must focus on how the frontend should surface and consume
this feature.

Description: Create advanced filtering capabilities for GitHub webhook events so that workflows
are executed only when webhook payloads match configured filtering conditions. The filtering
should support JSON path evaluation against the webhook body. This allows users to handle GitHub
webhook actions more granularly and reduce noisy workflow executions, especially for large
monorepos with multiple developers. This is critical for database management because the
workflow execution table is large and receives 500+ daily executions; reducing unnecessary
workflow runs helps control database growth.

Preconditions:
- GitHub webhook integration is available in the platform.
- At least one workflow can be triggered by GitHub webhook events.
- Webhook payloads are received and processed by the platform.
- Users can configure webhook integration settings for a workflow or project.
- Workflow execution records are stored in the workflow execution table.

Scenarios of Use:
1. A user configures a GitHub webhook integration for a workflow.
2. The user defines one or more filtering conditions based on JSON paths in the GitHub webhook body.
3. A GitHub webhook event is received by the platform.
4. The platform evaluates the configured JSON path filters against the webhook payload.
5. If the webhook payload matches the configured filters, the workflow is triggered.
6. If the webhook payload does not match the configured filters, the workflow is not triggered.
7. The skipped event does not create unnecessary workflow execution records.
8. Users working with large monorepos can reduce noisy executions caused by frequent webhook activity.

Affected Areas: GitHub webhook integration configuration (UI), webhook integration logs/diagnostics (UI),
documentation for webhook filtering configuration.

Frontend-relevant Acceptance Criteria:
- Users can configure filtering rules for GitHub webhook integrations based on JSON paths in the webhook body (UI needed).
- Filtering configuration is visible and understandable in the webhook integration settings.
- Invalid JSON path expressions are validated and reported to the user before saving the configuration (client-side validation / surfacing backend validation errors).
- Existing GitHub webhook integrations continue to work without regression (no breaking UI changes).
- If no advanced filters are configured, existing webhook behavior remains unchanged.
- Webhook filtering behavior is covered by automated tests (frontend unit/integration tests for the new UI).

Research goal: find where GitHub webhook integration settings currently live in the UI (component,
page, store, API layer), how webhook integration configuration forms are currently built, how
similar list/key-value/condition-builder UI patterns exist elsewhere in the codebase (if any), what
API endpoints/types already exist for webhook integration config (to find the already-ready backend
contract: look for types/fields related to filters, json path, conditions in api layer or generated
types), and how form validation + error surfacing is typically done in this codebase.

---

## 2. Codebase Findings

### Existing Implementations

- `src/utils/settingsUIConfig.ts` (lines 881-1019) — the complete `webhook` credential type config under `CREDENTIAL_UI_MAPPING`/`CREDENTIAL_VALUES_MAPPING`. Fields are declared as data-driven `CredentialFieldConfig` entries keyed by the credential-value name, grouped by `sectionHeader` pseudo-fields (`_general_section`, `_verification_section`, `_github_section`, `_gitlab_section`, `_target_section`). `_github_section`/`_gitlab_section`/`_verification_section` are `collapsible: true` with an `accordionTitle`, rendering as a `ConfigAccordion`, collapsed by default.
- Existing GitHub-specific fields today (lines 935-954): `github_require_sha256` (switch), `github_webhook_secret` (sensitive input), `github_event_filter` — a plain comma-separated string input ("pull_request,push"), the closest existing analog to "filtering" but with no JSON-path or condition semantics. This is the field the new advanced-filter feature extends/sits alongside.
- `src/types/settingsUI.ts` — `CredentialComponentType` enum (`input, switch, textarea, select, multiselect, record, message, sectionHeader, webhookUrl, resourceSelect, assistantMultiSelect, cronInput`), `CredentialFieldConfig` type (label/placeholder/type/help/sensitive/shouldShow/note/virtual/options/emptySelectionError/position/validation/defaultValue/collapsible/accordionTitle/rowGroup/autoComplete), `CredentialTypeConfig`.
- `src/pages/integrations/components/SettingsForm/CredentialFields.tsx` — the data-driven field renderer. Switch over `CredentialComponentType` renders `Switch`/`Input`/`Textarea`/`Autocomplete`(select)/`MultiSelectCheckboxGroup`(multiselect)/`MultiSelect`(resourceSelect)/`AssistantMultiSelectField`/`CronInputField`/`InputCopy`(webhookUrl)/accordion & section headers. **No case for `CredentialComponentType.record` exists in this switch** — `record` is handled by a wholly separate path (`fieldsManualConfiguration` on the `CredentialTypeConfig`, rendered as `RecordInput` directly in `SettingsForm.tsx`, not through `CredentialFields`).
- `src/pages/integrations/components/SettingsForm/SettingsForm.tsx` — top-level form shell; owns `credentialType`/`effectiveCredentialType` state, Yup schema assembly (one schema entry per field, defaulting to `Yup.string().nullable().optional()` unless the field config supplies `validation`), `submit()` which converts form values to the wire format via `convertCredsToKeyValue` (`src/utils/settings.ts:158-174`) producing `SettingCredentialValue[]` (`{key, value}`), stripping `virtual` fields and fields whose `shouldShow` evaluates false before serializing.
- `src/pages/integrations/components/SettingsForm/CronInputField.tsx` — nearest precedent for a **custom composite field component** wired into `CredentialComponentType` (parses/validates a cron string, shows a live preview). Template to follow for a new filter-builder field type.
- `src/pages/integrations/components/SettingsForm/MultiSelectCheckboxGroup.tsx` — nearest precedent for a field that manages its own local transient UI state (empty-selection guard) layered on top of a single string-serialized form value, reset via a `resetKey` prop keyed by credential-type switch.
- `src/pages/workflows/editor/configPanels/components/MappingRow.tsx` — **the closest existing "condition/path builder" UI pattern in the codebase**, though in an unrelated feature (workflow data-transform mappings, not webhooks). Renders a type selector (`Select`) plus type-specific fields; its `EXTRACT` mapping type has a `source_path` `Input` with hint text "JSONPath or dot notation to extract field", and `CONDITION` type has a `condition` expression `Input`. This is a list of expandable/collapsible rows (`isExpanded`/`onToggle`/`onDelete`) each independently validated and wired to parent-level `onUpdate`/`onDelete` callbacks — a reasonable template for an "advanced filter rows" list builder (path + operator + value per row) if the new UI needs more than a single string field.
- `src/types/workflowEditor/configuration.ts` — `TransformMapping`, `TransformMappingType` enum (`EXTRACT, CONDITION, TEMPLATE, CONSTANT, SCRIPT, ARRAY_MAP`) — the type backing `MappingRow`.
- `src/types/entity/setting.ts` — `SettingCredentialValue { key: string; value: string | boolean | number | string[] }`; `Setting` (`UserSetting | ProjectSetting`) has `credential_values: SettingCredentialValue[]`. **Credential values are a flat key-value array, not a nested object** — any structured "advanced filter" data (e.g. an array of `{json_path, operator, value}` conditions) will almost certainly need to travel as a single credential value whose `value` is a JSON-encoded string (there is no precedent in this type for a nested-object value), mirroring how `github_event_filter`/`gitlab_event_filter` already serialize structured intent (comma-separated tokens) into one string field.
- `src/pages/integrations/components/SettingsForm/__tests__/CredentialFields.test.tsx` — exhaustive existing test coverage for the webhook form: multiselect checkbox group semantics, Yup validation for `gitlab_event_filter`, exact section-header order/labels (`webhook form section grouping` describe block asserts the five section keys/labels and field ordering within each — **a new GitHub advanced-filter field inserted into `_github_section` will shift ordering assertions in this file and must be accounted for**), collapsible-accordion rendering, rowGroup flex layout, webhookUrl field, resourceSelect field.
- `src/pages/integrations/utils/getErrorMessage.ts` — generic error-message extraction from a caught API error (`error.parsedError.message` + optional `.details` appended via `<br>`), used for save/test failures surfaced via `toaster`. This is the established pattern for surfacing a **backend-reported validation error** (e.g. an invalid JSON path rejected server-side) if the save call fails.

### Architecture and Layers Affected

- **Config layer** (`src/utils/settingsUIConfig.ts`, `src/types/settingsUI.ts`): the webhook credential type's `_github_section` fields need a new field (or a few) for advanced JSON-path filter conditions. Either a new `CredentialComponentType` variant (e.g. `jsonPathFilterList`) with a matching render branch in `CredentialFields.tsx`, or expressing the filter list as a JSON-string field validated by a custom Yup schema plus a dedicated field component (following the `CronInputField` pattern).
- **Component layer** (`CredentialFields.tsx`): needs either a new render branch for the chosen `CredentialComponentType`, or (if the filter builder needs row-add/remove/reorder UX) a new standalone component analogous to `MappingRow.tsx`'s per-row pattern, mounted from `CredentialFields.tsx`'s switch.
- **Form/validation layer** (`SettingsForm.tsx`): Yup schema is assembled per-field from `fieldConfig.validation`; client-side JSON-path syntax validation (per AC "Invalid JSON path expressions are validated... before saving") should be expressed as a Yup `.test()` on the new field, mirroring `gitlab_event_filter`'s custom token-validation test (`settingsUIConfig.ts:982-990`).
- **Serialization layer** (`src/utils/settings.ts: convertCredsToKeyValue`): if the filter conditions are structured (multiple paths/operators/values), they must be serialized to a single string-valued credential key before `submit()` calls `convertCredsToKeyValue`, since `SettingCredentialValue.value` has no object/array-of-object type.
- **Page layer** (`NewProjectIntegrationPage`, `EditProjectIntegrationPage`, `NewUserIntegrationPage`, `EditUserIntegrationPage`, `NewIntegrationPopup`): consume `SettingsForm` as a black box; no changes anticipated unless the diagnostics/logs area (see below) needs its own page-level work.
- **Diagnostics/logs area**: the ticket's "Affected Areas" names "webhook integration logs/diagnostics (UI)" but no existing webhook execution-log or diagnostics UI was found in this repo (see Coverage Gaps) — this is likely out of scope for this story's frontend slice, or requires separate discovery of a backend endpoint not yet surfaced anywhere in `src/store/` or `src/types/`.

### Integration Points

- `CredentialFields` renders fields driven purely by `credentialFields` config and `formValues` (via `useWatch`); a new filter-builder field slots into the existing `shouldShow`/`virtual`/`rowGroup` mechanisms without new plumbing to `SettingsForm`.
- `SettingsForm.submit()` is the single point where `credential_values` are composed and sent to `onSubmit` (callers: `NewProjectIntegrationPage`/`EditProjectIntegrationPage`/etc., which POST/PUT via `src/store/` — not read in this pass, but is the standard "component → store → `api`" layering per repo convention).
- No GitHub webhook-specific store or API client file was found beyond the generic settings/credential CRUD; the webhook/GitHub advanced filter is persisted as part of the generic credential-value array like every other credential field, not through a bespoke endpoint client in this repo.

### Patterns and Conventions

- **Data-driven field rendering**: every webhook field is declared once in `settingsUIConfig.ts` and rendered by `CredentialFields` via a `CredentialComponentType` switch — the established pattern any new field type must either fit into or extend.
- **Section/accordion grouping**: `sectionHeader` pseudo-fields with `collapsible`/`accordionTitle` group related optional fields (used for the whole GitHub block already) — a natural home for a new "Advanced Filtering (optional)" sub-group within or alongside `_github_section`.
- **String-serialized structured values**: `github_event_filter` and `gitlab_event_filter` both encode list-like intent into a single comma-separated string credential value, validated with a custom Yup `.test()`. If the advanced JSON-path filters are a list of conditions, the same string/JSON-encoding approach — rather than inventing a new wire shape — matches `SettingCredentialValue`'s flat `{key, value}` contract and avoids backend/type changes.
- **Virtual gating switches**: `gitlab_filter_mr_actions` is a `virtual: true` switch that only gates visibility of `gitlab_event_filter` and is stripped before submit — the same technique (an "Enable advanced filtering" toggle) is a plausible UX gate for the new GitHub filter fields, keeping "no filters configured → unchanged behavior" true by construction.
- **Custom composite field components**: `CronInputField` and `MultiSelectCheckboxGroup` are both self-contained components taking `(value, onChange/field, error)` and are mounted from `CredentialFields`'s switch — the template for a new filter-condition-list component.
- **List/row builder pattern** (different feature, same shape): `MappingRow.tsx` shows the established look-and-feel for "add row / expand row / type selector / per-type fields / delete row" if the new UI needs more than one condition.

---

## 3. Documentation Findings

### Guides and Architecture Docs

- `.ai-run/guides/patterns/state-management.md`, `.ai-run/guides/development/api-integration.md`, `.ai-run/guides/components/component-patterns.md`, `.ai-run/guides/testing/testing-patterns.md` — not read in full for this pass; routing table in `AGENTS.md` points components/state/forms work here. No guide was found specific to the webhook/integrations credential-field system itself.

### Architectural Decisions

- Two prior tasks in `docs/superpowers/tasks/` document this exact subsystem in depth and should be treated as living design precedent:
  - `2026-07-27-EPMCDME-11747-webhook-user-friendly-form/` — introduced the accordion sections, `webhookUrl` field type, resource dropdown, and alias auto-fill; its `technical-analysis.md`, `spec.md`, `plan.md` describe the exact mechanism (`collapsible`/`accordionTitle` on `sectionHeader`, `buildRenderGroups` in `CredentialFields.tsx`) now in place for the GitHub/GitLab sections.
  - `2026-07-21-epmcdme-8384-ui-webhook-form-review-responses/` — follow-up review-response fixes to the same form.
- The data-driven `CredentialFieldConfig`/`CREDENTIAL_UI_MAPPING` system is the established pattern for all integration credential forms; any new field behavior must be expressible within or as an extension to this system, not as a one-off bypass.

### Derived Conventions

- New `CredentialComponentType` variants get a matching case in `CredentialFields.tsx`'s render switch, plus (if validated client-side) a `validation: Yup.schema` on the field config, following the `gitlab_event_filter` custom `.test()` precedent.
- Fields that should not reach the backend payload (UI-only gates) are marked `virtual: true` and stripped in `SettingsForm.submit()`.
- New tests for a credential field live in `CredentialFields.test.tsx` as a dedicated `describe` block, following the five existing `describe` blocks' structure (render + Yup-validation + ordering assertions).

---

## 4. Testing Landscape

### Existing Coverage

- `src/pages/integrations/components/SettingsForm/__tests__/CredentialFields.test.tsx` — the primary existing suite touching this exact form: multiselect checkbox semantics (incl. combined-option serialization, "last item can't be unchecked" guard, remount-clears-stale-message behavior), Yup validation for `gitlab_event_filter`, exact section-header order and field-to-section grouping assertions, collapsible-accordion rendering/hiding, rowGroup flex layout, `webhookUrl` field rendering, `resourceSelect` field rendering/disabled-state.
- `src/pages/integrations/components/SettingsForm/__tests__/SettingsForm.autoFill.test.tsx`, `SettingsForm.resourceReset.test.tsx`, `SettingsForm.hideType.test.tsx`, `SettingsForm.oauth.test.tsx`, `SettingsForm.sharePointAuth.test.tsx` — cover other `SettingsForm`-level behaviors (not webhook-filter specific).
- No test file references GitHub advanced filtering, JSON path, or any filter-condition builder — this is unexplored territory in the test suite.

### Testing Framework and Patterns

- Vitest + React Testing Library (`@testing-library/react`, `@testing-library/user-event`).
- `CredentialFields` is tested in isolation by wrapping it in a local `useForm()` + passing a minimal `credentialFields` map — no need to mount the full `SettingsForm` or stub stores for field-level behavior.
- `useResourceOptions` hook is mocked at module level (`vi.mock('../hooks/useResourceOptions', ...)`) when testing the `resourceSelect` field — same technique would apply to any new hook the filter builder needs.
- Query priority and `vi.mock` conventions follow repo-wide standards (see `.ai-run/guides/testing/testing-patterns.md`, not read in this pass).

### Coverage Gaps

- No existing test exercises `github_event_filter` at all (unlike `gitlab_event_filter`, which has a dedicated Yup-validation `describe` block) — the new advanced-filter field has no sibling test to extend by analogy within the GitHub section specifically.
- No webhook integration "logs/diagnostics" UI or test was found anywhere in `src/` — if that affected area is in scope for this story's frontend slice, it is a greenfield addition with zero existing UI to extend.
- `webhook form section grouping` tests in `CredentialFields.test.tsx` assert exact field ordering within `_github_section` (`idx('github_event_filter')).toBeLessThan(idx('_gitlab_section'))`) — adding new fields will require these assertions to be extended, not just left passing.
- No test anywhere validates a JSON path expression's syntax — if the new field includes a JSON-path syntax check, the validation function/regex itself and its edge cases are untested ground.

---

## 5. Configuration and Environment

### Environment Variables

- None found specific to webhook filtering. `VITE_API_URL`/`window._env_` (`src/utils/api.ts`) governs the general API base URL used by `buildWebhookURL` in `SettingsForm.tsx`; unrelated to the filter feature itself.

### Configuration Files

- `src/utils/settingsUIConfig.ts` remains the single source of truth for all credential field configs, including the webhook/GitHub section this task extends.
- No feature flag currently gates the GitHub webhook section's fields (`github_require_sha256`, `github_webhook_secret`, `github_event_filter` all render unconditionally once `_github_section`'s accordion is expanded).

### Feature Flags and Deployment Concerns

- No feature flag found for this domain. If the backend's advanced-filter capability needs to be gradually rolled out, `CredentialFieldConfig.shouldShow` or a `CredentialTypeConfig.featureFlag` (both existing mechanisms, e.g. `FEATURE_FLAGS.TEAMS_BOT_INTEGRATION` used elsewhere) are the established hooks — none exists yet for this feature and none was requested by the ticket.
- Purely frontend/config-layer change; no Dockerfile, nginx, or deployment manifest changes anticipated.

---

## 6. Risk Indicators

- **Speculative: wire-shape mismatch.** `SettingCredentialValue.value` only accepts `string | boolean | number | string[]` (`src/types/entity/setting.ts:16-19`) — if the already-complete backend contract expects a list of structured `{json_path, operator, value}` objects, the frontend will need to JSON-encode/decode that structure into a single string-valued credential key, since there is no object-array value type in the existing wire contract. This should be confirmed against the actual (out-of-repo) backend DTO before design, since getting the serialization shape wrong is a silent runtime failure, not a type error, in this codebase's loosely-typed `credential_values`.
- **Test ordering coupling**: `CredentialFields.test.tsx`'s `webhook form section grouping` describe block pins exact field order inside `_github_section` — any new field(s) must be added with these assertions updated in the same change, or the test suite will fail on an unrelated-looking diff.
- **No existing GitHub-filter test precedent**: unlike `gitlab_event_filter` (which has multiselect-checkbox UI, a dedicated Yup test block, and backward-compatibility semantics already proven), `github_event_filter` has zero test coverage today — there is no in-repo template specifically for "GitHub + validation + render" to copy verbatim; the `gitlab_event_filter`/`MultiSelectCheckboxGroup` pair is the nearest analog but assumes a fixed enum of options, whereas JSON-path conditions are open-ended free text requiring different (likely row-list) UI, closer to `MappingRow.tsx`'s pattern than to `MultiSelectCheckboxGroup`.
- **Undiscovered "logs/diagnostics" affected area**: the ticket names webhook integration logs/diagnostics UI as an affected area, but no such UI, store, or type exists anywhere in this frontend codebase today. If in scope, this is greenfield work with no backend endpoint reference found in-repo either — needs clarification/backend-contract discovery before estimating.
- **No `CredentialComponentType.record` renderer**: the existing `record` type is handled entirely outside `CredentialFields` (via `fieldsManualConfiguration` + `RecordInput` in `SettingsForm.tsx`, used for literal arbitrary key-value manual credential types, not for a single credential type's sub-field). A new filter-condition-list UI cannot reuse this path directly and will need either a bespoke component (à la `CronInputField`) or a new `CredentialComponentType` variant with a corresponding `CredentialFields.tsx` case.

---

## 7. Summary for Complexity Assessment

This is a frontend-only, config-and-component-layer change scoped to the existing data-driven webhook credential form. The primary layers touched are the config layer (`src/utils/settingsUIConfig.ts` — new field(s) under `_github_section`, possibly a new sub-accordion), the component-rendering layer (`src/pages/integrations/components/SettingsForm/CredentialFields.tsx` — either a new `CredentialComponentType` case or a new standalone filter-builder component mounted from it, following the `CronInputField.tsx` precedent), and the type layer (`src/types/settingsUI.ts` — a new enum value and `CredentialFieldConfig` properties if the UI needs more than a single string field). `SettingsForm.tsx` needs no structural change beyond whatever Yup validation the new field requires, since serialization already flows generically through `convertCredsToKeyValue`. Realistic file-change surface is small: 2-4 source files (`settingsUIConfig.ts`, `settingsUI.ts`, `CredentialFields.tsx`, possibly one new field component file) plus test updates.

Technical novelty is moderate. The data-driven field system, section/accordion grouping, string-serialized list fields (`gitlab_event_filter`), virtual gating switches, and custom composite field components (`CronInputField`) are all well-precedented and directly reusable. The genuinely novel piece is representing an open-ended, user-authored list of JSON-path filter conditions (path + operator + expected value, with an unknown number of rows) within a wire contract (`SettingCredentialValue`) that only supports flat string/boolean/number/string-array values — this likely requires JSON-encoding a structured list into one string field, and a UI closer to `MappingRow.tsx`'s per-row expand/add/delete pattern than to any existing single-field credential input. The exact backend contract (field name(s), operator vocabulary, and whether conditions are AND'd or OR'd) was not found anywhere in this repo and is marked speculative in Section 6 — it is the main unresolved input needed before implementation can be scoped precisely.

Test coverage posture for the touched area is reasonably strong at the harness level (`CredentialFields.test.tsx` is extensive and already tests the sibling `gitlab_event_filter` field end-to-end, including Yup validation and ordering) but has a direct coupling risk: adding fields to `_github_section` requires updating the existing exact-ordering assertions in the same change. The named "webhook integration logs/diagnostics" affected area has no existing UI or backend-contract trace in this repo and is the single biggest scope-clarification risk for this story.

---

## 8. External References

None named by the task.
