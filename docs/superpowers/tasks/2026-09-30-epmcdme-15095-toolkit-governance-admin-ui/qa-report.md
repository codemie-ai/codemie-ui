# QA Gate Report — epmcdme-15095-toolkit-governance-admin-ui

**Branch**: EPMCDME-15095_toolkit-governance-admin-ui
**Runner**: npm
**Started**: 2026-10-02T16:30:00Z
**Status**: BLOCKED (mechanically — see note below; both failures are pre-existing and unrelated to this branch)

## Gates

| Gate | Status | Duration | Command | Notes |
|---|---|---|---|---|
| lint | PASS | — | `npm run lint` | No output after the file list; exit 0 |
| typecheck | PASS | — | `npm run typecheck` | Silent, exit 0 |
| license-check | SKIPPED | — | `npm run license-check` | No dependency added/removed/moved on this branch |
| secrets | PASS | 4m47s | `npm run secrets:check` | gitleaks: "no leaks found", exit 0 (required Podman running locally first) |
| unit | FAIL | ~535-633s | `npm run test:unit:slnt` | 2 test files fail, both pre-existing and unrelated — see Failure detail |
| integration | PASS | 185s | `npm run test:integration:slnt` | 48 files, 551 passed, 1 skipped, exit 0 |
| ui | SKIPPED | — | (not configured) | UI surface changed (diff touches `.tsx` under `src/pages`), but no `test:ui`/e2e script is configured in `package.json`; feature-verification must provide browser evidence if invoked |

## Failure detail

Both failing files were confirmed via `git log <merge_base>..HEAD -- <path>` and `git diff <merge_base> HEAD -- <path>` to have **zero commits and zero diff** from this branch — neither file nor its directory was touched by the EPMCDME-15095 work. Reproduced consistently across 3 full-suite runs and in isolation.

1. **`scripts/license_headers/__tests__/check_license_headers.test.js`** — fails to collect:
   ```
   SyntaxError: Invalid or unexpected token
     ❯ scripts/license_headers/__tests__/check_license_headers.test.js:3:31
       3| // Licensed under the Apache License, Version 2.0 (the "License");
   ```
   A parse/encoding issue in unrelated test-runner infra for a `scripts/` utility, not `src/`.

2. **`src/a2ui/__tests__/manifest.test.ts`** — `is serialized exactly as the generator writes it (stable diffs)`:
   ```
   AssertionError: a2ui-manifest.json is out of date — run npm run a2ui:manifest:
   expected '{\r\n  "catalogId": "https://a2ui.org…' to be '{\n  "catalogId": "https://a2ui.org/s…'
   ```
   The expected and received strings are identical content — the only difference is `\r\n` vs `\n`. This is a Windows-checkout CRLF line-ending artifact against a committed snapshot generated with LF, not a real manifest drift.

Neither failure touches, references, or is reachable from any file this task changed (`ToolsConfiguration.tsx`, `ToolkitGovernancePage.tsx`, their tests, or `NewAssistantPage.integration.test.tsx`).

## Drift signal

no — the implementation matches spec.md/plan.md; the two unit failures are environment/infra artifacts in unrelated areas, not a sign the implementation diverged from the approved design.
