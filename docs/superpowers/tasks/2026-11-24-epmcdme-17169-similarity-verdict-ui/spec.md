# Spec: Cleanup review-detail similarity badge follows backend verdict (EPMCDME-17169, UI)

Supersedes `docs/superpowers/tasks/2026-11-18-epmcdme-17169/spec.md`. Backend contract:
`codemie-17169/docs/superpowers/tasks/2026-11-24-similarity-verdict/spec.md`.

## Problem
The Similarity section in Cleanup queue details showed green PASSED for an 86% es_knn match with Critical >= 70%. The first attempt on this branch hid the thresholds for es_knn and added "so this check passes" text. That hid the contradiction and did not remove it.

## Behavior
- Badge comes from the backend `similarity_verdict`: `failed` -> Failed, `warning` -> Warning, `passed` -> Passed. This reuses `GateVerdict` in `AuditResultsBadges.tsx`, which already supports Warning. The UI computes no verdict from score and thresholds.
- Same rendering for structural and es_knn rows, flagged partners and deleted matches. The score text, the bar fill and the Optional/Critical marks are always shown when a match with a score exists, and the thresholds are shown for es_knn.
- Bar fill colour is driven by the verdict (failed red, warning amber, passed green), passed in as a prop. Marks are positioned from `auditConfig` thresholds as before. If the config thresholds and the backend config differ, the badge and fill still agree, because both come from the verdict.
- Flagged partner: the backend field `similarity_match_flagged` replaces the UI-side derivation. It adds an informational note only (matching assistant is already queued for cleanup). It never changes badge, score text or bar. The "so this check passes" text is removed. The score is no longer nulled for flagged or es_knn matches.
- Deleted match (`b_name` null): no score, empty bar, wording "Closest match no longer exists", badge from the backend (passed).
- Fallback when `similarity_verdict` is absent (older backend, optional in generated types): derive from `similarity_failed` (true -> Failed, false -> Passed). No Warning in this case. If thresholds are null, the badge is null as today.
- Types in `src/types/generated/marketplaceManagement.{ts,openapi.json}` are regenerated from the backend OpenAPI export (`npm run generate:types:refresh -- --from <file>`), not hand-edited.

## Acceptance criteria
1. A score >= effective Critical is never shown as Passed (structural, es_knn, flagged partner), because the badge is Failed.
2. Optional <= score < Critical shows Warning. Below Optional, or with no or a deleted match, shows Passed.
3. Badge, score text, bar fill colour and threshold marks agree in every case, including es_knn with marks visible.
4. Tests in `AuditResultsTab.test.tsx` and `SimilarityBar.test.tsx` cover structural and es_knn at 0.54/0.55/0.69/0.70/0.86 with the payload the backend produces for each, plus partner-flagged at and above Critical, a deleted match, and the absent-field fallback. Tests feed `similarity_verdict` as input and assert the badge mapping.
5. `check:generated-types`, typecheck, lint and unit tests pass, each run on its own. The test harness result goes into the MR description's "Test harness" section (ask before push or MR change).

## Non-goals
- No change to the audit verdict, buckets or queue membership, and no UI-side verdict computation.
- No backend changes (the backend run owns them).
- No new badge component, store or service.
- No change to the Cleanup table `top_similar` rendering.
- No ES score recalibration.
- No hand-edits to generated files.
- Planning artifacts of the 2026-11-18 run are deleted. No summary or report documents are added.

## Risks
- Deploy order: the UI needs the new backend for Warning and for correct es_knn and flagged results. Against an older backend the fallback still shows `similarity_failed`, which stays wrong for es_knn and flagged partners.
- Types must be generated from an unpushed backend branch, so the OpenAPI export has to come from the `codemie-17169` worktree.
- More es_knn matches will show Failed (accepted by the backend spec).
