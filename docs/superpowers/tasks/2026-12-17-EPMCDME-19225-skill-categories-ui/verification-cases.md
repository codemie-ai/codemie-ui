# Verification scenarios — EPMCDME-19225

11 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-19225_TC_001 | Usage grid is two rows of four with three-digit counts at three widths | P1 | e2e_ui | 8, AC-22 |
| EPMCDME-19225_TC_002 | Every counter has the right tooltip and accessible label at three widths | P1 | e2e_ui | AC-22, 2 |
| EPMCDME-19225_TC_003 | Skill counters open the right Skills list with only that category in the filter | P1 | e2e_ui | AC-25, 5, 4 |
| EPMCDME-19225_TC_004 | Category used only by skills cannot be deleted and the copy names skills | P1 | e2e_ui | AC-23, 3 |
| EPMCDME-19225_TC_005 | Response without skill counts shows Usage unavailable and Delete disabled | P2 | e2e_ui | 3 |
| EPMCDME-19225_TC_006 | Skill details show category names, never ids | P1 | e2e_ui | 6 |
| EPMCDME-19225_TC_007 | Create and edit skill pickers offer the platform categories and store ids | P1 | e2e_ui | AC-19, 1 |
| EPMCDME-19225_TC_008 | Publish to marketplace picker offers the platform categories | P1 | e2e_ui | AC-19, 1 |
| EPMCDME-19225_TC_009 | Skills list category filter is built from the platform categories in every scope | P2 | e2e_ui | AC-24, 4 |
| EPMCDME-19225_TC_010 | Saved filter with a deleted category id is cleaned up | P1 | e2e_ui | 7 |
| EPMCDME-19225_TC_011 | Failed category request removes nothing from the saved filter | P1 | e2e_ui | 7 |

### EPMCDME-19225_TC_001 — Usage grid is two rows of four with three-digit counts at three widths

**Preconditions**

- categories API mocked at the browser level, no real backend or credentials
- admin test account stubbed in the harness
- a category whose eight counts are all three-digit

1. open Categories management at 1280, 1440 and 1920 px → Usage cell shows two rows of four counters, project row above marketplace row, no row headers
2. measure each counter and the cell → no counter is clipped, overlaps a sibling or wraps its icon and count; the Usage cell does not scroll horizontally
3. look at the Actions column → Actions button stays visible and inside the table
4. capture the Usage column → one screenshot per width

- Verification: bounding boxes of the 8 counters per width, row grouping by top offset, scrollWidth vs clientWidth, Actions visibility; screenshot per width
- Disposition: automate — run by verification

### EPMCDME-19225_TC_002 — Every counter has the right tooltip and accessible label at three widths

**Preconditions**

- categories API mocked at the browser level, no real backend or credentials
- admin test account stubbed in the harness
- a category with distinct counts per counter

1. At each of 1280, 1440 and 1920 px: read the aria-label of each of the eight counters → labels are "Open N <scope> <entity> in <category>" (plain value for hosted apps while the flag is off), project and marketplace distinct
2. At each of 1280, 1440 and 1920 px: hover each counter → tooltip reads "Project assistants", "Marketplace assistants", ... "Project skills", "Marketplace skills"

- Verification: aria-label and rendered react-tooltip text per counter per width
- Disposition: automate — run by verification

### EPMCDME-19225_TC_003 — Skill counters open the right Skills list with only that category in the filter

**Preconditions**

- categories API mocked at the browser level, no real backend or credentials
- admin test account stubbed in the harness
- a Skills filter already saved for project and marketplace scopes with other filters

1. click the project skill counter of a category → opens /skills/project; saved skills.project filter is exactly categories:[id]; list request carries only that category and the project scope
2. go back and click the marketplace skill counter → opens /skills/marketplace; saved skills.marketplace filter is exactly categories:[id]; list request carries only that category and the marketplace scope

- Verification: localStorage filters and intercepted v1/skills requests
- Disposition: automate — run by verification

### EPMCDME-19225_TC_004 — Category used only by skills cannot be deleted and the copy names skills

**Preconditions**

- categories API mocked at the browser level, no real backend or credentials
- admin test account stubbed in the harness
- a category whose only non-zero counts are skill counts

1. open Categories management → the category shows counters, not "-"
2. open the row actions → Delete is disabled and its tooltip names skills
3. open Edit for that category → the modal warning names skills

- Verification: DOM state of the Delete menu item, tooltip text, modal text
- Disposition: automate — run by verification

### EPMCDME-19225_TC_005 — Response without skill counts shows Usage unavailable and Delete disabled

**Preconditions**

- categories API mocked at the browser level, no real backend or credentials
- admin test account stubbed in the harness
- a category response with the six old counts and no skill counts

1. open Categories management → the Usage cell reads "Usage unavailable"
2. open the row actions → Delete is disabled with the usage-unavailable tooltip

- Verification: DOM text and disabled state
- Disposition: automate — run by verification

### EPMCDME-19225_TC_006 — Skill details show category names, never ids

**Preconditions**

- categories API mocked at the browser level, no real backend or credentials
- admin test account stubbed in the harness
- skills with resolved, partly unresolved, unresolved ids and a failing category list

1. open a skill whose ids all resolve → Categories section lists the names, no raw id
2. open a skill with one unresolved id → only the resolved name is shown
3. open a skill whose ids all fail to resolve → no Categories section and no "No categories assigned"
4. open a skill while the category request fails → no Categories section and no raw id

- Verification: sidebar text
- Disposition: automate — run by verification

### EPMCDME-19225_TC_007 — Create and edit skill pickers offer the platform categories and store ids

**Preconditions**

- categories API mocked at the browser level, no real backend or credentials
- admin test account stubbed in the harness
- platform category list with more than three entries

1. open New skill and open the Categories picker → options are exactly the platform category names from /v1/skills/categories
2. select four categories → a fourth is refused with a limit-of-3 message
3. open Edit for a skill with a stored id → the picker shows the name for that id, and the submitted payload carries ids

- Verification: picker options, error text, intercepted payload
- Disposition: automate — run by verification

### EPMCDME-19225_TC_008 — Publish to marketplace picker offers the platform categories

**Preconditions**

- categories API mocked at the browser level, no real backend or credentials
- admin test account stubbed in the harness

1. open the publish modal of a skill → picker options are exactly the platform category names; the seeded id shows as its name
2. pick categories and submit → publish request carries ids

- Verification: picker options, intercepted publish payload
- Disposition: automate — run by verification

### EPMCDME-19225_TC_009 — Skills list category filter is built from the platform categories in every scope

**Preconditions**

- categories API mocked at the browser level, no real backend or credentials
- admin test account stubbed in the harness

1. open project, marketplace and favorites Skills lists and open the Categories filter → options are the platform category names in each scope

- Verification: filter options per scope
- Disposition: automate — run by verification

### EPMCDME-19225_TC_010 — Saved filter with a deleted category id is cleaned up

**Preconditions**

- categories API mocked at the browser level, no real backend or credentials
- admin test account stubbed in the harness
- saved skills.project filter holds one live and one deleted category id and another filter

1. open the project Skills list → the deleted id is removed from the saved filter and the URL; the live id and the other filter remain; the list request carries no deleted id

- Verification: localStorage, URL and intercepted list requests
- Disposition: automate — run by verification

### EPMCDME-19225_TC_011 — Failed category request removes nothing from the saved filter

**Preconditions**

- categories API mocked at the browser level, no real backend or credentials
- admin test account stubbed in the harness
- saved skills.project filter holds a category id missing from the list; GET /v1/skills/categories fails, then returns a non-array body

1. open the project Skills list while the category request fails → saved filter and URL keep every id
2. open it again with a 200 body that is not an array → saved filter and URL keep every id

- Verification: localStorage and URL after failure and non-array body
- Disposition: automate — run by verification

