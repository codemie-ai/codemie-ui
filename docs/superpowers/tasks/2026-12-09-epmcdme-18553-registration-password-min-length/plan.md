# EPMCDME-18553 Sign Up uses backend password minimum length — Implementation Plan

Spec: `spec.md` (same dir). Commit per task using the repository's existing convention (ticket key EPMCDME-18553 on branch and commits). Tests live inside each task (AC10). Read `.ai-run/guides/patterns/state-management.md`, `patterns/form-patterns.md`, `testing/testing-patterns.md` before starting.

Plan-note decisions (arch review):
- One derived status lives in the store: `appInfoStore.getPasswordMinLengthState()` returns `{ status: 'loading' | 'ready' | 'error' | 'absent', value: number | null }`. The page only renders it; no `configError`/`isConfigFetched` combining in the page.
- Rules object: `validatePassword(password, { minLength })` and `createSignUpSchema({ minLength })`, with `minLength: number | null` (null = unknown: length rule reports unmet, schema skips the length test; submit stays blocked by status).
- Schema factory lives in `src/utils/validation.ts`; the form memoizes it on `minLength`.
- Clear-on-change is a small hook `src/hooks/useClearServerErrorsOnChange.ts`.

## Task 1: Store — `passwordMinLength` getter, `configError`, shared in-flight request, 10 s abort

Files: `src/constants/configKeys.ts` (add `PASSWORD_MIN_LENGTH: 'passwordMinLength'` next to `:20`), `src/store/appInfo.ts:69-74,240-295`, `src/setupTests.tsx:411-415`, `src/store/__tests__/appInfo.test.ts`.

- Add `configError: boolean` to `AppInfoStoreType` and the proxy (initial `false`). Keep the in-flight promise in a module-level variable (not in the proxy) and export a small `resetCustomerConfigRequest()` that clears it; `setupTests.tsx` calls it and resets `configError = false` beside the existing `isConfigFetched` reset.
- Rework `fetchCustomerConfig` (`:280-295`): if an in-flight promise exists, return it (check this before the `isConfigFetched` short-circuit); otherwise clear `configError`, create an `AbortController`, pass `{ signal }` to `api.get('v1/config', ...)` (`utils/api.ts:201` accepts it), start a ~10 s timer (named constant) that aborts. On success set `configs`/`isConfigFetched`; on failure (including abort) log, set `configError = true`, `isConfigFetched = true`, return `[]`. Clear the timer and the in-flight reference in `finally`. A response that settles after abort or after a newer request started is ignored (compare a request token). `refetchCustomerConfig` keeps its shape; a refetch during a fetch joins it, one after settle starts a new request. The `[]` return and `isConfigFetched` semantics stay unchanged.
- Add `getPasswordMinLengthState()`: `error` when `configError`; `loading` when a request is in flight or `!isConfigFetched`; else look up `CONFIG_KEYS.PASSWORD_MIN_LENGTH`; value `ready` only for `Number.isInteger(v) && v > 0` (string "12" is not accepted), otherwise `absent`. While `error`, `value` is null even if stale `configs` hold a number.

Test-first: yes — in `appInfo.test.ts`: (a) a rejected request sets `configError` and returns `[]` with `isConfigFetched` true; (b) a refetch during a fetch sends one request; a call after settle sends a new one; (c) fake timers: a never-resolving request is aborted at ~10 s, `configError` becomes true, and a following refetch starts a new request instead of joining; (d) a late response after abort is ignored; (e) `getPasswordMinLengthState()` returns ready for 12 and 14, absent for missing item / 0 / -1 / 1.5 / "12", error with null value when `configError` is set over stale configs, loading before first settle.

## Task 2: Validation helpers take the minimum as a parameter

Files: `src/constants/validation.ts:31,46,67`, `src/utils/validation.ts:24-55`, `src/authentication/components/SignUpForm.tsx:46-63` (schema moves out), `src/types/auth.ts:42` (unchanged), `src/utils/__tests__/validation.test.ts` (create if absent, else extend), `src/authentication/components/__tests__/testUtils.ts:25-33`.

- Remove `VALIDATION_CONSTRAINTS.PASSWORD_MIN_LENGTH`, `VALIDATION_MESSAGES.PASSWORD_MIN_LENGTH` and `PASSWORD_REQUIREMENT_LABELS.MIN_LENGTH` (no fixed 8 left). Add in `constants/validation.ts` two functions `passwordMinLengthMessage(n)` ("Password must be at least N characters") and `passwordMinLengthLabel(n)` ("Min. N characters").
- `validatePassword(password, { minLength })`: `hasMinLength = minLength !== null && password.length >= minLength`.
- In `utils/validation.ts` add `createSignUpSchema({ minLength })` returning the current Yup object (same username/email/password rules as `SignUpForm.tsx:46-63`) with the password `.min(minLength, passwordMinLengthMessage(minLength))` only when `minLength` is non-null. Delete the module-level schema from `SignUpForm.tsx` in Task 4.
- `testUtils.ts`: replace `TEST_VALID_PASSWORD` (`Password123`) with a valid password of at least 12 characters (e.g. `Password12345`), reword the `TEST_PASSWORD_TOO_SHORT` comment to be minimum-agnostic (e.g. "Shorter than any configured minimum"), and add `TEST_PASSWORD_MIN_LENGTH = 12`.

Test-first: yes — tests assert `validatePassword('Abcdefg1h', { minLength: 12 }).hasMinLength === false`, exactly 12 characters is true, null minimum is false, and `createSignUpSchema({ minLength: 14 })` rejects 12 and 13 characters with "at least 14 characters" and accepts 14.

## Task 3: Clear server errors on change (hook)

Files: create `src/hooks/useClearServerErrorsOnChange.ts`, `src/hooks/__tests__/useClearServerErrorsOnChange.test.ts`.

- Signature `useClearServerErrorsOnChange({ watch, clearErrors, trigger })` for `useForm<SignUpFormData>`. Subscribe via `watch(callback)`; when a field changes (`name` defined, `type === 'change'`) call `clearErrors(name)` then `trigger()` so `isValid` is recomputed from the resolver, and unsubscribe on unmount. Do not rely on unverified RHF internals; the Task 4 form test decides whether `trigger()` is needed.

Test-first: yes — a hook test with a real `useForm`: after `setError('email', { message: 'taken' })`, `isValid` is false; editing `email` with a valid value clears the error and `isValid` returns true; editing another field also re-enables when the form satisfies the rules.

## Task 4: `SignUpForm` becomes presentational, driven by `minLength` and `status`

Files: `src/authentication/components/SignUpForm.tsx:38-85,232-247,256-264`, `src/authentication/components/__tests__/SignUpForm.test.tsx`.

- New props: `minLength: number | null`, `status: 'loading' | 'ready' | 'error' | 'absent'` (alongside `onSubmit`, `isLoading`). Resolver: `yupResolver(useMemo(() => createSignUpSchema({ minLength }), [minLength]))`; `validatePassword(password, { minLength })`; submit `disabled={!isValid || isLoading || status !== 'ready'}`.
- The length row shows `passwordMinLengthLabel(minLength)` only when `status === 'ready'`; otherwise the neutral text "Minimum length" with no number.
- `useEffect` on `minLength`: when it becomes non-null or changes, call `trigger()` so values typed while loading are revalidated (AC8).
- Call `useClearServerErrorsOnChange` from Task 3.

Test-first: yes — in `SignUpForm.test.tsx` (render with props): label shows "Min. 12 characters" for N=12 and "Min. 14 characters" for N=14, never "Min. 8"; 11 characters with N=12 keeps submit disabled and does not call `onSubmit`; exactly 12 enables it; 12 and 13 characters rejected with N=14; `status="loading"` disables submit and the row has no digits; a 10-character password typed under `minLength=null` stays disabled after rerender with N=12; after `setError` on password, email and username through `onSubmit`'s `setError`, editing that field to a valid value re-enables the button.

## Task 5: `SignUpPage` owns fetch, status rendering and Retry

Files: `src/authentication/local/SignUpPage.tsx:30-80`, `src/authentication/local/__tests__/SignUpPage.integration.test.tsx`.

- On mount call `appInfoStore.fetchCustomerConfig()`; read state with `useSnapshot(appInfoStore)` and `getPasswordMinLengthState()`. No page timer. Pass `minLength={value}` and `status` to `SignUpForm`.
- `error`: show an error message with a Retry `Button`; `absent`: show a distinct "password setting is not available" message with Retry. Retry calls `appInfoStore.refetchCustomerConfig()` and is disabled while `status === 'loading'`. Keep existing `handleSignUp` untouched.

Test-first: yes — integration tests with a mocked `api.get('v1/config')`: item `passwordMinLength` = 12 shows "Min. 12 characters" and a 12-character password submits `authStore.register` once; N=14 rejects 13 characters with no register call; loading disables Sign Up with no number; a rejected request shows the error and Retry, Sign Up disabled, a successful Retry enables the form and Retry is disabled during the in-flight refetch; a response without the item or with "12" as a string shows the absent message with Retry; with fake timers a never-resolving request ends in the error state at ~10 s and Retry sends a new request; a 422 on password and on email (ValidationError) followed by editing that field re-enables the button.

## Self-check

- Negative constraints (spec Non-goals and "no fallback"): no backend/SDK work (no task touches `codemie`); no fallback or default number (Task 2 removes the constant, Tasks 1/4/5 keep null/unknown disabled); other password rules unchanged (Task 2 reuses the existing patterns); Keycloak and other forms untouched; Sign In untouched; `[]` return and `isConfigFetched` unchanged and other callers untouched (Task 1); 17516 not depended on or copied (Task 1 reuses nothing from it).
- AC map: AC1/AC3/AC6 Tasks 2, 4; AC2 Tasks 4, 5; AC4/AC9 Task 1 (page side Task 5); AC5 Task 5; AC7 Tasks 3, 4, 5; AC8 Task 4; AC10 across all tasks including `setupTests.tsx` in Task 1.
