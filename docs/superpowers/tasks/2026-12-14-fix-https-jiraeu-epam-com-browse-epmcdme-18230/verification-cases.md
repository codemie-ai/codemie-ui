# Verification scenarios — EPMCDME-18230

10 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-18230_TC_001 | Reported steps: select users and Bulk Actions stays visible | P1 | e2e_ui | AC1 |
| EPMCDME-18230_TC_002 | Bulk Actions not clipped from 1024 to 1440px with Budget filter and Clear shown | P1 | e2e_ui | AC1, AC2 |
| EPMCDME-18230_TC_003 | Bulk Actions not clipped from 1024 to 1440px with Budget filter off and Clear hidden | P1 | e2e_ui | AC1, AC2 |
| EPMCDME-18230_TC_004 | Multi-digit selection count does not clip Bulk Actions | P2 | e2e_ui | AC1, AC2 |
| EPMCDME-18230_TC_005 | No selection leaves no blank band above the table | P1 | e2e_ui | AC3 |
| EPMCDME-18230_TC_006 | Bulk Actions menu is usable and Clear selection restores the toolbar | P2 | e2e_ui | AC1 |
| EPMCDME-18230_TC_007 | Search and filters stay operable; Clear shown only with an active filter | P2 | e2e_ui | AC3 |
| EPMCDME-18230_TC_008 | Below lg the filter grid is unchanged | P2 | e2e_ui | AC3 |
| EPMCDME-18230_TC_009 | User table keeps its layout under the new toolbar | P2 | e2e_ui | AC3 |
| EPMCDME-18230_TC_010 | Non-admin maintainer gets filters but no selection or bulk wrapper | P3 | e2e_ui | AC3 |

### EPMCDME-18230_TC_001 — Reported steps: select users and Bulk Actions stays visible

**Preconditions**

- signed in as an admin test account
- Budget management enabled
- user list has 25 users

1. open Settings > Administration > Users management at 1280px wide → filters and table render
2. tick the checkboxes of two users → toolbar shows 2 selected and a Bulk Actions button
3. measure the Bulk Actions button against the toolbar row and the viewport → button lies fully inside both; it is not clipped beyond the right edge

- Verification: bounding boxes of the Bulk Actions button, the toolbar row and the viewport; screenshot
- Disposition: automate — run by verification

### EPMCDME-18230_TC_002 — Bulk Actions not clipped from 1024 to 1440px with Budget filter and Clear shown

**Preconditions**

- signed in as an admin test account
- Budget management enabled
- user list has 25 users
- a Status filter is applied so the Clear button is shown

1. select three users and open the page at 1024, 1100, 1200, 1280, 1366 and 1440px wide → toolbar shows 3 selected, the filters and Clear button
2. at each width compare the Bulk Actions button with the toolbar row and viewport → button fully inside both, no horizontal scroll on the page, filters not overlapping the bar

- Verification: per-width bounding boxes; screenshot at the narrowest width
- Disposition: automate — run by verification

### EPMCDME-18230_TC_003 — Bulk Actions not clipped from 1024 to 1440px with Budget filter off and Clear hidden

**Preconditions**

- signed in as an admin test account
- Budget management disabled
- user list has 25 users
- no filter applied

1. select three users and open the page at 1024, 1100, 1200, 1280, 1366 and 1440px wide → toolbar shows 3 selected; no Budget filter and no Clear button
2. at each width compare the Bulk Actions button with the toolbar row and viewport → button fully inside both, no horizontal scroll

- Verification: per-width bounding boxes; screenshot at the narrowest width
- Disposition: automate — run by verification

### EPMCDME-18230_TC_004 — Multi-digit selection count does not clip Bulk Actions

**Preconditions**

- signed in as an admin test account
- Budget management enabled
- user list has 25 users
- 120 users in total
- a Status filter is applied so the Clear button is shown

1. tick the header select-all checkbox at 1024px and at 1440px wide → toolbar shows 120 selected
2. compare the Bulk Actions button with the toolbar row and viewport → button fully inside both, the 120 selected text stays on one line

- Verification: bounding boxes and the selection text line count; screenshot at 1024px
- Disposition: automate — run by verification

### EPMCDME-18230_TC_005 — No selection leaves no blank band above the table

**Preconditions**

- signed in as an admin test account
- Budget management enabled
- user list has 25 users
- nothing selected

1. open the page at 1024, 1100, 1200, 1280, 1366 and 1440px wide with Budget filter on and with a filter applied → filters and table render, no Bulk Actions button
2. compare the toolbar row height with the filter group height → row is the filter group height or the 68px minimum, with no extra empty band; the right-hand wrapper is not displayed

- Verification: row and filter group heights, computed display of the wrapper; screenshot
- Disposition: automate — run by verification

### EPMCDME-18230_TC_006 — Bulk Actions menu is usable and Clear selection restores the toolbar

**Preconditions**

- signed in as an admin test account
- Budget management enabled
- user list has 25 users

1. select two users at 1024px wide and open the Bulk Actions menu → menu items are shown inside the viewport
2. close the menu and press Clear selection → selection and Bulk Actions button disappear; filters stay

- Verification: menu item visibility and bounding boxes; screenshot
- Disposition: automate — run by verification

### EPMCDME-18230_TC_007 — Search and filters stay operable; Clear shown only with an active filter

**Preconditions**

- signed in as an admin test account
- Budget management enabled
- user list has 25 users

1. type a name in Search → the users request carries that search term and the Clear All button appears
2. pick Status Active, then press Clear All → filters reset, Clear All disappears, the unfiltered list is requested

- Verification: captured users requests, visibility of Clear All; screenshot
- Disposition: automate — run by verification

### EPMCDME-18230_TC_008 — Below lg the filter grid is unchanged

**Preconditions**

- signed in as an admin test account
- Budget management enabled
- user list has 25 users

1. open the page at 800px wide → filters show as a two column grid spanning the full width
2. select two users → the Bulk Actions bar is fully visible inside the viewport

- Verification: computed display and grid-template-columns of the filter group; bounding boxes; screenshot
- Disposition: automate — run by verification

### EPMCDME-18230_TC_009 — User table keeps its layout under the new toolbar

**Preconditions**

- signed in as an admin test account
- Budget management enabled
- user list has 25 users

1. open the page at 1024px and at 1440px wide → table header, ten rows and pagination render
2. compare the table top with the toolbar and the page width with the viewport → table sits below the toolbar without overlap and the page has no horizontal scroll

- Verification: bounding boxes and document scroll width; screenshot
- Disposition: automate — run by verification

### EPMCDME-18230_TC_010 — Non-admin maintainer gets filters but no selection or bulk wrapper

**Preconditions**

- signed in as a maintainer test account who is not an admin
- Budget management enabled

1. open the page at 1280px wide → filters including Budget render, there is no selection column
2. inspect the right-hand wrapper → wrapper is not displayed and the row is not taller than the filter group

- Verification: selection column absence, computed display of the wrapper, row height; screenshot
- Disposition: automate — run by verification

