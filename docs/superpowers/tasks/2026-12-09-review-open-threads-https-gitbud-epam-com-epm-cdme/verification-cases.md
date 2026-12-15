# Verification scenarios — EPMCDME-15540

5 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-15540_TC_001 | Create keeps Name sort and returns to first page | P1 | e2e_ui | AC1 |
| EPMCDME-15540_TC_002 | Create under Name descending refetches with desc sort | P2 | e2e_ui | AC1 |
| EPMCDME-15540_TC_003 | Edit keeps current page and sort | P1 | e2e_ui | AC1 |
| EPMCDME-15540_TC_004 | Clone refetches first page with active sort | P2 | e2e_ui | AC1 |
| EPMCDME-15540_TC_005 | Failed refetch does not fail the save | P2 | e2e_ui | AC1 |

### EPMCDME-15540_TC_001 — Create keeps Name sort and returns to first page

**Preconditions**

- admin test account logged in (credentials by env-var name, never recorded)
- backend serves sort_by/sort_order on the MCP configs list
- MCP Servers list sorted by Name ascending

1. open Settings > Administration > MCP Servers and click the Name column header to sort ascending → list request carries sort_by=name&sort_order=asc
2. create a new MCP server with a test name that sorts mid-list and save → modal closes and a list request with the active sort and page 0 follows the save
3. inspect the visible list → new server appears at its Name-sorted position without a manual reload

- Verification: plan Task 1 AC: after create, indexConfigs refetch with active sort and MCP_DEFAULT_PAGE; assert list request params and row order
- Disposition: automate — run by verification

### EPMCDME-15540_TC_002 — Create under Name descending refetches with desc sort

**Preconditions**

- admin test account logged in (credentials by env-var name, never recorded)
- backend serves sort_by/sort_order on the MCP configs list
- list sorted by Name descending

1. toggle the Name sort to descending → list request carries sort_order=desc
2. create a test server and save → refetch carries sort_by=name&sort_order=desc

- Verification: plan AC1: refetch uses the active sort; assert request params after save
- Disposition: automate — run by verification

### EPMCDME-15540_TC_003 — Edit keeps current page and sort

**Preconditions**

- admin test account logged in (credentials by env-var name, never recorded)
- backend serves sort_by/sort_order on the MCP configs list
- at least perPage+1 MCP servers so a second page exists

1. sort by Name and go to page 2 → list shows page 2
2. edit a test server on page 2 (change description) and save → refetch request keeps page=1 (second page) and perPage and the Name sort
3. inspect the list → page 2 is still shown with the edited value

- Verification: plan AC1: edit keeps pagination.page and perPage; assert request params and visible page
- Disposition: automate — run by verification

### EPMCDME-15540_TC_004 — Clone refetches first page with active sort

**Preconditions**

- admin test account logged in (credentials by env-var name, never recorded)
- backend serves sort_by/sort_order on the MCP configs list
- list sorted by Name

1. clone an existing test server with a new name and save → refetch request uses page 0 and the active sort
2. inspect the list → the clone appears in Name order

- Verification: plan AC1: clone uses MCP_DEFAULT_PAGE; assert request params
- Disposition: automate — run by verification

### EPMCDME-15540_TC_005 — Failed refetch does not fail the save

**Preconditions**

- admin test account logged in (credentials by env-var name, never recorded)
- backend serves sort_by/sort_order on the MCP configs list

1. block the list request after the save through the browser (route abort on the list endpoint only after save is submitted) → save request still succeeds
2. observe the UI → modal closed and success toast shown, no error toast for the save

- Verification: plan AC2: failed refetch must not fail the submit; assert modal closed and success toast
- Disposition: automate — run by verification

