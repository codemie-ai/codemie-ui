# Technical Research

**Task**: marketplace uses label aria
**Generated**: 2026-12-11
**Research path**: filesystem

---

## 1. Original Context

[codemie-ui] MarketplaceUsesLabel accessible name does not contain its visible text (WCAG 2.5.3 Label in Name) (EPMCDME-18867, Bug)

Description: Found in review of MR !2407 (EPMCDME-18070). The shared MarketplaceUsesLabel (src/components/MarketplaceUsesLabel/MarketplaceUsesLabel.tsx, delivered by EPMCDME-17242) shows the visible text "1.2K uses" but sets aria-label="1,200 total uses". A speech-control user saying "click 1.2K uses" does not match the accessible name.
Fix proposal: make the accessible name start with the visible text while keeping the exact count, e.g. aria-label="1.2K uses (1,200 total)", or drop aria-label and keep the exact count only in the tooltip. Applies to all consumers: hosted app card, global assistant card, global workflow card.
Notes: EPMCDME-18070 AC3 currently requires the exact "N total use(s)" text in aria-label and tooltip content, and its story NG4 excludes changes to the shared label, so the fix must update AC3 and the tests that assert getByLabelText('1,200 total uses') (StatusLabel, WorkflowCard, WorkflowsListPage integration, MarketplaceUsesLabel tests).
Expected: accessible name starts with the visible text (e.g. "1.2K uses (1,200 total)"); exact count still available to assistive tech.
Actual: visible "1.2K uses", aria-label "1,200 total uses".
Affected: MarketplaceUsesLabel.tsx; consumers hosted app card, global assistant card, global workflow card; tests asserting getByLabelText('1,200 total uses'): StatusLabel, WorkflowCard, WorkflowsListPage integration, MarketplaceUsesLabel.
Acceptance Criteria:
1. The accessible name starts with the visible text on every consumer.
2. The exact count is still available to assistive tech.
3. Tests are updated.
4. Lint, typecheck and affected tests pass.

---

## 2. Codebase Findings

### Existing Implementations

Purpose: show a global asset's usage count (compact visible, exact for AT/tooltip).

- `src/components/MarketplaceUsesLabel/MarketplaceUsesLabel.tsx:26-40` — `<output>` with DiagramSvg and visible `formatMetricCount(count) + ' uses'|' use'`. Line 28 builds `exact = formatExactCount(count) + ' total uses'|' total use'`, used for BOTH `aria-label` (l.31) and `data-tooltip-content` (l.34, react-tooltip, `data-tooltip-id="react-tooltip"`). Plural when `count !== 1`. Exported via `index.ts`.
- Only consumer on the checked-out branch (`EPMCDME-17879_fix-issue`, based on main): `src/pages/applications/hosted/HostedApplicationCard.tsx:95` (`unique_users_count != null`). Test: `HostedApplicationCard.test.tsx:110` `getByLabelText('7 total uses').querySelector('svg')`.
- Parallel mechanisms on this branch, NOT using the shared label:
  - `src/pages/assistants/components/AssistantList/AssistantCard/StatusLabel.tsx:84-128` — own `<output aria-label=getExactStatusText>` with `data-pr-tooltip` (PrimeReact Tooltip), visible `"{metric} use(s)"`, aria-label `"{exact} total use(s)"` (same mismatch). Tests `__tests__/StatusLabel.test.tsx:57,68,89,90` assert aria-label '1 total use' / '20,900 total uses'.
  - `src/pages/workflows/components/WorkflowMarketplace.tsx` — plain div, visible text "N total uses", no aria-label (no mismatch). Used at `WorkflowCard.tsx:312`. Tests `WorkflowMarketplace.test.tsx`, `WorkflowsListPage.integration.test.tsx:254,269,347` use getByText.
- Unmerged branch `origin/EPMCDME-18070_use-shared-uses-label` (MR !2407, not an ancestor of main) is what moves StatusLabel and WorkflowCard onto `MarketplaceUsesLabel`, deletes WorkflowMarketplace(+test), and adds `WorkflowCard.test.tsx` asserting `getByLabelText('1,200 total uses')` and `data-tooltip-content '1,200 total uses'`; integration test changes to `getByLabelText('5 total uses')`, `getByLabelText('1 total use')`, `queryByRole('status', { name: /total uses?/i })`; StatusLabel test l.120 `data-tooltip-content '20,900 total uses'`. The ticket's "affected" list (StatusLabel, WorkflowCard, WorkflowsListPage integration) matches that branch, not this one.
- Details-page `HostedUsesLabel.tsx` (visible "N total uses", compact lowercase) and `AssistantDetailsProfile.tsx:92` are separate visible text, no aria-label; 18070 mr-body records them as deliberately out of scope.
- Helpers: `src/utils/helpers.ts:392` `formatMetricCount` (1200 -> "1.2K"), `:400` `formatExactCount` (1200 -> "1,200"); tests `src/utils/__tests__/helpers.test.ts`.

### Decisions Already in the Code
- Compact in the line, exact in tooltip and aria-label (comment at MarketplaceUsesLabel.tsx:25; 18070 AC3). One string `exact` currently feeds both aria-label and tooltip; no alternative recorded.
- `<output>` element (implicit role `status`) is the carrier; the 18070 integration test uses role+name queries because the page has an unrelated sr-only live region.

### Task Statements Checked Against the Code
- "shows 1.2K uses but aria-label 1,200 total uses": holds (MarketplaceUsesLabel.tsx:28-37).
- "Applies to hosted app card, global assistant card, global workflow card": on this branch holds only for hosted card; assistant card has its own duplicate (StatusLabel, same mismatch); workflow card has no aria-label. Assistant/workflow consumption of the shared label exists only on the unmerged 18070 branch.
- "EPMCDME-18070 AC3 / NG4": 18070 story/plan docs are in `docs/superpowers/tasks/2026-11-30-epmcdme-18070/` (only mr-body.md greps for the aria text; AC3/NG4 wording not found in the grepped files of that dir on this branch). Unverified here.
- "tests asserting getByLabelText('1,200 total uses') in WorkflowCard": that test does not exist on this branch (unverified; exists on 18070 branch).

### Consumers of Changed Contracts
Searched `MarketplaceUsesLabel`, `total use`, `getByLabelText`. On this branch: HostedApplicationCard (+ its test l.110), MarketplaceUsesLabel tests (`__tests__/MarketplaceUsesLabel.test.tsx:27,33,38,41` asserting '1 total use', '1,234 total uses', '4 total uses' as label and `data-tooltip-content`). After 18070 merges: StatusLabel, WorkflowCard as above. No other component reads the aria-label.

### Architecture and Layers Affected
Shared presentational component (`src/components`), card components in `pages/applications/hosted`, `pages/assistants`, `pages/workflows`; tests only otherwise.

### Integration Points
react-tooltip via `data-tooltip-id="react-tooltip"` (shared) vs PrimeReact `Tooltip` in StatusLabel (pre-18070).

### Patterns and Conventions
Valtio/React FC components with license header; tests via Testing Library (`getByLabelText`, `toHaveAttribute`).

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/patterns/accessibility-patterns.md` listed in AGENTS.md (not read in depth here); no guide text on label-in-name found by this search.

### Architectural Decisions
18070 artifacts under `docs/superpowers/tasks/2026-11-30-epmcdme-18070/` and 17242 under `2026-11-16-epmcdme-17242-frontend/`.

### Derived Conventions
Exact value duplicated in aria-label and tooltip content.

---

## 4. Testing Landscape

### Existing Coverage
`MarketplaceUsesLabel.test.tsx`, `HostedApplicationCard.test.tsx`, `StatusLabel.test.tsx`, `WorkflowMarketplace.test.tsx`, `WorkflowsListPage.integration.test.tsx`, `helpers.test.ts`.

### Testing Framework and Patterns
Vitest + Testing Library (vite.config.ts `test.projects`); per AGENTS.md run tests only when requested.

### Coverage Gaps
No WorkflowCard test on this branch; no test asserting accessible name starts with visible text.

---

## 5. Configuration and Environment

### Environment Variables
None relevant.
### Configuration Files
None relevant.
### Feature Flags and Deployment Concerns
None found.

---

## 6. Risk Indicators

- Base mismatch: the ticket assumes 18070 is merged; MR !2407 (`origin/EPMCDME-18070_use-shared-uses-label`) is not in main, so StatusLabel/WorkflowCard consumers and their tests do not exist on the current branch (Section 2).
- StatusLabel on this branch is a separate mechanism with the same label mismatch; a fix only in MarketplaceUsesLabel leaves it unfixed until 18070 lands (Section 2, Existing Implementations).
- Speculative: aria-label and tooltip share one `exact` string at MarketplaceUsesLabel.tsx:28; changing the aria-label affects the tooltip content assertions unless they are split.
- Speculative: test assertions via `getByLabelText` exact-match would need updating in all listed files; integration regex `/total uses?/i` on the role name would no longer match if "total" text changes.
- 18070 AC3/NG4 live on an unmerged branch/docs; updating them is a doc change outside src.

---

## 7. Summary for Complexity Assessment

Small, localized accessibility bug: one shared component (`MarketplaceUsesLabel.tsx`, ~15 lines relevant) builds an aria-label that does not begin with the visible text. On this branch the only consumer is HostedApplicationCard; the assistant card (StatusLabel) has its own duplicate with the same defect, and the workflow card has no aria-label at all. The assistant/workflow consumption described in the ticket exists only on the unmerged 18070 branch.

No new technology; existing helpers (`formatMetricCount`, `formatExactCount`) cover the formats. Test coverage exists for the component and hosted card (label-based assertions that would need to change), but WorkflowCard tests exist only on the 18070 branch. Key risk is the base-branch ambiguity: which branch the fix targets decides how many consumers and tests are in scope.

---

## 8. External References

None named by the task (EPMCDME-18070 / MR !2407 referenced; resolved locally only as branch `origin/EPMCDME-18070_use-shared-uses-label` and docs dir `docs/superpowers/tasks/2026-11-30-epmcdme-18070/`; AC3/NG4 text not located).
