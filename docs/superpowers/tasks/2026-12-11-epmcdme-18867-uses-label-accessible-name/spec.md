# EPMCDME-18867: MarketplaceUsesLabel accessible name must contain its visible text

## Problem
`src/components/MarketplaceUsesLabel/MarketplaceUsesLabel.tsx:26-40` shows "1.2K uses" but sets `aria-label="1,200 total uses"`. A speech-control user saying "click 1.2K uses" does not match the accessible name (WCAG 2.5.3 Label in Name). One string, `exact` (l.28), feeds both `aria-label` and the tooltip `data-tooltip-content`.

## Scope and base
- The fix targets the code of EPMCDME-18070 (MR !2407, `origin/EPMCDME-18070_use-shared-uses-label`), where HostedApplicationCard, the assistant card (via StatusLabel) and WorkflowCard all use the shared label. Implementation must run on a branch containing that work; branch/base handling is decided at plan/implementation stage.
- On the current branch (main-based) only HostedApplicationCard uses the shared label; StatusLabel there is a separate duplicate with the same mismatch.
- Assumption (not verified from this branch; the 18070 files could not be read here): after 18070, StatusLabel and WorkflowCard render `MarketplaceUsesLabel` and need no component change beyond the shared label. Plan stage must confirm this against the 18070 code, and that StatusLabel no longer has its own aria-label.
- This spec supersedes 18070 AC3 and NG4 for the shared label. Editing the 18070 documents is done on that MR, not here.

## Behavior
- The accessible name of the label equals its visible text ("1.2K uses", "1 use"), on every consumer.
- The exact count ("1,200 total uses", "1 total use") stays in the hover tooltip only.
- aria-label and tooltip content no longer share one string. An `<output>` (role status) takes its name only from author attributes, so the aria-label stays, set to the visible text.
- Visual output is unchanged.

## Acceptance criteria
1. On every consumer the accessible name equals the visible text (singular and plural).
2. The tooltip content still shows the exact "N total use(s)".
3. Tests updated: MarketplaceUsesLabel, StatusLabel, WorkflowCard, WorkflowsListPage integration and HostedApplicationCard assertions use the visible text as label; tooltip assertions keep the exact text. One test asserts the aria-label equals the visible text.
4. Lint, typecheck and affected tests pass.

## Non-goals
- No change to the compact/exact formatting helpers (`formatMetricCount`, `formatExactCount`).
- No change to details-page labels (`HostedUsesLabel`, `AssistantDetailsProfile`).
- No visual or tooltip-mechanism change.
- No edits to the 18070 story/plan documents.

## Decisions
- aria-label equal to the visible text over "1.2K uses (1,200 total)" — the user judged the longer name too long — user
- Exact count in the tooltip only over also exposing it in the accessible name — user
- Target the 18070 code so all three consumers are fixed together over fixing only the hosted card on main — user
- Supersede 18070 AC3/NG4 in this spec only, without editing 18070 docs — user
- Keep aria-label (set to visible text) over removing it, because `<output>` has no name from content — assumption

## Risks
- AC "exact count available to assistive tech" is met via the tooltip only, which assistive tech may not announce.
