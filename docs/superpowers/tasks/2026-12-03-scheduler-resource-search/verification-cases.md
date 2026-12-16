# Verification scenarios — EPMCDME-14801

7 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-14801_TC_001 | Resource field defaults to manual ID entry with no length limit | P1 | e2e_ui | AC1, AC2 |
| EPMCDME-14801_TC_002 | Search and select is unavailable until a resource type is chosen | P1 | e2e_ui | AC3 |
| EPMCDME-14801_TC_003 | Search starts only at 3 characters | P1 | e2e_ui | AC4 |
| EPMCDME-14801_TC_004 | Results are limited to the selected type, scrollable, without pagination | P1 | e2e_ui | AC5, AC6 |
| EPMCDME-14801_TC_005 | Selected resource id is saved as resource_id | P1 | e2e_ui | AC7 |
| EPMCDME-14801_TC_006 | Switching mode or changing resource type clears the value | P2 | e2e_ui |  |
| EPMCDME-14801_TC_007 | Manual id is saved as resource_id for a Datasource | P2 | e2e_ui |  |

### EPMCDME-14801_TC_001 — Resource field defaults to manual ID entry with no length limit

**Preconditions**

- user authenticated
- New Integration form open with credential type Scheduler

1. open the Scheduler form → two radios shown, Enter ID manually selected
2. type a 600 character id → input accepts all characters, no maxlength

- Verification: assert radio state, input value length and maxlength attribute
- Disposition: automate — run by verification

### EPMCDME-14801_TC_002 — Search and select is unavailable until a resource type is chosen

**Preconditions**

- user authenticated
- New Integration form open with credential type Scheduler

1. choose Search and select with no resource type → search select is disabled
2. choose resource type Assistant → search select is enabled

- Verification: assert disabled state of the select before and after
- Disposition: automate — run by verification

### EPMCDME-14801_TC_003 — Search starts only at 3 characters

**Preconditions**

- user authenticated
- New Integration form open with credential type Scheduler

1. type 2 characters → no search request and no options
2. type 3 characters → one search request and options listed

- Verification: count search requests and options
- Disposition: automate — run by verification

### EPMCDME-14801_TC_004 — Results are limited to the selected type, scrollable, without pagination

**Preconditions**

- user authenticated
- New Integration form open with credential type Scheduler

1. search with type Assistant → only assistant requests and options
2. search with type Workflow → only workflow requests and options
3. inspect the list → list scrolls, no pagination controls

- Verification: assert request kinds, option names, scroll container and absence of pagination text
- Disposition: automate — run by verification

### EPMCDME-14801_TC_005 — Selected resource id is saved as resource_id

**Preconditions**

- user authenticated
- New Integration form open with credential type Scheduler

1. select a search result and fill the required fields → selection shown
2. save → create request carries the selected id as resource_id and the form leaves to the integrations list

- Verification: assert the intercepted create payload
- Disposition: automate — run by verification

### EPMCDME-14801_TC_006 — Switching mode or changing resource type clears the value

**Preconditions**

- user authenticated
- New Integration form open with credential type Scheduler

1. select a result then switch to manual → manual input is empty
2. switch back → select shows no selection
3. type an id then change resource type → manual input is cleared

- Verification: assert input value and select label
- Disposition: automate — run by verification

### EPMCDME-14801_TC_007 — Manual id is saved as resource_id for a Datasource

**Preconditions**

- user authenticated
- New Integration form open with credential type Scheduler

1. choose Datasource, type an id, save → create request carries the typed id as resource_id

- Verification: assert the intercepted create payload
- Disposition: automate — run by verification

