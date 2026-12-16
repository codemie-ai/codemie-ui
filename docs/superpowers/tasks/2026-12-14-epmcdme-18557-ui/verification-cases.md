# Verification scenarios — EPMCDME-18557

9 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-18557_TC_001 | Minion chat shows attach button and sends attached files | P1 | e2e_ui | AC4 |
| EPMCDME-18557_TC_002 | Assistant that disables attachments still hides the button | P2 | e2e_ui | AC4b |
| EPMCDME-18557_TC_003 | Pending record shows next-turn marker and clears after a turn refetch | P1 | e2e_ui | AC5 |
| EPMCDME-18557_TC_004 | Sandbox-backed workspace has no edit action | P2 | e2e_ui | AC8b |
| EPMCDME-18557_TC_005 | Upload and delete in sandbox-backed workspace, including empty | P1 | e2e_ui | AC-up |
| EPMCDME-18557_TC_006 | Over-limit file shows limit message; other files processed | P2 | e2e_ui | AC15 |
| EPMCDME-18557_TC_007 | Backend sync-limit refusal names limit and file | P2 | e2e_ui | AC15b |
| EPMCDME-18557_TC_008 | Old-runtime refusal keeps prompt, locks panel, clears on conversation change | P1 | e2e_ui | AC18 |
| EPMCDME-18557_TC_009 | Workspace without sandbox flags is unchanged | P2 | e2e_ui | no-flag workspace |

### EPMCDME-18557_TC_001 — Minion chat shows attach button and sends attached files

**Preconditions**

- user authenticated
- sandbox-backed workspace backend available

1. perform the flow described by AC4 in the spec → behaviour matches the criterion

- Verification: UI assertions per spec criterion AC4
- Disposition: automate — UI-visible criterion

### EPMCDME-18557_TC_002 — Assistant that disables attachments still hides the button

**Preconditions**

- user authenticated
- sandbox-backed workspace backend available

1. perform the flow described by AC4b in the spec → behaviour matches the criterion

- Verification: UI assertions per spec criterion AC4b
- Disposition: automate — UI-visible criterion

### EPMCDME-18557_TC_003 — Pending record shows next-turn marker and clears after a turn refetch

**Preconditions**

- user authenticated
- sandbox-backed workspace backend available

1. perform the flow described by AC5 in the spec → behaviour matches the criterion

- Verification: UI assertions per spec criterion AC5
- Disposition: automate — UI-visible criterion

### EPMCDME-18557_TC_004 — Sandbox-backed workspace has no edit action

**Preconditions**

- user authenticated
- sandbox-backed workspace backend available

1. perform the flow described by AC8b in the spec → behaviour matches the criterion

- Verification: UI assertions per spec criterion AC8b
- Disposition: automate — UI-visible criterion

### EPMCDME-18557_TC_005 — Upload and delete in sandbox-backed workspace, including empty

**Preconditions**

- user authenticated
- sandbox-backed workspace backend available

1. perform the flow described by AC-up in the spec → behaviour matches the criterion

- Verification: UI assertions per spec criterion AC-up
- Disposition: automate — UI-visible criterion

### EPMCDME-18557_TC_006 — Over-limit file shows limit message; other files processed

**Preconditions**

- user authenticated
- sandbox-backed workspace backend available

1. perform the flow described by AC15 in the spec → behaviour matches the criterion

- Verification: UI assertions per spec criterion AC15
- Disposition: automate — UI-visible criterion

### EPMCDME-18557_TC_007 — Backend sync-limit refusal names limit and file

**Preconditions**

- user authenticated
- sandbox-backed workspace backend available

1. perform the flow described by AC15b in the spec → behaviour matches the criterion

- Verification: UI assertions per spec criterion AC15b
- Disposition: automate — UI-visible criterion

### EPMCDME-18557_TC_008 — Old-runtime refusal keeps prompt, locks panel, clears on conversation change

**Preconditions**

- user authenticated
- sandbox-backed workspace backend available

1. perform the flow described by AC18 in the spec → behaviour matches the criterion

- Verification: UI assertions per spec criterion AC18
- Disposition: automate — UI-visible criterion

### EPMCDME-18557_TC_009 — Workspace without sandbox flags is unchanged

**Preconditions**

- user authenticated
- sandbox-backed workspace backend available

1. perform the flow described by no-flag regression in the spec → behaviour matches the criterion

- Verification: UI assertions per spec criterion no-flag regression
- Disposition: automate — UI-visible criterion

