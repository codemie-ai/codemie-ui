# Sign Up password minimum length follows backend policy — Story

**Date**: 2026-12-08
**Status**: Approved
**Architecture review**: intent, 2026-12-08, 6f673ab36099
**Ticket**: EPMCDME-14251

---

## Context

- The Sign Up form shows a password checklist with "Min. 8 characters" and validates against the same fixed value of 8; the value is defined once in the frontend and is not read from any backend setting.
- The backend enforces a configurable minimum password length (`PASSWORD_MIN_LENGTH`, default 12) on registration, password reset, password change and admin user creation.
- The backend does not expose this value to the frontend today. The public customer configuration endpoint, which the unauthenticated auth pages can already call, carries no password policy field, so the fix spans Backend and Frontend.
- After the backend rejects a password, the Sign Up button stays disabled until the user edits a field, because the client-side check still passes for the unchanged password.
- The Sign Up form tests use an 11-character valid password and "less than 8" wording, so they encode the old minimum.
- An unmerged frontend branch (EPMCDME-17516) adds a configuration fetch on the Sign In / Sign Up pages; the work must be coordinated with it.

---

## Complexity

**Size**: L (21/36) · **Recommended flow**: sdlc-standard

Two repositories (about 3 backend files, about 9 frontend files), the closest pattern is the existing config value settings, and the loading, failure and server-rejection states have no test template yet.

---

## Story

**As a** new user registering in CodeMie, **I want** the Sign Up form to show and enforce the same minimum password length as the server **so that** a password that the form accepts is not rejected after submission.

---

## Background

Users who satisfy the visible "Min. 8 characters" rule still fail registration with "String should have at least 12 characters". The form guidance is weaker than the enforced policy, and the Sign Up button then looks blocked. Operators can change the minimum in configuration, so a fixed number in the UI will drift again; the form has to follow the configured value.

---

## Acceptance Criteria

- [ ] AC1: Given the backend minimum password length is N, when an unauthenticated visitor opens the Sign Up page, then the page obtains N from the backend without signing in.
- [ ] AC2: Given the backend minimum is 12, when the Sign Up form is shown, then the password requirements checklist displays "Min. 12 characters" and never "Min. 8 characters".
- [ ] AC3: Given the backend minimum is N, when the user enters a password shorter than N that meets all other rules, then the checklist marks the length rule as not met and the Sign Up button stays disabled, so no request is sent.
- [ ] AC4: Given the backend minimum is N, when the user enters a password of at least N characters that meets all other rules, then the length rule is marked as met and the form can be submitted without a password-length error from the backend.
- [ ] AC5: Given the backend minimum is changed by configuration (for example from 12 to 14), when the Sign Up page is opened afterwards, then the checklist and the validation use the new value with no frontend change.
- [ ] AC6: Given the backend minimum cannot be obtained (the request fails), when the Sign Up page is opened, then the form shows an error state with a retry action, the Sign Up button stays disabled, and no minimum length is shown or assumed until the value is known; no number is substituted by the frontend.
- [ ] AC7: Given the backend minimum is still being loaded, when the Sign Up page is shown, then the Sign Up button is disabled and the length rule shows no number until the value arrives.
- [ ] AC8: Given the backend rejects a submission for any reason (the password, or another field such as an already registered email), when the error is shown, then the user can correct the input and the Sign Up button becomes enabled again as soon as the form satisfies the shown rules.
- [ ] AC9: Given the delivered change, when the Sign Up form validates and displays the password length, then the checklist label, the validation and the error message all take the same backend-provided value, and the previously fixed number 8 no longer exists in the Sign Up flow.
- [ ] AC10: Given the existing password-length tests and fixtures, when the change is delivered, then they use the configured minimum, and tests cover the displayed label, the blocked short password, the accepted password of the minimum length and the failed-configuration case.

---

## Out of Scope

- NG1: Changing the other password rules (number, uppercase, lowercase) or the backend default of 12.
- NG2: Password change, reset and admin-create screens; the frontend has no such forms that show the minimum today.
- NG3: Keycloak theme password pages.

---

## Decisions

- D1: Scope of the ticket (the backend does not expose the value) → Both repositories: Backend exposes the minimum length, Frontend reads and shows it — user
- D2: What the form does when the minimum is unknown (fails or loading) → no frontend fallback number; error state with retry and Sign Up disabled, so no second copy of the minimum exists in the frontend (AC6, AC7, AC9) — proposed by PO: architecture review (AR-1)
- D3: Which server rejections must re-enable the button after the user corrects the input → all of them, not only the password (AC8) — proposed by PO: architecture review (also-noted item)
- D5: Coordination with EPMCDME-17516 (config fetch and retry state on the auth pages, in Internal Review, not merged) → no hard dependency; the developer reuses the fetch and retry state of whichever change is in main first, so Sign Up keeps one fetch and one retry state, and the later one rebases — user
- D4: Backend value source → the backend exposes the same configured value it enforces, with no second default; a change of the configuration takes effect after the backend restarts (AC5) — proposed by PO: architecture review

---

## Open Questions

- None
