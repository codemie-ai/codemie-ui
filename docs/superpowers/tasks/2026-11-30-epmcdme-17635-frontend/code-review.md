---
schema: sdlc-factory/code-review@1
decision: approve
reviewed_head: 28fc415c58f2dfca6c6689cc378f998a717c68fd
---

# Code review — 2026-11-30-epmcdme-17635-frontend

**Decision:** approve (check round, confidence final low · check medium)  
**Reviewed head:** `28fc415` · **Rounds:** final → check

**Closed:** 1 fixed · 0 moot · 0 decided

CR-001 resolved: ChatPromptLlmSelector and DefaultModelsSelector now disable and label retired models with tests; projectModelConfiguration already excludes retired. Residual: the useEditPopup/LLMSelector default-selection tests the finding also asked for were not added (not in changed_files).

## Open — 0

## Coverage

Graded at the final round; the check round re-verified the findings, not these rows — Open and Closed above are current.

| Acceptance criterion | Status | Notes |
|---|---|---|
| 1. Status: ModelStatus gains retired; badge, descriptions, filter | pass | covered |
| 2. Visibility: retired rows in default view | pass | store test present |
| 3. Read-only retired rows | pass | isModelStatusEditable excludes Retired |
| 4. Row actions menu | pass | canRetireModel |
| 5. Draft interaction | pass | disabled on draft edit |
| 6. Retire popup | pass | covered by tests |
| 7. Result handling | pass | popup-only errors |
| 8. Reload keeps drafts | pass | hook test |
| 9. Store retireModel with skipErrorHandling | pass | store tests |
| 10. User-facing selectors do not offer retired | pass | LLMSelector, modelOptions, useEditPopup updated |
| AC: npm run check:pre-commit passes | pending-stage-7 | execution evidence only |

Standards: commit-format pass · code-quality na · security pass
