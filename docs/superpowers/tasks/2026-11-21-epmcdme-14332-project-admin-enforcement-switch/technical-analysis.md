# Technical Research

**Task**: project-modal enforce_member_spend_limits confirmation
**Generated**: 2026-11-21
**Research path**: filesystem

---

## 1. Original Context

Implement EPMCDME-14332 according to its final acceptance criteria AC1-AC7 and approved SDLC story. Note that the story states that some capabilities from the original broad scope were already delivered by related tickets. Dont reimplement those capabilities. keep theimplementation focused on the enforcement switch visibility, confirmation behavior and corresponding tests.

Work in the `codemie-ui` repository on branch `EPMCDME-14332_project-admin-enforcement-switch-with-confirmation`.
Follow the commit message convention.
Dont push changes to remote or create a Merge Request.

The full approved story (context, AC1-AC7, out-of-scope NG1-NG6, decisions D1-D5, constraints) is at docs/superpowers/tasks/2026-11-21-epmcdme-14332-project-admin-enforcement-switch/story.md — read it first; it is the requirements source.

(Also given: sibling backend repo `codemie` at C:\Users\AnastasiyaHryharenka\codemie-dev\codemie is a read-only reference for the role checks; start from ProjectModal.tsx and its two callers, ConfirmationModal, and existing tests under projectsManagement/__tests__ and administration/__tests__.)

---

## 2. Codebase Findings

### Existing Implementations

**Purpose A - a project admin / global admin can see and change the enforcement switch (AC1, AC7)**
- `src/pages/settings/administration/projectsManagement/ProjectModal.tsx:303` - the switch renders only when `isEdit && isMaintainer && (isBudgetManagementEnabled || enforceMemberSpendLimits)`. `isMaintainer = user?.isMaintainer` (`:80`). Switch is `disabled={!isBudgetManagementEnabled}` (`:317`); with the flag off it shows a stored value plus the hint "Budget management is off..." (`:314`).
- Same file `:79-86`: `isAdmin = user?.isAdmin`; role flags come from `useSnapshot(userStore)`. A per-project admin check does not exist in this component. The role data exists in the store: `userStore.user.applicationsAdmin` (`src/store/user.ts:154,191`), already used as `applicationsAdmin.includes(project.name)` in the callers (below).
- `src/store/user.ts:148-154` - `isAdmin <- is_admin`, `isMaintainer <- is_maintainer`. Backend sets `is_admin = True` whenever `is_maintainer` is set (`codemie/.../rest_api/security/user.py:175-176`), so in the UI every maintainer is also `isAdmin`; "global admin who is not a maintainer" is `isAdmin && !isMaintainer`.
- Who can open the edit form (callers; modal itself does no gating):
  - `ProjectDetailsPage.tsx:111-112,325` - `isProjectAdmin = applicationsAdmin.includes(project.name)`; `canManageProject = !personal && (isAdmin || isProjectAdmin)`; the "Edit Project" button is shown only when `canManageProject`. Renders `<ProjectModal project={project} ... onSubmit={handleSaveProject}>` (`:335`).
  - `ProjectsManagementFull.tsx:283-295,618-634,786` - `canManageProject(project)`: `isAdmin`, or `applications.includes(name) && applicationsAdmin.includes(name)`. `handleEditProject` (`:463`) refetches the project via `projectsStore.getProject` before opening so the stored switch value is present (comment at `:465`); on fetch failure it falls back to the list row, which omits the field.
- Backend gate (read-only reference): `project_service.py:561-570` `_get_project_for_update` allows `user.is_admin_or_maintainer` or `user_project_repository.is_admin(...)`, else 403 `ACCESS_DENIED`. `update_project` (`:336-424`) applies `enforce_member_spend_limits` with no further role check, only `ensure_budget_management_enabled()` when the value differs from the stored one (`:361-365`). Router `routers/projects/management.py:48-75` passes it through. Tests: `tests/codemie/service/project/test_project_service_delete_update.py:661,681` (403 for non-admin/auditor), `:1066` (403 flag off).

**Purpose B - explain before an enforcement change applies, apply only on confirm (AC2-AC6)**
- None found for this field: no code in `src/` references the switch in a confirmation (Grep `enforce_member_spend_limits` across `src/`: ProjectModal, ProjectDetailsPage `:198`, `store/projects.ts:288`, types, `ProjectOverviewSection.tsx:477` read-only "Enabled/Disabled").
- The confirm component: `src/components/ConfirmationModal/ConfirmationModal.tsx` - props `header`, `message: string`, `confirmText` (default `'Delete'`), `cancelText`, `confirmButtonType` (default PRIMARY), `visible`, `onCancel`, `onConfirm`, `children`, `confirmTestId`, `cancelTestId` (`:24-46`). Renders `Popup` with `overlayClassName="z-60"`, `hideClose`, buttons in `footerContent` (`:94-109`). `onHide={onCancel}` so Esc / mask click calls cancel.
- `ProjectModal`'s submit path: `handleFormSubmit` (`:150-177`) always calls `onSubmit({... enforce_member_spend_limits: project ? data.enforce_member_spend_limits : undefined ...})` on edit (`:172`), then `reset()`. Submit button disabled unless dirty (`:180`).
- Receiving side (unchanged by the story): `ProjectDetailsPage.handleSaveProject` (`:187-223`) calls `projectsStore.updateProject`, toasts, closes the modal, rethrows errors after a toast. `ProjectsManagementFull.handleModalSubmit` (`:524-551`) toasts, closes, swallows errors. `store/projects.ts:273-296` PATCHes `v1/projects/{id}` with the field.
- Effect of the change after save (AC4): `project_service.py:402-423` stores via `SettingsService.set_enforce_member_spend_limits`, records audit (`:410-416`, `:518-536` previous/new enforce values and acting user), and re-syncs member allocations (`:661-681`). Existing for any caller role; nothing to add on the UI side.

**Other touched code**
- `src/types/entity/project.ts:60,78`, `src/types/entity/projectManagement.ts:44,123` - `enforce_member_spend_limits?: boolean` already typed on request and response.
- Hooks: `useBudgetManagementEnabled` -> `useFeatureFlag(FEATURE_FLAGS.BUDGET_MANAGEMENT)` (`src/hooks/useFeatureFlags.ts:98`).

### Decisions Already in the Code

- **Role gating in the modal is by global flags, not per project** - `ProjectModal.tsx:80,303`. The sibling switch (CLI analytics) uses a different convention: render when the backend sent the key (`:82-85`), enable by `isAdmin || isMaintainer` (`:86`). Reason: "none found" for the enforce switch; the CLI one has a comment at `:81`.
- **The form always resends the stored switch value on edit** - `ProjectModal.tsx:172`. Backend compensates: only a value different from the stored one counts as a Budget Management action (`project_service.py:361`, comment at `:361`). The CLI switch does the opposite: sends only on change (`:160-163,173`). Alternative to resending: drop the key unless changed.
- **Flag off keeps the stored switch visible but disabled** - `ProjectModal.tsx:303,317` (EPMCDME-15634, tests `ProjectModal.test.tsx:748-818`).
- **Confirmations use `ConfirmationModal`, as a sibling of the page's main popup** - e.g. `ProjectsManagementFull.tsx:793-` (delete confirm rendered next to `ProjectModal`); guide `.ai-run/guides/patterns/modal-patterns.md` Pattern 3 and checklist ("Destructive actions use ConfirmationModal with `ButtonType.DELETE`"; `ConfirmationModal` default `confirmText` is `'Delete'`, so a non-delete use must pass its own text). The guide shows no case of a confirmation opened from inside a form popup and no `onCancel` form-reset convention.
- **Form state: react-hook-form + `yupResolver`**, `reset(...)` on `visible/project` change (`:111-131`); guide `form-patterns.md` has no confirm-step convention (Grep "confirm": none).
- **Stored-value source for "did the switch change"**: `project.enforce_member_spend_limits` (the prop), mapped `!!project.enforce_member_spend_limits` into form defaults (`:118`). If the project came from the list row (fetch fallback at `ProjectsManagementFull.tsx:471`), the value is `undefined` and reads as `false`.
- **Commit convention**: `EPMCDME-<n>: <Capitalised summary>` (`.ai-run/guides/standards/git-workflow.md`); recent commits e.g. `EPMCDME-17134: Open project Members tab from the Users link`. Commit trailer per the harness: `Generated with AI` + `Co-Authored-By: codemie-ai <codemie.ai@gmail.com>`. Pre-commit hook must not be skipped. Tests are run only when requested (AGENTS.md); this task asks for tests.

### Task Statements Checked Against the Code

- "The project edit form shows the enforcement switch to maintainers only" (story Context) - **holds** (`ProjectModal.tsx:303`).
- "Project admins can already switch enforcement through the API; saved, limits re-applied, audited" - **holds** (`project_service.py:561-570,402-423,518-536`); role check is `is_admin_or_maintainer` or project admin.
- "No role gets an explanation or confirmation" - **holds** (no confirmation code in `ProjectModal`, callers, or tests).
- "The form resends the current value of the switch on every save" - **holds** (`ProjectModal.tsx:172`); AC6 hinges on comparing against the stored value; keeps the always-resend mechanism in place (consumers: both callers' `updateProject` payload, backend change detection at `project_service.py:361`).
- AC1 "project admin ... opens the edit form of a project they administer; global admin ... any project" - **holds for reachability**: `ProjectDetailsPage.tsx:112,325` and `ProjectsManagementFull.tsx:286-292` already open the form for `isAdmin` or project admin. A maintainer is `isAdmin` in the UI, so that path is open to them too.
- AC1 "when budget management is enabled" - **holds**: existing gating `isBudgetManagementEnabled` (`:303,317`); with the flag off the switch is disabled (and hidden unless stored `true`).
- AC7 "a direct attempt to change it is rejected with a permission error" - **holds in `codemie`** (`_get_project_for_update`, 403 `ACCESS_DENIED`; tests at `test_project_service_delete_update.py:661,681`); UI side: the callers do not open the form for such users. Story Constraint "codemie role checks reused, not changed" is consistent with this.
- AC4 "stored, limits re-applied, audited with acting user" - **holds** (`project_service.py:402-423,410-416`); UI work is to call `onSubmit` only after confirmation.
- D4 / AC5 "switch back at its stored value, form stays open" - **unverified in UI** (no such behaviour exists today); the form value source is `reset(...)` at `ProjectModal.tsx:113-120`.
- D5 "global admins who are not maintainers see the switch" - **contradicted for current UI**: `ProjectModal.tsx:303` requires `isMaintainer`; a non-maintainer global admin does not see it. The API allows it (`is_admin_or_maintainer`).
- Complexity note "one UI component plus small caller wiring" - **partly contradicted**: both callers pass only `project`, `visible`, `onHide`, `onSubmit` (`ProjectDetailsPage.tsx:335-340`, `ProjectsManagementFull.tsx:786-791`) and already hold all role data; `ProjectModal` itself can read `userStore` (already does). Whether caller changes are needed is not established by the code.

### Consumers of Changed Contracts

- **`ProjectModal` props / submit payload (`ProjectFormData`)**: consumers `ProjectDetailsPage.tsx:29,335` and `ProjectsManagementFull.tsx:62,786`; both forward `enforce_member_spend_limits` to `projectsStore.updateProject` (`ProjectDetailsPage.tsx:198`; `ProjectsManagementFull.tsx:530` passes `data` whole). No other importer (Grep `ProjectModal\b` outside `__tests__`).
- **Visibility condition on the switch (`:303`)** - consumers are the tests `ProjectModal.test.tsx:748-818` (set `userStoreMock.user.isMaintainer = true` only; mock user has no `applicationsAdmin`) and the CLI-analytics tests that already set `applicationsAdmin: ['existing-project']` (`:577,666,678`).
- **Callers' tests mock `ProjectModal` entirely** and call its `onSubmit` prop directly: `ProjectDetailsPage.test.tsx:91-96,363-458` and `ProjectsManagementFull.editFlow.test.tsx:72-77,169-262`. They send `enforce_member_spend_limits: true/false` payloads and assert forwarding only; a confirmation inside `ProjectModal` is invisible to them.
- **`ConfirmationModal`**: used in this folder by `ProjectsManagementFull` (delete, `:793`) and many admin pages (Categories, CostCenters, MCP, Providers...). Contract unchanged by the task if reused as is. Mock caveat in Section 4.
- Backend payload contract (`ProjectUpdateRequest.enforce_member_spend_limits: Optional[bool]`, `models/project.py:255`) - unchanged.

### Architecture and Layers Affected

- UI form component (`ProjectModal.tsx`, 331 lines; guide cap is "under 300 lines, extract hook if approaching", `modal-patterns.md:239`); two page-level callers; shared `ConfirmationModal`; backend untouched (reference only).

### Integration Points

- `userStore` (roles, `applicationsAdmin`), `useBudgetManagementEnabled` flag, `projectsStore.updateProject` (PATCH `v1/projects/{name}`), backend `project_service.update_project`.

### Patterns and Conventions

- react-hook-form `Controller` + `Switch`; `Popup` for form modals; `ConfirmationModal` for confirms; role-dependent UI computed inline from `userStore` snapshot; testing: Vitest + Testing Library, module-level `vi.mock`, `userStoreMock` hoisted object mutated per test (`ProjectModal.test.tsx:27-31`).

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `.ai-run/guides/patterns/modal-patterns.md` (Popup/ConfirmationModal rules, 300-line cap), `patterns/form-patterns.md` (no confirm-step guidance), `development/constants-usage.md` (extract magic values to `src/constants/`; no rule found specific to UI copy strings; existing copy in `ProjectModal` is inline), `testing/testing-patterns.md`, `standards/git-workflow.md`.

### Architectural Decisions
- Story decisions D1-D5 (`story.md`); no ADRs for this component. Comment `ProjectModal.tsx:81` records the CLI-analytics writer rule.

### Derived Conventions
- Copy for hints/tooltips is inline in the component; confirmations carry `header`/`message` inline at the call site (`ProjectsManagementFull.tsx:796-798`).

---

## 4. Testing Landscape

### Existing Coverage
- `projectsManagement/__tests__/ProjectModal.test.tsx` - form submission (`:228`), CLI analytics render/payload by role (`:545-745`), enforce hint/flag-off behaviour (`:748-818`). No test sets `isAdmin`/`applicationsAdmin` and asserts the enforce switch; no test toggles the enforce switch and submits.
- `administration/__tests__/ProjectDetailsPage.test.tsx` and `projectsManagement/__tests__/ProjectsManagementFull.editFlow.test.tsx` - forwarding of payloads from a mocked `ProjectModal`.
- Overview read-only display: `ProjectOverviewSection.test.tsx:146`, `ProjectDetailsPage.test.tsx:355`.

### Testing Framework and Patterns
- Vitest + React Testing Library + user-event; `vitest` projects in `vite.config.ts` (`test.projects`); unit setup mocks `useSnapshot` globally (`testing-patterns.md:37`) while `ProjectModal.test.tsx` mocks `@/store/user` with a mutable `userStoreMock`.
- `ProjectModal.test.tsx:48-76` mocks `@/components/Popup` as a `<dialog>` that renders `children` and a "Submit" button and **ignores `footerContent`**. `ConfirmationModal` imports `Popup` from the same specifier (`ConfirmationModal.tsx:20`), so with that mock its Confirm/Cancel buttons (in `footerContent`) are not rendered and `onCancel/onConfirm` are unreachable by click. `ConfirmationModal` exposes `confirmTestId`/`cancelTestId`.
- The mocked `Switch` (`:111-140`) exposes `switch-input-<id>` checkbox and `switch-<id>-hint`.
- `ConfirmationModal.test.tsx` exists at `src/components/ConfirmationModal/__tests__/`.

### Coverage Gaps
- Enforce switch visibility by role (maintainer, global admin non-maintainer, project admin of this project, project admin of another project, plain member), flag on/off.
- Confirmation on ON / OFF change, no confirmation when unchanged, cancel keeps form open with switch at stored value, confirm calls `onSubmit` once.
- Caller tests do not exercise the real modal.

---

## 5. Configuration and Environment

### Environment Variables
- None found relevant (Grep of `enforce` and feature area in config; the flag comes from `FEATURE_FLAGS.BUDGET_MANAGEMENT` via the feature-flag hook).

### Configuration Files
- `vite.config.ts` (`test.projects`), `.eslintrc.cjs` (`sonarjs/cognitive-complexity` max 15 at `:162`; `sonarjs/no-duplicate-string` threshold 9 at `:163`), `.husky/pre-commit` (license headers; see git-workflow guide).

### Feature Flags and Deployment Concerns
- `FEATURE_FLAGS.BUDGET_MANAGEMENT` (`src/constants/featureFlags`) gates the switch's editability; backend also enforces it on a changed value (`project_service.py:361-365`). No deployment manifests involved.

---

## 6. Risk Indicators

- `ProjectModal.test.tsx` `Popup` mock drops `footerContent`; a `ConfirmationModal` rendered inside this component's tree is unclickable in that file unless the test mocks `ConfirmationModal` or the Popup mock is extended (Section 4).
- Existing mechanism kept in place: the form always resends the switch value (`ProjectModal.tsx:172`), consumed by both callers and by backend change detection (`project_service.py:361`). AC6 depends on comparing the form value to the stored `project.enforce_member_spend_limits`; see Section 2 "Task Statements" row.
- Stored value can be `undefined` when `ProjectsManagementFull.handleEditProject` falls back to the list row (`:471`); `!!undefined` is `false`, so the stored value and form value would agree on `false` even if the real stored value is `true`; a save then resends `false`. This failure path pre-dates the task.
- Role mismatch between the two callers: the Full list also requires `applications.includes(name)` for project admins (`ProjectsManagementFull.tsx:289-292`), the details page does not (`ProjectDetailsPage.tsx:111`). The modal has no per-project role check of its own today.
- `ProjectModal.tsx` is 331 lines against the guide's 300-line cap; the cognitive-complexity lint cap is 15 (`.eslintrc.cjs:162`) and `handleFormSubmit` already carries several branches.
- Both caller tests mock `ProjectModal`, so they will not catch a regression in the confirmation; coverage must come from `ProjectModal.test.tsx`.
- `ConfirmationModal` defaults `confirmText` to `'Delete'` and shows a delete icon only for `ButtonType.DELETE`; a non-delete confirmation must pass its own text (`ConfirmationModal.tsx:51,87`).
- Speculative: the submit path closes the page's popup after `onSubmit` resolves; keeping the form open on Cancel (D4/AC5) means the confirm step has to sit before `onSubmit` is called, inside `ProjectModal`. Where the "stored value" for resetting comes from on cancel is the `project` prop.
- Speculative: the two role rules (AC1) can be derived in `ProjectModal` from `userStore` (`isAdmin`, `isMaintainer`, `applicationsAdmin`) without caller changes; which of the options the spec picks is open.
- Backend dependency note: no backend change is required by the story; its role checks are relied on as they are (Constraints, `story.md`).

---

## 7. Summary for Complexity Assessment

The work sits in one UI component, `ProjectModal.tsx` (a react-hook-form edit popup, 331 lines), with the shared `ConfirmationModal` as the only reused component. The visible-switch condition (`:303`) currently requires `isMaintainer`; both callers already open the form for global admins and project admins and refetch the project (stored switch value) before opening, and the backend already authorizes these roles and audits/re-syncs the change. No store, type or API change is evident: `enforce_member_spend_limits` is already typed and sent in the PATCH payload. No backend files change.

Technical novelty is low: no existing confirmation is attached to this form, but `ConfirmationModal` has many call sites. The new element is a confirm step that sits between the form's submit and the `onSubmit` call, with a cancel path that resets only the switch. Surface: `ProjectModal.tsx`, its test file, and possibly the two caller test files (they mock the modal).

Test posture: `ProjectModal.test.tsx` covers role-gated CLI-analytics and the enforce hint, but has no test of enforce visibility by role or of toggling it. Its `Popup` mock ignores `footerContent`, which blocks clicking `ConfirmationModal` buttons without extra mocking. Main risks: the Popup mock, the always-resend payload and the stored-value fallback when the project came from the list row, and the file-length / complexity lint limits.

---

## 8. External References

- `docs/superpowers/tasks/2026-11-21-epmcdme-14332-project-admin-enforcement-switch/story.md` - resolved and read. Facts used: AC1-AC7, NG1-NG6, D1-D5 (D3: placement and wording left to developers), Constraint "codemie role checks reused, not changed". The story cites "technical-analysis.md §2, Purpose B" for the backend, a document from an earlier run that is not in this run directory; the backend was re-read here from `codemie/src/codemie/service/project/project_service.py` and `.../routers/projects/management.py`.
- `C:\Users\AnastasiyaHryharenka\codemie-dev\codemie` (sibling backend) - resolved and read for `update_project` / `_get_project_for_update` and `security/user.py`.

## Facts Added by Review

Researched for the names the spec relies on, after the analysis above was written. Read like the facts layer; where a line here contradicts one above, this one was read later.

- Definition: `src/constants/index.ts:111-119` - `enum ButtonType { BASE='base', PRIMARY='primary', ACTION='action', SECONDARY='secondary', TERTIARY='tertiary', DELETE='delete', MAGICAL='magical' }`. Imported as `import { ButtonType } from '@/constants'`.
- Rendering: `src/components/Button/Button.tsx:41-96`. Props `type` (default literal `'primary'`) and `variant`; `displayType = variant ?? type` (line 52). When `displayType === ButtonType.PRIMARY` the classes are `bg-button-primary-bg hover:bg-button-primary-bg-hover text-text-accent` (lines 75-76). A `Button` with no `type` or `variant` renders as PRIMARY.
- `src/components/ConfirmationModal/ConfirmationModal.tsx:29,53`: prop `confirmButtonType?: ButtonType`, default `ButtonType.PRIMARY`. The confirm `Button` gets `variant={confirmButtonType}` (line 79). Cancel button is `ButtonType.BASE` (line 69). The delete icon appears only when `confirmButtonType === ButtonType.DELETE && !hideIcon` (line 88), so PRIMARY shows no icon unless `confirmButtonIcon` is passed. Defaults: `confirmText='Delete'`, `cancelText='Cancel'` (lines 51-52). Optional `confirmTestId`/`cancelTestId`, `confirmDisabled`, `children`.
- `src/components/Popup/Popup.tsx:200,213`: `cancelButtonType ?? ButtonType.SECONDARY`, `submitButtonType ?? ButtonType.PRIMARY`. ConfirmationModal renders through Popup but supplies its own `footerContent`.
- `src/components/appLevel/UnsavedChangesPopup.tsx:132`
- `src/components/form/VersionedField/VersionedFieldHistoryTab.tsx:125`
- `src/pages/assistants/AssistantActions/components/PublishToMarketplaceModal.tsx:402`
- `src/pages/settings/administration/usersManagement/components/UserProjectsTable.tsx:357`
- `src/pages/settings/administration/projectsManagement/ProjectMembersManager.tsx:1176`
- `src/pages/settings/administration/projectsManagement/components/ProjectMemberModelOverrideModal.tsx:338`
- `src/pages/settings/administration/marketplaceManagement/components/AssistantDrawerModals.tsx:83`
- `src/pages/settings/administration/marketplaceManagement/components/MarketplacePendingBulkActions.tsx:168`
- Convention: a confirm that is not destructive uses `ButtonType.PRIMARY` (the default); a destructive confirm sets `ButtonType.DELETE`, which also adds the delete icon (`ConfirmationModal.tsx:88`). Reason recorded: none found.
