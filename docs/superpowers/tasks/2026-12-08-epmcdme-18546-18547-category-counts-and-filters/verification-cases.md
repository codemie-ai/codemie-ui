# Verification scenarios — EPMCDME-18546

9 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-18546_TC_001 | Each of the six usage counts on the categories admin page is a button that opens its pre-filtered list | P1 | e2e_ui | AC1, AC2, AC3 |
| EPMCDME-18546_TC_002 | Assistant and workflow drill-downs apply the category filter to the list request | P1 | e2e_ui | AC2 |
| EPMCDME-18546_TC_003 | Hosted drill-downs send the documented request shape | P1 | e2e_ui | AC3 |
| EPMCDME-18546_TC_004 | is_global stays out of the normal Project tab and survives Apply on a drill-down URL | P2 | e2e_ui | AC4 |
| EPMCDME-18546_TC_005 | A zero count is still a button and keyboard activation works | P2 | e2e_ui | AC5 |
| EPMCDME-18547_TC_006 | Create, rename and delete reach the category filters on assistants, workflows and hosted apps without reload | P1 | e2e_ui | AC6 |
| EPMCDME-18547_TC_007 | A deleted category id saved in filters or in the hosted URL is dropped once categories load | P1 | e2e_ui | AC7 |
| EPMCDME-18547_TC_008 | A hosted INVALID_FILTER 422 shows 'category no longer exists' | P2 | e2e_ui | AC8 |
| EPMCDME-18547_TC_009 | A failed category re-fetch after a successful delete does not fail the delete | P3 | e2e_ui |  |

### EPMCDME-18546_TC_001 — Each of the six usage counts on the categories admin page is a button that opens its pre-filtered list

**Preconditions**

- logged in as the admin test account
- at least one category exists with non-zero usage

1. open /settings/administration/categories and locate one category row → the usage cell shows six count buttons (assistants, workflows, hosted apps; project and marketplace each)
2. click the assistants project count, then go back → the assistants Project list opens (assistants-project route)
3. click the assistants marketplace count, then go back → the assistants Marketplace list opens
4. click the workflows project count, then go back → the workflows All list opens (workflows-all)
5. click the workflows marketplace count, then go back → the workflows Marketplace list opens
6. click the hosted project count, then go back → URL is /apps/project with category=<id> and is_global=false
7. click the hosted marketplace count → URL is /apps/marketplace with category=<id> and no is_global

- Verification: assert six button elements in the usage cell, then the resulting URL per click; screenshot of the admin row and one destination
- Disposition: automate — run by verification

### EPMCDME-18546_TC_002 — Assistant and workflow drill-downs apply the category filter to the list request

**Preconditions**

- logged in as the admin test account
- a category with assistants and workflows exists

1. click the workflows project count for the category → the workflows list request carries filters with categories=[<id>] and the category chip or filter shows it
2. click the workflows marketplace count → the request carries scope=marketplace and filters with categories=[<id>]
3. click the assistants project and marketplace counts → assistants list requests carry categories=[<id>] in filters

- Verification: capture /api/v1/workflows and /api/v1/assistants requests and assert query parameters; screenshot of the filtered list
- Disposition: automate — run by verification

### EPMCDME-18546_TC_003 — Hosted drill-downs send the documented request shape

**Preconditions**

- logged in as the admin test account
- backend honours is_global (MR !5009) for the list contents to match the count

1. click the hosted project count for a category → the applications request has scope=project, is_global=false and category=<id>
2. click the hosted marketplace count for a category → the applications request has scope=marketplace and category=<id> and no is_global

- Verification: capture /api/v1/applications requests and assert query parameters; the count-equals-list-length check needs the unmerged backend and is recorded as observed only
- Disposition: automate — run by verification

### EPMCDME-18546_TC_004 — is_global stays out of the normal Project tab and survives Apply on a drill-down URL

**Preconditions**

- logged in as the admin test account

1. open /apps/project?category=<id> directly → the applications request carries no is_global
2. open /apps/project?category=<id>&is_global=false and see the chip → a chip 'Project-created apps only' is shown and the request carries is_global=false
3. type a search term in the filter bar and apply → the URL still contains is_global=false
4. remove the chip → is_global leaves the URL, category stays, and the list is requested without is_global

- Verification: assert the URL and captured requests after each step; negative control first shows the positive is_global case
- Disposition: automate — run by verification

### EPMCDME-18546_TC_005 — A zero count is still a button and keyboard activation works

**Preconditions**

- logged in as the admin test account
- a category with a zero count in some column exists (a freshly created category)

1. focus a zero count with Tab and press Enter → the matching list opens even though the count is 0
2. hover a count button → the tooltip text of the assistant counts is shown

- Verification: assert focus, keyboard activation and resulting URL; screenshot of the focused button
- Disposition: automate — run by verification

### EPMCDME-18547_TC_006 — Create, rename and delete reach the category filters on assistants, workflows and hosted apps without reload

**Preconditions**

- logged in as the admin test account
- a disposable category name that is not in use

1. on the categories admin page create a category → the create succeeds
2. navigate in-app (no reload) to Assistants, Workflows and Hosted apps and open each category filter → the new category is listed in all three
3. rename the category on the admin page and re-open the three filters → the new name is shown, the old one is gone
4. delete the category and re-open the three filters → the category is gone from all three, including hosted apps

- Verification: client-side navigation only (history push, no page.goto); assert filter options per screen; the created category is deleted at the end
- Disposition: automate — run by verification

### EPMCDME-18547_TC_007 — A deleted category id saved in filters or in the hosted URL is dropped once categories load

**Preconditions**

- logged in as the admin test account
- a disposable category exists and is saved in assistants and workflows filters

1. save the category in the assistants Project filter and the workflows All filter, then delete the category from the admin page → the delete succeeds
2. open the assistants and workflows lists → the deleted id is no longer applied and is removed from the saved filter
3. open /apps/project?category=<deleted id> → the id is removed from the URL after categories load, with no extra history entry

- Verification: read the saved localStorage filter and the URL after load; assert the list request no longer carries the deleted id
- Disposition: automate — run by verification

### EPMCDME-18547_TC_008 — A hosted INVALID_FILTER 422 shows 'category no longer exists'

**Preconditions**

- logged in as the admin test account
- backend answers 422 INVALID_FILTER for an unknown hosted category (MR !5009)

1. open /apps/marketplace?category=does-not-exist-id → the backend answers 422 and the page shows 'category no longer exists' rather than a generic load failure

- Verification: assert the visible message; depends on the real response shape of the unmerged backend
- Disposition: automate — run by verification

### EPMCDME-18547_TC_009 — A failed category re-fetch after a successful delete does not fail the delete

**Preconditions**

- logged in as the admin test account
- a disposable category exists

1. make GET /api/v1/assistants/categories fail by blocking that one request in the browser, then delete the category → the delete succeeds, the row disappears, and no error toast is shown

- Verification: block the single GET with a route abort; assert the row is gone and no error toast appears
- Disposition: automate — run by verification

