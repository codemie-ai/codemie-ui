# Technical Research

**Task**: sign up registration password requirements minimum length PASSWORD_MIN_LENGTH config
**Generated**: 2026-12-08
**Research path**: filesystem (repos read-only: codemie-ui, codemie, codemie-onboarding; working tree on `main`)

---

## 1. Original Context

EPMCDME-14251, Bug, Frontend: "Registration form does not use backend password minimum length requirement. The Sign Up form displays a password requirement 'Min. 8 characters', but the backend validation rejects the same password with 'String should have at least 12 characters'. The form does not appear to use the backend password minimum length configuration from PASSWORD_MIN_LENGTH (set to 12). Expected: Sign Up form takes the min length from backend config; with PASSWORD_MIN_LENGTH=12 the UI panel shows 'Min. 12 characters'; frontend and backend validation consistent. Actual: UI shows 'Min. 8 characters'; backend rejects; UI shows 'String should have at least 12 characters'; Sign Up button appears disabled/blocked after the backend error. AC: form reads/receives min length from PASSWORD_MIN_LENGTH; panel shows the same value the backend enforces; client-side validation blocks shorter passwords before submission; screenshot scenario fixed; regression coverage added/updated."

---

## 2. Codebase Findings

### Existing Implementations

Purpose A: the Sign Up form states and enforces a minimum password length.
- `codemie-ui/src/constants/validation.ts:31` `VALIDATION_CONSTRAINTS.PASSWORD_MIN_LENGTH: 8` is the only hard-coded value. It is a module-level constant.
- Derived at import time from it (so they freeze at 8):
  - `validation.ts:46` `VALIDATION_MESSAGES.PASSWORD_MIN_LENGTH` ("Password must be at least 8 characters").
  - `validation.ts:67` `PASSWORD_REQUIREMENT_LABELS.MIN_LENGTH` ("Min. 8 characters"), the tooltip label.
- `codemie-ui/src/authentication/components/SignUpForm.tsx:57-62` module-level Yup `signUpSchema` uses the constant and message at `:58`. It is passed to `yupResolver` at `:75`, with `mode: 'onChange'`.
- `SignUpForm.tsx:85` calls `validatePassword(password)`. `codemie-ui/src/utils/validation.ts:43` computes `hasMinLength` from the same constant.
- `SignUpForm.tsx:232-247` renders the "Min. N characters" row in the info tooltip (`:170-250`) from `hasMinLength` and the label.
- Only SignUpForm, `utils/validation.ts` and their tests use these (grep over `src`): `SignUpForm.tsx`, `SignUpPage.tsx` (renders the form), `utils/validation.ts`, `types/auth.ts:42`, `SignUpForm.test.tsx`, `testUtils.ts`. SignInForm does not check length.
- codemie-onboarding: no sign-up page. It holds demo video tooling and docs only. A search for the password/min-length strings found nothing relevant.

Purpose B: the backend enforces the minimum.
- `codemie/src/codemie/configs/config.py:428` `PASSWORD_MIN_LENGTH: int = 12`, an env-driven default.
- Pydantic `Field(min_length=config.PASSWORD_MIN_LENGTH)` is evaluated at import in `rest_api/models/user_management.py`:
  - `:156` `RegistrationRequest` (this is the "String should have at least 12 characters" 422).
  - `:182` `PasswordResetRequest`.
  - `:189` `PasswordChangeRequest`.
  - `:209` `UserCreateRequest` (admin create).
- Service-level checks return 400 "Password must be at least N characters":
  - `service/user/registration_service.py:76`.
  - `service/user/password_management_service.py:77` and `:147`.
  - `service/user/user_management_service.py:232`.
- Endpoint: `rest_api/routers/local_auth_router.py:89` `register(...)`.
- The backend has no digit/upper/lower rule that I checked. The UI-only number/uppercase/lowercase rules are in `constants/validation.ts:23-25`.

Purpose C: the frontend can learn backend config before login.
- `GET /v1/config` (`routers/customer_config.py:69-71`, `get_config`) has no `Depends(authenticate)`, and the router has `dependencies=[]` (`:62-66`). It is callable unauthenticated. The write endpoints at `:74-78` do require auth.
- It returns `List[Component]` (`id` + `settings`). `ComponentSetting` (`configs/component_resolution.py:31-39`) is `model_config extra="allow"`, so extra keys such as `value` are allowed.
- Existing precedent for non-boolean values: `configs/customer_config.py:207` `idpProvider` carries `value=config.IDP_PROVIDER`. `:214` `mcpAuthOrigin` carries `value=config.CALLBACK_API_BASE_URL`. IDs are declared in `CONFIG_IDS` (`customer_config.py:30-59`).
- **No component or key exposes PASSWORD_MIN_LENGTH** (Grep of `codemie/src` `*.py` found only the model and service hits above). No other public endpoint exposes it.
- Frontend consumers: `codemie-ui/src/store/appInfo.ts` `fetchCustomerConfig` / `isConfigFetched`. `constants/configKeys.ts:17` lists "non-boolean runtime config values from GET /v1/config". `getIdpProvider` is at `appInfo.ts:249`.
- Sign Up page today does not read config: `authentication/local/SignUpPage.tsx` uses `authStore.register` (`:36`) and renders the form (`:79`).

### Decisions Already in the Code
- Convention: non-boolean backend values reach the UI as `Component.settings.value` via `/v1/config` and `CONFIG_KEYS` (`constants/configKeys.ts`). Precedents are `idpProvider` and `mcpAuthOrigin`.
- Frontend validation rules are static module-level Yup schema and constants. No existing precedent in this form for a schema built from runtime values. Alternative: build the schema with `useMemo`. Recorded reason: none found.
- Backend minimum is read once at import time into Pydantic models (`user_management.py:156`). Changing the env needs a restart.
- The 12 default (`config.py:428`) differs from the frontend 8. There is no recorded reason or ADR.

### Task Statements Checked Against the Code
- "UI shows 'Min. 8 characters'": holds (`constants/validation.ts:31,67`).
- "backend rejects with 'String should have at least 12 characters'": holds (`user_management.py:156`, default 12 at `config.py:428`; pydantic message).
- "form does not use the backend config": holds. Nothing in the form reads `/v1/config`, and the backend does not expose the value (see Purpose C).
- "Sign Up button appears disabled after the backend error": holds, see Architecture/Integration below. Cause: `SignUpForm.tsx:260` `disabled={!isValid || isLoading}`.
- "client-side validation blocks shorter passwords before submission": partly holds today. It blocks, but at 8, not at the backend value (`SignUpForm.tsx:58`).
- "form reads/receives min length from PASSWORD_MIN_LENGTH": unverified on the exposure path. No existing endpoint carries it, and nothing in reach confirms one is planned.

### Consumers of Changed Contracts
- `VALIDATION_CONSTRAINTS.PASSWORD_MIN_LENGTH`, `VALIDATION_MESSAGES.PASSWORD_MIN_LENGTH` and `PASSWORD_REQUIREMENT_LABELS.MIN_LENGTH`: `SignUpForm.tsx:58,245`, `utils/validation.ts:43`. Grep of `src` found no other users.
- `validatePassword(password)` (`utils/validation.ts:24`): called only from `SignUpForm.tsx:85` (and its tests). Its signature has no min-length parameter.
- `PasswordValidationResult.hasMinLength` (`types/auth.ts:42`): used by `SignUpForm.tsx:233`.
- Other places that enforce or show the backend minimum, to compare:
  - Password change, reset and admin user creation use the same backend value (`user_management.py:182,189,209`).
  - codemie-ui has no change/reset/admin-create form that shows it. The only other password pages are Keycloak theme pages (`authentication/keycloak-theme/login/pages/LoginUpdatePassword.tsx`, `LoginResetPassword.tsx`), which are Keycloak-driven and do not reference this constant.
- If a `/v1/config` entry is added, consumers are `appInfoStore` and the UserManagementGate / feature-flag hooks. Gate: `useFeatureFlags.useUserManagementEnabled`, used at `SignUpPage` on branch `origin/EPMCDME-17516_signin-disabled-message` only. I did not read how it filters component values.

### Architecture and Layers Affected
- Frontend: constants, util (`validatePassword`), `SignUpForm` component, `SignUpPage`, the `appInfo` store.
- Backend (only if a value must be exposed): `configs/customer_config.py` runtime components and `CONFIG_IDS`, `/v1/config` router/service.
- Why the button stays blocked after a backend error:
  - `SignUpPage.tsx:34-55` catches `ValidationError` and calls `setError(field, { message: msg })` per field (`:48-50`). `utils/validationError.ts:34-47` maps pydantic `loc[-1]` and `msg`.
  - The `SignUpForm.tsx:260` button uses `!isValid`, and RHF (7.56.4, `package.json:84`) sets `isValid` false in `setError`. I did not confirm this in the RHF source.
  - With the password unchanged, the resolver (min 8) still passes, so nothing re-evaluates until the user edits a field. The 12-char rejection of an 8-11 character password therefore leaves the button disabled. Also the toast and field error show the server text.
  - The frontend and backend lengths differ, so the rejected value is one the client accepts. Syncing the length closes this specific case. A server error on a client-valid value (such as an existing email) leaves the same state.
- Branch note: `Password123` (11 chars) is the "valid" test password (see Testing).

### Integration Points
- Browser -> `GET /v1/config` (public) -> `appInfoStore.fetchCustomerConfig`. `SignUpPage` on `main` does not call it. Branch `origin/EPMCDME-17516_signin-disabled-message` (not merged into main per `git branch -a --contains`) adds a `UserManagementGate` that calls `fetchCustomerConfig` on the sign-in/sign-up pages, with a 10 s timeout (`CONFIG_FETCH_TIMEOUT_MS`) and a Retry state. It touches `SignUpPage.tsx`, `SignInPage.tsx`, `store/appInfo.ts` and the SignUpPage integration test, so it overlaps with this ticket.
- Browser -> `POST` register (`local_auth_router.py:89`) -> `RegistrationRequest` -> `registration_service`.

### Patterns and Conventions
- Forms: react-hook-form 7.56.4 + `@hookform/resolvers` 5.0.1 + yup 1.6.1 (`package.json`).
- Server field errors are surfaced via `ValidationError.fieldErrors` + `setError` (`SignUpPage.tsx:43-50`).
- Config values: `Component` list in the `appInfo` store with `getConfigItemSettings` helpers (`utils/settings`).

---

## 3. Documentation Findings

### Guides and Architecture Docs
Not searched in `.ai-run/guides` or `docs` beyond the code paths above. The branch `origin/EPMCDME-17516_signin-disabled-message` carries SDLC artifacts (spec.md, plan.md, technical-analysis.md) for its own change. I did not read them.

### Architectural Decisions
None found for password min length (no ADR located).

### Derived Conventions
See Decisions Already in the Code.

---

## 4. Testing Landscape

### Existing Coverage
- `codemie-ui/src/authentication/components/__tests__/SignUpForm.test.tsx` covers:
  - submit disabled initially (`:74-78`);
  - "keeps submit disabled with too short password" (`:135-138`);
  - missing number, uppercase and lowercase (`:141-156`);
  - loading state, aria-describedby and the info icon (`:81-84,259-263`).
  - Grep found no case asserting the "Min. N characters" text.
- `testUtils.ts:25-33`: `TEST_VALID_PASSWORD = 'Password123'` (11 chars, comment "Meets all validation requirements"). `TEST_PASSWORD_TOO_SHORT = 'Pass1'` (comment "Less than 8 characters"). Both encode min 8.
- `authentication/local/__tests__/SignUpPage.integration.test.tsx` exists (extended on the 17516 branch).
- `src/store/__tests__/appInfo.test.ts` exists.

### Testing Framework and Patterns
vitest/jest-style with Testing Library (`getSignUpFormInputs`, `getSubmitButton` helpers). I did not confirm the runner.

### Coverage Gaps
- No test of the tooltip min-length label or the schema message at a non-default value.
- No test of the server-error-then-button-state flow in `SignUpForm.test.tsx` (not checked in the page integration test).

---

## 5. Configuration and Environment

### Environment Variables
- `PASSWORD_MIN_LENGTH` (backend, default 12, `config.py:428`). The codemie `tests/.env.test` also sets it (commit `0d058aae95` EPMCDME-13415 added it; I read only the commit subject, not the file).
- No frontend env var for it.

### Configuration Files
`/v1/config` components: `codemie/src/codemie/configs/customer_config.py`.

### Feature Flags and Deployment Concerns
- `features:userManagement` (`customer_config.py:199`, always `enabled=True`). `idpProvider` `value=config.IDP_PROVIDER`.
- Sign Up is local-auth only (`utils.ts:72` `isLocalAuth()`).

---

## 6. Risk Indicators

- Speculative: the value has no exposure path today. Providing it needs a change outside codemie-ui (backend `/v1/config` component or similar), so this is a cross-repo change unless the frontend only changes its default.
- Speculative: the Yup schema (`SignUpForm.tsx:46-63`) and the constants are static at import. Using a runtime value changes how the schema and the labels are built. The labels in `constants/validation.ts:46,67` are template strings fixed at import.
- Config fetch timing: `/v1/config` is not fetched by `SignUpPage` on `main`. The unmerged branch `origin/EPMCDME-17516_signin-disabled-message` changes the same files (`SignUpPage.tsx`, `appInfo.ts`, `SignUpPage.integration.test.tsx`). Merge-conflict and ordering risk.
- Existing tests hard-code 8: `TEST_VALID_PASSWORD='Password123'` (11 chars) would be rejected by a 12 minimum. Several tests use it (`SignUpForm.test.tsx:107,164,184,215`).
- Other backend password flows (change, reset, admin create: `user_management.py:182,189,209`) use the same value. The UI has no form for them in codemie-ui, so they are out of this ticket's view, but they share the constant name.
- Button-stays-disabled behaviour: separate from the length mismatch. A server error on a client-valid value still leaves `isValid` false until the next edit (RHF behaviour not confirmed against source).
- No docs or ADRs located for this domain.

---

## 7. Summary for Complexity Assessment

The minimum is hard-coded once in `codemie-ui/src/constants/validation.ts:31` (8) and flows into the Yup schema (`SignUpForm.tsx:58`), `validatePassword` (`utils/validation.ts:43`) and the tooltip label (`validation.ts:67`). The backend enforces `config.PASSWORD_MIN_LENGTH` (default 12, `config.py:428`) in four request models and four services. The frontend change surface is small: three constants/utils, one component and one page. The 8 versus 12 mismatch explains all symptoms, including the disabled button (RHF `isValid` after `setError`, `SignUpForm.tsx:260`).

Nothing exposes the backend value. `GET /v1/config` is public and supports non-boolean `value` settings (`idpProvider`, `mcpAuthOrigin`), but there is no password component, so a fix that satisfies "takes the min length from backend config" spans both repos. Sign Up on `main` does not fetch config yet. An unmerged branch (`EPMCDME-17516_signin-disabled-message`) adds config fetching to the same page and files.

Test posture: `SignUpForm.test.tsx`, `testUtils.ts` and `SignUpPage.integration.test.tsx` exist. The test password constants (`Password123`, 11 chars) and the "less than 8" comments encode the old minimum. No test asserts the label text. No remote branch for EPMCDME-14251 was found.

---

## 8. External References

None named by the task. Branch search (git branch -r, git log --all --grep, in codemie-ui and codemie): no branch or commit mentions EPMCDME-14251 or a sign-up password-length fix. The closest unmerged work is `origin/EPMCDME-17516_signin-disabled-message` (config fetch on auth pages). In codemie, `0d058aae95` and `86e07655c8` (EPMCDME-13415) only add `PASSWORD_MIN_LENGTH` to `tests/.env.test`. Note: `git grep` was blocked by a hook, so the search used the Grep tool on the working tree (branch `main`), and `git branch`/`git log`/`git diff --stat` for branches.
`