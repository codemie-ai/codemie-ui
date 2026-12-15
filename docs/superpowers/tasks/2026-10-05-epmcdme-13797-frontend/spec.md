# Spec: GitHub Webhook — Advanced JSON-Path Filter (Frontend)

**Ticket**: EPMCDME-13797 (frontend slice only; backend already merged)

## Approach

Add one new credential field, `github_json_path_filter`, to the existing `_github_section` of
the webhook settings form (`src/utils/settingsUIConfig.ts`), as a plain-text sibling to
`github_event_filter`. No new `CredentialComponentType`, no new types, no new API/store code —
the field rides the existing generic credential save/load path
(`SettingCredentialValue` → `convertCredsToKeyValue`) exactly as `github_event_filter` does today.

The field holds a single `jsonpath-ng.ext` expression string (e.g. `$.pull_request.draft`). It is
AND'd server-side with `github_event_filter`; both are optional and backward compatible when
empty. Syntax validation is server-side only (HTTP 422 on save); the frontend's existing generic
error surfacing (`getErrorMessage.ts`, rendering `message` + `details`) already handles that
failure path with no new plumbing. Client-side validation is limited to `Yup.string().max(500)`,
mirroring the backend's `MAX_FILTER_EXPRESSION_LENGTH`.

## Field config (shape to add)

Insert immediately after `github_event_filter` in `_github_section`
(`src/utils/settingsUIConfig.ts`, around line 954):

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

No `type` key is set, so it renders through `CredentialFields.tsx`'s default branch as a plain
`Input` — the same branch `github_event_filter` already uses. No change to the render switch is
expected; confirm during implementation and only add a case if the default branch does not cover
a field with no `type`.

## Acceptance Criteria

- `github_json_path_filter` is defined in `_github_section`, directly after `github_event_filter`.
- Field renders as a plain text input with label "GitHub JSON Path Filter" and the placeholder/note
  text above, inside the existing GitHub accordion.
- Client-side Yup validation rejects values over 500 characters; accepts empty/undefined and any
  value ≤ 500 characters (no client-side jsonpath syntax check).
- On submit, the field value is serialized into `credential_values` via the existing
  `convertCredsToKeyValue` path with no new serialization code.
- A backend 422 on save (invalid jsonpath-ng expression) surfaces to the user through the existing
  `getErrorMessage.ts` → toaster path, unchanged.
- Existing integrations with no `github_json_path_filter` value render and save unchanged
  (field is blank, no validation error, no behavior change).
- `CredentialFields.test.tsx`'s `_github_section` field-order assertions include the new field in
  its correct position; new test coverage added for: render, valid input accepted, max-length
  rejected client-side, save round-trip, 422-error surfacing, and the backward-compatibility
  (absent-value) case.

## Non-goals

- No condition-list / row-builder UI (single string field only).
- No AND/OR condition UI — AND-with-`github_event_filter` is fixed, implicit backend semantics,
  not user-configurable in this UI.
- No diagnostics/logs UI — that affected area is backend-only and out of scope here.
- No changes to the backend repo.
- No new `CredentialComponentType`, API endpoint, store, or type beyond the one field config entry.
- No client-side jsonpath-ng syntax validation (no grammar available client-side).
- No documentation file in this repo (feature is documented in the backend repo).

## Testing

Extend `src/pages/integrations/components/SettingsForm/__tests__/CredentialFields.test.tsx`:
update the exact field-order assertions for `_github_section`, and add a dedicated `describe`
block for `github_json_path_filter` following the existing per-field pattern (render, Yup
max-length validation, save, backward-compat with absent value). Surfacing of the backend 422 is
covered at the `SettingsForm`-level error-handling test tier, following existing precedent for
other credential-field save failures — add there if no such generic case already exists.
