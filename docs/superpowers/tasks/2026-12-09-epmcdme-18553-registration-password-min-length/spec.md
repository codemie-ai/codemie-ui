# EPMCDME-18553 Sign Up uses the backend password minimum length (frontend, codemie-ui)

Parent: EPMCDME-14251. Backend EPMCDME-18552 is out of scope and is a dependency.

## Problem

The Sign Up form shows and enforces a fixed minimum of 8 (`src/constants/validation.ts:31`, copied into `VALIDATION_MESSAGES` and `PASSWORD_REQUIREMENT_LABELS` at import, `:46,:67`; Yup schema `SignUpForm.tsx:57-62`; `utils/validation.ts:43`). The backend enforces `PASSWORD_MIN_LENGTH` (12 by default). After a server rejection the button stays disabled, because `disabled={!isValid || isLoading}` (`SignUpForm.tsx:260`) and `setError` marks the form invalid until the next edit (`SignUpPage.tsx:34-55`).

## Contract (dependency, not built here)

`GET /v1/config` (public) returns a component with `id: "passwordMinLength"` and `settings.value` as an integer. The backend working tree already declares it (`codemie/src/codemie/configs/customer_config.py:35,221-222`). The UI adds `CONFIG_KEYS.PASSWORD_MIN_LENGTH` and reads the item through Sign Up's own store request (see Store change). A missing item, a disabled item, an item without settings or a non-positive-integer value counts as "unknown" (status `absent`). A numeric string such as "12" is not accepted as N; it counts as unknown (tested).

Release order: because there is no fallback, this UI release is blocked on EPMCDME-18552 being deployed in every target environment, on-prem included. On an older backend Sign Up would show an error that Retry cannot clear.

## Store change (`src/store/appInfo.ts`)

The shared loader `fetchCustomerConfig` / `refetchCustomerConfig` is used at start-up and by many pages, and it swallows errors and returns `[]`. It stays exactly as on `main`: no abort, no timeout, no new state, no change to the `[]` return or `isConfigFetched`. Sign Up gets its own store request instead, so a slow or stalled request can neither change what the other callers get nor block Retry:

- `appInfoStore.passwordMinLength` holds `{ status: 'loading' | 'ready' | 'error' | 'absent', value: number | null }`, independent of `configs` and `isConfigFetched`.
- `fetchPasswordMinLength()` sends a fresh `GET /v1/config` on every call (no sharing or dedupe), sets `loading` first (so an old number is never shown), then publishes `ready`, `absent` or `error`. The request is wrapped in `withDeadline` at about 10 s: a stalled request is aborted and ends as `error`. It is sent with `skipErrorHandling`, because Sign Up shows its own error and Retry.
- A request id guards the writes (as in `indexProjects`): an older or cancelled attempt can never replace a newer result. Starting a new attempt aborts the previous one.
- `resetPasswordMinLength()` runs when Sign Up unmounts: it aborts the request in flight, ignores its result and returns the state to `loading`, so the next visit never renders the old minimum and a cancelled request raises no toast or log. Every visit to Sign Up refetches.

## Behavior

- `SignUpPage` starts the fetch on mount, resets on unmount, and handles Retry (Retry calls `fetchPasswordMinLength`). It reads `appInfoStore.passwordMinLength` through `useSnapshot` and passes `passwordMinLength | null` plus the status (loading, error, item absent, ready) to a presentational `SignUpForm`.
- Loading: Sign Up is disabled, the length row shows no number, and a polite status line (`<output>`) says the requirements are loading, with no Retry button on the first attempt. Loading is bounded at about 10 s by the store (see Store change); past it the state becomes failure.
- Request failure (`status: error`): an error with Retry is shown as an alert. Sign Up is disabled; no number is shown or assumed.
- Request succeeded but the item is absent or invalid: a distinct message says the setting is not available, with Retry. Sign Up is disabled.
- During a Retry the loading status stays visible with a disabled Retry button (not an alert), so presses do not race. A Retry always sends a new request.
- Known N: the checklist row reads "Min. N characters". Validation, the checklist state and the error message all use N. A shorter password keeps Sign Up disabled and sends no request. N characters or more passes the length rule.
- When N becomes known, changes or becomes unknown again, the form revalidates the current values, so a password typed while loading cannot enable Sign Up under a stale rule and a length error from an old N does not linger. The length is counted in Unicode code points, as the backend counts it, in both the checklist and the validator.
- The static Yup schema becomes one built from N (memoized on N). `validatePassword` takes the minimum as a parameter. The hard-coded 8, `VALIDATION_CONSTRAINTS.PASSWORD_MIN_LENGTH` and the two import-time derived strings are removed from the Sign Up flow. Labels and messages are produced from N.
- Server rejection (any field: password, existing email, name, username or other): once the user edits the input and the form satisfies the shown rules, Sign Up is enabled again. A server-set field error is cleared when that field changes, and `isValid` is not left false by it.

## Known rebase risk: EPMCDME-17516

EPMCDME-17516 (sign-in disabled message, unmerged, under review) adds its own `configError`, a 10 s timeout, a refetch reset in `appInfo.ts`, and a `UserManagementGate` with Retry that wraps `SignUpPage`. As of the last check none of it is in `main`. This change overlaps it in `appInfo.ts` and `SignUpPage.tsx`. It is not a dependency (PO D5) and its shape is not copied while it is unmerged. Because Sign Up's request and state are separate from the shared loader, the overlap in `appInfo.ts` is additive. If 17516 merges first, reconcile per D5: decide then whether Sign Up keeps `passwordMinLength` or reuses its `configError`, fetch and Retry, so the page ends up with one Retry.

## Acceptance criteria

- AC1: N is read from the unauthenticated `/v1/config` item `passwordMinLength`. With N=12 the checklist shows "Min. 12 characters" and never "Min. 8 characters"; with N=14 it shows "Min. 14 characters" and 12 and 13 character passwords are rejected client-side. Tests use two values of N.
- AC2: A password shorter than N that meets the other rules keeps Sign Up disabled and no register request is sent.
- AC3: A password of exactly N characters that meets the other rules passes the length rule and can be submitted.
- AC4: While the value loads, Sign Up is disabled, no number is shown and a loading status line is visible. With a request that never resolves, `fetchPasswordMinLength` aborts its own request at about 10 s and the status becomes `error`, and Retry then sends a new request instead of waiting on the stalled one; a late answer from the first request is ignored (fake-timer test).
- AC5: When the config request fails, an error with Retry is shown; when it succeeds without a valid item, a distinct message with Retry is shown. In both, Sign Up is disabled and no number is shown. Retry is disabled while its request is in flight, and a successful Retry enables the form.
- AC6: The label, validation and error message share one value, and no fixed 8 remains in the Sign Up flow.
- AC7: After a server rejection on any field (for example password or existing email), correcting that input re-enables the button.
- AC8: A password typed while N is loading is revalidated when N arrives: a 10-character password with N=12 leaves Sign Up disabled.
- AC9: `appInfoStore` exposes `passwordMinLength` with `fetchPasswordMinLength` and `resetPasswordMinLength`. Every fetch sends its own request, an older attempt cannot replace a newer result, and leaving Sign Up aborts the request in flight without a toast. `fetchCustomerConfig` and `refetchCustomerConfig` are identical to `main`: a request slower than 10 s is not aborted and `configs` is untouched.
- AC10: Tests: `TEST_VALID_PASSWORD` (`Password123`, 11 characters) is replaced by a valid password of at least 12 characters. The "less than 8" comment on `TEST_PASSWORD_TOO_SHORT` is reworded. Tests cover the label with two N values, a short password, a password of exactly the minimum, a string value "12", loading, failure with Retry, the absent-item message, revalidation when N arrives, the re-enable after a server error on password, email and one other field, and the store's `fetchPasswordMinLength` (ready, absent, error, disabled item, 10 s abort, a fresh request per call, an older attempt not replacing a newer one, reset aborting the request quietly, no error toast) and that the shared loader is not aborted when slow. Affected files are `SignUpForm.test.tsx`, `testUtils.ts`, `SignUpPage.integration.test.tsx` and `appInfo.test.ts`; `setupTests.tsx` is not changed.

## Non-goals

- Backend or SDK changes, including the endpoint itself (EPMCDME-18552).
- A frontend fallback or default minimum.
- Other password rules (number, uppercase, lowercase) and the backend default of 12.
- Keycloak theme password pages and any change, reset or admin-create screens.
- Changing the Sign In form.
- Changing the shared config loader (`fetchCustomerConfig`, `refetchCustomerConfig`), its `[]` return, `isConfigFetched` semantics or its other callers: it stays identical to `main`.
- Waiting for or depending on EPMCDME-17516, or copying its shape while it is unmerged. If it merges first, reuse its `configError`, fetch and Retry (D5) instead of keeping a second of each.

## Decisions

- Read the value from `/v1/config` component `passwordMinLength` over a new endpoint or a build-time env var: matches the `idpProvider` precedent and the public, unauthenticated need.
- No fallback number; error with Retry and Sign Up disabled while unknown over defaulting to 12 — user (PO D2).
- Any server rejection re-enables the button once input is corrected over fixing only the password case — user (PO D3).
- Reuse whichever config fetch/Retry reaches main first over a hard dependency on EPMCDME-17516 — user (PO D5).
- Build the Yup schema from N at runtime (memoized) over keeping a static schema with a custom test.
- Keep the password-minimum request state in `appInfoStore` (`passwordMinLength`), not in the page — user, answers AR-1. Superseded in form: the first design added `configError` and a shared in-flight request to the shared loader; MR review (2026-12-13/14) showed that a shared request cannot both be deduplicated and let Retry send a new request, and that a timeout on the shared loader changes start-up for every other caller. Replaced by a separate `fetchPasswordMinLength`, with the shared loader left as on `main` — user.
- `SignUpPage` owns fetch and Retry and the form is presentational over the form owning them — user, answers AR-1.
- The store owns the 10 s bound for Sign Up only (`withDeadline` inside `fetchPasswordMinLength`, ending in `status: error`) over a page timer, and over a bound on the shared loader, which would change start-up for its other callers.
- One fresh request per Sign Up attempt, with a request-id guard and an abort on leaving the page, over deduplicating with the shared loader: a small duplicate `GET /v1/config` is accepted to keep Retry reliable and the shared loader untouched.
- The request skips the shared error toast (`skipErrorHandling`) because Sign Up renders its own error with Retry.
- Disable Retry while in flight and show a distinct item-absent message over a silent state.
- Revalidate the form when N becomes known or changes over relying on the swapped resolver.
- A numeric string "12" counts as unknown over coercing it.
- Block the UI release on EPMCDME-18552 deployment over shipping with a fallback.

## Assumptions

- The backend `passwordMinLength` item stays as declared in its working tree and is an integer.
- The re-enable fix lives in the form and page, and does not depend on RHF internals that were not verified (`setError`, `clearErrors` and a changed resolver, RHF 7.56.4); a test decides.
- The sign-up route sits outside the `App.tsx:92` spinner gate (not verified).
