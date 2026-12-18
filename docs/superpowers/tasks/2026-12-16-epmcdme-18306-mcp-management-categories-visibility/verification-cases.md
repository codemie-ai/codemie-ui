# Verification scenarios — EPMCDME-18306

5 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-18306_TC_001 | Status pills render as dotted rounded pills, light and dark | P1 | e2e_ui | AC1 |
| EPMCDME-18306_TC_002 | Visibility shows dotless Public (amber) and Private (neutral) pills | P1 | e2e_ui | AC2 |
| EPMCDME-18306_TC_003 | Categories use shared badges, wrap, and an empty list gives an empty cell | P1 | e2e_ui | AC3, AC6 |
| EPMCDME-18306_TC_004 | MCP pills create no live region per row | P2 | e2e_ui | AC7 |
| EPMCDME-18306_TC_005 | INACTIVE and PRIVATE fit on one line in the 10% columns | P1 | e2e_ui | AC8 |

### EPMCDME-18306_TC_001 — Status pills render as dotted rounded pills, light and dark

**Preconditions**

- MCP management page opened as admin with MCP feature enabled and a list of servers

1. open Settings > Administration > MCP management in light theme → Active shows a green dot pill, Inactive a neutral pill, uppercase 10px semibold
2. switch to dark theme and reload → same pills readable in dark

- Verification: assert computed font-size, weight, uppercase, radius and dot presence; screenshots in both themes
- Disposition: automate — observable in the browser

### EPMCDME-18306_TC_002 — Visibility shows dotless Public (amber) and Private (neutral) pills

**Preconditions**

- MCP management page opened as admin with MCP feature enabled and a list of servers

1. read the Visibility cells → Public and Private are pills without a dot

- Verification: assert no dot element in the visibility pills and different colours
- Disposition: automate — observable in the browser

### EPMCDME-18306_TC_003 — Categories use shared badges, wrap, and an empty list gives an empty cell

**Preconditions**

- MCP management page opened as admin with MCP feature enabled and a list of servers

1. read the Categories cells of a row with several categories → each category is a shared badge, wrapped inside the column, no blue chip
2. read the cell of a row without categories → cell is empty, no placeholder

- Verification: assert badge classes and column bounds; assert empty cell text
- Disposition: automate — observable in the browser

### EPMCDME-18306_TC_004 — MCP pills create no live region per row

**Preconditions**

- MCP management page opened as admin with MCP feature enabled and a list of servers

1. count role=status elements in the table body → zero; pill text still present in the DOM

- Verification: assert role=status count 0 inside rows
- Disposition: automate — observable in the browser

### EPMCDME-18306_TC_005 — INACTIVE and PRIVATE fit on one line in the 10% columns

**Preconditions**

- MCP management page opened as admin with MCP feature enabled and a list of servers

1. measure the pills in the Visibility and Status cells at 1440 and 1280 px width → one line, no overflow of the cell

- Verification: assert pill height equals one line and scrollWidth <= cell clientWidth
- Disposition: automate — observable in the browser

