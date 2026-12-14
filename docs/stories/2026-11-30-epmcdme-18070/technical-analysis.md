# Technical Research

**Task**: marketplace uses-label assistant-card workflow-card (EPMCDME-18070)
**Generated**: 2026-11-30
**Research path**: filesystem

Scope: `codemie-ui` only. `MarketplaceUsesLabel` is read from the remote branch `origin/EPMCDME-17242_frontend` (read-only; `git show`/`git diff main origin/...`, no checkout). Local `main` == `656444ed`, which is also the merge-base of that branch. The branch diff against main touches nothing under `src/pages/assistants`, `src/pages/workflows` or `src/utils`, so every `main` path below reads identically on the branch.

---

## 1. Original Context

Title: [codemie-ui] Use shared MarketplaceUsesLabel on assistant and workflow cards (Sub-task, Open, Major)

Scope
Repository: codemie-ui only. No backend, API, store or type change.
Base: the work stacks on the remote branch `EPMCDME-17242_frontend`, because `MarketplaceUsesLabel` does not exist on main yet.
- AssistantCard/StatusLabel.tsx: In the GLOBAL branch, render MarketplaceUsesLabel with the existing count. Keep the Number(unique_users_count ?? 0) coercion. Remove the in-file PrimeReact tooltip for that branch. The SHARED and NOT_SHARED branches stay unchanged.
- WorkflowCard.tsx: For global workflows, render MarketplaceUsesLabel instead of WorkflowMarketplace. The caption changes from "N total uses" to the compact "N uses" (decision from the reporter).
- Deletions: Delete WorkflowMarketplace.tsx and WorkflowMarketplace.test.tsx. No references to WorkflowMarketplace may remain in src.
- Tests to update: StatusLabel.test.tsx (the data-pr-tooltip assertion); WorkflowsListPage.integration.test.tsx (the "5 total uses" and "1 total use" assertions); AssistantCard.test.tsx if needed. Add a unit test that a global workflow card shows the shared label.
Out of scope: AssistantDetailsProfile and the HostedUsesLabel details-page text, skills, MCP servers, katas and other cards (different metrics).

Acceptance criteria
1. Given a global assistant with N uses, when its card renders, then it shows MarketplaceUsesLabel with the diagram icon and a compact "N use(s)" caption. The assistant card no longer builds its own tooltip for that label.
2. Given a global workflow with N uses, when its card renders, then it shows MarketplaceUsesLabel with the compact caption (1200 shows "1.2K uses") instead of "1200 total uses".
3. Given either card, then the exact "N total use(s)" text is in the tooltip content and the aria-label.
4. Given a count of 0 or 1, then the caption reads "0 uses" or "1 use".
5. Given a shared or not-shared assistant, then its status label is unchanged.
6. WorkflowMarketplace.tsx and its test are removed, and nothing in src imports them.
7. Lint, type check and the affected unit and integration tests pass.

Cross-repo contracts: None. Consumes the existing MarketplaceUsesLabel (props: count: number) from EPMCDME-17242, same repository, not yet on main.
Sequence: lands before QA subtask EPMCDME-17924 (codemie-ui first, then QA). Depends on the EPMCDME-17242_frontend branch. The MR cannot merge before EPMCDME-17242 does.
Risks: the assistant tooltip moves from PrimeReact (position top) to the global react-tooltip, so placement and styling change; the workflow icon gap changes from gap-3 to gap-1; callers must pass a number to the shared label because its plural check does not coerce strings.

(Also supplied by the caller: the Jira link shows this ticket "is blocked by" EPMCDME-17924.)

---

## 2. Codebase Findings

### Existing Implementations

Purpose A: show a global assistant's use count on its card, compact in the line and exact in tooltip/aria.
- `src/pages/assistants/components/AssistantList/AssistantCard/StatusLabel.tsx` (main; identical on branch). Inline implementation, `React.memo`.
  - L61 `const count = Number(assistant.unique_users_count ?? 0)`.
  - L87 caption `${formatMetricCount(count)} ${count === 1 ? 'use' : 'uses'}`; L100 exact `${formatExactCount(count)} ${count === 1 ? 'total use' : 'total uses'}`.
  - L119-129 renders `<output aria-label=exact className="flex flex-row items-center text-xs gap-1 whitespace-nowrap status-tooltip-target-<id> ..." data-pr-tooltip=exact>`, diagram icon, caption, and `<Tooltip target=".status-tooltip-target-<id>" position="top" showDelay={100} />` (PrimeReact wrapper `@/components/Tooltip`), all only for GLOBAL.
  - L63-66 `tooltipTargetClass` useMemo exists only for that tooltip. L33 `STATUS_TEXT.GLOBAL: 'total uses'` is declared and never read.
  - Non-global branches: `gap-3`, icon `SharedSvg`/`NotSharedSvg`, no tooltip; L70-82 null-return guards for OWNED and SHARED/NOT_SHARED (owner/project-member only).
- Sole consumer: `AssistantCard.tsx:55,306` (`renderStatus`, passes `assistant`, `isShared`, `isOwned`, `isProjectMember`). Search for `StatusLabel` across `src` shows no other importer (the Skill and Kata hits are different components).
- Type: `Assistant.unique_users_count?: string | number` (`src/types/entity/assistant.ts:165`); `AssistantListResponse.unique_users_count?: number` (L109). The `Number(...)` coercion exists because the full type allows strings.

Purpose B: show a global workflow's use count on its card.
- `src/pages/workflows/components/WorkflowMarketplace.tsx` (L16-29): `<div className="flex flex-row items-center text-xs gap-3 whitespace-nowrap">` + `DiagramSvg` + `` `${uniqueUsersCount} total ${uniqueUsersCount === 1 ? 'use' : 'uses'}` ``. Prop `uniqueUsersCount?: number = 0`. No compaction, no exact-count tooltip, no aria-label, no tooltip.
- Only consumer in src: `WorkflowCard.tsx:42` (import) and `WorkflowCard.tsx:311` (`<WorkflowMarketplace uniqueUsersCount={workflow.unique_users_count} />`) inside `{!isTemplate && <div className="flex flex-row ml-auto items-center text-xs gap-3">{workflow.is_global ? ... : <WorkflowShared workflow={workflow} />}</div>}` (L308-316).
- `Workflow.unique_users_count?: number` (`WorkflowCard.tsx:63`): optional, so `undefined` is possible; today the default `= 0` in WorkflowMarketplace absorbs it.
- Test: `src/pages/workflows/components/__tests__/WorkflowMarketplace.test.tsx` (L22-34: `5 total uses`, `1 total use`, no-prop `0 total uses`).

Purpose C (the shared mechanism the ticket consumes), exists only on `origin/EPMCDME-17242_frontend`:
- `src/components/MarketplaceUsesLabel/MarketplaceUsesLabel.tsx` (L16-42) + `index.ts` (default re-export) + `__tests__/MarketplaceUsesLabel.test.tsx`.
  - Props: `interface Props { count: number }` only (L21-23).
  - `plural = count !== 1` (strict compare, no coercion: string `'1'` would read as plural); `exact = formatExactCount(count) + (plural ? ' total uses' : ' total use')`.
  - Renders `<output aria-label={exact} className="flex flex-row items-center gap-1 whitespace-nowrap text-xs" data-tooltip-id="react-tooltip" data-tooltip-content={exact}><DiagramSvg />{formatMetricCount(count) + (plural ? ' uses' : ' use')}</output>`.
  - Helpers from `src/utils/helpers.ts:347-357` (present on main, unchanged on the branch): `formatMetricCount(1200)` = `"1.2K"`, `formatExactCount(1200)` = `"1,200"`; both accept `CountValue = number | string | null` and coerce with `Number(value) || 0`.
  - Existing first consumer on the branch: `HostedApplicationCard.tsx` (`app.unique_users_count != null && <MarketplaceUsesLabel count={app.unique_users_count} />`). It is imported as `@/components/MarketplaceUsesLabel`.
- `src/pages/applications/hosted/HostedUsesLabel.tsx` (branch only): details-header text, `formatCompactCount` (lowercase "1.2k") + ` total use(s)`. Out of scope per ticket; shares the "total uses" wording but is a separate mechanism.
- `AssistantDetailsProfile.tsx:46,92` (main): `formatCompactCount(unique_users_count)` + ` total use(s)`. Out of scope per ticket.

The global tooltip: `src/utils/tooltip.ts:46` mounts one `<Tooltip id="react-tooltip" openEvents={{mouseover:true}} clickable ...>` via `setupGlobalTooltip()` (root `#react-tooltip-container`). Others anchoring to it with `data-tooltip-id="react-tooltip"`: `TruncationBadge`, `TooltipButton`, `Avatar`, `ThoughtHeader`, `WorkflowSelector.tsx:151`. No test setup file mounts it (greps of `test-utils` and `vitest-env-integration.ts` show nothing), so in unit/integration tests the label's tooltip is only an attribute.

Other touched code (not named above):
- `AssistantCard.tsx:193` has its own PrimeReact `<Tooltip position="left">` (card-level, unrelated to StatusLabel).
- `AssistantCard.tsx:236,262,277` use `formatCompactCount` for likes/dislikes/clones (unchanged).

### Decisions Already in the Code

- Count display convention for assistant card: compact `formatMetricCount` in the line, `formatExactCount` in tooltip and aria-label, `whitespace-nowrap`, `gap-1` for GLOBAL vs `gap-3` otherwise (`StatusLabel.tsx:116-123`; test `StatusLabel.test.tsx:93-101` pins `gap-1` and no `gap-3`). Reason: none found in code; the sibling `docs/superpowers/tasks/2026-09-28-assistants-marketplace-usage-metric-clipped/` records the earlier clipped-metric fix. Shared label reproduces the same `gap-1`, `text-xs`, `whitespace-nowrap`, `<output>` element.
- Workflow card today shows the raw uncompacted number with `gap-3` (`WorkflowMarketplace.tsx:23-25`); the ticket records the caption change as the reporter's decision.
- Tooltip mechanism: new anchors across components use `data-tooltip-id="react-tooltip"` + `data-tooltip-content` (the global react-tooltip, `tooltip.ts:46`); PrimeReact `data-pr-tooltip` + `<Tooltip target=...>` is the older pattern, still widespread (`AssistantCard.tsx:200-277`, `WorkflowCard.tsx:220-283`, `Card.tsx:131,158`). PrimeReact placement `position="top"` in StatusLabel vs global tooltip's own placement (no `place` prop set in `MarketplaceUsesLabel`).
- Count typing: `MarketplaceUsesLabel` takes `count: number` and does not coerce; coercion is the caller's job. StatusLabel's existing `Number(... ?? 0)` is the in-repo way for assistants. For workflows the existing default is `uniqueUsersCount = 0` in the component being deleted; `Workflow.unique_users_count` is `number | undefined` (`WorkflowCard.tsx:63`) with no coercion in WorkflowCard itself.
- Shared components live in `src/components/<Name>/{<Name>.tsx,index.ts,__tests__/}`; imports use the alias `@/components/MarketplaceUsesLabel`.
- Mock-helpers convention in tests: `AssistantCard.test.tsx:28-41` replaces `@/utils/helpers` with a full local stub that includes `formatCompactCount`, `formatMetricCount`, `formatExactCount` and `createdBy`. Any helper the shared label imports from `@/utils/helpers` must stay in that stub (it currently does).

### Task Statements Checked Against the Code

- "`MarketplaceUsesLabel` does not exist on main yet" - holds. `git ls-tree` of main has no `src/components/MarketplaceUsesLabel`; it exists on `origin/EPMCDME-17242_frontend` (head `0144134b1`, 43 files changed vs main).
- "props: count: number" - holds (`MarketplaceUsesLabel.tsx:21-23`, only prop).
- "its plural check does not coerce strings" - holds (`const plural = count !== 1`, L27). Note `formatExactCount`/`formatMetricCount` do coerce, so with a string `'1'` the caption would read "1 uses" and aria "1 total uses". Existing test `StatusLabel.test.tsx:60-69` passes `'1'` and expects "1 use" / "1 total use".
- "Keep the Number(unique_users_count ?? 0) coercion" - holds as a current line (`StatusLabel.tsx:61`); `Assistant.unique_users_count` is `string | number` (`assistant.ts:165`).
- "Remove the in-file PrimeReact tooltip for that branch" - holds, it exists: `StatusLabel.tsx:128` `<Tooltip target=... position="top" showDelay={100} />` plus `data-pr-tooltip` (L124) plus `tooltipTargetClass` (L63-66, L123). `Tooltip` is used nowhere else in the file.
- "SHARED and NOT_SHARED branches stay unchanged" - holds as a current state; they use the same `<output>` with `gap-3`, no tooltip (L116-127). Their tests: `StatusLabel.test.tsx:103-145, 150-165, 199-210` and the `gap-3` check at L205-212.
- "`StatusLabel.test.tsx:90` data-pr-tooltip assertion" - holds: line 90 is `expect(statusElement).toHaveAttribute('data-pr-tooltip', '20,900 total uses')` (aria-label assertion is L89). After the change `data-pr-tooltip` is absent; the equivalent attribute is `data-tooltip-content`.
- "`WorkflowsListPage.integration.test.tsx:254` and `:347`" - holds. L254 `screen.getByText(/5 total uses/i)` (test at L244, fixture `unique_users_count: 5`); L347 `screen.getByText('1 total use')` (test titled `'shows singular "1 total use" for one use'` at L337). Also L269 `queryByText(/total uses/i)` in the private-workflow test; `getByText` matches rendered text, not aria-label, so after the change that negative assertion can no longer fail on the label (it passes vacuously).
- "Delete WorkflowMarketplace.tsx and WorkflowMarketplace.test.tsx; no references remain in src" - holds as stated scope. In `src` the references are exactly: `WorkflowCard.tsx:42`, `WorkflowCard.tsx:311`, the component file itself and its test (`WorkflowMarketplace.test.tsx:19-33`). Outside `src`, prior task docs mention the name (`codemie-ui/docs/superpowers/tasks/2026-07-21-epmcdme-13545-.../{technical-analysis,spec,plan}.md`, `.../2026-09-28-assistants-marketplace-usage-metric-clipped/{technical-analysis,plan}.md`); these are historical records outside `src`.
- "AssistantCard.test.tsx if needed" - `AssistantCard.test.tsx:240-252` asserts `getByRole('status')` has text `42 uses` for a global assistant; `<output>` keeps role `status`, so likely unaffected. The file mocks `@/components/Tooltip` (L47-50) and `@/utils/helpers` (L28-41; includes the three count helpers).
- "the workflow icon gap changes from gap-3 to gap-1" - holds for the label element itself (`WorkflowMarketplace.tsx:23` `gap-3` -> `MarketplaceUsesLabel.tsx:32` `gap-1`). The wrapper `div` at `WorkflowCard.tsx:309` has its own `gap-3` and stays unless edited; with one child it has no effect on spacing.
- "The assistant tooltip moves from PrimeReact (position top) to the global react-tooltip" - holds (`StatusLabel.tsx:128` vs `MarketplaceUsesLabel.tsx:33-34`; the global instance is mounted by `setupGlobalTooltip()` and sets its own className/placement).
- "1200 shows '1.2K uses'" - holds: `formatMetricCount(1200)` = `1.2K` (`helpers.test.ts:61`); and `exact` = `1,200 total uses`.
- "Add a unit test that a global workflow card shows the shared label" - no such test exists. `WorkflowCard.test.tsx` has four tests (L44-64), none with `is_global`; its `makeWorkflow` (L34-41) has no `is_global` or `unique_users_count`. `WorkflowCard.duplicateId.test.tsx:56` sets `is_global: false`. It mocks many icons (`vi.mock('@/assets/icons/*.svg?react')`) but not `diagram.svg`; `WorkflowCard.test.tsx` does not mock icons at all.
- "Sequence: lands before QA subtask EPMCDME-17924" vs the Jira link "is blocked by EPMCDME-17924" - **contradicted within the ticket**. The Sequence line says 18070 lands before 17924; "is blocked by" means 17924 must finish first. Both cannot hold. The Jira links are not in the repository, so which is correct is unverified; nothing in `codemie-ui` mentions 17924 (searched `*.md` under the workspace). A third constraint in the same ticket (cannot merge before EPMCDME-17242) is consistent with either.
- "No backend, API, store or type change" - holds as scope; `unique_users_count` is already on both entity types (`assistant.ts:109,165`, `WorkflowCard.tsx:63`).

### Consumers of Changed Contracts

Replaced contract 1: `WorkflowMarketplace` component (`uniqueUsersCount?: number`, caption "N total use(s)", `gap-3`, no aria-label).
- `WorkflowCard.tsx:311` (only consumer in src). Receives `workflow.unique_users_count` (may be `undefined`).
- Tests asserting its text: `WorkflowMarketplace.test.tsx` (deleted with it) and `WorkflowsListPage.integration.test.tsx:254, 347` (render through `WorkflowCard`). Other pages that render `WorkflowCard`/global workflows were not individually checked; the "N total use(s)" string appears in no other test under `src` (search for `total uses?` shows only those files plus the assistant and details-page ones below).

Changed contract 2: rendered output of `StatusLabel` GLOBAL branch (class `status-tooltip-target-<id>`, attribute `data-pr-tooltip`, nested PrimeReact Tooltip).
- Consumers of those artefacts: `StatusLabel.test.tsx:90` (data-pr-tooltip), `StatusLabel.test.tsx:23-25` (mock of `@/components/Tooltip`, becomes unused for this component), `StatusLabel.test.tsx:93-101` (`gap-1`, passes with shared label), `StatusLabel.test.tsx:215-222` (`whitespace-nowrap`, passes), `AssistantCard.test.tsx:240-252` and `StatusLabel.test.tsx:37-47` (`getByRole('status')`, text, svg). The class `status-tooltip-target-` appears nowhere else in `src`.
- Upstream: `AssistantCard.tsx:306` only.

Shared contract: `MarketplaceUsesLabel` itself (`count: number`) - on the branch consumed by `HostedApplicationCard.tsx`; this ticket adds two more call sites.

### Architecture and Layers Affected

- Presentational React components only: `pages/assistants/.../AssistantCard/StatusLabel.tsx`, `pages/workflows/components/WorkflowCard.tsx`, shared `components/MarketplaceUsesLabel`. No store, router, API or type layer.

### Integration Points

- `StatusLabel` -> `MarketplaceUsesLabel` -> `@/utils/helpers` (`formatMetricCount`, `formatExactCount`) and `@/assets/icons/diagram.svg?react`.
- Global react-tooltip (`src/utils/tooltip.ts`) via `data-tooltip-id="react-tooltip"`.
- `StatusLabel` remains used only by `AssistantCard`.

### Patterns and Conventions

- Component folder layout with `index.ts`; alias imports; Apache licence header on every file (present on all branch files); `React.memo` on StatusLabel.
- Tests: Vitest + Testing Library, `vi.mock` of heavy modules, `__tests__/` next to code, integration tests with `mockAPI` and `renderPage`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (README, components/, testing/, styling/, quality-gates.md, etc.). Not read in depth; `AGENTS.md` routes component work to `components/component-patterns.md` and tests to `testing/testing-patterns.md`, and says tests/commits are done only when asked, lint/type-check/tests are run one gate at a time (`quality-gates.md`).

### Architectural Decisions
None recorded for tooltip choice. Past task docs for sibling tickets are in `docs/superpowers/tasks/` (13545, assistants-marketplace-usage-metric-clipped); the latter explicitly left `WorkflowMarketplace.tsx` out of scope.

### Derived Conventions
See "Decisions Already in the Code".

---

## 4. Testing Landscape

### Existing Coverage
- `StatusLabel.test.tsx` (assistant card): 17+ tests; GLOBAL cases L37-101 and L188-222; SHARED/NOT_SHARED cases L103-186.
- `AssistantCard.test.tsx:240-252` global status label.
- `WorkflowMarketplace.test.tsx` (3 tests), to be deleted.
- `WorkflowsListPage.integration.test.tsx:244-270, 337-349`.
- `WorkflowCard.test.tsx` (4 tests, all about `isTemplate` and sharing text) and `WorkflowCard.duplicateId.test.tsx`.
- Branch only: `MarketplaceUsesLabel.test.tsx` (0/1 caption, 1234 -> `1.2K uses` and `1,234 total uses`, icon + `gap-1` + `data-tooltip-content`).

### Testing Framework and Patterns
Vitest + `@testing-library/react`; `vi.mock` for modules; `getByRole('status')` works for `<output>`; label text via `getByText`, aria via `getByLabelText`.

### Coverage Gaps
- No test renders `WorkflowCard` with `is_global: true`.
- No test covers `unique_users_count` undefined on a global workflow card.
- Private-workflow negative assertion (`WorkflowsListPage.integration.test.tsx:269`) is text-only.

---

## 5. Configuration and Environment

### Environment Variables
None relevant.

### Configuration Files
None relevant; no flags gate either card's label (greps in the two card files and StatusLabel show no feature flag for the count).

### Feature Flags and Deployment Concerns
None found. The global react-tooltip is mounted at app start (`setupGlobalTooltip`, `tooltip.ts:28`); it is not present in the unit/integration test environment.

---

## 6. Risk Indicators

- Branch dependency: `src/components/MarketplaceUsesLabel` does not exist on main (`656444ed`); this work can only compile on top of `origin/EPMCDME-17242_frontend` (43 files, +3644/-110 vs main). The ticket's "cannot merge before 17242" holds.
- Ticket inconsistency: Sequence says 18070 lands before QA subtask EPMCDME-17924, the Jira link says it "is blocked by" EPMCDME-17924. Needs a human to settle; not resolvable from the repo.
- Existing mechanism kept in place: `HostedUsesLabel.tsx` (branch) and `AssistantDetailsProfile.tsx:46,92` still render "N total use(s)" text via `formatCompactCount` (lowercase `1.2k`) for the same metric, ticket marks both out of scope; the card caption would read `1.2K uses` while the details header reads `1.2k total uses`. See Existing Implementations, Purpose C.
- String-valued count: `MarketplaceUsesLabel` has `plural = count !== 1`. `Assistant.unique_users_count` may be a string (`assistant.ts:165`), and `StatusLabel.test.tsx:60-69` pins the `'1'` case. Coercion at the call site is the only protection.
- `Workflow.unique_users_count` is optional (`WorkflowCard.tsx:63`); the deleted component supplied a `0` default. Speculative: passing it uncoerced would be a type error against `count: number` or render `undefined` handling differently.
- Tooltip behaviour change on assistant card: PrimeReact (`position="top"`, `showDelay=100`) -> global react-tooltip (`clickable`, `mouseover`, own placement/class). Not testable in jsdom here; only the attribute is checkable.
- `StatusLabel.test.tsx:90` must change (`data-pr-tooltip` -> `data-tooltip-content`); the `vi.mock('@/components/Tooltip')` at `StatusLabel.test.tsx:23-25` becomes dead for that file.
- Weak negative assertion at `WorkflowsListPage.integration.test.tsx:269` (`queryByText(/total uses/i)`) passes regardless after the change.
- Speculative: after replacing the GLOBAL branch, `tooltipTargetClass`/`useMemo`, `Tooltip` import, `STATUS_TEXT.GLOBAL` (already unused at L33), and the GLOBAL arms of `getStatusText`/`getExactStatusText`/`getStatusIcon` may become unreachable; the file's `DiagramSvg`/`formatExactCount`/`formatMetricCount` imports depend on how much of the GLOBAL path is removed.
- `AssistantCard.test.tsx` fully mocks `@/utils/helpers` (L28-41); the shared label imports `formatExactCount` and `formatMetricCount` from there, both present in the stub today.
- Docs outside `src` still name `WorkflowMarketplace` (13545 and metric-clipped task docs); the ticket's "no references in src" criterion does not cover them.
- No existing test would catch a missing `aria-label` on a workflow card (AC 3 is untested on the workflow side).

---

## 7. Summary for Complexity Assessment

Two leaf presentational components change (`StatusLabel.tsx` GLOBAL branch, `WorkflowCard.tsx` L308-316), two files are deleted (`WorkflowMarketplace.tsx` and its test), and tests change in `StatusLabel.test.tsx` (one assertion, L90), `WorkflowsListPage.integration.test.tsx` (L254, L347, optionally L269), plus one new `WorkflowCard` test. No store, API, type, router or config involved; the shared component, helpers and global tooltip already exist on the branch.

Technical novelty is low: `MarketplaceUsesLabel` already has one consumer (`HostedApplicationCard`) and its own unit test on the branch, and the assistant card already produces identical output (same compact/exact helpers, `gap-1`, `<output>`, `whitespace-nowrap`). The main behaviour deltas are the tooltip engine on the assistant card and the caption/gap on the workflow card. Test posture is good for the assistant side (existing GLOBAL tests mostly still apply) and thin for the workflow card (no global-workflow unit test; integration tests cover it through text).

Key risks are process rather than code: the work needs the 17242 branch as its base and cannot merge before it, the ticket's Sequence vs "is blocked by" contradiction regarding EPMCDME-17924, and the string/undefined count handling because the shared label does not coerce.

---

## 8. External References

None named by the task as a file or URL. Facts taken from the branch `origin/EPMCDME-17242_frontend` (resolved, read-only): `src/components/MarketplaceUsesLabel/MarketplaceUsesLabel.tsx`, its `index.ts` and test, `src/pages/applications/hosted/HostedUsesLabel.tsx`; quoted in Section 2. The Jira ticket links (EPMCDME-17924 blocker relationship, EPMCDME-17242) are outside the repository and could not be verified.
