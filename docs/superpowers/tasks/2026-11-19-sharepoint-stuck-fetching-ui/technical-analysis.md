# Technical Research

**Task**: datasources sharepoint edit-page status (EPMCDME-17335, UI half of the SharePoint stuck-Fetching recovery)
**Generated**: 2026-11-19
**Research path**: filesystem

---

## 1. Original Context

Implement the UI part of EPMCDME-17335 in codemie-ui (cwd). Spec: `codemie` repository: docs/superpowers/tasks/2026-11-18-sharepoint-stuck-fetching/spec.md (read section "## UI — codemie-ui" lines ~52-60 and AC2, AC10, AC11, AC12; rationale in decisions.jsonl in same folder). Backend contract is the code on branch EPMCDME-13219_sharepoint-stuck-fetching in sibling repo codemie/ (kb_sharepoint.py update endpoint, _common.py SHAREPOINT_FETCH_RESTARTED, typed SharePoint error messages); where it differs from the spec, follow the code.
UI requirements: (1) plain Save is the recovery action while Fetching; no "Save & Reindex" in that state; leave canFullReindex in DataSourceEditPage.tsx as is. (2) Toast: existing toaster.info(data.message) in store/dataSources.ts shows SHAREPOINT_FETCH_RESTARTED; add no second toast (exactly one). (3) On 422/network failure the global error toast shows message+details (utils/api.ts), form keeps values, edit page re-reads datasource and recomputes canFullIndex so Error state offers "Save & Reindex" without reload. (4) OAuth recovery save needs a fresh token from SharePointMicrosoftSignIn (client validation, AC10). (5) Error `text` shown inline (no hover) on list row (DataSourceStatus.tsx) and details page (DataSourceDetails.tsx) — AC12. (6) Details view shows current status on open and after save; while not Completed/Error polls with list's REFRESH_TIMEOUT (list polls at DataSourcesPage.tsx:92-94). Also verify the real backend response shape/status codes of the update endpoint vs. what the UI store handles.

---

## 2. Codebase Findings

### Existing Implementations
Paths under `src/pages/dataSources/` unless noted.
- `DataSourceEditPage.tsx:54-67` `canFullReindex(item)`: false unless `item.completed || item.error`; true for SharePoint. `canFullIndex` is set once, in a `useEffect([id, getIndexDetails])` (l.69-85) that calls `getIndexDetails(id)`. Nothing re-reads after a failed save. Header shows Save, plus "Save & Reindex" when `canFullIndex`. Renders `DataSourceForm isEditing index={dataSource} onClose={handleClose}`; `handleClose` = `navigateBack(DATASOURCE_DETAILS, DATASOURCES)`.
- `components/DataSourceForm/hooks/useCreateIndex.ts`: `confirmIndex` runs `createOrUpdateSharePointIndex` (l.470-535). Edit calls `dataSourceStore.updateKBIndex(INDEX_TYPES.SHAREPOINT, request, isReindex)`. `onClose()` runs only when `!response?.error`. Sends `access_token: values.sharepointAccessToken ?? ''` for OAuth auth types.
- `store/dataSources.ts`: `handleIndexResponse` (l.~96-125). If the body has `data.error`/`data.detail` it calls `toaster.error`. Otherwise `toaster.info(data.message)`. In the catch, a thrown `Response` is read with `err.json()`, and it returns `{error: errorMessage || details}` WITHOUT a toast. `updateKBIndex` (l.~277) uses it with `'Failed to create reindex or editing process'`, so a 422 returns a truthy `error`, `onClose` is skipped and the form stays open. `getIndexDetails(id)` = `GET v1/index/${id}` (l.204).
- `utils/api.ts`: on `!response.ok` it clones the response, parses the body, sets `parsedError`, calls `handleError(error)` (global toast) unless `skipErrorHandling`, and throws the clone. `formatErrorMessage` (l.~123-144) renders `message<br>details<br><i>help</i>`. The 422 therefore gets one global toast with message + details. The store adds none.
- `components/DataSourceStatus.tsx` (list row): the error shows only as an `InfoSvg` icon with `data-pr-tooltip={item.text}` (hover). `item.error` and `item.text` exist on `DatasetResponse` items (`types/entity/dataSource.ts` ~l.187-192, 248-250).
- `components/DataSourceDetails.tsx`: takes a static `dataSource` prop. Tabs, header, action buttons, status/progress. No inline error text found and no polling.
- `DataSourceDetailsPage.tsx`: loads `getIndexDetails` once in a `useEffect` (`loadDataSource`) and sets `isLoading` (spinner) on every load. No polling.
- `DataSourcesPage.tsx:47` `const REFRESH_TIMEOUT = 5000` (module-local, not exported). The poll at l.~80-94 is `setTimeout(() => getStatuses(true), REFRESH_TIMEOUT)` chained after each fetch. `utils/dataSourceStatus.ts` `getDataSourceStatusInfo` returns `isInProgress`, `isTag`, etc. Other `REFRESH_TIMEOUT` constants (1000 ms) exist in Workflows/Integrations, each local.
- `components/DataSourceForm/IndexTypeField/SharePointMicrosoftSignIn.tsx` (props `oauthStatus`, `validationError`, ...) and `hooks/useSharePointOAuth.ts` (sets `sharepointAccessToken` form value at l.109/175; clears it at l.236 on method switch).
- `hooks/useEditPopupForm.ts:142-149` Yup rule: `sharepointAccessToken` is required ("Please sign in with Microsoft before saving") only when `indexType === SHAREPOINT && authType !== INTEGRATION && isEditing === false`. So **in edit mode there is no client validation of the token**. `mapDetailsToFormValues.ts:84` initialises `sharepointAccessToken: ''`. `IndexTypeSharePoint.tsx:275` already passes `errors.sharepointAccessToken?.message` to the sign-in component.

### Backend contract (branch EPMCDME-13219_sharepoint-stuck-fetching, `src/codemie/rest_api/routers/index/kb_sharepoint.py`)
`PUT /index/knowledge_base/sharepoint?full_reindex=&incremental_reindex=`, `response_model=BaseResponse` (`{message}`), 200.
- Plain save, or a save with nothing fetch-relevant changed: `{message: EDIT_SUCCESSFUL}`.
- Recovery save (datasource `is_fetching`, and a fetch-relevant field changed or a non-empty `access_token`, or the integration `update_date` is newer than `fetch start`, or the integration is gone): the pre-check runs. Pass: config saved, token rotated, `reprocess` scheduled, 200 `{message: "Saved. Fetching restarted with the updated details."}` (`_common.py:51`). Fail: the row is set to Error with the typed text, config NOT saved, 422 `ExtendedHTTPException(message="Datasource setup is incorrect", details=<typed text>, help=INVALID_INPUT_PARAMETERS_HELP)`, i.e. body `{error:{message,details,help}}`.
- OAuth auth type with empty `access_token` in recovery: 422 with the typed "sign in with Microsoft" text (the backend check works, as AC10 requires).
- `full_reindex=true` skips recovery detection. It rotates the token and returns `"Indexing of datasource <name> has been started in the background"`. A 404 (index not found) uses the same error shape.
- Differences from spec: none material. Recovery is auto-detected server-side, so the UI sends the same request as today. No new request field, and no change to the response shape (`BaseResponse` only).

### Architecture and Layers Affected
React page/components (EditPage, DetailsPage, DataSourceDetails, DataSourceStatus), form hooks (`useEditPopupForm` Yup schema, `useCreateIndex`), Valtio store (`dataSourceStore`), and the status utils. No backend, route or type-generation changes are visible.

### Integration Points
`dataSourceStore.getIndexDetails`, `getIndexesStatuses`, `updateKBIndex` (REST via `utils/api.ts`), `toaster`, `useSharePointOAuth` (Microsoft popup / device code).

### Patterns and Conventions
Valtio `useSnapshot(dataSourceStore)`. Polling is a chained `setTimeout` kept in a ref with cleanup. Yup schemas are in `useEditPopupForm`. Tailwind with `text-failed-secondary` for error colour. Guides in `.ai-run/guides/` (components, state-management, testing) apply. Shell, lint and test gates run one at a time.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (listed in AGENTS.md: architecture, components, patterns/state-management, testing, quality-gates, local-verification). I did not read the individual guide files. Conventions below come from the code. The spec lives in the sibling repo (Section 8).

### Architectural Decisions
Spec NG4: no dedupe of `canFullReindex` and no "Save & Reindex" while Fetching. NG5: no redesign beyond the inline error, details status and retry.

### Derived Conventions
Page-local `REFRESH_TIMEOUT` constants; the status helper `getDataSourceStatusInfo` is shared by the list row and the status announcer hook (`hooks/useDataSourceStatusAnnouncer.ts`).

---

## 4. Testing Landscape

### Existing Coverage
- `utils/__tests__/dataSourceStatus.test.ts`, `utils/__tests__/dataSourceUtils.test.ts`
- `__tests__/DataSourcesPage.accessibility.test.tsx`
- `hooks/__tests__/useDataSourceStatusAnnouncer.test.ts`
- `components/DataSourceForm/hooks/__tests__/` (form hooks) and `components/DataSourceForm/__tests__/`, not read in detail.

### Testing Framework and Patterns
Vitest (+ React Testing Library, per repo setup). Run tests only on explicit request (AGENTS.md rule).

### Coverage Gaps
No test found for `DataSourceEditPage`, `DataSourceDetailsPage`, `DataSourceDetails` polling, `DataSourceStatus` inline error, or the SharePoint edit-mode token validation. These grep results come from filename listing only.

---

## 5. Configuration and Environment

### Environment Variables
None relevant.

### Configuration Files
None relevant to the UI. The backend's `fetch_timeout_seconds` is server-only.

### Feature Flags and Deployment Concerns
SharePoint OAuth UI is gated by `features:sharepointCodeMieOAuth` and `FEATURE_FLAGS.SHAREPOINT_PKCE` (`DataSourceDetails.tsx` ~l.182-186). Deployment: the UI needs the backend branch deployed first (spec order: codemie, then codemie-ui).

---

## 6. Risk Indicators

- Edit-mode OAuth token is not validated client-side (`useEditPopupForm.ts:146` `isEditing === false`). Requiring it for every edit would also break ordinary non-Fetching saves, and the backend only demands it on recovery. The validation must be conditional on the datasource currently being Fetching (the `index` prop carries `is_fetching`/status) and the auth type being OAuth. The Yup context `isEditing` is the existing hook point.
- `DataSourceDetailsPage.loadDataSource` sets `isLoading` on every call, so polling through it would flash the spinner. A quiet refresh path is needed. This is Speculative.
- Navigation after a successful save goes to the details page (`navigateBack`). The details page therefore needs to show the fresh status on open (it already re-reads on mount) and poll. Speculative: the DataSource status helper (`getDataSourceStatusInfo`) may need the details payload shape (`DataSourceDetailsResponse`), whose fields differ from the list's `DatasetResponse` items; not verified.
- `REFRESH_TIMEOUT` is not exported. Reusing it means exporting it or moving it to a shared constant (the spec says "the list's REFRESH_TIMEOUT").
- `handleIndexResponse` calls `err.json()` on the thrown clone. It works today because `api.ts` throws a clone of the response, but it is fragile. On a network failure (non-Response error) the catch returns `{error: 'Unknown error'}` with no toast from the store. The spec's "network failure" toast then depends on `api.ts` handling, which I did not verify for fetch rejections.
- Re-reading after a failed save: `confirmIndex` has no hook for the edit page. The page must be told (a new callback prop on `DataSourceForm`, or a refresh when `isSubmitting` goes true to false). Speculative. Re-reading must not remount the form (`loading` toggles `<DataSourceForm>` off) or the form loses its values (AC11), so the refresh must not set `loading`.
- Backend: a recovery save whose pre-check fails changes the row to Error server-side. The UI shows the Error state only after a re-read.
- Mixed-mode double toast: `full_reindex` is unaffected, and on success there is exactly one `toaster.info`. No risk found for AC2 unless the details-page work adds a toast.
- Tests are absent for most touched files (Section 4).

---

## 7. Summary for Complexity Assessment

Layers touched: page components (edit page, details page, details component, list status cell), the form validation hook, and possibly a small shared constant. There are no backend, store-API or type changes. The update endpoint keeps the existing `BaseResponse` shape and 422 error body, and recovery is detected server-side, so the store and `useCreateIndex` already handle both outcomes: a single info toast on success, and a global error toast with the form left open on 422. Estimated surface is about 6 to 8 source files plus new tests.

The work is mostly small, familiar React edits (inline error text, a status polling effect, a conditional Yup rule). The risky parts are state flow ones. These are re-reading the datasource after a failed save without remounting the form (AC11), quiet polling on the details page without spinner flicker, and conditional OAuth token validation on edit only while Fetching (AC10). The patterns exist in the repo (chained `setTimeout` polling, Yup `when` on `isEditing`).

Test posture is weak. Status utils and the form hooks have tests, but the edit page, details page and status cell have none. Key unknowns are the exact status fields on the details payload and the behaviour of `api.ts` on network failures.

---

## 8. External References

- Spec in the `codemie` repository, `docs/superpowers/tasks/2026-11-18-sharepoint-stuck-fetching/spec.md`: resolved and read in full. The UI section is l.52-59 (items 1-6 as in the task). AC2: a passing recovery save shows exactly one toast "Saved. Fetching restarted with the updated details." and the badge reads Fetching (or Queued first). AC10: an OAuth recovery save without a token is rejected by the UI validation and by the backend 422. AC11: after a rejected or failed save the form keeps its values and the user can retry from the same page without a reload. AC12: error `text` is shown inline on the list row and on the details page. NG4 and NG5 as in Section 3.
- `decisions.jsonl` in the same folder: NOT read (not needed for the facts above).
- Backend branch `EPMCDME-13219_sharepoint-stuck-fetching` in the sibling `codemie` repo: resolved via `git show`. Facts in Section 2 (Backend contract). The typed message texts are in the backend's SharePoint loader and exceptions, not read here.
