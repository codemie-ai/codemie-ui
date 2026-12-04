# Technical Research

**Task**: Embedding-model changes and full reindex on datasource Edit (EPMCDME-1640 / EPMCDME-16405)  
**Generated**: 2026-11-20  
**Research path**: filesystem  
**Workspace root**: `/home/dmytromelnyk4/work/projects/codemie-dev`  
**Repositories/revisions**: `codemie-ui` (`codemie-ui`, `main` at `b01b5227d`); `codemie-backend` (`codemie-EPMCDME-16405`, `EPMCDME-16405` at `aa2dfe7860`).

---

## 1. Original Context

Task context / requirements: The user requests analysis of Jira EPMCDME-1640, comparison with EPMCDME-16405 materials in the backend repository, and an inventory of datasource types whose edit screens do or do not expose Save & Reindex. They report that changing the embedding model requires `full_reindex=true`, and that Azure DevOps Work Item Edit at `/data-sources/<id>/edit` currently cannot Save & Reindex, making model changes impossible. Determine from code and ticket artifacts whether this is a UI gap, exactly which datasource types are affected, and minimum UI requirements (or state no UI change if that's supported by evidence). Jira lookup: EPMCDME-1640 does not exist / is not visible. Related ticket EPMCDME-16405 exists: “Add embedding_model to remaining knowledge-base update requests (parity with Confluence/SharePoint)” (In Progress, Bug); its description says seven affected types: Jira, Xray, Azure DevOps Wiki, XWiki, Azure DevOps Work Item, Git FAQ, Google; create requests accept `embedding_model`, update request models had dropped it; update_index persists non-empty `embedding_model`; omission leaves stored model unchanged; empty string must not call update_index; File and SharePoint were already supported. The user separately says the required update path needs full_reindex=true. Backend task materials are in `codemie-EPMCDME-16405/docs/superpowers/tasks/2026-11-19-epmcdme-16405-embedding-model-all-datasources/`.

Scoped workspace:
- workspace_root: `/home/dmytromelnyk4/work/projects/codemie-dev`
- repositories (only these; do not broaden):
  1. id `codemie-ui`, path `codemie-ui`, purpose UI behavior/form and reindex action, evidence `codemie-ui/src/pages/dataSources/`, status `affected` (candidate to verify)
  2. id `codemie-backend`, path `codemie-EPMCDME-16405`, purpose read-only API contract and implementation/documentation reference, evidence `codemie-EPMCDME-16405/docs/superpowers/tasks/2026-11-19-epmcdme-16405-embedding-model-all-datasources/` and relevant backend source, status `not_affected` (reference only; reassess if evidence shows backend work is required)

Inspect the relevant existing edit flows, blocked reindex type set, submit wiring, and form type-specific handlers in the UI; compare all datasource types touched by EPMCDME-16405. Enumerate which can submit a full reindex from Edit and which cannot, distinguishing form capability from standalone list/detail reindex actions. Verify branch/revision where possible, note pre-existing dirty files without touching them. Report evidence as `repo-id:path[:line]`; cite both producer and consumer sides for API behavior. Write the report in the required eight-section format. Return only the required digest (<400 words), not the full report.

---

## 2. Codebase Findings

### Existing Implementations

- **Purpose: change the stored model safely.** UI details map `embeddings_model` to the form's `embeddingsModel`; its shared selector edits that value (`codemie-ui:src/pages/dataSources/components/DataSourceForm/utils/mapDetailsToFormValues.ts:42-56`; `codemie-ui:src/pages/dataSources/components/DataSourceForm/IndexTypeField/shared/EmbeddingsModelField.tsx:30-44`). The shared request builder puts `embedding_model` in the PUT body; the store serializes `full_reindex` and `incremental_reindex` as query parameters (`codemie-ui:src/pages/dataSources/components/DataSourceForm/hooks/useCreateIndex.ts:67-80`; `codemie-ui:src/store/dataSources.ts:279-289`). On this backend branch all seven update models accept the field (`codemie-backend:src/codemie/rest_api/models/index.py:1584-1597,1624-1632,1724-1788`); the shared guard rejects a *different, nonempty* model without effective full reindex with 422, and `update_index` stores only truthy models (`codemie-backend:src/codemie/rest_api/routers/index/_common.py:212-230`; `codemie-backend:src/codemie/rest_api/models/index.py:894-926`). Producer → consumer is confirmed for ADO Work Item (`codemie-ui:src/pages/dataSources/components/DataSourceForm/hooks/useCreateIndex.ts:443-453`; `codemie-backend:src/codemie/rest_api/routers/index/kb_azure_devops.py:205-247`), Git FAQ (`codemie-ui:src/pages/dataSources/components/DataSourceForm/hooks/useCreateIndex.ts:216-236`; `codemie-backend:src/codemie/rest_api/routers/index/kb_git_faq.py:142-189`) and Google (`codemie-ui:src/pages/dataSources/components/DataSourceForm/hooks/useCreateIndex.ts:287-297`; `codemie-backend:src/codemie/rest_api/routers/index/kb_google.py:170-215`); backend router tests exercise the same contract for all seven (`codemie-backend:tests/codemie/rest_api/routers/test_index_embedding_model.py:57-115,182-237`).
- **Purpose: submit a full reindex with the edited values.** Edit's local capability predicate excludes ADO Work Item and Git FAQ, but includes the other five, subject to completed/error status (`codemie-ui:src/pages/dataSources/DataSourceEditPage.tsx:54-67`). Save & Reindex calls `DataSourceForm.submitReindex`, which sets `reindexOnEdit=full_reindex` before submitting the current form (`codemie-ui:src/pages/dataSources/DataSourceEditPage.tsx:92-121`; `codemie-ui:src/pages/dataSources/components/DataSourceForm/DataSourceForm.tsx:210-234`). Each of the seven type-specific edit handlers sends through `updateKBIndex` with that flag (`codemie-ui:src/pages/dataSources/components/DataSourceForm/hooks/useCreateIndex.ts:216-236,287-297,330-345,357-453`). Git FAQ alone also triggers full reindex from ordinary Save when *source fields* change; a model-only change does not (`codemie-ui:src/pages/dataSources/components/DataSourceForm/hooks/useCreateIndex.ts:61-65,216-236`).
- **Inventory: Edit `/data-sources/<id>/edit`**, for an editable, completed/failed source (all seven update-model types are in the backend matrix above):

  | Type | Model picker on Edit | Save & Reindex on Edit | Changed-model edit possible? |
  |---|---|---|---|
  | Jira, Xray, Azure DevOps Wiki, XWiki | Yes | Yes | Yes, using Save & Reindex |
  | Azure DevOps Work Item | Yes | **No** | **No**; ordinary Save gets 422 |
  | Git FAQ | Yes | **No** | **Not model-only**; changed source fields can trigger full reindex |
  | Google | **No** (`!index` renders its type fields only on Create) | Yes (`llm_routing_google`) | **No picker on Edit** |

  Picker presence: `codemie-ui:src/pages/dataSources/components/DataSourceForm/DataSourceForm.tsx:541-576,609-700`; Google guard: line 541; type codes: `codemie-ui:src/utils/indexing.ts:36-45,115-135`; button predicate: `codemie-ui:src/pages/dataSources/DataSourceEditPage.tsx:54-67,110-121`. ADO Work Item's picker and Git FAQ's picker are at `codemie-ui:src/pages/dataSources/components/DataSourceForm/IndexTypeField/IndexTypeAzureDevOpsWorkItem.tsx:75` and `codemie-ui:src/pages/dataSources/components/DataSourceForm/IndexTypeField/IndexTypeFaq.tsx:107`.
- **Purpose: reindex the *stored* source separately.** List/details use a *different* full-reindex predicate that **includes** ADO Work Item and Git FAQ, checks WRITE ability and completed/error status (`codemie-ui:src/pages/dataSources/utils/dataSourceUtils.ts:67-87`; `codemie-ui:src/utils/entity.ts:37-39`). Those actions are rendered at `codemie-ui:src/pages/dataSources/components/DataSourceActions.tsx:190-195` and `codemie-ui:src/pages/dataSources/components/DataSourceDetails.tsx:488-498`. ADO Work Item's standalone full-reindex PUT uses stored fields but no new model; Git FAQ calls dedicated `/git_faq/reindex` with only name/project and the backend builds from the stored index (`codemie-ui:src/pages/dataSources/utils/dataSourceUtils.ts:238-251`; `codemie-ui:src/store/dataSources.ts:269-275`; `codemie-backend:src/codemie/rest_api/routers/index/kb_git_faq.py:217-245`). These cannot submit unsaved model changes.
- **Other touched code.** `blockedReindexingIndexTypes` has only File and Provider, not the seven types and not Edit's predicate (`codemie-ui:src/constants/dataSources.ts:42-45`). `EditIndexPopup` shows Create only and is *not* the named Edit page (`codemie-ui:src/pages/dataSources/components/DataSourceForm/EditIndexPopup.tsx:35-80`; `codemie-ui:src/pages/dataSources/DataSourceEditPage.tsx:147-155`).

### Decisions Already in the Code

- Duplicated Edit vs list/detail reindex predicates choose different eligible types; shared capability was possible, reason not found (see Existing Implementations).
- Explicit Save & Reindex, not automatic changed-model reindex; Git FAQ additionally auto-reindexes on changed source configuration. Alternative: auto-reindex on model change; reason not found (see Existing Implementations).
- Google type fields are create-only despite accepting model in its backend PUT. Alternative: render the existing selector on Edit; reason not found (see inventory).
- Jira, Xray, ADO Wiki and ADO Work Item backend guards require `full_reindex && !incremental_reindex` because incremental indexing leaves old vectors; UI Edit's store defaults incremental to false (`codemie-backend:src/codemie/rest_api/routers/index/kb_atlassian.py:309-311,414-415`; `codemie-backend:src/codemie/rest_api/routers/index/kb_azure_devops.py:117-118,233-235`; `codemie-ui:src/store/dataSources.ts:279-287`).

### Task Statements Checked Against the Code

- **Holds, qualified:** a *different, nonempty* model requires an effective full reindex; unchanged/empty/omitted pass, and the four incremental-capable types reject both flags together (`codemie-backend:src/codemie/rest_api/routers/index/_common.py:212-230`; `codemie-backend:tests/codemie/rest_api/routers/test_index_embedding_model.py:182-237`).
- **Holds:** ADO Work Item Edit cannot Save & Reindex (inventory). The seven backend request models now accept `embedding_model` on this branch, not necessarily in a deployed release (Existing Implementations).
- **Contradicted as universal:** an empty string must not *call* `update_index`. Git FAQ/Google skip the call on an empty-only request; Jira/Xray/ADO Wiki/ADO Work Item/XWiki call unconditionally, but persistence ignores the falsy model (`codemie-backend:src/codemie/rest_api/routers/index/kb_git_faq.py:137-139,183-190`; `codemie-backend:src/codemie/rest_api/routers/index/kb_google.py:206-213`; `codemie-backend:src/codemie/rest_api/routers/index/kb_azure_devops.py:238-248`; `codemie-backend:src/codemie/rest_api/models/index.py:925-926`).
- **Holds:** File and SharePoint update requests already carry the field; SharePoint lacks the changed-model guard (out of scope here: `codemie-backend:src/codemie/rest_api/models/index.py:1635-1648,1797-1809`; `codemie-backend:src/codemie/rest_api/routers/index/kb_sharepoint.py:237-279`).
- **Unverified externally:** EPMCDME-1640 issue visibility and EPMCDME-16405 Jira status; the latter's spec exists in the backend checkout (Section 8), but no Jira body/status was independently fetched.

### Consumers of Changed Contracts

- `updateKBIndex` serves all seven edit handlers listed above *plus* list/details standalone dispatches (`codemie-ui:src/pages/dataSources/utils/dataSourceUtils.ts:131-159,174-254`; `codemie-ui:src/pages/dataSources/components/DataSourceDetails.tsx:377-386`; `codemie-ui:src/pages/dataSources/components/DataSourceActions.tsx:142-151`). Only Edit's form sends an altered model. `DataSourceForm.submitReindex` has one caller: Edit (`codemie-ui:src/pages/dataSources/components/DataSourceForm/DataSourceForm.tsx:227-234`; `codemie-ui:src/pages/dataSources/DataSourceEditPage.tsx:98-101`).
- Backend seven PUT models are consumed by their respective routers (Existing Implementations); Git FAQ `/reindex` shares the update schema but ignores the model (`codemie-backend:src/codemie/rest_api/routers/index/kb_git_faq.py:217-245`). Backend parameterized route tests assert persist/422/unchanged/omitted/empty/incremental behavior (`codemie-backend:tests/codemie/rest_api/routers/test_index_embedding_model.py:182-237`).

### Architecture and Layers Affected

- `codemie-ui` **affected**: Edit page/predicate, React form's type-specific rendering, edit handlers, shared Valtio store, list/detail comparison and UI coverage (source references above).
- `codemie-backend` **not_affected**, reference only at `EPMCDME-16405`/`aa2dfe7860`: the seven PUT request schemas, shared guard, handlers and existing router tests implement the required backend contract on this branch (producer/consumer references above). Deployment is not verified.

### Integration Points

- UI details API (`codemie-ui:src/store/dataSources.ts:204-207`) returns an `embeddings_model` field typed at `codemie-ui:src/types/entity/dataSource.ts:231-241`; the form sends `embedding_model` in body and `full_reindex` in URL to the backend PUT (Existing Implementations). Selectable models load via `codemie-ui:src/store/appInfo.ts:507-516`.

### Patterns and Conventions

- React Hook Form/Yup form values and imperative `submit`/`submitReindex` methods (`codemie-ui:src/pages/dataSources/components/DataSourceForm/hooks/useEditPopupForm.ts:245-247,363-390`; `codemie-ui:src/pages/dataSources/components/DataSourceForm/DataSourceForm.tsx:218-234`); the store, not the component, owns HTTP (`codemie-ui:src/store/dataSources.ts:279-289`).

---

## 3. Documentation Findings

### Guides and Architecture Docs

- `codemie-ui:.ai-run/guides/patterns/form-patterns.md` covers RHF/Yup; `codemie-ui:.ai-run/guides/development/api-integration.md` directs API calls through Valtio stores. Named backend documents are in Section 8.

### Architectural Decisions

- Backend spec deliberately excludes UI, acknowledges that frontend behavior was unverified, narrows the empty-string claim, and excludes SharePoint (`codemie-backend:docs/superpowers/tasks/2026-11-19-epmcdme-16405-embedding-model-all-datasources/spec.md:64-83,99-105`).

### Derived Conventions

- Shared base request fields + per-type edit builders + one store PUT method; query flags are distinct from request-body fields (Section 2).

---

## 4. Testing Landscape

### Existing Coverage

- UI standalone XWiki/Git FAQ capability/dispatch (`codemie-ui:src/pages/dataSources/utils/__tests__/dataSourceUtils.test.ts:47-102`) and File multipart full-reindex URL (`codemie-ui:src/store/__tests__/dataSources.test.ts:46-74`). Backend seven-type parametrized router matrix (`codemie-backend:tests/codemie/rest_api/routers/test_index_embedding_model.py:57-115,182-255`) and model fields (`codemie-backend:tests/codemie/rest_api/models/test_index_models.py:302-305`).

### Testing Framework and Patterns

- UI Vitest/Testing Library (`codemie-ui:package.json:13-18,105-107,145`); backend pytest/FastAPI TestClient with mock patching (`codemie-backend:tests/codemie/rest_api/routers/test_index_embedding_model.py:20-30,118-162`).

### Coverage Gaps

- No Edit-page seven-type action matrix, Google edit-picker or form model + full-reindex PUT test found in `codemie-ui:src/pages/dataSources/__tests__/`, `codemie-ui:src/pages/dataSources/components/DataSourceForm/__tests__/`, or `codemie-ui:src/store/__tests__/dataSources.test.ts`; standalone reindex tests do not cover unsaved model values.

---

## 5. Configuration and Environment

### Environment Variables

- No edit/model-specific env toggle found in `codemie-ui:src/pages/dataSources/` or the cited backend handlers; model choices come from `codemie-ui:src/store/appInfo.ts:507-516`.

### Configuration Files

- Edit's eligibility is code, not config (`codemie-ui:src/pages/dataSources/DataSourceEditPage.tsx:54-67`); File/Provider scheduling exclusion lives separately in `codemie-ui:src/constants/dataSources.ts:42-45`.

### Feature Flags and Deployment Concerns

- No relevant feature flag found. Backend source is a feature branch, UI source is `main`, so this is not evidence of deployment. Pre-existing dirty state: untracked `codemie-ui:docs/stories/2026-11-20-datasource-model-reindex/` contained run state; `codemie-backend:config/llms/llm-azure-config.yaml` was modified. Neither was touched outside the required report.

---

## 6. Risk Indicators

- **Speculative — minimum UI scope:** expose Edit Save & Reindex for ADO Work Item/Git FAQ and Google's existing model picker on Edit. Existing backend PUT contracts and UI submit wiring suffice *if* the backend revision is deployed (Section 2).
- **Speculative — Save UX:** ordinary Save of a changed model gets 422 (except Git FAQ when source fields also change). Decide whether to explain/disable ordinary Save or auto-reindex; currently neither is implemented (Section 2).
- **Speculative — status/rights:** preserve completed/failed and WRITE-ability limits. Edit and list/detail predicates differ (Section 2).
- Standalone reindex consumes stored, not unsaved, fields; it cannot substitute for a changed-model edit (Section 2).
- `submitReindex` leaves `reindexOnEdit` set after failure; subsequent ordinary Save may reindex (`codemie-ui:src/pages/dataSources/components/DataSourceForm/DataSourceForm.tsx:218-225`).
- Backend deployment/Jira EPMCDME-1640 are unverified; empty-string no-call claim is false for five handlers. Tests/gates not run (read-only).

---

## 7. Summary for Complexity Assessment

`codemie-ui` is affected; `codemie-backend` is a not_affected feature-branch contract reference. Jira, Xray, ADO Wiki and XWiki have picker plus Save & Reindex; ADO Work Item and Git FAQ lack that Edit action; Google has the action but hides its picker on Edit. The UI form/store already send model and flag together; seven backend PUTs accept them on this branch. Standalone reindex cannot apply unsaved edits.

Existing handlers/store cover submission; the observed UI gaps are Edit eligibility and Google rendering. Backend matrix tests exist; UI changed-model edit tests do not. Risks: deployment mismatch, ordinary Save UX, duplicated predicates and sticky `reindexOnEdit`.

---

## 8. External References

- `codemie-backend:docs/superpowers/tasks/2026-11-19-epmcdme-16405-embedding-model-all-datasources/spec.md:1-29,62-83,99-105` — resolved: seven types; changed model requires effective full reindex; four incremental-first exceptions; Git FAQ `/reindex` ignores field; File/SharePoint unchanged; UI excluded as unverified. Empty-only requests skip `update_index` only on Git FAQ/Google.
- `codemie-backend:docs/superpowers/tasks/2026-11-19-epmcdme-16405-embedding-model-all-datasources/plan.md:1-27` — resolved: shared pre-write guard and seven fields, verified against backend source/tests (Section 2).
- `codemie-backend:docs/superpowers/tasks/2026-11-19-epmcdme-16405-embedding-model-all-datasources/technical-analysis.md:78-95,168-180` — resolved: backend-only research left UI behavior unverified; Section 2 resolves it.
- Jira EPMCDME-1640/16405 issues — not independently accessible from scoped workspace; statuses provided in task context.
