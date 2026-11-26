# EPMCDME-17133 follow-up: align project tabs with shared Tab styling

**Goal:** `ProjectDetailsNavigation` tabs match `components/Tabs/Tab.tsx` visually, with no double bottom line on selected+focused tabs.

**Commit per task using the repository's existing convention** (ticket key EPMCDME-17133).

## Assumptions

- Reuse the shared Tab *classes* by copying the relevant ones into the nav. `TabsButton` is not reused because it needs `Tab.element` and `Tabs` forces a `tabpanel`; the page renders content itself (technical-analysis.md section 2). `Tab.tsx` and `Tabs.tsx` are not touched.
- No guide in `.ai-run/guides` mentions `focus-visible`. The focus style follows the `Accordion.tsx:69` precedent: `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:ring-inset`.
- An inset ring paints inside the button's border box, so the 2px `border-b-2` underline is unchanged. The ring is also not clipped by `overflow-x-auto`, which makes the tablist `p-1` unnecessary.
- The nav keeps its `border-border-structural` divider, sticky and bleed layout. Only the tab buttons and tablist change.
- The visual result cannot be confirmed from code. The caller's browser verification stage must check light and dark themes.
- Existing `ProjectDetailsPage.test.tsx` queries by role and name only, so it should still pass. No new tests.

## Task 1: Align tab button and tablist classes

**Files:** Modify `src/pages/settings/administration/projectsManagement/ProjectDetailsNavigation.tsx:72-86`

- [ ] On the tablist div (line 72), drop `p-1`: `flex gap-1 overflow-x-auto`. The button's own border then sits directly on the nav's `border-b` divider.
- [ ] Replace the button `cn(...)` classes (lines 81-86):
  - Base: `shrink-0 px-2 pt-2 pb-4 text-sm text-text-primary border-b-2 border-transparent transition hover:border-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:ring-inset`. The paddings, `text-text-primary`, `border-b-2`, `border-transparent` and `hover:border-text-secondary` mirror `Tab.tsx:45`.
  - Active: `border-text-primary hover:border-text-primary font-semibold cursor-default`, mirroring `Tab.tsx:46`.
  - Remove the `relative` class and the entire `after:` marker, the `text-text-quaternary` branch and `font-medium`.
- [ ] Leave roles, `aria-selected`, `onClick` (`router.push`) and the exports untouched.

Test-first: no — pure styling with no behavior change. Roles, `aria-selected` and navigation are already covered by `ProjectDetailsPage.test.tsx:171,310-320`. Project rule: write tests only when asked.

**Check:** run `ProjectDetailsPage.test.tsx` on its own, then lint and type-check one at a time. Update the test only if it breaks.

## Negative-constraint pass

- Do not modify shared `Tab.tsx` or `Tabs.tsx`: Task 1 touches only `ProjectDetailsNavigation.tsx`.
- No inset `after:` accent bar: removed in Task 1.
- No extra or thicker bottom line when selected and focused: the focus ring is inset and the underline is the border only, with no second marker.
- Do not write new tests unless needed: none planned.
- negative-constraints: all listed above are honored; there is no Non-goals section.
