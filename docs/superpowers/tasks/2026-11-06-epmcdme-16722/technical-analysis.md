# Technical Research

**Task**: workflow execution status badges polling
**Generated**: 2026-11-06
**Research path**: codegraph

---

## 1. Original Context

$sdlc-factory:sdlc-light https://jiraeu.epam.com/browse/EPMCDME-16722 скил продукт овнер делался тут плюс есть уже мр на EPMCDME-16727 EPMCDME-16720 и EPMCDME-16721

Approved PO story, adopted as task context verbatim:

---
schema_version: 1
id: workflow-recovery-statuses-ui
parent: workflow-recovery-statuses
repository: codemie-ui
depends_on: [workflow-recovery-statuses-backend]
---
# Execution statuses RECOVERING and NEEDS_TRIAGE — UI — Story

**Date**: 2026-11-02
**Status**: Approved
**Ticket**: EPMCDME-16722
**Parent**: ../../story.md

---

## Context

- Design source: the spec of 2026-10-26 (`FR-20261015-001-recoverable-workflow-execution-spec.md`, cited as a whole). The spec fixes the design; this story does not change it. Parent: `../../story.md` (decisions D1–D16 apply).
- The UI keeps status in a string type, a constants map with a final-status list, and a badge map. AUTHENTICATION_REQUIRED is the precedent in all three.
- The UI has no execution-status filter control. The final-status list decides polling and the Abort button.
- Existing tests run over the final-status list, so a change to that list changes test cases (D11: the list is not changed).

---

## Complexity

**Size**: S (12/36) · **Recommended flow**: sdlc-light

Three UI files with an AUTHENTICATION_REQUIRED precedent, plus a check of every badge-map reader.

---

## Story

**As a** platform operator, **I want** the UI to know the execution statuses RECOVERING and NEEDS_TRIAGE and to show a badge for each, **so that** I can see which execution waits for recovery or for my decision.

---

## Background

The UI shows execution status in the executions list and in the execution info popup, with a badge from one badge map. A status missing in that map gives an empty badge.

---

## Acceptance Criteria

- [ ] Given an execution with the status RECOVERING (or NEEDS_TRIAGE), when the workflow executions list and the execution info popup show it, then each shows a status badge, not an empty one.
- [ ] Given the UI source, when the type check runs, then the execution status type and the status constants include RECOVERING and NEEDS_TRIAGE, and the existing statuses and badges are unchanged.
- [ ] Given an execution with the status RECOVERING or NEEDS_TRIAGE, when the UI decides about polling and the Abort button, then it behaves as for a running execution, because the final-status list is not changed.
- [ ] Given an execution with any of the existing statuses, when the UI shows it, then its badge and behaviour are unchanged.

---

## Out of Scope

- Who sets the statuses and when (the later recovery tasks, EPMCDME-16783 takeover to EPMCDME-16811 NEEDS_TRIAGE operator actions); operator actions (EPMCDME-16811 NEEDS_TRIAGE operator actions).
- The feature flag `features:workflowRecovery` (a later story adds it, D10).
- A new execution-status filter control.
- The UI final-status decision (polling, Abort button) for the new statuses belongs to EPMCDME-16811 NEEDS_TRIAGE operator actions (D14).

---

## Decisions

- D11: Badges and types only; the final-status list is not changed; no new filter control — user (parent D11)
- D12: Style follows precedent: RECOVERING like INTERRUPTED ('pending'), NEEDS_TRIAGE like AUTHENTICATION_REQUIRED ('warning') — proposed by PO (parent D12)
- D14: EPMCDME-16811 NEEDS_TRIAGE operator actions decides the final-status question — user (parent D14)
- D9: String values equal the names — user (parent D9)

---

## Open Questions

- None


---

## 2. Codebase Findings

### Existing Implementations

**Show execution status**
- `src/types/entity/workflow.ts:69-76,90-97,116-123`: one string union is used for both overall execution and execution-state statuses. Neither new value exists. `src/types/entity/conversation.ts:190,323` also uses it for chat execution status.
- `src/constants/workflows.ts:18-33`: `WORKFLOW_STATUSES` maps names to wire strings; `WORKFLOW_FINAL_STATUSES` contains Succeeded, Aborted, Failed, Interrupted and AUTHENTICATION_REQUIRED. Neither new value is present.
- `src/pages/workflows/constants.ts:16-25`: `WORKFLOW_STATUS_BADGE_MAPPING` maps Interrupted to `pending`, AUTHENTICATION_REQUIRED and both Aborted spellings to `warning`; neither new value is mapped.
- `src/pages/workflows/details/WorkflowExecutions/WorkflowExecutionsListItem.tsx:83-89` and `src/pages/workflows/details/WorkflowExecutionInfoPopup.tsx:71-76` index the map directly, passing wire status as text. `src/pages/workflows/components/WorkflowExecutionsTable.tsx:89-95` uses the same map with `pending` fallback. `src/pages/workflows/details/WorkflowDrawer/WorkflowDrawerList/WorkflowDrawerListItem.tsx:58-64,87-112` uses the same map for state icons and only prints explicit text for a subset of existing statuses.
- `src/components/StatusBadge.tsx:38-86` dereferences `statusStyles[status]` without a missing-status guard; an unmapped value can fail rendering, not merely give an empty badge. `src/components/StatusIndicator.tsx:44-50,71-82` similarly uses the map value to render an icon with no missing-icon fallback. `src/components/StatusBadge/StatusBadge.tsx:20-29,37-70` is a separate sibling implementation; both badge styles provide pending/warning variants.

**Refresh status and offer abort**
- `src/pages/workflows/details/hooks/useWorkflowData.ts:42-67` polls the selected execution every 4 seconds while non-final; final executions with unsettled cost get at most 75 extra polls. `src/pages/workflows/details/hooks/useExecutionStates.ts:87-121` polls states at 4 seconds and refetches on non-final → final transition.
- `src/pages/workflows/details/WorkflowExecutions/WorkflowExecutions.tsx:42-53` polls the list if any other execution is non-final; `src/store/workflowExecutions.ts:240-250,293-325,558-572` uses REST and refreshes pages containing non-final executions. `src/pages/workflows/details/WorkflowExecutionHeader.tsx:61-78` shows Abort for any non-final execution.
- Sibling chat path differs: `src/pages/chat/hooks/useWorkflowExecutionPoll.ts:56-71,90-96` polls only literal `In Progress`, not every non-final status. `src/utils/chatHelpers.ts:105-106` similarly identifies active turns by equality to RUNNING; `src/pages/chat/components/ChatHistory/ChatAiMessage/ChatAiMessage.tsx:181-194` separately combines final-list and RUNNING checks for restore-failure display.

**Show workflow graph state**
- `src/pages/workflows/editor/nodes/common.ts:45-68` independently maps execution statuses to border and edge classes; `getEdgeStatusClass` declares `Record<Exclude<WorkflowExecutionStatus, 'Not Started'>, string>`, currently exhaustive for the union. `src/pages/workflows/editor/WorkflowEditor.tsx:609` consumes the edge result; `BaseNode.tsx:76` and `NodeHandle.tsx:46` consume border classes. No new status entries exist.
- `src/pages/workflows/editor/hooks/useWorkflowEditorExecution.ts:167-192` synthesizes an END node for any overall status except In Progress and Interrupted when parent conditions are met. `src/utils/workflowEditor/helpers/executions/buildStatesStatusMap.ts:23-41` has a separate state priority list and compares `indexOf` values; an absent status has index -1. These behaviors are independent of the final-status list.

### Decisions Already in the Code
- The same union represents both overall execution status and state status (`workflow.ts:69,97,123`); alternative: distinct unions; reason not recorded.
- A finite final list decides workflow-detail refresh and Abort (`workflows.ts:27`, `useWorkflowData.ts:55-65`, `WorkflowExecutionHeader.tsx:61`); alternative: explicit running allowlist; reason not recorded. Chat polling uses the alternative (`useWorkflowExecutionPoll.ts:56-64`).
- Badge map is shared by overall views and state drawer (`constants.ts:16`, four callers above); alternative: separate maps; reason not recorded. Table has a fallback while the detail readers do not.
- Graph edge class mapping is exhaustive over the union except Not Started (`common.ts:59`); alternative: partial map/fallback; reason not recorded. This reads the status union in a different context from overall badges.

### Task Statements Checked Against the Code
- Type, constants, final-list and badge-map precedent: **holds**, including AUTHENTICATION_REQUIRED (`workflow.ts:69`, both constants files).
- Missing mapping yields an empty badge: **contradicted** for `StatusBadge.tsx:71-82`, where dereferencing undefined styles can throw; the table has a pending fallback and state drawer may try to render an undefined icon.
- “Three UI files” estimate: **contradicted** by the fourth exhaustive `getEdgeStatusClass` map (`common.ts:59-66`): widening the union without addressing its `Record` leaves missing required keys by TypeScript's static type contract. Typecheck was not run.
- D11/D14 keep `WORKFLOW_FINAL_STATUSES` in place: **holds**, preserving detailed-page polling, list refresh, Abort, Updated/Finished labels and chat terminal classification; the new statuses are non-final there. The broader claim “polling as running” is **contradicted for workflow chat**, which only accepts RUNNING (`useWorkflowExecutionPoll.ts:56-64`).
- D12 styles follow Interrupted/pending and AUTHENTICATION_REQUIRED/warning: **holds** as existing map precedent (`constants.ts:16-25`); new labels/mappings are not yet implemented.
- No new filter, flag or status producer; later story decides triage behavior: **keeps existing mechanisms in place**; current initial workflow filters have no status field (`constants.ts:44-51`). Later producer and operator actions are outside this repo/story.
- Existing statuses and badges unchanged: **unverified prospectively**; current mappings and values are recorded above and no implementation was made.

### Consumers of Changed Contracts
- Badge map: list item `WorkflowExecutionsListItem.tsx:86-89`, popup `WorkflowExecutionInfoPopup.tsx:73-76`, table `WorkflowExecutionsTable.tsx:90-94`, state drawer `WorkflowDrawerListItem.tsx:107-112`. All accept existing mapped variants; new entries would be shared with state indicators, not only the two named views.
- Status union: overall/state/chat interfaces above; workflow editor status maps, nodes and handles (`useWorkflowEditorExecution.ts:36-64`, `WorkflowEditor.tsx:121,609`, `nodes/common.ts:35,45-68`, `NodeHandle.tsx:23-31`, `BaseNode.tsx:22-35`); execution context and states hook (`useExecutionsContext.tsx:23`, `useExecutionStates.ts:44`); execution path, edge/handle/status and iteration helpers under `src/utils/workflowEditor/helpers/executions/`. `common.ts:59` is exhaustive; graph priority and explicit status checks do not classify new values like running.
- Final list: selected execution and state polling; history/sidebar polling and store refresh; header Abort; list/popup Updated vs Finished; `ChatAiMessage.tsx:184-194` terminal classification. The two dynamic test consumers are `src/pages/chat/hooks/__tests__/useWorkflowExecutionPoll.test.ts:106` and `src/utils/__tests__/chatHelpers.test.ts:365`.
- Status constants: final-list builder, workflow chat polling, `src/utils/chatHelpers.ts:105-106`, `src/store/chatGeneration.ts:1302`, and `ChatAiMessage.tsx:193`. Existing named values are consumed directly; map is typed `Record<string, WorkflowExecutionStatus>`.

### Architecture and Layers Affected
- Type and shared constants, feature badge presentation, execution-detail hooks and Valtio store, workflow graph rendering; chat is an adjacent consumer. Existing UI calls backend REST through stores.

### Integration Points
- Execution list `GET v1/workflows/{workflowId}/executions` and single execution/state endpoints (`workflowExecutions.ts:240-250,425-460,558-569`); backend response carries overall and state status strings.
- Sibling backend MR !4735 is the wire/schema dependency; SDK PR #62 is a parallel client and harness consumes a separately published SDK. Enterprise !81 is a skeleton, not a producer of these statuses.

### Patterns and Conventions
- String-literal union, named status constants, `as const` badge map, semantic variants and `usePolling` with store fetches. UI-only adoption does not add a backend status producer.

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `.ai-run/guides/patterns/state-management.md`, `components/component-patterns.md`, `development/api-integration.md`, `styling/styling-guide.md`, `architecture/architecture.md`, `quality-gates.md`, `project.md`: component/store/API separation, reusable badge styling, individual gates and GitLab adapter.
- Approved parent and design spec are listed in External References.

### Architectural Decisions
- Parent D9/D11/D12/D14: exact wire names, no final-list or filter change, pending/warning badge styles, later triage decision. Parent D10 defers the recovery flag.

### Derived Conventions
- Workflow statuses have mixed legacy title-case wire values and uppercase special statuses; preserve existing spellings. API data is parsed as JSON without UI-side runtime enum validation in the referenced store.
- The architecture guide's version numbers are stale: `package.json` reports React 19.2.8 and Valtio 2.1.5, not the guide's versions.

---

## 4. Testing Landscape

### Existing Coverage
- `src/pages/workflows/details/WorkflowExecutions/__tests__/WorkflowExecutionsListItem.test.tsx:196` checks AUTHENTICATION_REQUIRED text; `src/pages/workflows/details/__tests__/WorkflowExecutionInfoPopup.test.tsx`, `WorkflowExecutionHeader.test.tsx`, `details/hooks/__tests__/useWorkflowData.test.ts`, and `WorkflowDrawer/WorkflowDrawerList/__tests__/WorkflowDrawerListItem.test.tsx` cover their respective components/hooks.
- `src/pages/chat/hooks/__tests__/useWorkflowExecutionPoll.test.ts:106` and `src/utils/__tests__/chatHelpers.test.ts:365` iterate final statuses; workflow editor tests cover graph consumers. Accessibility list-item test mocks StatusBadge, so it does not establish real badge rendering.

### Testing Framework and Patterns
- `package.json`: Vitest 5.0.2 and React Testing Library 16.3.0; component tests mock stores/icons where appropriate. Tests were inspected only; none run or written, as instructed.

### Coverage Gaps
- No new-status-specific UI badge, triage polling or graph behavior coverage was found in the inspected tests. Runtime and typecheck outcomes for the proposed union extension are unverified.

---

## 5. Configuration and Environment

### Environment Variables
- No status-specific UI environment variable was found. `features:workflowRecovery` is out of scope; `rg` found no occurrence in UI `src/`.

### Configuration Files
- `package.json` declares `typecheck` as `tsc --noEmit`; `vite.config.ts` configures Vitest projects. Repo policy requires `npm ci` before trusting typecheck or test results.

### Feature Flags and Deployment Concerns
- The approved story does not introduce a flag; server-side flag and later producers are separate. MR descriptions report deployment and verification limitations, below.

---

## 6. Risk Indicators

- Speculative: widening the union conflicts with the exhaustive `Record` in `src/pages/workflows/editor/nodes/common.ts:59-66`; three-file scope alone cannot satisfy typecheck.
- D11 keeps non-final-list behavior for detail polling, Abort, list refresh, labels and chat terminal classification (see Task Statements and Consumers); NEEDS_TRIAGE can continue polling and offer Abort until the later decision.
- Chat liveness uses RUNNING equality rather than the final list (`useWorkflowExecutionPoll.ts:56-64`, `chatHelpers.ts:105-106`); the story's running-like polling claim is not universally true.
- Graph END-node creation and state priority independently classify statuses (`useWorkflowEditorExecution.ts:167-192`, `buildStatesStatusMap.ts:23-41`); the union also applies to state statuses.
- Shared map includes state drawer icons (`WorkflowDrawerListItem.tsx:107-112`); missing variants can fail rendering in `StatusBadge.tsx:71-82` or `StatusIndicator.tsx:71-82`.
- Backend !4735 is draft with failed full OpenAPI snapshot, missing complete enterprise environment and unrun full harness, per its MR; rolling deployment compatibility and end-to-end integration remain unverified.
- SDK PR #62 is draft, QA-gate blocked and publishing deferred; enterprise !81 has unresolved discussions. Live status production is deferred to later recovery work; no runtime verification or tests were performed in this research.

---

## 7. Summary for Complexity Assessment

The approved UI story changes a shared status union, constants and badge map, while four map consumers include an execution-state drawer. A fourth existing graph edge-class map is exhaustively typed over that union, so the three-file story estimate overlooks a static compatibility constraint. Workflow-detail polling and Abort use the unchanged final list; chat liveness and graph logic use separate predicates.

The backend status-contract MR is still draft and the SDK PR is draft; neither constitutes verified end-to-end production of the statuses. Existing unit and integration tests cover related components and predicates, but new-status-specific behavior was not found. Tests, typecheck and the harness were not run under the explicit research-only instruction.

---

## 8. External References

- Jira EPMCDME-16722 URL in original context: not separately fetched; the explicitly adopted `story.md` is the approved requirements source, reproduced in Section 1.
- Adopted story's relative `../../story.md` does not resolve to the parent from this copied run directory. Original parent resolved and read at `../codemie/docs/stories/2026-11-02-workflow-recovery-statuses/story.md`: delivery is split by backend/SDK/UI/harness, exact status names, UI final list unchanged, pending/warning styling, no flag or new producer; harness integration is deferred.
- Design spec resolved and read at `../docs/fr-20261015-001/confluence/attachments/2. Investigation/FR-20261015-001-recoverable-workflow-execution-spec.md`; byte-identical copy under `attachments/Recoverable Workflow Execution _UNDER-REVIEW_/`. It describes enterprise embedded leader detection, locally claimed recovery, RECOVERING waiting/launch, NEEDS_TRIAGE for unsafe or exhausted cases, at-least-once external effects and a default-off flag. It leaves UI representation open; this story does not implement recovery.
- EPMCDME-16727: GitLab `epm-cdme/codemie-enterprise!81`, open, not draft; service skeleton/bridge port/config only, no recovery logic; unresolved discussions. Package release/backend bridge are later integration.
- EPMCDME-16720: GitLab `epm-cdme/codemie!4735`, open draft; adds status enum, idempotent PostgreSQL migration and OpenAPI baseline, no status producer. MR reports incomplete enterprise environment, failing full OpenAPI snapshot, unrun full harness and outstanding architecture review. Local backend branch contains matching wire names.
- EPMCDME-16721: GitHub `codemie-ai/codemie-sdk#62`, open draft, head `EPMCDME-16721`; Python two enums add both statuses and AUTHENTICATION_REQUIRED; Node constants add both, unknown runtime strings pass through; QA-gate blocked, SDK publishing deferred. GitLab search returned no MR because SDK remote is GitHub; verified by GitHub head branch.

### Research commands
- `cat` agent, applicable guides, adopted story, architecture facts, original parent and sibling stories; `cmp -s` and `cat` the two named spec copies; `ls`/`find` locate artifacts.
- Codegraph probe plus six dimensions and focused mechanism/consumer queries; `rg -n` confirmed symbol consumers, tests and flags.
- `git status --short`, `git remote -v`; read-only `git -C ... remote -v`, `branch -a --list`, `log`, `status`, and attempted `show` (the guessed backend path did not exist).
- `glab api` global MR searches for all three ticket keys and GitLab project lookup; `gh pr list --repo codemie-ai/codemie-sdk --state all --head EPMCDME-16721` and `gh pr view 62 ...`; `node -e` inspected package versions/scripts.
- Existing `.codemie/codemie-cli.config.json` modification preserved; only this requested research artifact replaced. No tests, typecheck, installation, worktree or git side effects.
