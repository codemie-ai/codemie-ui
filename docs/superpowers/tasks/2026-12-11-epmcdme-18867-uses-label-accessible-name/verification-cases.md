# Verification scenarios — EPMCDME-18867

4 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-18867_TC_001 | Marketplace assistant card: accessible name equals visible compact text, tooltip shows exact | P1 | e2e_ui | 1, 2 |
| EPMCDME-18867_TC_002 | Workflow card: accessible name equals visible text | P1 | e2e_ui | 1 |
| EPMCDME-18867_TC_003 | Hosted application card: accessible name equals visible text | P1 | e2e_ui | 1 |
| EPMCDME-18867_TC_004 | Singular count: '1 use' name and '1 total use' tooltip | P2 | e2e_ui | 1, 2 |

### EPMCDME-18867_TC_001 — Marketplace assistant card: accessible name equals visible compact text, tooltip shows exact

**Preconditions**

- user authenticated in the local app
- a global item with more than 1000 uses exists

1. open the assistants marketplace and locate the uses label of a card with 1000+ uses → visible text like '1.2K uses'
2. read the label's accessible name → equals the visible text
3. hover the label → tooltip shows exact 'N total uses'

- Verification: assert aria-label equals textContent; assert tooltip data-tooltip-content is exact
- Disposition: automate — user-visible a11y behaviour on real cards

### EPMCDME-18867_TC_002 — Workflow card: accessible name equals visible text

**Preconditions**

- user authenticated
- a global workflow with 1000+ uses exists

1. open the workflows marketplace list → uses label visible on the card
2. read accessible name and tooltip content → name equals visible text; tooltip exact

- Verification: assert aria-label equals textContent
- Disposition: automate — user-visible a11y behaviour on real cards

### EPMCDME-18867_TC_003 — Hosted application card: accessible name equals visible text

**Preconditions**

- user authenticated
- a hosted app with 1000+ uses exists

1. open the hosted applications list → uses label visible on the card
2. read accessible name and tooltip content → name equals visible text; tooltip exact

- Verification: assert aria-label equals textContent
- Disposition: automate — user-visible a11y behaviour on real cards

### EPMCDME-18867_TC_004 — Singular count: '1 use' name and '1 total use' tooltip

**Preconditions**

- user authenticated
- a global item with exactly 1 use exists

1. locate the uses label of that item → visible '1 use'
2. read accessible name and tooltip → name '1 use'; tooltip '1 total use'

- Verification: assert singular strings
- Disposition: automate — user-visible a11y behaviour on real cards

