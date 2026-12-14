STATUS: DONE
commit: b99b6f4
repo: UI
test_command: npx vitest run src/store/__tests__/projectBudgets.bulkOverride.test.ts
changed: src/types/entity/projectBudget.ts, src/store/projectBudgets.ts, src/store/__tests__/projectBudgets.bulkOverride.test.ts

## Files
- src/types/entity/projectBudget.ts — adds BulkMemberOverrideClearItem { budget_id, user_id }
- src/store/projectBudgets.ts — adds bulkClearMemberOverrides, chunked sequential DELETE; shared bulk URL constant
- src/store/__tests__/projectBudgets.bulkOverride.test.ts — adds four bulkClearMemberOverrides tests

## Renames
- none

## Reused
- bulkOverrideMemberAllocations pattern — src/store/projectBudgets.ts — same loading/error/parsedError handling

## Tests
- RED: 4 of 6 failed with "bulkClearMemberOverrides is not a function" (EXIT=1).
- GREEN: 6 of 6 pass, existing 2 unedited (EXIT=0); tsc and eslint clean.

## Standards applied
- No new comments; eslint-disable no-await-in-loop on the two awaits in the sequential loop — AGENTS.md / brief
- Pre-existing api.delete calls and clearMemberOverride untouched — shared context

## Concerns
- Budgets in the merged response are keyed by `budget_id` (the ProjectBudget key), last entry wins.
- MEMBER_OVERRIDES_BULK_URL is module-private (not exported); tests use the literal URL.
- Prettier --check flags src/types/entity/projectBudget.ts in the working tree (CRLF checkout only); the committed content is LF and matches HEAD style.
