# Verification scenarios — EPMCDME-19144

4 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-19144_TC_001 | CodeMinion setup form shows conversation starters, not Slug or Extra config | P1 | e2e_ui | Task 1 |
| EPMCDME-19144_TC_002 | Starters saved on create and edit round-trip without blank entries | P1 | e2e_ui | Task 2 |
| EPMCDME-19144_TC_003 | Clicking a starter in a new CodeMinion chat fills the draft and sends nothing | P1 | e2e_ui | Task 3 |
| EPMCDME-19144_TC_004 | Non-CodeMinion assistant form still shows starters, Slug and Extra config | P2 | e2e_ui |  |

### EPMCDME-19144_TC_001 — CodeMinion setup form shows conversation starters, not Slug or Extra config

**Preconditions**

- app running with backend
- user authenticated

1. open create CodeMinion form → starters field visible; Slug and Extra configuration absent

- Verification: assert visible UI state
- Disposition: automate — run by verification

### EPMCDME-19144_TC_002 — Starters saved on create and edit round-trip without blank entries

**Preconditions**

- app running with backend
- user authenticated

1. create CodeMinion with two starters and a blank, save, reopen → two starters persist, blank dropped

- Verification: assert visible UI state
- Disposition: automate — run by verification

### EPMCDME-19144_TC_003 — Clicking a starter in a new CodeMinion chat fills the draft and sends nothing

**Preconditions**

- app running with backend
- user authenticated

1. open new CodeMinion chat and click a starter → draft filled and editable; no message sent

- Verification: assert visible UI state
- Disposition: automate — run by verification

### EPMCDME-19144_TC_004 — Non-CodeMinion assistant form still shows starters, Slug and Extra config

**Preconditions**

- app running with backend
- user authenticated

1. open create assistant form → starters, Slug and Extra config visible

- Verification: assert visible UI state
- Disposition: automate — run by verification

