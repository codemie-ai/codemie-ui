# Verification scenarios — EPMCDME-10668

5 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-10668_TC_001 | Desktop: 3 LLM Usage cards in a row, legend below chart, 400px with 4 items | P1 | e2e_ui | AC1, AC2 |
| EPMCDME-10668_TC_002 | Desktop: 20 legend items cap card at 600px, chart not squashed | P1 | e2e_ui | AC2 |
| EPMCDME-10668_TC_003 | Narrow: legend below chart, 4 items | P1 | e2e_ui | AC1, AC2 |
| EPMCDME-10668_TC_004 | Narrow: 20 items cap at 600px | P1 | e2e_ui | AC2 |
| EPMCDME-10668_TC_005 | Routing Analytics Routers donut keeps right-side layout and fixed 400px | P1 | e2e_ui | AC3 |

### EPMCDME-10668_TC_001 — Desktop: 3 LLM Usage cards in a row, legend below chart, 400px with 4 items

**Preconditions**

- analytics API responses mocked at browser level
- admin user

1. open Analytics at 1440px with 4 models per donut → 3 cards side by side; legend under chart; card height 400px

- Verification: DOM geometry plus screenshot
- Disposition: automate — UI layout change

### EPMCDME-10668_TC_002 — Desktop: 20 legend items cap card at 600px, chart not squashed

**Preconditions**

- analytics API responses mocked at browser level
- admin user

1. open Analytics at 1440px with 20 models per donut → card height 600px, chart height >= 224px, legend scrolls

- Verification: DOM geometry plus screenshot
- Disposition: automate — UI layout change

### EPMCDME-10668_TC_003 — Narrow: legend below chart, 4 items

**Preconditions**

- analytics API responses mocked at browser level
- admin user

1. open Analytics at 480px with 4 models → cards stacked, legend below chart, height >= 400px

- Verification: DOM geometry plus screenshot
- Disposition: automate — UI layout change

### EPMCDME-10668_TC_004 — Narrow: 20 items cap at 600px

**Preconditions**

- analytics API responses mocked at browser level
- admin user

1. open Analytics at 480px with 20 models → card height 600px, legend scrolls

- Verification: DOM geometry plus screenshot
- Disposition: automate — UI layout change

### EPMCDME-10668_TC_005 — Routing Analytics Routers donut keeps right-side layout and fixed 400px

**Preconditions**

- analytics API responses mocked at browser level
- admin user

1. scroll to Routers donut at 1440px and 480px → default classes with h-[400px], legend not in bottom layout

- Verification: DOM geometry plus screenshot
- Disposition: automate — UI layout change

