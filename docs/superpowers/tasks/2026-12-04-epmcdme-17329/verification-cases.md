# Verification scenarios — EPMCDME-17329

10 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-17329_TC_001 | Ticket repro: array-of-objects constant shows formatted JSON | P1 | e2e_ui | AC1 |
| EPMCDME-17329_TC_002 | Open and save without edits keeps the array | P1 | e2e_ui | AC2 |
| EPMCDME-17329_TC_003 | Valid JSON edit keeps types and text as typed | P1 | e2e_ui | AC3 |
| EPMCDME-17329_TC_004 | Invalid and scalar JSON in Constant value block save | P1 | e2e_ui | AC4 |
| EPMCDME-17329_TC_005 | Condition then/else and Extract default show and save structured values | P1 | e2e_ui | AC1, AC3 |
| EPMCDME-17329_TC_006 | Invalid JSON in then_value, else_value and default shows errors | P2 | e2e_ui | AC4 |
| EPMCDME-17329_TC_007 | Empty array persists, scalar constants unchanged, clearing the box | P2 | e2e_ui | AC5, AC6 |
| EPMCDME-17329_TC_008 | YAML apply while a row is open re-syncs the box | P2 | e2e_ui | AC8 |
| EPMCDME-17329_TC_009 | Issue Go to Issue lands in the new textarea | P2 | e2e_ui | AC7 |
| EPMCDME-17329_TC_010 | Switching to the YAML editor with an invalid draft | P2 | e2e_ui | AC4 |

### EPMCDME-17329_TC_001 — Ticket repro: array-of-objects constant shows formatted JSON

**Preconditions**

- user authenticated on a local stand
- workflow editor open with a Transform node loaded from YAML

1. apply the ticket YAML, open the Transform node, expand the items mapping → Constant Value shows both objects as multi-line JSON, no [object Object]

- Verification: read the textarea value
- Disposition: automate — browser scenario on the changed Transform mapping control

### EPMCDME-17329_TC_002 — Open and save without edits keeps the array

**Preconditions**

- user authenticated on a local stand
- workflow editor open with a Transform node loaded from YAML

1. focus and blur the box, save the node, reopen the YAML → items.value deep-equals the original array

- Verification: parse saved YAML
- Disposition: automate — browser scenario on the changed Transform mapping control

### EPMCDME-17329_TC_003 — Valid JSON edit keeps types and text as typed

**Preconditions**

- user authenticated on a local stand
- workflow editor open with a Transform node loaded from YAML

1. replace the JSON with another valid array, save, read YAML → text is not reformatted; saved value is an array of objects

- Verification: textarea value and parsed YAML
- Disposition: automate — browser scenario on the changed Transform mapping control

### EPMCDME-17329_TC_004 — Invalid and scalar JSON in Constant value block save

**Preconditions**

- user authenticated on a local stand
- workflow editor open with a Transform node loaded from YAML

1. type truncated JSON then Save → Invalid JSON format shown, panel stays open, text kept
2. type 42 then Save → array-or-object error shown
3. discard and read YAML → original array unchanged

- Verification: error text, textarea value, parsed YAML
- Disposition: automate — browser scenario on the changed Transform mapping control

### EPMCDME-17329_TC_005 — Condition then/else and Extract default show and save structured values

**Preconditions**

- user authenticated on a local stand
- workflow editor open with a Transform node loaded from YAML

1. expand cond and ext mappings → then_value, else_value and default show JSON
2. edit all three with valid JSON and save → YAML holds the new arrays/objects

- Verification: textarea values and parsed YAML
- Disposition: automate — browser scenario on the changed Transform mapping control

### EPMCDME-17329_TC_006 — Invalid JSON in then_value, else_value and default shows errors

**Preconditions**

- user authenticated on a local stand
- workflow editor open with a Transform node loaded from YAML

1. type bad JSON, scalar and truncated array in the three fields, Save → each shows its error

- Verification: error text per field
- Disposition: automate — browser scenario on the changed Transform mapping control

### EPMCDME-17329_TC_007 — Empty array persists, scalar constants unchanged, clearing the box

**Preconditions**

- user authenticated on a local stand
- workflow editor open with a Transform node loaded from YAML

1. enter [] and save → YAML holds an empty array
2. change scalar constant to 42 and save → stored as string 42
3. clear the box and Save → Value is required error, nothing saved

- Verification: parsed YAML and error text
- Disposition: automate — browser scenario on the changed Transform mapping control

### EPMCDME-17329_TC_008 — YAML apply while a row is open re-syncs the box

**Preconditions**

- user authenticated on a local stand
- workflow editor open with a Transform node loaded from YAML

1. with items row open, apply YAML that adds a third element → box shows the third element

- Verification: textarea value
- Disposition: automate — browser scenario on the changed Transform mapping control

### EPMCDME-17329_TC_009 — Issue Go to Issue lands in the new textarea

**Preconditions**

- user authenticated on a local stand
- workflow editor open with a Transform node loaded from YAML

1. return an issue for config.mappings.0.value from a rejected save, click Go to Issue → the Constant Value textarea has focus
2. edit the box → issue clears

- Verification: document.activeElement
- Disposition: automate — browser scenario on the changed Transform mapping control

### EPMCDME-17329_TC_010 — Switching to the YAML editor with an invalid draft

**Preconditions**

- user authenticated on a local stand
- workflow editor open with a Transform node loaded from YAML

1. type invalid JSON, click YAML → unsaved-changes prompt
2. Save and proceed → blocked with error, text kept
3. Discard → YAML has the original array

- Verification: prompt, error text, parsed YAML
- Disposition: automate — browser scenario on the changed Transform mapping control

