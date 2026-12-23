# Verification scenarios — EPMCDME-19242

15 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-19242_TC_001 | Platform admin opens Cohorts management from the sidebar | P1 | e2e_ui | AC1 |
| EPMCDME-19242_TC_002 | List shows predefined cohorts from Enrichment and filters by type | P1 | e2e_ui | AC2, AC16, AC17 |
| EPMCDME-19242_TC_003 | Create page pages users and filters them by several values | P1 | e2e_ui | AC3, AC4 |
| EPMCDME-19242_TC_004 | Hand-ticked users persist across pages and header ticks only the page | P1 | e2e_ui | AC5 |
| EPMCDME-19242_TC_005 | Select all N users counts, unticks and resets on filter change | P1 | e2e_ui | AC6 |
| EPMCDME-19242_TC_006 | Create a custom cohort and see it become ready | P1 | e2e_ui | AC7, AC7a |
| EPMCDME-19242_TC_007 | Duplicate cohort name shows the backend error | P2 | e2e_ui | AC7 |
| EPMCDME-19242_TC_008 | Row actions differ by type and Delete removes a custom cohort | P1 | e2e_ui | AC8, AC16 |
| EPMCDME-19242_TC_009 | Assign models popup is pre-filled, blocks empty save and persists | P1 | e2e_ui | AC9 |
| EPMCDME-19242_TC_010 | Details page tabs and Overview content | P1 | e2e_ui | AC10, AC11, AC16 |
| EPMCDME-19242_TC_011 | Members tab is read-only, paged and searchable | P1 | e2e_ui | AC12 |
| EPMCDME-19242_TC_012 | Models tab edits, saves and clears inline | P1 | e2e_ui | AC13 |
| EPMCDME-19242_TC_013 | Non platform admin gets no entry and is refused direct access | P2 | e2e_ui | AC14 |
| EPMCDME-19242_TC_014 | A load error shows an error with Retry | P2 | e2e_ui | AC15 |
| EPMCDME-19242_TC_015 | Empty list offers New cohort and the create page blocks an empty cohort | P2 | e2e_ui | AC2, AC3, AC7 |

### EPMCDME-19242_TC_001 — Platform admin opens Cohorts management from the sidebar

**Preconditions**

- backend from EPMCDME-19241 running locally
- features:cohortsEnabled is on
- logged in as the platform-admin test account

1. open the settings administration area → a sidebar entry 'Cohorts management' is shown
2. click 'Cohorts management' → a list page like Projects opens with a type filter, Country, Job title, Primary skill and Job title group filters, and pagination
3. open the Country filter → the filter opens with a search box for its values

- Verification: assert sidebar entry, filter controls and pagination are visible; story AC1
- Disposition: automate — run by verification

### EPMCDME-19242_TC_002 — List shows predefined cohorts from Enrichment and filters by type

**Preconditions**

- Enrichment data loaded in the local backend
- logged in as the platform-admin test account

1. open the Cohorts management list → rows show name as a link, type, country, job title, primary skill, job title group (value or 'Mixed'), a members badge and models or 'No restriction'
2. look for predefined cohorts → predefined cohorts built from Enrichment values (for example a country) are listed
3. set the type filter to Predefined, then Custom, then both → the list shows only that kind, then both kinds

- Verification: assert column headers, a Predefined row, and row types after each type filter change; story AC2, AC16, AC17
- Disposition: automate — run by verification

### EPMCDME-19242_TC_003 — Create page pages users and filters them by several values

**Preconditions**

- logged in as the platform-admin test account

1. click New cohort → a create page opens with a name field and a users table with a total and page sizes 25, 50, 100
2. change page size to 50 → up to 50 rows are shown and the total is unchanged
3. choose two Country values through the filter's search box → the table and total update after a loading state and every row matches one of the two countries; Clear All is shown
4. add a Job title value → the total drops or stays and rows match both filters
5. click Clear All → filters are cleared, the original total returns and Clear All is hidden

- Verification: assert total text, row attribute cells and Clear All visibility; story AC3, AC4
- Disposition: automate — run by verification

### EPMCDME-19242_TC_004 — Hand-ticked users persist across pages and header ticks only the page

**Preconditions**

- on the create page with more than one page of users

1. tick two rows on page 1 → the counter shows '2 selected'
2. go to page 2 and tick one row, then return to page 1 → the counter shows '3 selected' and the two rows on page 1 are still ticked
3. tick the header checkbox on page 2 → the counter grows by the rows of page 2 only, not by the total

- Verification: assert counter text and checkbox states; story AC5
- Disposition: automate — run by verification

### EPMCDME-19242_TC_005 — Select all N users counts, unticks and resets on filter change

**Preconditions**

- on the create page with a filter matching more users than one page
- one user ticked by hand on a different filter result

1. tick the header checkbox so the whole page is ticked → 'Select all N users' is offered, N the current total
2. choose 'Select all N users' → the counter shows N selected plus any hand-ticked users outside the result, each counted once
3. untick one row → the counter drops by one
4. change a filter → the select-all is reset and the hand-ticked users stay counted

- Verification: assert offer text, counter values after each step; story AC6 as reworked by code review (offered on any fully ticked page)
- Disposition: automate — run by verification

### EPMCDME-19242_TC_006 — Create a custom cohort and see it become ready

**Preconditions**

- on the create page
- a unique disposable cohort name

1. look at Create with no name and no users → Create is disabled
2. enter the name but tick no users → Create is still disabled
3. tick users → Create is enabled and shows the resulting count
4. click Create → a confirmation says the cohort is being created and the list opens
5. find the new row → it shows a 'Creating' status with View and Assign models limited, or is already Ready
6. wait while on the list → the status clears, a toast says the cohort is ready, and its member count matches the selection

- Verification: assert button disabled states and label, toast texts, row status cell; story AC7, AC7a
- Disposition: automate — run by verification

### EPMCDME-19242_TC_007 — Duplicate cohort name shows the backend error

**Preconditions**

- the cohort from TC_006 exists

1. open New cohort, enter the same name, tick a user and click Create → an error about the duplicate name is shown on the create page and the admin stays there

- Verification: assert the error message on the create page and the URL unchanged; story AC7
- Disposition: automate — run by verification

### EPMCDME-19242_TC_008 — Row actions differ by type and Delete removes a custom cohort

**Preconditions**

- a disposable custom cohort exists
- logged in as the platform-admin test account

1. open the actions menu of a predefined row → View and Assign models are offered and Delete cohort is not
2. open the actions menu of the custom row → View, Assign models and Delete cohort are offered
3. choose Delete cohort and confirm → a confirmation is asked first, then the row is gone from the list after reload

- Verification: assert menu items and row absence after reload; story AC8, AC16
- Disposition: automate — run by verification

### EPMCDME-19242_TC_009 — Assign models popup is pre-filled, blocks empty save and persists

**Preconditions**

- a Ready cohort exists

1. choose Assign models in its row menu → a popup opens with the model table, search, provider, premium only and selected only controls, pre-filled with the cohort's models
2. untick every model and try to save → saving is blocked
3. tick one model and save → the popup closes and the row shows that model
4. reload the list → the row still shows that model

- Verification: assert popup controls, Save disabled state, row models cell before and after reload; story AC9
- Disposition: automate — run by verification

### EPMCDME-19242_TC_010 — Details page tabs and Overview content

**Preconditions**

- a predefined cohort is listed

1. click a predefined cohort's name → a details page opens with Overview, Members and Models tabs
2. read Overview → it shows the type, attributes, member count, the rules (platform, then cohort, then project; intersection across cohorts), a worked example, and that members follow Enrichment automatically
3. go back and choose View in the row menu → the same details page opens

- Verification: assert tab names and Overview texts; story AC10, AC11, AC16
- Disposition: automate — run by verification

### EPMCDME-19242_TC_011 — Members tab is read-only, paged and searchable

**Preconditions**

- a cohort with members

1. open the Members tab → a list of members with a total and pagination is shown, with no selection checkboxes or edit actions
2. search for one member's name → the list and total narrow to matching members

- Verification: assert total, pagination and search result; story AC12
- Disposition: automate — run by verification

### EPMCDME-19242_TC_012 — Models tab edits, saves and clears inline

**Preconditions**

- a Ready cohort exists

1. open the Models tab and click Edit → the model table becomes editable
2. tick one model and Save → the saved model is shown read-only
3. click Clear and confirm if asked → 'No restriction' is shown
4. reload the page → 'No restriction' is still shown

- Verification: assert model list and 'No restriction' before and after reload; story AC13
- Disposition: automate — run by verification

### EPMCDME-19242_TC_013 — Non platform admin gets no entry and is refused direct access

**Preconditions**

- logged in as a test account that is not a platform admin (maintainer or plain user)

1. open the settings area → no 'Cohorts management' entry is shown
2. open the cohorts list URL directly → the page is refused (not found or access error), with no cohort data shown

- Verification: negative control against TC_001; story AC14 as reworked by code review (platform admin only)
- Disposition: automate — run by verification

### EPMCDME-19242_TC_014 — A load error shows an error with Retry

**Preconditions**

- logged in as the platform-admin test account

1. open the details URL of a cohort id that does not exist → an error banner with a Retry action is shown instead of the page content
2. click Retry → the load is tried again and the error remains

- Verification: backend-produced 404; assert banner and Retry; story AC15
- Disposition: automate — run by verification

### EPMCDME-19242_TC_015 — Empty list offers New cohort and the create page blocks an empty cohort

**Preconditions**

- the local backend has no cohorts
- logged in as the platform-admin test account

1. open the Cohorts management list → an empty state offers New cohort
2. click New cohort in the empty state → the create page opens with a name field, a users table with a total, and page sizes 25, 50, 100
3. enter a name with no users ticked → Create stays disabled

- Verification: assert the empty state, create page controls and the disabled Create; story AC2, AC3, AC7
- Disposition: automate — run by verification

