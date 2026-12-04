# Similarity badge follows backend verdict (EPMCDME-17169, UI) Implementation Plan

**Goal:** Cleanup review-detail Similarity section renders badge, score text, bar fill and marks from the backend `similarity_verdict`; revert the first attempt's hiding.

**Architecture:** Presentation only. `similarity_verdict` maps to the existing `GateVerdict` (failed -> false, warning -> 'warning', passed -> true) and is passed to `SimilarityBar` for fill colour. No verdict computed from score/thresholds. Commit per task using the repository's existing convention (`EPMCDME-17169: ...`). Run gates one at a time (later stages own them).

**Spec:** `spec.md` in this directory. Paths below are under `src/pages/settings/administration/marketplaceManagement/components/`.

### Task 1: Remove old planning artifacts and regenerate types

**Files:** delete `docs/superpowers/tasks/2026-11-18-epmcdme-17169/` (all 8 files); regenerate `src/types/generated/marketplaceManagement.ts` and `marketplaceManagement.openapi.json`.

Test-first: no — generated output and file removal; verified later by `check:generated-types`.

- [ ] Delete the old artifact directory. Export the OpenAPI schema from the `C:\Codemie_repos\codemie-17169` backend worktree, then run `npm run generate:types:refresh -- --from <file>`. Do not hand-edit. Confirm `EntityReviewDetail` gains optional `similarity_verdict` and `similarity_match_flagged`.

### Task 2: SimilarityBar fill driven by verdict

**Files:** modify `SimilarityBar.tsx:20-43`, `__tests__/SimilarityBar.test.tsx`.

Test-first: yes — with `verdict='failed'` and score 0.5 (below Optional) the fill has `bg-failed-secondary`; `warning` gives `bg-aborted-primary`; `passed` gives `bg-success-primary`; `null` score renders no fill.

- [ ] Add prop `verdict: 'passed' | 'warning' | 'failed' | null | undefined`; replace `getFillClass` (L37-43) with a verdict-to-class lookup, keeping the `topSimilarScore == null` no-fill rule and the width/marks logic. Marks still use `thresholds`.
- [ ] Rework the boundary tests added in 81caa7dbf to pass `verdict` as input (fill follows verdict, not score).

### Task 3: Informational flagged note, keep semantic wording

**Files:** modify `AuditResultsBadges.tsx:118-152`, covered by tests in Task 4.

Test-first: yes — covered by the Task 4 wording tests (es_knn row reads "semantic match · 86%" and structural rows read "N% overlap"; flagged row shows the informational note and never "so this check passes").

- [ ] Keep the `isSemantic` branch (L124, L139-141) unchanged: es_knn rows read " · semantic match · N%", structural rows " · N% overlap". Keep the `matchFlagged` parameter, but its text becomes an informational note only: " (flagged for cleanup) - matching assistant is already queued for cleanup". Drop "so this check passes". Leave the "Closest match no longer exists" and "No similar entity found" branches.

### Task 4: Wire AuditResultsTab to backend fields and rewrite tests

**Files:** modify `AuditResultsTab.tsx:56-58,83-93,178-183`; modify `__tests__/AuditResultsTab.test.tsx` (describes 'Similarity section wording (EPMCDME-17169)' and 'Structural similarity boundaries'); add the new fields to `entityDetailWithVerdictFixture` (locate with Grep).

Test-first: yes — es_knn at 0.86 with `similarity_verdict: 'failed'` renders Failed badge, a "semantic match · 86%" subtitle, a red fill and visible Optional/Critical marks (currently renders Passed with marks hidden).

- [ ] Delete the UI-side `matchFlagged` derivation (L85-91) and use `topSimilar != null && detail.similarity_match_flagged === true`. Pass `matchScore` to `SimilarityBar` unconditionally (no es_knn/flagged nulling) and pass `thresholds={similarityThresholds}` (drop the es_knn null).
- [ ] Replace L93 with a mapping: when thresholds are null, `null`; otherwise by `detail.similarity_verdict` (failed -> false, warning -> 'warning', passed -> true); when the field is undefined, fall back to `!detail.similarity_failed`. Pass the same verdict string (or the fallback-derived `'failed'`/`'passed'`) to `SimilarityBar`'s `verdict`.
- [ ] Rewrite the two describes as `it.each` tables over structural and es_knn at 0.54/0.55/0.69/0.70/0.86, feeding the payload the backend produces (`similarity_verdict`, `similarity_failed == (verdict==='failed')`). Assert badge, score text (structural "N% overlap", es_knn "semantic match · N%"), fill class and mark labels agree. Add cases for a partner-flagged match at and above Critical (badge Failed, note shown, score and fill shown), a deleted match with a high score (no score text, no fill, "Closest match no longer exists", Passed), absent `similarity_verdict` fallback (`similarity_failed` true -> Failed, false -> Passed, never Warning), and null thresholds (no badge).

## Negative-constraint check

- No UI-side verdict computation: Task 4 maps only backend fields; the fallback reads `similarity_failed`, not score.
- Do not change audit verdict, `top_similar` table rendering or backend: no task touches them.
- No new badge component, store or service: Tasks 2-4 reuse `GateVerdict` and `SimilarityBar`.
- No hand-edited generated files: Task 1 regenerates only.
- No summary or report documents added: none planned.
- Hiding thresholds and "so this check passes" removed: Tasks 3 and 4.
