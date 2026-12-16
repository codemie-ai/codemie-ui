# Verification scenarios — EPMCDME-19067

3 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-19067_TC_001 | Create Budget from the project Budget tab prefills Budget Name with the project name | P1 | e2e_ui | 1, 2 |
| EPMCDME-19067_TC_002 | Prefilled Budget Name on the Budget tab is editable | P2 | e2e_ui | 3 |
| EPMCDME-19067_TC_003 | Create Budget from Overview still prefills the project name | P2 | e2e_ui | 4 |

### EPMCDME-19067_TC_001 — Create Budget from the project Budget tab prefills Budget Name with the project name

**Preconditions**

- logged in as the superadmin test account
- a project exists, e.g. project-3

1. open Project Management, the project, Budgets tab → Budgets tab shown with Create Budget
2. click Create Budget → modal opens with Budget Name equal to the project name

- Verification: assert Budget Name input value equals the project name
- Disposition: automate — the reported bug steps

### EPMCDME-19067_TC_002 — Prefilled Budget Name on the Budget tab is editable

**Preconditions**

- logged in as the superadmin test account

1. open Create Budget from the Budgets tab and replace the Budget Name text → the field shows the new text

- Verification: assert input value after fill
- Disposition: automate — acceptance criterion

### EPMCDME-19067_TC_003 — Create Budget from Overview still prefills the project name

**Preconditions**

- logged in as the superadmin test account

1. open the project Overview tab and click Create Budget → Budget Name equals the project name, as before

- Verification: assert Budget Name input value equals the project name
- Disposition: automate — regression guard for Overview

