# Verification scenarios — EPMCDME-18230

3 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-18230_TC_001 | Bulk actions wrapper stays hidden when no user is selected (admin) | P1 | e2e_ui |  |
| EPMCDME-18230_TC_002 | Bulk actions wrapper becomes visible when a user is selected (admin) | P1 | e2e_ui |  |
| EPMCDME-18230_TC_003 | hasSelection reaches the filters toolbar | P2 | e2e_ui |  |

### EPMCDME-18230_TC_001 — Bulk actions wrapper stays hidden when no user is selected (admin)

**Preconditions**

- signed in as a super admin
- Users management page loaded with at least one user

1. open Settings > Administration > Users management → user table renders with selection checkboxes
2. inspect the bulk actions wrapper next to the filters with nothing selected → wrapper carries the hidden class and is not visible

- Verification: assert the wrapper element has display none and the Bulk Actions control is not visible
- Disposition: automate — the refactored hasBulkSelection predicate decides this class

### EPMCDME-18230_TC_002 — Bulk actions wrapper becomes visible when a user is selected (admin)

**Preconditions**

- signed in as a super admin
- Users management page loaded with at least one user

1. tick the selection checkbox of one user row → row is selected
2. inspect the bulk actions wrapper → wrapper no longer has the hidden class and Bulk Actions is visible
3. clear the selection → wrapper is hidden again

- Verification: assert wrapper visibility toggles with selection
- Disposition: automate — positive control for the hidden claim

### EPMCDME-18230_TC_003 — hasSelection reaches the filters toolbar

**Preconditions**

- signed in as a super admin
- Users management page loaded with at least one user

1. note the filters toolbar layout with nothing selected → filters render in their no-selection layout
2. select one user → filters toolbar switches to its has-selection layout, same as before the refactor

- Verification: compare the toolbar layout between the two states
- Disposition: automate — hasSelection prop now comes from the extracted helper

