# Verification scenarios — EPMCDME-17879

5 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-17879_TC_001 | Bulk Override models (grant) from the bar clears the selection with no Model Settings filter active | P1 | e2e_ui | AC1, AC2 |
| EPMCDME-17879_TC_002 | Bulk Override models (revoke) from the bar clears the selection | P1 | e2e_ui | AC1, AC2 |
| EPMCDME-17879_TC_003 | A single member selected and applied from the bar is deselected | P2 | e2e_ui | AC5 |
| EPMCDME-17879_TC_004 | Row-menu Override models keeps the selection, including a sole selected user | P1 | e2e_ui | AC4 |
| EPMCDME-17879_TC_005 | A failed save keeps the selection and the popup open | P2 | e2e_ui | AC3 |

### EPMCDME-17879_TC_001 — Bulk Override models (grant) from the bar clears the selection with no Model Settings filter active

**Preconditions**

- logged in as the project admin test account
- project with at least 3 disposable members
- no Model Settings filter active on the members list

1. open the project members list and select 3 members with the row checkboxes → bulk bar shows 3 selected
2. choose Override models in the bulk bar, pick an LLM model to grant and apply → popup closes after the save succeeds
3. look at the members list and the bar → no row is selected, the select-all header is unchecked and the bulk bar is not shown

- Verification: spec AC1/AC2; assert row checkbox states, header checkbox and absence of the '<n> selected' bar
- Disposition: automate — run by verification

### EPMCDME-17879_TC_002 — Bulk Override models (revoke) from the bar clears the selection

**Preconditions**

- logged in as the project admin test account
- two members that already hold a model override
- no Model Settings filter active

1. select the two members and open Override models from the bulk bar → popup opens
2. revoke the existing override and apply → popup closes after the save succeeds
3. look at the members list → no row is selected, select-all unchecked, bulk bar hidden

- Verification: spec AC1 revoke branch; assert selection state after popup closes
- Disposition: automate — run by verification

### EPMCDME-17879_TC_003 — A single member selected and applied from the bar is deselected

**Preconditions**

- logged in as the project admin test account
- no Model Settings filter active

1. select exactly one member and apply Override models from the bulk bar → popup closes after the save succeeds
2. look at the members list → the member is no longer selected and the bulk bar is hidden

- Verification: spec AC5; assert the single row checkbox is unchecked
- Disposition: automate — run by verification

### EPMCDME-17879_TC_004 — Row-menu Override models keeps the selection, including a sole selected user

**Preconditions**

- logged in as the project admin test account
- no Model Settings filter active

1. select one member, then open that same member's row menu and choose Override models → popup opens
2. apply an override and let the save succeed → popup closes
3. look at the members list and the bulk bar → the member is still selected and the bulk bar still shows 1 selected

- Verification: spec AC4; negative control for the bar path, assert the row stays checked
- Disposition: automate — run by verification

### EPMCDME-17879_TC_005 — A failed save keeps the selection and the popup open

**Preconditions**

- logged in as the project admin test account
- the browser is made to fail the override save request

1. select 2 members and apply Override models from the bulk bar while the save request fails → an error is shown
2. look at the popup and the members list → the popup is still open and both members are still selected

- Verification: spec AC3; abort the save request in the browser, assert popup and selection kept
- Disposition: automate — run by verification

