---
schema: sdlc-factory/code-review@1
decision: approve
reviewed_head: 2e34d8fa0aa90d302bf684677c2e3f303ee2257d
---

# Code review — 2026-10-27-brand-name-visible-text-ui

**Decision:** approve (check round, confidence final low · check high)  
**Reviewed head:** `2e34d8f` · **Rounds:** final → check

**Closed:** 1 fixed · 0 moot · 0 decided

CR-001 resolved: DataSourceDetails.tsx:611 restores the 'Integration' fallback and a test covers the integration-auth case. Only the single prior blocking finding was re-checked; no new findings are discovered on this round.

## Open — 0

## Coverage

Graded at the final round; the check round re-verified the findings, not these rows — Open and Closed above are current.

| Acceptance criterion | Status | Notes |
|---|---|---|
| getProductName() returns brand name or 'CodeMie', never throws, read at call time | pass | brand.ts uses getBrand()?.product.name ?? 'CodeMie' |
| getProductNameMarkdown() backslash-escapes ASCII punctuation | pass | covered by brand.test.ts |
| Plain JSX text uses getProductName(); no dangerouslySetInnerHTML for name | pass | JSX or template text only |
| Onboarding configs use getProductNameMarkdown(); chat prompt plain; lazy read; shape kept | pass | getters used; exported flow objects unchanged |
| Replace only listed places; re-run grep for CodeMie and classify hits | partial (final round) | all listed places changed; grep classification is a plan artifact, not visible |
| 'CodeMie Learning Courses' context check recorded | partial (final round) | replaced with brand markdown; no recorded check |
| Terms heading regex unchanged | pass | regex not in diff; test asserts it |
| ThoughtMessage accepts exact '{name} Thoughts' when brand set | pass | exact equality guarded by brand; constants untouched |
| AC1: with a brand, listed surfaces show brand name | pass | all surfaces changed |
| AC2: with no brand all texts identical to today | fail (final round) | DataSourceDetails Auth Method lost its 'Integration' fallback; see CR-001 |
| AC3: brand thought label handled as markdown | pass | tests added |
| AC4: brand with & and ' shows as plain text | pass | React escaping and markdown escaping tested |
| AC5: texts without product name unchanged | pass | only CodeMie strings edited |
| AC6: unit tests for helpers and updated suites | pass | tests present in diff |
| AC7: lint, type check, existing tests pass | pending-stage-7 | Stage 7 execution evidence |

Standards: commit-format pass · code-quality na · security pass
