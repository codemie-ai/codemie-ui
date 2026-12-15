# Technical Research

**Task**: assistants git toolkit rename
**Generated**: 2026-09-07T00:00:00+03:00
**Research path**: filesystem

---

## 1. Original Context

Continue EPMCDME-14672 through the sdlc-standard flow. Review the latest six commits on the current branch: they add Git repository rename-conflict detection for an existing assistant, preview affected tool renames via the API, and show a confirmation warning when switching between a data source and toolkit repository. The implementation must cover repository URL added/changed/cleared cases, selected Git tools, normalized equivalent URLs, preview-request failure behavior, confirmation accept/decline behavior, toolkit state preservation, and existing AssistantForm save/missing-integration flows. The six commits already contain the implementation and unit tests; research the actual code and identify risks, current test/architecture patterns, and what remains to validate or fix before handoff.

---

## 2. Codebase Findings

### Existing Implementations

- `src/pages/assistants/utils/checkForRenameConflict.ts` defines `RenameCandidate`, `RenamePair`, URL normalization, Git toolkit lookup, Code-context lookup, and the three detected transitions: URL change, Code data source to repository, and repository to Code data source. It uses the selected form Git tool names.
- `src/store/assistants.ts:1070` exposes `previewGitRename`, posts to `v1/assistants/git/rename-preview`, maps snake_case response fields, and shows a fail-open error toast.
- `src/pages/assistants/hooks/useRenameConflictCheck.ts` bridges the asynchronous preview to a user decision, filters unchanged pairs, blocks concurrent checks, and resolves accept/decline.
- `src/pages/assistants/components/AssistantForm/AssistantForm.tsx` invokes the check before missing-integration submission, restores saved toolkits on decline, and renders `ConfirmationModal`.
- Existing page entry points are `NewAssistantPage.tsx`, `EditAssistantPage.tsx`, and chat configuration's `ChatConfigAssistantForm.tsx`; the latter renders `AssistantForm` with the selected assistant.

### Architecture and Layers Affected

The presentation layer is `AssistantForm` and the shared `ConfirmationModal`. Domain/pure transformation logic is a feature utility and hook under `src/pages/assistants`. API orchestration is a named function in the Valtio assistant store, using the repository's single fetch client. Types are local to the utility plus existing assistant entity types.

### Integration Points

The form's `prepareFormData()` feeds `values.toolkits` into the check, then into `useMissingIntegrationsModal`. The store calls `src/utils/api.ts`; the API client is configured for runtime/build-time public API URLs and supports `skipErrorHandling`. Existing assistant save callbacks remain in the page/chat parents.

### Patterns and Conventions

The repository uses React hooks, Valtio stores, feature-collocated tests, `useSnapshot` for store reads, native `Response.json()`, Tailwind classes, and the shared `Popup`-based confirmation modal. API calls and toasts are normally store-owned.

---

## 3. Documentation Findings

### Guides and Architecture Docs

- `.ai-run/guides/architecture/architecture.md` documents Pages → Store → API layering, store-owned business logic, and the custom fetch client.
- `.ai-run/guides/development/api-integration.md` documents `api.post`, `Response.json()`, `skipErrorHandling`, and store API ownership.
- `.ai-run/guides/development/error-handling-patterns.md` documents store toasts and graceful degradation.
- `.ai-run/guides/testing/testing-patterns.md` documents Vitest/React Testing Library, co-located unit tests, AAA, mocks, cleanup, and async assertions.

### Architectural Decisions

No ADR or inline decision specific to Git rename previews was found. The implementation follows the documented store/API boundary, with the preview function exported from the store module rather than added to the proxy state.

### Derived Conventions

Assistant form behavior is tested with isolated module mocks; API/store contracts are tested separately. Modal decisions are represented as promises and resolved by callbacks.

---

## 4. Testing Landscape

### Existing Coverage

- `src/pages/assistants/utils/__tests__/checkForRenameConflict.test.ts` covers URL change, equivalent normalized URLs, new assistant, non-Git toolkits, absent/new Git toolkit, URL addition with Code context, URL clearing, and no selected tools.
- `src/pages/assistants/hooks/__tests__/useRenameConflictCheck.test.ts` covers immediate success, accept, decline, and concurrent checks.
- `src/store/__tests__/assistants.renamePreview.test.ts` covers request payload/response mapping and store-level fail-open toast.
- `src/pages/assistants/components/AssistantForm/__tests__/AssistantForm.test.tsx` covers modal blocking, decline restoration, accept continuation, unchanged/new assistant paths, and preview failure fall-through.
- Existing assistant page and chat configuration suites provide surrounding integration patterns, but no rename-specific integration suite was added.

### Testing Framework and Patterns

Vitest 1.6.1 has `unit` and `integration` projects. Unit setup mocks `@/utils/api`; integration tests use real Valtio and `mockAPI`. The new form tests use `render`, `fireEvent`, `waitFor`, `cleanup`, and a mocked leaf `@/store/assistants` module.

### Coverage Gaps

There is no browser/API integration coverage for the new endpoint or the full page save flow. Form tests do not exercise the actual missing-integrations modal branches after accept, or interaction between rename decline and a later validation retry. URL normalization is intentionally narrow (trim, trailing slash, `.git`, case), with no tests for alternate Git URL spellings.

---

## 5. Configuration and Environment

### Environment Variables

No rename-specific environment variables were found. The API base URL comes from `window._env_.VITE_API_URL` or `import.meta.env.VITE_API_URL` in `src/utils/api.ts`.

### Configuration Files

`package.json` declares `typecheck`, `lint`, `test:unit`, and `test:integration`. `vitest.workspace.ts` selects the two test projects. No feature flag or configuration entry references rename previews.

### Feature Flags and Deployment Concerns

No feature flag, deployment manifest, Dockerfile, or secret-specific behavior is coupled to this client change. The backend endpoint contract is external to this repository.

---

## 6. Risk Indicators

- Speculative: `detectRenameCases` submits only `candidates[0]`; this is safe while the detector emits at most one candidate, but multi-context/multi-Git support would require an explicit contract.
- `findCodeContextName` selects the first `ContextType.CODE`; multiple code contexts could produce an ambiguous switch warning.
- `normalizeRepoUrl` does not canonicalize SSH/scp URLs, default ports, or provider-specific aliases; equivalent repository URLs outside the covered forms may warn or fail to warn.
- `previewGitRename` catches all failures and returns an empty result after a toast; this is deliberate fail-open behavior and must remain compatible with save/missing-integration UX.
- `AssistantForm` restores `assistant?.toolkits` on decline; the form's state is initialized from the new `toolkits` prop, but production callers currently rely on the assistant value, so this needs validation for chat/configuration and clone/template flows.
- The tests are unit-heavy and use long async waits; no end-to-end or real API contract check validates the response shape or modal accessibility in the rendered application.

---

## 7. Summary for Complexity Assessment

The change spans one assistant utility, one assistant hook, the assistant Valtio store's API boundary, and the shared AssistantForm/confirmation-modal presentation path. Existing page and chat entry points continue to own save callbacks; the form inserts the preview before the established missing-integration submit pipeline. The implementation is localized and follows the documented Component → Store → API flow, with no new dependency, route, flag, schema, or deployment surface.

Technical novelty is the promise-based UI decision bridge and the cross-state comparison between saved Code context and Git toolkit repository configuration. Unit coverage is broad for the stated detection cases and accept/decline behavior, but the current branch lacks integration/browser validation of the real endpoint, full AssistantForm missing-integration continuation, and production callers' state restoration. Before handoff, run the required reinstall-backed typecheck/lint and focused/unit/integration suites, then verify the backend contract and the rendered modal/save behavior against the actual chat and edit flows.

---

## 8. External References

`/Users/viktarpapou/.codex/codemie/home/plugins/cache/sdlc-factory/sdlc-factory/0.8.5/agents/tech-analyst-filesystem.md` — resolved. It requires filesystem-only research, the exact eight-section artifact structure, a filesystem research marker, and a digest containing layers, risk count, external-reference status, analysis path, and verbatim Sections 7/8/6 content under 400 words.
