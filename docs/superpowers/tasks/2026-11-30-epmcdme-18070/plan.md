# EPMCDME-18070 Shared uses label on assistant and workflow cards - Implementation Plan

**Goal:** Global assistant and workflow cards render the shared `MarketplaceUsesLabel` (`@/components/MarketplaceUsesLabel`, prop `count: number`, no coercion); `WorkflowMarketplace` is deleted.

**Conventions:** Work in `codemie-ui` (paths relative to it), on top of `main` (originally `EPMCDME-17242_frontend`; EPMCDME-17242 is now squash-merged into `main`). Do NOT commit (the flow handles commits; commit per task only when asked, using the repository's existing convention). Follow `component-patterns.md` and `testing-patterns.md`. Tooltip content is only an attribute in jsdom (global react-tooltip is not mounted in tests). Whole-suite lint, type check and test gates are run by the calling flow, not by a task here.

## Acceptance criteria

- AC1: Global assistant card shows the shared label (diagram icon, compact "N use(s)"); no own tooltip is built for it.
- AC2: Global workflow card shows the shared label with compact caption (1200 -> "1.2K uses"), not "N total uses".
- AC3: On both cards the exact "N total use(s)" (e.g. "1,200 total uses") is in `aria-label` and `data-tooltip-content`.
- AC4: Count 0 or 1 reads "0 uses" / "1 use", exact "0 total uses" / "1 total use".
- AC5: Assistant count given as string "1" reads "1 use" / "1 total use".
- AC6: Global workflow with no count shows "0 uses", no error.
- AC7: Shared / not-shared assistant status label is unchanged.
- AC8: Private workflow shows no uses label; its test checks absence by the compact form / status role, not "total uses".
- AC9: `WorkflowMarketplace.tsx` and its test are removed; no reference remains in `src`.
- AC10: Lint, type check and affected unit and integration tests pass, including a new global-workflow-card unit test.

## Task 1: Assistant StatusLabel uses the shared label (GLOBAL branch)

**Files:** modify `src/pages/assistants/components/AssistantList/AssistantCard/StatusLabel.tsx`, `.../AssistantCard/__tests__/StatusLabel.test.tsx`

**Test-first: yes** - `StatusLabel.test.tsx:90` changed to expect `data-tooltip-content` `20,900 total uses` (and `data-pr-tooltip` absent); fails until the GLOBAL branch renders the shared label.

- [ ] Update the test: at `:90` replace the `data-pr-tooltip` assertion with `toHaveAttribute('data-tooltip-content', '20,900 total uses')` and add `not.toHaveAttribute('data-pr-tooltip')`. Remove the `vi.mock('@/components/Tooltip', ...)` at `:23-25` (and the `vi` import only if it becomes unused). Leave the string-"1" test (`:60-69`, AC5), the `gap-1` test and all SHARED/NOT_SHARED tests untouched. Run the file; the `:90` test must fail first.
- [ ] In `StatusLabel.tsx`: right after `const count = Number(assistant.unique_users_count ?? 0)` (`:61`, keep the coercion), return `<MarketplaceUsesLabel count={count} />` when `statusType === StatusType.GLOBAL`. Then remove what the GLOBAL path no longer needs: `tooltipTargetClass` useMemo (`:63-66`) and the `useMemo`, `Tooltip`, `DiagramSvg`, `formatExactCount`, `formatMetricCount` imports; `STATUS_TEXT.GLOBAL` (`:33`); the GLOBAL arms of `getStatusText` (`:86-87`) and `getStatusIcon` (`:106-108`); `getExactStatusText` (`:98-103`, becomes identical to `getStatusText`, so `aria-label` uses `getStatusText`); `isGlobal`, the `data-pr-tooltip` attribute and the in-output `<Tooltip>` (`:116-128`). The `<output>` keeps `gap-3`, `whitespace-nowrap`, icons and both null-return guards (`:68-82`) exactly as is.
- [ ] Run `StatusLabel.test.tsx` and `AssistantCard.test.tsx` (its `@/utils/helpers` stub at `:28-41` already has both count helpers; edit it only if a failure demands). Both must pass.

## Task 2: Workflow card uses the shared label, old label removed

**Files:** modify `src/pages/workflows/components/WorkflowCard.tsx`, `src/pages/workflows/components/__tests__/WorkflowCard.test.tsx`; delete `src/pages/workflows/components/WorkflowMarketplace.tsx` and `.../__tests__/WorkflowMarketplace.test.tsx`

**Test-first: yes** - new `WorkflowCard.test.tsx` cases fail while the card still renders the old "N total uses" label (no `status` role, no aria-label).

- [ ] Add cases to `WorkflowCard.test.tsx` using `makeWorkflow({ is_global: true, unique_users_count })` (non-template): 1200 -> text "1.2K uses" and `getByLabelText('1,200 total uses')` with `data-tooltip-content` equal to it; 5 -> `getByLabelText('5 total uses')`; 1 -> "1 use" / "1 total use"; 0 -> "0 uses" / "0 total uses"; `unique_users_count` undefined -> "0 uses" (AC6). Add one case with `is_global: false`: `queryByRole('status')` is null and `queryByText(/^\d+ uses?$/)` is null. Run; the global cases must fail first.
- [ ] In `WorkflowCard.tsx`: replace the import at `:42` with `import MarketplaceUsesLabel from '@/components/MarketplaceUsesLabel'` (keep import ordering per lint) and the call at `:311` with `<MarketplaceUsesLabel count={workflow.unique_users_count ?? 0} />`. Leave the wrapper div (`:309`) and `WorkflowShared` branch as is.
- [ ] Delete `WorkflowMarketplace.tsx` and `WorkflowMarketplace.test.tsx`. Grep `src` for `WorkflowMarketplace`; zero hits allowed (docs outside `src` stay).
- [ ] Run `WorkflowCard.test.tsx` and `WorkflowCard.duplicateId.test.tsx`; all pass.

## Task 3: Workflows list integration test assertions

**Files:** modify `src/pages/workflows/__tests__/WorkflowsListPage.integration.test.tsx`

**Test-first: yes** - the existing `5 total uses` (`:254`) and `1 total use` (`:347`) assertions fail after Task 2; the private-workflow assertion (`:269`) is rewritten so it fails if the label appears.

- [ ] `:254` (global, count 5): assert `getByText('5 uses')` and `getByLabelText('5 total uses')`.
- [ ] `:337-347`: rename the test to `shows singular "1 use" for one use`; assert `getByText('1 use')` and `getByLabelText('1 total use')`.
- [ ] `:269` (private): replace `queryByText(/total uses/i)` with `queryByText(/^\d+ uses?$/)` and `queryByRole('status')` both null (after `waitForWorkflowLoaded`).

## Negative-constraint pass

- Shared/not-shared assistant branches unchanged: Task 1 edits only the GLOBAL path and dead helpers; their tests are untouched.
- No change to `MarketplaceUsesLabel`, `AssistantDetailsProfile`, `HostedUsesLabel`, other cards or other PrimeReact tooltips, no API/store/type change: no task touches them.
- Shared label does not coerce: Task 1 keeps `Number(... ?? 0)`; Task 2 passes `?? 0`.
- No docs outside `src` are edited; no commit; no ordering constraint with EPMCDME-17924 is encoded.
- Private workflow shows no label: Task 2 keeps the `WorkflowShared` branch; Tasks 2 and 3 assert absence by the new form.
