# Technical Research

**Task**: assistant toolkit git-integration form assistant-details
**Generated**: 2026-09-02T13:40:00Z
**Research path**: filesystem (codegraph unavailable)

---

## 1. Original Context

EPMCDME-14660 (Frontend) Git toolkit: repository fields in the assistant form.

Add a "Repository URL" field (plus optional "Branch") to the Git toolkit's settings in the assistant form, pass them through the assistant create/update DTO, and show which repository the Git tools currently act on in the assistant details. Provider (GitHub/GitLab/Bitbucket) is derived on the backend, not FE. Normalize URL (trim, strip trailing slash, empty->absent) before saving and before saved-vs-form comparison. Fields must be visible for the Git toolkit even with no Git integration pinned. Pre-populate on edit. Assistant details: toolkit repository wins over Code data source when both present; otherwise show data source. Existing data-source-only assistants must keep working unchanged. FE develops against mocks until backend ticket merges (out of scope: backend model/provider-detection/credentials, rename-warning flow, URL validation/error texts, multi-repo).

Full acceptance criteria and dev-doc excerpts were retrieved from Jira (EPMCDME-14660, parent EPMCDME-14345) and are captured in the conversation; key implementation pointers from the attached dev-doc (`14461-frontend-git-toolkit-repository.md`) were used to seed this research, then verified/corrected against the live codebase below.

---

## 2. Codebase Findings

### Existing Implementations

- `src/pages/assistants/components/AssistantForm/components/Toolkits/Toolkit.tsx` — right-column "Integrations" panel conditional at lines 262–297: `toolkit.settings_config && selectedToolkit && !toolkit.is_external`. `selectedToolkit` (lines 76-78) = "toolkit has been added to the assistant" (NOT "has a pinned integration") — this conditional already satisfies "fields visible with no Git integration pinned" if the new Git block is gated additionally on `toolkit.toolkit === TOOLKITS.Git`. `ToolkitProps` interface at lines 34-57 needs a new **optional** prop (e.g. `updateGitToolkitRepositorySettings?: (toolkit: AssistantToolkit, repository_url?: string, branch?: string) => void`) — must be optional or `ExternalToolsSection.tsx` and the toolkit test files (minimal `baseProps`) break.
- `src/pages/assistants/components/AssistantForm/components/Toolkits/ToolsConfiguration.tsx` — `toolkitRenderProps` (`useMemo`, lines 189-221) is the wiring hub spreading `updateToolkitSetting`, `updateToolkitAutoLookup`, etc. into `Toolkit`. Add `updateGitToolkitRepositorySettings` (from `useToolkitSelection`, lines 127-135) here + to the memo dep array.
- `src/pages/assistants/components/AssistantForm/AssistantForm.tsx` — `toolkits` state at line 232: `useState<AssistantToolkit[]>(assistant?.toolkits ?? [])`, independent of RHF `defaultValues` (lines 284-299). `prepareFormData()` (lines 320-363) merges `toolkits` state into submitted values (line 324). `useUnsavedChanges` (lines 365-369) uses `compareFormData` as comparator — this is the "saved-vs-form comparison" the ticket references, and it flows through `normalizeToolkitsForComparison` (see below), which currently has no repository/branch normalization. No changes expected to `AssistantForm.tsx` itself, but the comparison utility it depends on (below) does need changes — contradicts the dev-doc's "no changes expected" framing for that dependency.
- `src/hooks/useToolkitSelection.ts` — `updateToolkitSetting` (lines 141-156) is the exact pattern to replicate: find `existingToolkit` in `selectedToolkits`, guard `if (existingToolkit)`, `onToolkitsChange(selectedToolkits.map(tk => tk.toolkit === toolkit.toolkit ? {...tk, ...fields} : tk))`. The auto-lookup machinery (`SettingUpdateOptions`/`recordedAutoLookup`) is unrelated — repository/branch is plain author-set data, no auto-lookup semantics.
- `src/store/utils/assistants.ts` — `transformAssistantToCreateDTO` (lines 19-91); `toolkits` map at lines 40-60 builds DTO shape (`toolkit`, `tools[]`, `label`, `settings_config`, `settings`, `auto_credentials_lookup`, `is_external`). **No `repository_url`/`branch` field exists yet** — must be added here, normalized (trim/strip-trailing-slash/empty→absent) at this exact boundary.
- `src/types/entity/assistant.ts` — `AssistantToolkit` interface at **lines 223-232** (dev-doc's cited "436-443" is stale/wrong) and `ToolKitDetails` at **lines 439-446**. Neither has `repository_url`/`branch` today. `ToolDetails` (429-436) is tool-level, not needed (ticket is toolkit-level only). `CreateAssistantDto.toolkits?: ToolKitDetails[]` starts at line 449.
- `src/pages/assistants/components/AssistantDetails/components/AssistantDetailsMainSections.tsx` — **read in full; contradicts dev-doc's implicit assumption.** Currently shows only About/ConversationStarters/SystemInstructions/PromptVariables/UserMapping. There is **no existing display of "which repository Git tools act on"** anywhere in this file — this part of the ticket is fully greenfield, not an extension of an existing section.
- `src/pages/assistants/components/AssistantDetails/AssistantDetails.tsx` / `AssistantDetailsEmbedded.tsx` — both compose `AssistantDetailsMainSections` + `AssistantDetailsSidebarSections`; new display logic added to `AssistantDetailsMainSections` (or a sub-component it renders) reaches both the full details page and the embedded workflow side-panel automatically.
- `src/pages/assistants/components/AssistantDetails/components/AssistantDetailsSidebarSections.tsx` — shows `assistant.context` (Code data source attachments) under `SidebarTags label="Additional datasource context"` (lines 135-147, 242-246) using `SOURCE_ICONS[ContextType.CODE]`; also renders `ToolkitsViewList` (line 262) for "TOOLS & CAPABILITIES" — a read-only pill list with no per-toolkit settings/repository display (see `ToolkitsViewList.tsx`).
- **How the Code-data-source repository is represented today**: `AssistantContext { name, context_type: ContextType.CODE, id }` on the assistant carries **no `link`/URL** — only a name/id pointer. The actual repo URL lives on `DataSource.link: string | null` (`src/types/entity/dataSource.ts:179`), populated from `git_url` at data-source creation (`src/pages/dataSources/components/DataSourceForm/hooks/useCreateIndex.ts:92-93`). To compare "toolkit repository vs data-source repository" in `AssistantDetailsMainSections.tsx`, the details code must additionally resolve the `DataSource` by id (via `dataSourceStore`, e.g. `findDatasourceID` at `src/store/dataSources.ts:741`, plus a detail fetch) to read `.link` — **no single "get-by-id → link" helper currently exists**; this is a new integration point to build or extend.
- `src/pages/assistants/utils/normalizeToolkitsForComparison.ts` — **not named in the dev-doc, highly relevant.** Used by `compareFormData.ts` for the unsaved-changes comparator. Currently maps each toolkit to `{ toolkit, settings: normalizeSettingValue(...), tools: [...] }` — no repository/branch. Must be extended to normalize the new field(s) (trim + strip trailing slash + empty→undefined) so equivalent URLs compare equal and legacy toolkits without the field don't spuriously appear "changed."
- `src/pages/assistants/utils/compareFormData.ts` — top-level `compareFormData` (lines 55-86) calls `normalizeToolkitsForComparison` on both `initial.toolkits` and `current.toolkits` before `isEqual`.
- `src/utils/toolkit.ts` — general toolkit-shape helpers (`extractToolkitSettings`, `isAutoLookupEnabled`, etc.); a natural home for a new `normalizeRepositoryUrl` helper, or a small dedicated util module.
- `src/utils/settings.ts:165-177` — `getCredentialType(name)`: toolkit label `'Git'` falls through to `type.toLowerCase()` = `'git'` — confirms `settings['git']` is the credential-type key already used for the Git integration picker; unrelated to but adjacent to the new fields.
- `src/constants/assistants.ts` — `TOOLKITS.Git = 'Git'` (line 74), `ToolkitType` (line 190). No FE provider enum (GitHub/GitLab/Bitbucket) exists — consistent with "provider derived on backend."
- `src/components/form/Input/Input.tsx` — plain controlled `Input` (label/error/value/onChange/onBlur) is the component to use for the new fields; `src/pages/assistants/components/AssistantForm/components/AssistantSetup/LogoUrlInputField.tsx` is the closest existing precedent (small presentational field wrapping `Input`, no RHF `control` dependency).
- **No existing reusable URL-normalization helper** anywhere under `src/` (searched `trim`, `trailing slash`, `normalizeUrl`, `stripTrailingSlash`) — the only `normalizeUrl` hit is an unrelated test-mock helper in `src/setupTests.tsx:161` for mocked fetch URLs. A new small pure function must be written and reused in: (a) `assistants.ts` DTO transform, (b) `normalizeToolkitsForComparison.ts`, (c) the details-view repository/data-source comparison.
- `src/pages/assistants/components/AssistantForm/components/Toolkits/ExternalToolsSection.tsx` — builds its own `toolkitProps` (no `updateToolkitAutoLookup`/`updateGitToolkitRepositorySettings`), renders `<Toolkit toolkit={tk} {...toolkitProps} searchQuery={search} />` (line 150). Confirms the new `Toolkit` prop must stay optional — Git is not external so this path is unaffected functionally, but must not break type-checking.

### Architecture and Layers Affected

- **Types layer**: `src/types/entity/assistant.ts` (`AssistantToolkit`, `ToolKitDetails`).
- **State/hooks layer**: `src/hooks/useToolkitSelection.ts` (new updater), `src/pages/assistants/utils/normalizeToolkitsForComparison.ts` (comparison normalization).
- **Form UI layer**: `Toolkit.tsx` (new fields), `ToolsConfiguration.tsx` (wiring).
- **DTO/transform layer**: `src/store/utils/assistants.ts` (`transformAssistantToCreateDTO`).
- **Details/read view layer**: `AssistantDetailsMainSections.tsx` (new greenfield section), `src/store/dataSources.ts` (new/extended data-source-by-id lookup for `.link`).
- **Util layer**: new `normalizeRepositoryUrl` helper (likely `src/utils/toolkit.ts` or a new small module), reused across DTO transform, comparison, and details view.

### Integration Points

- `useToolkitSelection` ↔ `ToolsConfiguration.tsx` ↔ `Toolkit.tsx` (form-side state flow).
- `AssistantForm.tsx` → `prepareFormData` → `transformAssistantToCreateDTO` (submit-side DTO flow).
- `compareFormData.ts` → `normalizeToolkitsForComparison.ts` (unsaved-changes detection).
- `AssistantDetailsMainSections.tsx` → `dataSourceStore` (new lookup needed to read a Code data source's `.link` for the "toolkit wins over data source" comparison).
- `types/entity/assistant.ts` is imported by essentially every file above — the type extension is the root dependency all other layers build on.

### Patterns and Conventions

- Toolkit-level mutations always go through `useToolkitSelection`'s updater-family functions, keyed by `toolkit.toolkit === toolkit.toolkit` (never array index).
- Any toolkit shape change must be threaded through exactly **three** places to avoid regressions: (1) `AssistantToolkit`/`ToolKitDetails` type defs, (2) `transformAssistantToCreateDTO`'s toolkit map, (3) `normalizeToolkitsForComparison`. Missing (3) is how "existing data-source-only assistants must keep working unchanged" regressions happen — e.g. an `undefined` vs `''` mismatch on legacy toolkits would falsely trigger the unsaved-changes prompt on load.
- `.ai-run/guides/patterns/form-patterns.md`: standard RHF `Controller` + `Input`/`Textarea` + Yup schema pattern — but the toolkits sub-tree is explicitly **not** RHF-managed (plain `useState` + prop-drilled updaters). New fields should follow the *existing toolkit-settings pattern* (updater via `useToolkitSelection`, presentational `Input` leaf per `LogoUrlInputField.tsx`), not try to wire an RHF `Controller` into the toolkits array.
- New optional props on `Toolkit.tsx` must stay optional to not break `ExternalToolsSection.tsx` and existing minimal-`baseProps` tests.

---

## 3. Documentation Findings

### Guides and Architecture Docs

- `.ai-run/guides/patterns/form-patterns.md` — form conventions (see above; tension noted between guide's RHF assumption and toolkits' actual non-RHF state).
- `.ai-run/guides/testing/testing-patterns.md` — Vitest + RTL conventions (see Testing Landscape).
- `.ai-run/guides/patterns/custom-hooks.md`, `component-patterns.md`, `state-management.md`, `code-organization.md` — present, not deeply read; worth a pass if the repository logic grows beyond a simple prop-drilled updater.

### Architectural Decisions

- None found specific to Git toolkit or repository fields (no ADR/DECISION/HACK markers in CHANGELOG.md or the touched files).

### Derived Conventions

- Three-place toolkit-shape-change rule (type / DTO transform / comparison normalization) — derived from code, not documented anywhere; the single biggest risk of missing a spot.

---

## 4. Testing Landscape

### Existing Coverage

- `Toolkit.tsx`: `__tests__/ToolkitAutoLookup.test.tsx`, `__tests__/ToolkitSharePointIntegration.test.tsx` — RTL pattern with `baseProps` + `vi.mock('../../../../ToolkitIcon', ...)`; good template for a new `ToolkitGitRepository.test.tsx`.
- `transformAssistantToCreateDTO`: `src/store/utils/__tests__/assistants.test.ts` — `describe` block per field (`hedging_config`, `skill_ids`, etc.) with a shared `baseAssistant` fixture; new repository/branch DTO tests should follow this shape.
- `compareFormData`: `src/pages/assistants/utils/__tests__/compareFormData.test.ts` exists.
- `AssistantDetailsSidebarSections.test.tsx` exists.

### Testing Framework and Patterns

- Vitest (workspace projects `unit` + `integration`), React Testing Library, `@testing-library/user-event`. `*.test.tsx` for isolated unit tests, `*.integration.test.tsx` for store+API+UI chain tests via `renderPage`/`mockAPI`/`navigate` from `@/test-utils/integration`. `afterEach(cleanup)` required; `vi.mock()` must be module-level.

### Coverage Gaps

- **No test file for `normalizeToolkitsForComparison.ts` directly** — only covered indirectly via `compareFormData.test.ts`.
- **No `__tests__` coverage at all for `AssistantDetailsMainSections.tsx`** — the exact file the ticket needs a new greenfield section in.
- No existing FE mock/fixture for a Git toolkit carrying `repository_url`/`branch` — greenfield; `mock-server/db.json`'s Git credential config (line ~16671) is for the integration/credential picker, not this feature.

---

## 5. Configuration and Environment

### Environment Variables

- None relevant found.

### Configuration Files

- `mock-server/db.json` has generic Git/GitHub credential-config schemas (for the Integration picker) — useful shape reference only, not directly reusable for the new toolkit-level fields.

### Feature Flags and Deployment Concerns

- No existing flag for this feature; `useFeatureFlag`/`useMcpEnabled` (`@/hooks/useFeatureFlags`) is the established pattern if a flag becomes needed (ticket doesn't call for one). No CI/deploy config references found — pure frontend-code change.

---

## 6. Risk Indicators

- **Stale line numbers in the source dev-doc** (`AssistantToolkit`/`ToolKitDetails` cited at 436-443, actually 223-232 / 439-446) — plan must be written from verified current locations, not the dev-doc's offsets.
- **`AssistantDetailsMainSections.tsx` display requirement is fully greenfield**, not an extension of existing UI — no prior pattern in that file to copy; needs its own small section/component.
- **Resolving the Code data source's `.link` for the "toolkit wins" comparison requires a new store lookup** (assistant's `AssistantContext` doesn't carry the URL) — this is the least-well-precedented piece of the whole ticket and the most likely place for scope creep or an incorrect shortcut (e.g. comparing by name instead of by resolved link).
- **Missing the `normalizeToolkitsForComparison.ts` update is a silent regression risk**: legacy assistants without the new fields could spuriously show "unsaved changes" on open if `undefined` vs `''` isn't normalized consistently — directly threatens the "existing assistants ... keep working unchanged" acceptance criterion.
- **No existing URL-normalization helper** — must be written fresh and deliberately reused in all three call sites (DTO transform, comparison normalization, details view) rather than duplicated ad hoc.
- **Zero existing test coverage for `AssistantDetailsMainSections.tsx`** and for `normalizeToolkitsForComparison.ts` directly — new tests here have no in-file precedent to mirror (must borrow patterns from sibling files instead).
- **Field naming**: ticket/dev-doc specify `repository_url` (not `repository`) and `branch` on the toolkit contract — must be used consistently across type, DTO, hook, and normalization to match the (separately in-flight) backend contract.

---

## 7. Summary for Complexity Assessment

This is a self-contained frontend-only change spanning six layers (types, hook/state, form UI, DTO transform, comparison-normalization util, and details/read view), touching ~7 existing files plus 1-2 new small files (a URL-normalization helper, and likely a new details sub-component). Five of the six layers follow strong, well-precedented existing patterns (`updateToolkitSetting` for the hook, `LogoUrlInputField.tsx` for the field UI, the `describe`-per-field convention for DTO tests, `ToolkitAutoLookup.test.tsx` for component tests) — technical novelty there is low.

The outlier is the assistant-details "active repository" display: it is fully greenfield (no existing section to extend) and requires a new integration point to resolve a Code data source's `.link` by id, since the assistant payload itself doesn't carry it — this is the one piece of genuine design work in the ticket, not just pattern-following. The second risk cluster is around the largely-undocumented "three-place toolkit-shape-change rule" (type / DTO / comparison-normalization); missing the comparison-normalization update is the most likely way to silently regress the "existing data-source-only assistants keep working unchanged" acceptance criterion, and it has zero direct test coverage today to catch a mistake.

Overall: moderate-low complexity, bounded file surface, one genuinely novel sub-problem (details-view data-source resolution), and one non-obvious regression trap (comparison normalization) that the plan must call out explicitly as its own task with its own test.
