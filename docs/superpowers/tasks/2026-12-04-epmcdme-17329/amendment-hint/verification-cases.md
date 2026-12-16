# Verification scenarios — EPMCDME-17329

8 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-17329_TC_001 | Note appears under the Constant Value single-line field for list/object-like text | P1 | e2e_ui | AC9 |
| EPMCDME-17329_TC_002 | No note for plain text, a number or an empty field | P1 | e2e_ui | AC9 |
| EPMCDME-17329_TC_003 | Same behaviour for Then Value, Else Value and Default Value | P1 | e2e_ui | AC9 |
| EPMCDME-17329_TC_004 | Structured JSON box never shows the note | P1 | e2e_ui | AC9 |
| EPMCDME-17329_TC_005 | Text typed with the note visible is saved as a string | P1 | e2e_ui | AC9 |
| EPMCDME-17329_TC_006 | A field error and the note are not shown together | P2 | e2e_ui | AC9 |
| EPMCDME-17329_TC_007 | The input's aria-describedby points at the note | P2 | e2e_ui | AC9 |
| EPMCDME-17329_TC_008 | Regression: JSON box shows the formatted array and invalid JSON blocks Save | P1 | e2e_ui | AC1 |

### EPMCDME-17329_TC_001 — Note appears under the Constant Value single-line field for list/object-like text

**Preconditions**

- Transform node with constant, condition and extract mappings open in the workflow editor

1. type [1,2], {"x": 42} and '  [' into the plain constant field → the amber note is shown under the field; the label row is unchanged

- Verification: assert note text, label row markup and geometry; screenshot
- Disposition: automate — run by verification

### EPMCDME-17329_TC_002 — No note for plain text, a number or an empty field

**Preconditions**

- Transform node with constant mapping open

1. type high, 42, then clear the field → no note

- Verification: assert no note element; screenshot
- Disposition: automate — run by verification

### EPMCDME-17329_TC_003 — Same behaviour for Then Value, Else Value and Default Value

**Preconditions**

- Condition and extract mappings with single-line values

1. repeat the list/object-like and plain inputs in the three fields → note only for list/object-like text

- Verification: assert note text per field; screenshot
- Disposition: automate — run by verification

### EPMCDME-17329_TC_004 — Structured JSON box never shows the note

**Preconditions**

- Constant mapping with an array value

1. type valid JSON, invalid JSON, plain text and nothing into the JSON box → no note; only JSON validation messages

- Verification: assert no note element; screenshot
- Disposition: automate — run by verification

### EPMCDME-17329_TC_005 — Text typed with the note visible is saved as a string

**Preconditions**

- Constant mapping with a single-line value

1. type [1,2], Save, open the YAML editor → value is stored as the string '[1,2]'

- Verification: parse the YAML and check the value type
- Disposition: automate — run by verification

### EPMCDME-17329_TC_006 — A field error and the note are not shown together

**Preconditions**

- Condition mapping with a required Then Value

1. empty Then Value, Save, then type [x → required error shown without the note; typing replaces the error with the note

- Verification: assert aria-describedby texts and aria-invalid; screenshot
- Disposition: automate — run by verification

### EPMCDME-17329_TC_007 — The input's aria-describedby points at the note

**Preconditions**

- Constant mapping with a single-line value

1. type [1,2], resolve aria-describedby → it references the note element; absent for plain text

- Verification: resolve the id in the DOM
- Disposition: automate — run by verification

### EPMCDME-17329_TC_008 — Regression: JSON box shows the formatted array and invalid JSON blocks Save

**Preconditions**

- Constant mapping with an array value

1. open the mapping → the box shows the array as formatted JSON
2. enter invalid JSON and Save → Invalid JSON format shown and Save is blocked

- Verification: compare box text with JSON.stringify(value, null, 2); assert error
- Disposition: automate — run by verification

