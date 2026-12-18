# Verification scenarios — EPMCDME-17876

6 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-17876_TC_001 | Reported steps: clicking the model-override sign opens the popup for that user | P1 | e2e_ui | AC1, AC2 |
| EPMCDME-17876_TC_002 | Popup shows the models selected for the user and the default model | P1 | e2e_ui | AC3 |
| EPMCDME-17876_TC_003 | Clicking the sign does not change row selection | P1 | e2e_ui | AC4 |
| EPMCDME-17876_TC_004 | The sign is reachable and activatable with the keyboard | P2 | e2e_ui | AC1 |
| EPMCDME-17876_TC_005 | Row menu Override models, Cancel and Reset still work | P2 | e2e_ui | AC5 |
| EPMCDME-17876_TC_006 | No sign for a member without an override (negative control) | P3 | e2e_ui |  |

### EPMCDME-17876_TC_001 — Reported steps: clicking the model-override sign opens the popup for that user

**Preconditions**

- logged in as the project-admin test account
- user-level model override feature flag on
- project members table shows a member with a model override sign

1. open the project members table in Administration > Projects → the member row shows the model-override sign inside a button
2. click the sign → the User-Level Model Override popup opens, titled with that member's name or email

- Verification: spec AC1, AC2: assert role=button with aria-label 'Open model override for <name or email>' and popup title text
- Disposition: automate — run by verification

### EPMCDME-17876_TC_002 — Popup shows the models selected for the user and the default model

**Preconditions**

- member has a model override with known selected models and a default model

1. click the member's model-override sign → popup opens
2. read the popup's selected models and default model → they match the override stored for that user

- Verification: spec AC3: compare popup content to the override values returned by the API for that user
- Disposition: automate — run by verification

### EPMCDME-17876_TC_003 — Clicking the sign does not change row selection

**Preconditions**

- member row with sign, first not selected, then selected

1. with the row unselected, click the sign and close the popup → the row stays unselected, selection count unchanged
2. select the row by clicking elsewhere on it, click the sign, close the popup → the row stays selected

- Verification: spec AC4: assert row checkbox state and selected-count before and after the click
- Disposition: automate — run by verification

### EPMCDME-17876_TC_004 — The sign is reachable and activatable with the keyboard

**Preconditions**

- member row with sign

1. focus the sign with Tab and press Enter → the popup opens for that user

- Verification: spec AC1: native button focus, Enter activation opens the popup
- Disposition: automate — run by verification

### EPMCDME-17876_TC_005 — Row menu Override models, Cancel and Reset still work

**Preconditions**

- member with a model override

1. open the row menu and choose Override models → the same popup opens for that user
2. cancel, then open from the sign and cancel → popup closes without a change to the override

- Verification: spec AC5: popup opens from the row menu as before; Cancel leaves the override unchanged
- Disposition: automate — run by verification

### EPMCDME-17876_TC_006 — No sign for a member without an override (negative control)

**Preconditions**

- a member with no model override in the same table

1. look at the model-override column of that member's row → no button is rendered, while the overridden member's row shows one

- Verification: diff: renderModelOverrideCell returns null when hasOverride is false
- Disposition: automate — run by verification

