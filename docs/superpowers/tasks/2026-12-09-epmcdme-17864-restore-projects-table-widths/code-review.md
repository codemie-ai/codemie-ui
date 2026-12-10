---
schema: sdlc-factory/code-review@1
decision: approve
reviewed_head: 5e69baca1a6f9f5fc9c1194d31582afdf658a7cd
---

# Code review — 2026-12-09-epmcdme-17864-restore-projects-table-widths

**Decision:** approve (final round, author decision on both findings)  
**Reviewed head:** `5e69baca1` · **Base:** `81196e2a8` · **Rounds:** final · **Profile:** compact (2 files, +38/−14)

The automated final round returned request-changes with low confidence and two findings. Neither is a
defect in the code: one is a deliberate deviation from the ticket's suggested width, the other a
test-coverage gap. The author reviewed both and approves the change as is.

## Findings — 2, both resolved by author decision

- **CR-001 — Users width differs from the ticket's `w-[10%]`** (`ProjectsManagementFull.tsx`).
  Accepted. The ticket's 10% was a starting suggestion. Measurements showed `w-28` keeps the badge
  fully visible at every width when Budgets is shown, and that with Budgets hidden a fixed-width Users
  column takes all spare table width, so Users switches to `w-[12%]` there. The MR description
  records the measurements and screenshots.
- **CR-002 — no unit test with both feature flags off** (`ProjectsManagementFull.costCenterHeader.test.tsx`).
  Waived. The Users width depends only on the budget flag, which both tests cover; the cost center
  flag only hides its own column. The both-flags-off layout was checked in the browser at 1024, 1280,
  1440 and 1920px (screenshots in the MR).

## Checked and clean

Created `w-[10%]` · Assignments `w-[21%]` · Actions `w-[6%]` · Name, Cost center and Budgets unchanged.

## Coverage

Lenses: edge-case pass · acceptance pass (against EPMCDME-18800) · blind and verification-gap n/a
(compact profile) · standards n/a (compact profile).
