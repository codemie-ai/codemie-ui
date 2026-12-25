# EPMCDME-19290 CodeMinions Basic Admin (`codemie-ui`) Plan

> **For agentic workers:** Use superpowers:subagent-driven-development or superpowers:executing-plans task-by-task. Commit per task using repo conventions. Add EPAM Apache-2.0 headers on new files.
> **Finalized backend contract** (synced with `spec.md`): 0-indexed `page=0` (`per_page=20`, `1..100`, envelope `{ items, total, page, per_page, total_pages, feature_enabled }`); `/access` uses `read_scope: 'global'|'project'`, `write_scope: 'global'|'project'|'none'`, `projects[].can_write`, returning `401`/`404`(disabled non-global)/`403`(ordinary)/`200`; `SessionStatus` has 9 values (`starting|working|falling_asleep|sleeping|waking|recovering|stopping|stopped|failed`), `revoked` is a separate boolean/filter; bulk uses server-persisted `operation_id` (`GET /bulk?active=true`, `POST /bulk/preview` with `excluded_session_ids`, `POST /bulk/execute`, `GET /bulk/{operation_id}` with `page`/`per_page`/`outcome`, `POST /bulk/{operation_id}/retry`).

**Goal:** Add `Settings -> Administration -> CodeMinions` (`Sessions`, `Snapshots`) and declaration-driven `SettingCard` internal links.
**Architecture:** `GET /v1/admin/codeminions/access` is the sole in-page authority inside `CodeMinionsAdminPage` (`SettingsLayout allowUnmatchedRoute`, no `FeatureGuard`). `codeminionsAdminOperations.ts` owns API calls and `operation_id` bulk state across tabs; `useScopedTableSelection`, per-tab `react-router` URL codecs, and `isSafeInternalPath` keep selection, filters, and card links isolated.
**Tech Stack:** TypeScript, React 19, Valtio, React Router v7, PrimeReact 10, Tailwind CSS, Vitest 5, Biome.

---

### Task 1: `SettingDeclaration.link`, `isSafeInternalPath`, and `SettingCard`

Test-first: yes — `SettingCard` renders valid `link` via `<Link>` with plain-text text, omits CWE-601 paths, and leaves unlinked cards unchanged.

**Files:**
- Create: `src/utils/internalPath.ts`
- Modify: `src/types/entity/customerConfiguration.ts:34-41`
- Modify: `src/pages/settings/administration/components/SettingCard.tsx:17-103`
- Test: `src/pages/settings/administration/components/__tests__/SettingCard.test.tsx`
- Test: `src/pages/settings/administration/__tests__/CustomerConfigurationPage.test.tsx`

- [ ] **Step 1:** Add failing tests: valid `link: { label, path }`, unconditional plain-text `description`/`label`, `link: null`, rejected `//evil.com`, `/\evil.com`, `javascript:`, `https:`, `/ok\u0000`, and linked vs unlinked cards on `CustomerConfigurationPage`.
- [ ] **Step 2:** `npx vitest run --project jsdom src/pages/settings/administration/components/__tests__/SettingCard.test.tsx src/pages/settings/administration/__tests__/CustomerConfigurationPage.test.tsx` -> FAIL.
- [ ] **Step 3:** Add `isSafeInternalPath(path)` (`path.startsWith('/') && !/^\/[\/\\]/.test(path) && !/[\x00-\x1f\x7f]/.test(path)` + same-origin `new URL`). Add `link?: { label: string; path: string } | null` to `SettingDeclaration` (`:34-41`). Update `SettingCard.tsx:17-103` (field-key-agnostic, never check `value.enabled`) to render plain-text `description` unconditionally and valid `link` via `react-router` `<Link>`.
- [ ] **Step 4:** Re-run Step 2 + `MarketplaceSettingsTab.test.tsx` -> PASS.

---

### Task 2: `Layout` `allowUnmatchedRoute`, `refreshCustomerConfig`, and Settings Nav

Test-first: yes — `CodeMinions` nav shows only when enabled for authorized roles; `Layout` honors `allowUnmatchedRoute` (`activeId=""`); `refreshCustomerConfig()` updates `configs` in place.

**Files:**
- Modify: `src/constants/index.ts:92-117`
- Modify: `src/constants/routes.ts:104-108`
- Modify: `src/utils/permissions.ts:17-40`
- Modify: `src/store/appInfo.ts:352-372`
- Modify: `src/components/Layouts/Layout/Layout.tsx:26-85`
- Modify: `src/pages/settings/components/SettingsLayout.tsx:26-58`
- Modify: `src/pages/settings/tabs.tsx:17-308`
- Test: `src/store/__tests__/appInfo.refreshCustomerConfig.node.test.ts`
- Test: `src/pages/settings/__tests__/tabs.admin.test.tsx`
- Test: `src/pages/settings/__tests__/tabs.auditor.test.tsx`
- Test: `src/pages/settings/__tests__/tabs.codeminions.test.tsx`
- Test: `src/pages/settings/__tests__/tabs.customerConfiguration.test.tsx`
- Test: `src/pages/settings/__tests__/tabs.test.tsx`

- [ ] **Step 1:** Add failing tests for `refreshCustomerConfig()` (in-place, deduped, error-safe), `Layout` `allowUnmatchedRoute`, and all 5 `tabs*.test.tsx` (`SettingsTab.CODEMINIONS` role/flag matrix).
- [ ] **Step 2:** `npx vitest run --project node src/store/__tests__/appInfo.refreshCustomerConfig.node.test.ts && npx vitest run --project jsdom src/pages/settings/__tests__/tabs*.test.tsx` -> FAIL.
- [ ] **Step 3:** Add `SettingsTab.CODEMINIONS`, `CODEMINIONS_ADMIN_PATH`, `canAccessCodeMinionsAdminNav`, and deduplicated in-place `refreshCustomerConfig()` (never sets `isConfigFetched = false`). Add `allowUnmatchedRoute` to `Layout.tsx:26-85` (`activeId={currentTab?.id ?? ''}`) via `SettingsLayout.tsx:26-58`. Refactor `tabs.tsx:17-308` to accept resolved flags/configs from `SettingsLayout` with one declarative sorted tab list.
- [ ] **Step 4:** Re-run Step 2 -> PASS.

---

### Task 3: Admin Types & `codeminionsAdminOperations` Client/Store

Test-first: yes — store calls finalized `/v1/admin/codeminions/*` endpoints (0-indexed, `operation_id` bulk, no `task`), handles `opaqueredirect`/`401` and `/access` re-probe on `404`/`403`, and polls pending bulk ops with `30_000` ms `withDeadline`.

**Files:**
- Create: `src/types/entity/codeminionAdmin.ts`
- Create: `src/store/codeminionsAdminOperations.ts`
- Test: `src/store/__tests__/codeminionsAdminOperations.node.test.ts`

- [ ] **Step 1:** Add failing node tests for `/access`, 0-indexed list calls, single stop/revoke/delete (`403`/`404`/`409`/`503` `code`), `opaqueredirect`/`401` auth expiry, `404` -> `/access` re-probe lockout (`refreshCustomerConfig()` + cache clear), and `POST /bulk/preview` -> `POST /bulk/execute` -> `GET /bulk/{operation_id}` poll -> `POST /bulk/{operation_id}/retry`.
- [ ] **Step 2:** `npx vitest run --project node src/store/__tests__/codeminionsAdminOperations.node.test.ts` -> FAIL.
- [ ] **Step 3:** Define finalized enums (`SessionStatus`, `SessionState`, `SnapshotRowState`, `SnapshotReason`, `ActionOutcome`, `ActionReasonCode`) and types (`AdminAccess`, `AdminSessionItem` omitting `task`/config/events/approvals, `AdminSnapshotItem`, `AdminSessionActionResponse`, `AdminBulkOperationResponse`) in `codeminionAdmin.ts`. Implement `codeminionsAdminOperations.ts` (`{ skipErrorHandling: true }`, no `VITE_CODEMINIONS_MOCK`, `withDeadline`, Valtio bulk state across tabs, single-flight `GET /bulk/{operation_id}` poll with `pauseWhenHidden`, count invalidation). Leave `codeminions.ts` untouched.
- [ ] **Step 4:** Re-run Step 2 + `src/store/__tests__/codeminions.node.test.ts` -> PASS.

---

### Task 4: `useScopedTableSelection<TId>` and Per-Tab URL Codecs

Test-first: yes — `useScopedTableSelection` scopes `Table` selection to current-page eligible rows and resets on `filterKey`; `urlFilters` normalizes 0-indexed params, drops incompatible params on tab switch, and isolates `session_id` on AC4 jumps.

**Files:**
- Create: `src/hooks/useScopedTableSelection.ts`
- Create: `src/pages/settings/administration/codeminions/urlFilters.ts`
- Test: `src/hooks/__tests__/useScopedTableSelection.test.ts`
- Test: `src/pages/settings/administration/codeminions/__tests__/urlFilters.node.test.ts`

- [ ] **Step 1:** Add failing tests for row/page toggles without wiping other pages, `all_matching` mode (`scope: 'filtered'` with `excluded_session_ids`), `filterKey` reset, and `urlFilters` (Sessions `status[]` + `revoked`, AC11 Snapshots without `codeminion`, 0-indexed `page=0` normalization, tab-switch & AC4 jump resets).
- [ ] **Step 2:** `npx vitest run --project jsdom src/hooks/__tests__/useScopedTableSelection.test.ts && npx vitest run --project node src/pages/settings/administration/codeminions/__tests__/urlFilters.node.test.ts` -> FAIL.
- [ ] **Step 3:** Implement `useScopedTableSelection<TItem, TId>` adapting `Table.tsx:293-346`, `TableColHeader.tsx:41-66`, `BulkActions.tsx:22-45`, and pure `URLSearchParams` codecs in `urlFilters.ts` (no `sessionStorage`).
- [ ] **Step 4:** Re-run Step 2 -> PASS.

---

### Task 5: `BulkOutcomePanel`, `SessionActionModal`, and `SessionsTab`

Test-first: yes — `BulkOutcomePanel` renders 4 states + plain-text `reason` + `Retry unfinished`; `SessionsTab` renders AC3 columns (never `task`), debounced/abortable filters, scoped selection, Auditor hiding, `can_bulk_all`, and locked confirm modals.

**Files:**
- Create: `src/pages/settings/administration/codeminions/BulkOutcomePanel.tsx`
- Create: `src/pages/settings/administration/codeminions/SessionActionModal.tsx`
- Create: `src/pages/settings/administration/codeminions/SessionsTab.tsx`
- Test: `src/pages/settings/administration/codeminions/__tests__/BulkOutcomePanel.test.tsx`
- Test: `src/pages/settings/administration/codeminions/__tests__/SessionsTab.test.tsx`

- [ ] **Step 1:** Add failing tests for 4-state panel (pending != confirmed shutdown, literal `reason`, `Retry unfinished`) and `SessionsTab` (columns, `Unassigned`, no `task`, filters mapping Revoked -> `revoked=true`, `View snapshots`, selection scope/clear, Auditor vs dual-role `can_stop`/`can_revoke`, modal warnings, `Cancel`, `confirmDisabled`).
- [ ] **Step 2:** `npx vitest run --project jsdom src/pages/settings/administration/codeminions/__tests__/BulkOutcomePanel.test.tsx src/pages/settings/administration/codeminions/__tests__/SessionsTab.test.tsx` -> FAIL.
- [ ] **Step 3:** Implement target-agnostic `BulkOutcomePanel` (`BulkOutcomeRow` mapping `session_id` -> `targetId`, outcome filter controls, `"Showing X–Y of Z"` range notice, pagination controls), `SessionActionModal` (`ConfirmationModal`, `InfoWarning`, `useInFlightGuard`), and `SessionsTab` (`Table` 0-indexed `page`, `BulkActions` + `Select all matching (N)` + scope text, `DatePicker`, `TableLoadErrorBanner`, `useAbortController`, `useDebouncedApply`, `useScopedTableSelection`, literal error formatting, mount recovery via `recoverActiveBulkOperation()`).
- [ ] **Step 4:** Re-run Step 2 -> PASS.

---

### Task 6: `SnapshotsTab` (Filters, Table, `Session ID` Jump, Delete Modal)

Test-first: yes — `SnapshotsTab` renders 8 AC11 columns and 5 filters, jumps via `Session ID`, hides `Delete` for Auditors/`!can_delete` (no bulk delete), confirms irreversibility, and reports `409`/`503` literally.

**Files:**
- Create: `src/pages/settings/administration/codeminions/SnapshotsTab.tsx`
- Test: `src/pages/settings/administration/codeminions/__tests__/SnapshotsTab.test.tsx`

- [ ] **Step 1:** Add failing tests for 8 columns, 5 AC11 filters (`project`, `unassigned`, `initiator`, `session_id`, `state`; no `CodeMinion`/bulk), `Clear filters`, `Session ID` jump, Auditor/`!can_delete` hiding, Delete modal (`Cancel`, `useInFlightGuard`, `200`, `409`/`503` `provider_unavailable`/`delete_failed` literal error).
- [ ] **Step 2:** `npx vitest run --project jsdom src/pages/settings/administration/codeminions/__tests__/SnapshotsTab.test.tsx` -> FAIL.
- [ ] **Step 3:** Implement `SnapshotsTab` with `Table`, `ConfirmationModal`, `TableLoadErrorBanner`, `InfoWarning`, `useAbortController`, `useDebouncedApply`, `useInFlightGuard`, and `codeminionsAdminOperations` with literal errors.
- [ ] **Step 4:** Re-run Step 2 -> PASS.

---

### Task 7: `CodeMinionsAdminPage`, Route Wiring, and Disabled-State Integration Test

Test-first: yes — `CodeMinionsAdminPage` gates on `/access` (mount/visibility/focus) without inactive-tab fetches; unmocked `SettingsLayout`+`Layout` integration test verifies disabled-state direct URL access.

**Files:**
- Create: `src/pages/settings/administration/codeminions/CodeMinionsAdminPage.tsx`
- Modify: `src/router.tsx:55-85,785-810`
- Test: `src/pages/settings/administration/codeminions/__tests__/CodeMinionsAdminPage.test.tsx`
- Test: `src/pages/settings/administration/codeminions/__tests__/CodeMinionsAdmin.integration.test.tsx`

- [ ] **Step 1:** Add failing unit tests (`/access` mount + visibility/focus, `403` redirect, `200` disabled `InfoWarning` vs `404` unavailable + `refreshCustomerConfig()`, dual role `read_scope: 'global', write_scope: 'project'`, invalid `?tab=`, no inactive-tab query, `useFeatureFlag`) and unmocked `SettingsLayout`+`Layout` integration test (flag off Global Admin/Maintainer vs Project Admin/Auditor, AC4 round-trip, bulk outcome persisting across tabs).
- [ ] **Step 2:** `npx vitest run --project jsdom src/pages/settings/administration/codeminions/__tests__/CodeMinionsAdminPage.test.tsx && npx vitest run --project integration src/pages/settings/administration/codeminions/__tests__/CodeMinionsAdmin.integration.test.tsx` -> FAIL.
- [ ] **Step 3:** Implement `CodeMinionsAdminPage` (`SettingsLayout allowUnmatchedRoute`, single-source-of-truth access/lockout/error state from `codeminionsAdminOperationsStore` with live `refreshCustomerConfig()` sync on `/access` flag flips and `isFeatureDisabled = !access.feature_enabled`, `react-router` `useSearchParams`, `Tabs` with loaded-only totals, `Stop all`/`Revoke all` on `can_bulk_all`). Register `CODEMINIONS_ADMIN_PATH` (`SettingsTab.CODEMINIONS`) statically in `src/router.tsx:55-85,785-810` without `FeatureGuard`.
- [ ] **Step 4:** Re-run Step 2 -> PASS.

---

## Negative-Constraint Pass

- Zero shims / finalized contracts only (Tasks 1, 3); field-key-agnostic `SettingCard`, unlinked cards unchanged, CWE-601 guard (Task 1).
- No `FeatureGuard`, no `auditor > projectAdmin`, no `src/pages/chat/` import, no `isConfigFetched = false`, no bare `404` lockout without `/access` probe (Tasks 2, 3, 7).
- No `sessionStorage` URL leakage or inactive-tab queries (Tasks 4, 7); `codeminions.ts` untouched, no `VITE_CODEMINIONS_MOCK`, `task`/config/events/approvals omitted (Tasks 3, 5).
- NG1–NG5 (no kill switch/auto-shutdown/count nav, no `projectsManagement/` edits, no defaults/quotas/sizing, no transcripts/events/approvals/audit, no bulk snapshot delete/create/restore/retention, no Snapshots `CodeMinion` filter): honored across Tasks 1–7.
