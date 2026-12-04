# Technical Research

**Task**: marketplace cleanup similarity badge
**Generated**: 2026-11-24
**Research path**: filesystem

---

## 1. Original Context

EPMCDME-17169 — "Marketplace Cleanup queue shows similarity as PASSED despite exceeding the Critical threshold" (Bug, codemie-ui). UI half; reworks MR 2339 on current branch EPMCDME-17169_similarity-badge-mismatch. Ticket AC (the contract, meet literally): 1) A similarity score at or above the effective Critical threshold is not shown as PASSED in Cleanup queue details. 2) The displayed badge agrees with the score, displayed thresholds and underlying audit result. 3) Tests cover scores below, at and above the Optional and Critical boundaries. Reported case: 86% overlap vs Critical >=70%, Optional >=55%, green PASSED. The branch holds a rejected first attempt (hid Optional/Critical marks for es_knn; added "so this check passes" text for a partner flagged for cleanup; kept green PASSED). Its spec under docs/superpowers/tasks/2026-11-18-epmcdme-17169/ is SUPERSEDED. Required: revert the parts that hide the problem; render the badge from the backend result so badge, score text, bar fill and threshold marks never contradict each other for structural, es_knn, partner-flagged and deleted matches. Backend contract: C:\Codemie_repos\codemie-17169\docs\superpowers\tasks\2026-11-24-similarity-verdict\spec.md. Display-only: do not change audit verdict. Follow AGENTS.md and .ai-run/guides.

---

## 2. Codebase Findings

### Existing Implementations
Dir: `src/pages/settings/administration/marketplaceManagement/components/` (React 18/TS, Vite, Valtio, vitest).
- `AuditResultsTab.tsx`
  - L58: `matchScore = top_similar.b_name != null ? combined : null` (deleted match treated as no match).
  - L83-92: `similarityThresholds = auditConfig?.similarity?.thresholds ?? null`. `matchFlagged` is derived in the UI (partner CANDIDATE_FOR_CLEANUP, own verdict not, score >= critical). `topSimilarScore = es_knn || matchFlagged ? null : matchScore`. This hides the bar fill, which is a first-attempt side effect that must go.
  - L93: `similarityVerdict = thresholds != null ? !detail.similarity_failed : null` is boolean only, so there is no warning state.
  - L177-183: `<AuditSection verdict=...><SimilarityBar thresholds={es_knn ? null : thresholds}/>`. The `es_knn ? null` is the first-attempt hide.
- `AuditResultsBadges.tsx`
  - `AuditSection.verdict?: boolean | 'warning' | null`, and `GateVerdict` already renders Warning (`aborted-primary`), Passed, Failed. No new badge component is needed.
  - `renderSimilaritySubtitle(score, topSimilar, matchFlagged=false)` (L118-152). First-attempt changes: `isSemantic` -> " · semantic match · N%" instead of "N% overlap"; the matchFlagged text ' (flagged for cleanup) - matching assistant is already queued for cleanup, so this check passes'. Also "Closest match no longer exists" and "No similar entity found".
- `SimilarityBar.tsx`: props `{topSimilarScore, thresholds|null}`. It self-derives the fill colour from the score and thresholds (>=critical red, >=optional amber, else green) and shows a placeholder when thresholds are null. The fill is client-derived, so it can contradict a backend verdict if config and backend differ.
- Generated types `src/types/generated/marketplaceManagement.ts` (L1015 `similarity_failed: boolean` in EntityReviewDetail) plus the snapshot `marketplaceManagement.openapi.json` (L2797). Neither has `similarity_verdict` or `similarity_match_flagged` yet.

### First-attempt diff (what to revert)
`git diff f1e595107..81caa7dbf` (there is no local `main` ref, so use `origin/main` or those SHAs). Source changes:
1. AuditResultsBadges.tsx: the isSemantic wording and the "so this check passes" text.
2. AuditResultsTab.tsx: `thresholds={topSimilar?.reason === 'es_knn' ? null : similarityThresholds}`.
Also in the branch HEAD (not shown in the diff above, since it came with the earlier commit or the existing file): the `matchFlagged` / `topSimilarScore = null` logic at L85-91. Check `git show 7c3c571a8 --stat` before deciding what is original and what is new. Tests added in 81caa7dbf feed `similarity_failed` as input (pass-through, not mapping). The old planning artifacts (commit 3171cd85e) are in `docs/superpowers/tasks/2026-11-18-epmcdme-17169/` (actual-complexity.json, code-review.md, complexity-assessment.json, decisions.jsonl, gate-run.json, plan.md, spec.md, technical-analysis.md). The factory-launch default is to remove them.

### Backend contract (verified in worktree code, branch EPMCDME-17169_similarity-verdict)
`C:\Codemie_repos\codemie-17169\src\codemie\rest_api\routers\marketplace_management.py`:
- L1902-1904 response model fields: `similarity_failed: bool=False`, `similarity_verdict: Literal["passed","warning","failed"]="passed"`, `similarity_match_flagged: bool=False`.
- L2015-2037 helpers `_similarity_verdict` (no match or `b_name is None` -> passed; >=critical -> failed; >=optional -> warning; config `get_marketplace_management_config("assistants").similarity`; inclusive >=; es_knn and structural treated alike) and `_similarity_match_flagged` (`b_verdict_kind == "CANDIDATE_FOR_CLEANUP"` and b_name not None; informational only).
- L2283-2285: `similarity_failed = (verdict == "failed")`.
- The real field name is `similarity_match_flagged` (bool). Both new fields have defaults, so they are optional in the OpenAPI schema. Expect the generated TS to type them as optional (`similarity_verdict?: 'passed'|'warning'|'failed'`), so the UI must handle undefined (older backend).

### Architecture and Layers Affected
Presentation components only (AuditResultsTab, AuditResultsBadges, SimilarityBar), plus the generated API types layer. No store or service changes. `auditConfig` comes from an audit-config API (`AuditConfigResponse.similarity.thresholds {report_threshold, optional, critical}`) and is the source of the displayed marks.

### Integration Points
- Backend OpenAPI -> `scripts/generate-marketplace-types.mjs` -> `src/types/generated/marketplaceManagement.{ts,openapi.json}`.
- `entityDetailWithVerdictFixture` and `mockAuditConfig` in the tests. Locate the fixture with Grep (likely a shared test fixture file) and add the new fields to it.

### Patterns and Conventions
Generated types are not hand-edited. The component guide and the style guide use Tailwind tokens. `GateVerdict` is the shared badge. Every file carries the EPAM Apache licence header.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (AGENTS.md routing). Relevant: `components/component-patterns.md`, `testing/testing-patterns.md`, `testing/local-verification.md`, `quality-gates.md`, `standards/git-workflow.md`. Not re-read in detail here.

### Architectural Decisions
- Factory-launch notes (`C:\Codemie_repos\EPMCDME-17169-factory-launch.md`) record that the ES scores are converted to cosine (`es_similarity.py to_cosine`), so the thresholds apply to es_knn. The old spec's "different scale" claim is wrong.
- Defaults assumed: es_knn >= Critical is FAILED; a flagged partner >= Critical is FAILED, with the explanation kept and "so this check passes" dropped; the Optional band is a warning; display-only; same branch and MR 2339, with the old artifacts removed.
- The backend spec states "the UI moves to `similarity_verdict` in the follow-up codemie-ui run".

### Derived Conventions
Verdict-to-badge map for the render: failed -> false, warning -> 'warning', passed -> true. Null when there are no thresholds (existing behaviour), or decide on fallback when the field is absent.

---

## 4. Testing Landscape

### Existing Coverage
- `components/__tests__/AuditResultsTab.test.tsx`: describe 'Similarity section wording (EPMCDME-17169)' (es_knn hides marks and shows Passed; flagged partner "so this check passes"; deleted match wording) and 'Structural similarity boundaries' (it.each over 0.54/0.55/0.69/0.70/0.86 with `similarity_failed` as input, boundaryConfig thresholds optional 0.55, critical 0.7). These tests assert the first-attempt behaviour and must be rewritten.
- `components/__tests__/SimilarityBar.test.tsx`: boundary tests for fill class added in 81caa7dbf (+19 lines); they remain valid if the bar is kept as is.

### Testing Framework and Patterns
vitest (projects `unit`, `integration`), Testing Library, `render(<AuditResultsTab detail auditConfig/>)`, assertions via `getByTestId('similarity-bar-fill')` class and `section` text content. Scripts: `npm run test:unit`, `typecheck`, `lint`, `check:generated-types`. AGENTS.md says to run gates one at a time, and to reinstall from the lock file first.

### Coverage Gaps
No test maps a backend `similarity_verdict` to a badge, and there is no es_knn at-or-above-critical test, warning-badge test, partner-flagged at-or-above-critical test or deleted-match with high score test (score text hidden, Passed).

---

## 5. Configuration and Environment

### Environment Variables
None relevant.

### Configuration Files
- `scripts/generate-marketplace-types.mjs`: `npm run generate:types` regenerates deterministically from the committed snapshot `marketplaceManagement.openapi.json` (a no-op without a snapshot change). `npm run generate:types:refresh -- --from <url|file>` re-reads the backend OpenAPI (default http://localhost:8080/openapi.json) and rewrites the snapshot. Because the backend branch is unpushed, run it against the local backend or an exported openapi file from `C:\Codemie_repos\codemie-17169`. `npm run check:generated-types` is a pre-commit gate (`check:pre-commit` = generated-types + typecheck + lint).
- Test harness: `npm run test-harness` = `uvx codemie-test-harness run sanity-ui -n 8`. The MR template `.gitlab/merge_request_templates/Default.md` has a `## Test harness` section (L26), and `.ai-run/guides/testing/local-verification.md` (L72) says to paste the summary and group the failures by cause. A `## Verified locally` section takes the browser scenarios and screenshots.

### Feature Flags and Deployment Concerns
None. A UI/backend deploy-order dependency exists (see risks).

---

## 6. Risk Indicators

- The generated types need the backend OpenAPI from an unpushed branch. Do not hand-edit them. If a backend instance is not available, export the schema from the worktree.
- Speculative: the new fields are optional in the generated types (they have defaults). Against an older backend, `similarity_verdict` is undefined. The UI needs a fallback (e.g. derive from `similarity_failed`) or an explicit decision to depend on the new backend.
- Split-brain risk: `SimilarityBar` colours its fill from client thresholds, while the badge comes from the backend verdict. They agree only when `auditConfig` thresholds equal the backend config. Speculative: pass the verdict into the bar for the fill, or keep the bar derived and add a test that asserts agreement.
- The L85-91 `matchFlagged` UI derivation and the `topSimilarScore = null` hiding must be replaced by the backend `similarity_match_flagged` field. Otherwise the 86% and the marks disappear for flagged or es_knn matches.
- The warning badge is new visible behaviour for the Optional band. `similarity_failed` tests in the old suites become stale.
- The deleted-match case: the backend returns passed, and the UI hides the score (matchScore null). The bar must not show a fill, and the wording stays "Closest match no longer exists".
- The old artifacts under 2026-11-18-epmcdme-17169 must be removed (decision in the factory notes). Never add a summary or validation-report document (AGENTS.md).
- `git diff main...HEAD` fails locally (no `main` ref). Use `origin/main`.

---

## 7. Summary for Complexity Assessment

The change is confined to the presentation layer: three components in `marketplaceManagement/components` (AuditResultsTab, AuditResultsBadges, SimilarityBar), the regenerated types (`.ts` plus the openapi snapshot) and two test files. The backend contract is final and verified in the worktree: `similarity_verdict` ("passed"|"warning"|"failed") and `similarity_match_flagged` (bool), with `similarity_failed == (verdict == "failed")`. The UI should map verdict to the existing `GateVerdict` (true / 'warning' / false), which already supports warning, and revert the es_knn threshold hiding, the semantic-match and "so this check passes" wording and the score nulling for flagged partners.

Technical novelty is low (no new components, no state). The one non-trivial piece is the type regeneration from an unpushed backend branch, and the optionality of the new fields (undefined handling). Test coverage exists for the area but asserts the rejected behaviour and passes `similarity_failed` as input, so the tests need a rewrite as it.each tables over structural and es_knn at 0.54/0.55/0.69/0.70/0.86 plus flagged-partner and deleted-match cases. Overall a small-to-medium change: about 5 source files, 2 test files, 8 stale artifacts removed.

---

## 8. External References

- `C:\Codemie_repos\codemie-17169\docs\superpowers\tasks\2026-11-24-similarity-verdict\spec.md` — resolved. Key facts: `similarity_verdict` is failed if score >= critical, warning if optional <= score < critical, otherwise passed, including no match and a deleted match (`b_name is None`). The same rule applies to structural and es_knn rows. The "weaker side goes" rule is removed. `similarity_failed == (similarity_verdict == "failed")`. The cleanup-candidate reason goes in its own informational field that never changes the verdict. Thresholds come from `get_marketplace_management_config("assistants").similarity` (defaults critical 0.70, optional 0.55, inclusive >=). The audit verdict, the queue and the Cleanup table `top_similar` payload are unchanged. The risk it names is that more ES matches will show as failing (accepted).
- Backend code, verified: `src/codemie/rest_api/routers/marketplace_management.py` L1902-1904, L2015-2037, L2283-2285. The actual field name is `similarity_match_flagged`.
- `C:\Codemie_repos\EPMCDME-17169-factory-launch.md` — resolved. The defaults and open questions Q1-Q6 are reproduced in Section 3. Q3 was settled by the backend: warning for the Optional band.
