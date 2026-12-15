# QA Gate Report — EPMCDME-14660

**Branch**: EPMCDME-14660_git-toolkit-repository-fields
**Runner**: npm
**Started**: 2026-09-03T10:30:00Z
**Status**: BLOCKED

## Gates

| Gate | Source | Status | Command | Notes |
|------|--------|--------|---------|-------|
| lint | guide | PASS | `npm run lint` | Only pre-existing "React version not specified" warning; no errors. |
| typecheck | guide | PASS | `npm run typecheck` | Silent, exit 0. |
| license-check | guide | SKIPPED | `npm run license-check` | No dependency added/removed/moved on this branch (package.json unchanged). |
| secrets | guide | PASS | `npm run secrets:check` | `no leaks found`; confirmed on every commit this session via the pre-commit hook. |
| unit | guide | **FAIL** | `npm run test:unit` | 473/474 test files pass, 4968/4969 tests pass. One pre-existing failure: `scripts/license_headers/__tests__/check_license_headers.test.js` — `SyntaxError: Invalid or unexpected token` inside Node's `vm.Script`. Confirmed via `git log --oneline -- scripts/license_headers/__tests__/check_license_headers.test.js` that this file was last touched by unrelated commits (`52469f991`, `f23305282`, `14f960741`) that predate this branch — not caused by any change in this diff. |
| integration | guide | PASS | `npm run test:integration` | 39/39 test files pass, 496/497 tests pass (1 pre-existing skip, unrelated). |
| pre-commit-lint-staged | hook | PASS | `npx lint-staged` | Ran and passed on every commit. |
| pre-commit-license-headers | hook | PASS | `npm run license-headers:check` | `Checked 1942 files, 0 missing license headers`. |
| pre-commit-secrets | hook | PASS | `npm run secrets:check` | `no leaks found` on every commit. |
| pre-commit-sonar | hook | SKIPPED | `npm run sonar-local` | Self-skipped: `[sonar-local] Skipping Sonar scan because SONAR_TOKEN is not set.` — would run with `SONAR_TOKEN` configured. |
| ci | ci | N/A | (external template, Tekton-based) | `.gitlab-ci.yml` only includes an external `pre-ci-guard` template with no locally-runnable script; unreachable from this environment. |

## Failure detail

```
FAIL  |unit| scripts/license_headers/__tests__/check_license_headers.test.js [ scripts/license_headers/__tests__/check_license_headers.test.js ]
SyntaxError: Invalid or unexpected token
 ❯ new Script node:vm:117:7
 ❯ createScript node:vm:269:10
 ❯ Object.runInThisContext node:vm:317:10
 ❯ scripts/license_headers/__tests__/check_license_headers.test.js:3:31
      1| // Copyright 2026 EPAM Systems, Inc. ("EPAM")
      2| //
      3| // Licensed under the Apache License, Version 2.0 (the "License");
       |                               ^
      4| // you may not use this file except in compliance with the License.
      5| // You may obtain a copy of the License at
```

Pre-existing, unrelated to EPMCDME-14660: this file is untouched by this branch's diff, and the failure
reproduces identically before and after this change. Root cause not investigated further (out of scope
for this ticket) — plausibly a `vm.Script`-based mechanism inside the license-header tooling itself
compiling something unexpected, unrelated to Vite/Vitest's own transform of the test file.

## Human override

Mechanical outcome is `BLOCKED` (any gate FAIL blocks per the qa-gates rule). The user reviewed the
failure detail above and explicitly chose to proceed, since the failing test is pre-existing and
unrelated to this branch's diff. Decision: proceed to handoff with this known issue documented.

## Drift signal

no
