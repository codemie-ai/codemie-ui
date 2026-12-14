# Verification scenarios — EPMCDME-18146_improve-user-management-search

10 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-18146_improve-user-management-search_TC_001 | Details on a project member opens Users seeded with the member's email and user_id | P1 | e2e_ui | AC1 |
| EPMCDME-18146_improve-user-management-search_TC_002 | Arrival highlights only the selected member's row among lookalike rows (light theme) | P1 | e2e_ui | AC2, AC3 |
| EPMCDME-18146_improve-user-management-search_TC_003 | The highlight is visible and distinct in dark theme | P1 | e2e_ui | AC2 |
| EPMCDME-18146_improve-user-management-search_TC_004 | Editing the search box clears the highlight and the hint | P1 | e2e_ui | AC4 |
| EPMCDME-18146_improve-user-management-search_TC_005 | Changing a filter, resetting filters or applying saved filters clears the highlight | P2 | e2e_ui | AC4 |
| EPMCDME-18146_improve-user-management-search_TC_006 | Manual name and email search still works without highlight after the feature | P1 | e2e_ui | AC4 |
| EPMCDME-18146_improve-user-management-search_TC_007 | An unmatched user_id shows the non-blocking hint and the plain list, not while loading | P2 | e2e_ui | AC5 |
| EPMCDME-18146_improve-user-management-search_TC_008 | No user_id gives today's list with no highlight and no hint | P2 | e2e_ui | AC5, AC6 |
| EPMCDME-18146_improve-user-management-search_TC_009 | Hostile user_id values render nothing and navigate nowhere | P2 | e2e_ui |  |
| EPMCDME-18146_improve-user-management-search_TC_010 | Details on a member with no email, name or username pushes an empty search and no user_id | P2 | e2e_ui | AC1 |

### EPMCDME-18146_improve-user-management-search_TC_001 — Details on a project member opens Users seeded with the member's email and user_id

**Preconditions**

- log in as the `admin` test account
- a project has at least one member with an email

1. open Project Members for the project and choose Details on a member that has an email → the Users page opens
2. read the Users page URL and the search box → search equals the member's email and user_id equals the member's user id

- Verification: assert the URL query params and the search input value on arrival (spec Approach 1-2, AC1)
- Disposition: automate — critical path of the feature

### EPMCDME-18146_improve-user-management-search_TC_002 — Arrival highlights only the selected member's row among lookalike rows (light theme)

**Preconditions**

- log in as the `admin` test account
- light theme active
- the email search returns at least one lookalike row (similar name or substring email)

1. from Project Members choose Details on a member whose name has lookalikes in the Users list → the Users page shows the seeded search and the list
2. inspect the table rows for data-highlighted → exactly one row carries data-highlighted and its user id equals the user_id URL param
3. take a screenshot of the table with the highlighted row → the highlighted row is visibly distinct from the other rows

- Verification: count rows with data-highlighted, compare the row id with user_id, screenshot (spec AC2-AC3)
- Disposition: automate — critical path; AC2 colour check is pending Stage 7

### EPMCDME-18146_improve-user-management-search_TC_003 — The highlight is visible and distinct in dark theme

**Preconditions**

- log in as the `admin` test account
- dark theme active
- the Users list is seeded by Details with a member whose row is on the page

1. arrive on Users via Details on a member → the seeded search and list render in dark theme
2. take a screenshot of the highlighted row → the highlight background differs from the surrounding rows and from the selected-row colour

- Verification: screenshot in dark theme and compare against the non-highlighted rows (plan risk: highlight colour vs selected-row colour unchecked in both themes)
- Disposition: automate — AC2 visual check in the second theme

### EPMCDME-18146_improve-user-management-search_TC_004 — Editing the search box clears the highlight and the hint

**Preconditions**

- log in as the `admin` test account
- arrived on Users via Details with a highlighted row

1. type a character into the search box → no row carries data-highlighted
2. check the page for the selected-user hint line → the hint is gone

- Verification: count data-highlighted rows and hint elements before and after the edit (spec AC4)
- Disposition: automate — critical path of the clearing rule

### EPMCDME-18146_improve-user-management-search_TC_005 — Changing a filter, resetting filters or applying saved filters clears the highlight

**Preconditions**

- log in as the `admin` test account
- arrived on Users via Details with a highlighted row
- at least one saved filter set exists or can be saved

1. change one filter control → no row carries data-highlighted and the hint is gone
2. re-arrive via Details, then reset filters → no row carries data-highlighted and the hint is gone
3. re-arrive via Details, then apply a saved filter set → no row carries data-highlighted and the hint is gone

- Verification: repeat the highlight and hint counts after each of the three actions (spec AC4, plan Task 2)
- Disposition: automate — edge cases of the clearing rule

### EPMCDME-18146_improve-user-management-search_TC_006 — Manual name and email search still works without highlight after the feature

**Preconditions**

- log in as the `admin` test account
- open Users directly with no URL params

1. type a name fragment into the search box and wait for the debounce → the list filters by name, no row is highlighted, no hint
2. replace it with an email fragment → the list filters by email, no row is highlighted, no hint

- Verification: assert the list changes and the highlight and hint stay absent (spec AC4, non-goal: search semantics unchanged)
- Disposition: automate — regression guard for manual search

### EPMCDME-18146_improve-user-management-search_TC_007 — An unmatched user_id shows the non-blocking hint and the plain list, not while loading

**Preconditions**

- log in as the `admin` test account
- a Users URL with a non-empty search and a user_id that no loaded row carries

1. open the Users URL with that search and user_id → during loading no hint line is shown
2. wait for the list to load → the plain list renders and one non-blocking hint line appears above the table; no error state or modal

- Verification: sample the hint during loading and after load; assert no modal or error role (spec AC5)
- Disposition: automate — AC5 unmatched and loading guard

### EPMCDME-18146_improve-user-management-search_TC_008 — No user_id gives today's list with no highlight and no hint

**Preconditions**

- log in as the `admin` test account

1. open the Users page with a search param but no user_id, and with no params at all → the list renders as before, no row carries data-highlighted, no hint is shown

- Verification: assert no data-highlighted and no hint in both URLs (spec AC5, AC6 budget seed unaffected)
- Disposition: automate — AC5 missing-id branch

### EPMCDME-18146_improve-user-management-search_TC_009 — Hostile user_id values render nothing and navigate nowhere

**Preconditions**

- log in as the `admin` test account
- the plan's security pin: user_id is untrusted query input

1. open the Users URL with search set and user_id set to an HTML tag payload → no injected element appears, no hint text contains the payload, no row is highlighted
2. open the Users URL with search set and user_id set to a javascript: URL → no hint text contains the payload, no row is highlighted, the page does not navigate away

- Verification: check the DOM for injected nodes and the page URL after load (plan security pin; security-patterns.md)
- Disposition: automate — untrusted query input pinned by the plan

### EPMCDME-18146_improve-user-management-search_TC_010 — Details on a member with no email, name or username pushes an empty search and no user_id

**Preconditions**

- log in as the `admin` test account
- a project member with no email, name or username exists in the test data

1. choose Details on that member → the Users page opens with an empty search and no user_id in the URL, the unfiltered list renders with no highlight

- Verification: read the URL and the search box after Details (review CR-002 advisory)
- Disposition: automate — edge case from the code review advisory CR-002

