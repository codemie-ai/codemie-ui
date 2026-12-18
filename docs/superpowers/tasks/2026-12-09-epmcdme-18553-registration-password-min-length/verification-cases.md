# Verification scenarios — EPMCDME-14251

10 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-14251_TC_001 | Checklist shows backend minimum 12 | P1 | e2e_ui | AC1, AC6 |
| EPMCDME-14251_TC_002 | Checklist and validation follow a changed minimum 14 | P1 | e2e_ui | AC1 |
| EPMCDME-14251_TC_003 | Password shorter than N keeps Sign Up disabled and sends nothing | P1 | e2e_ui | AC2 |
| EPMCDME-14251_TC_004 | Password of exactly N characters can be submitted | P1 | e2e_ui | AC3 |
| EPMCDME-14251_TC_005 | Never-resolving config: loading, abort near 10 s, Retry starts a new request | P1 | e2e_ui | AC4 |
| EPMCDME-14251_TC_006 | Config request failure shows error with Retry; Retry recovers | P1 | e2e_ui | AC5 |
| EPMCDME-14251_TC_007 | Item absent or numeric string gives distinct unavailable message | P2 | e2e_ui | AC5 |
| EPMCDME-14251_TC_008 | Password typed while loading is revalidated when N arrives | P2 | e2e_ui | AC8 |
| EPMCDME-14251_TC_009 | Server rejection of email is cleared by editing, button re-enabled | P1 | e2e_ui | AC7 |
| EPMCDME-14251_TC_010 | Server rejection of password is cleared by editing | P2 | e2e_ui | AC7 |

### EPMCDME-14251_TC_001 — Checklist shows backend minimum 12

**Preconditions**

- Sign Up page /auth/sign-up opened against a local stub of GET /v1/config and POST /v1/local-auth/register

1. stub config returns passwordMinLength=12 and open Sign Up → row reads 'Min. 12 characters'; the text 'Min. 8 characters' is absent

- Verification: assert rendered checklist text (spec AC1, AC6)
- Disposition: automate — critical path of the feature, runs on every release

### EPMCDME-14251_TC_002 — Checklist and validation follow a changed minimum 14

**Preconditions**

- Sign Up page /auth/sign-up opened against a local stub of GET /v1/config and POST /v1/local-auth/register

1. stub returns 14, open Sign Up, fill valid username and email → row reads 'Min. 14 characters'
2. enter a 12 then a 13 character password meeting the other rules → Sign Up stays disabled

- Verification: assert label and button state (spec AC1)
- Disposition: automate — critical path of the feature, runs on every release

### EPMCDME-14251_TC_003 — Password shorter than N keeps Sign Up disabled and sends nothing

**Preconditions**

- Sign Up page /auth/sign-up opened against a local stub of GET /v1/config and POST /v1/local-auth/register

1. with N=12 enter an 11 character password meeting other rules and try to submit → button disabled; no POST to register recorded

- Verification: assert disabled button and zero register requests (spec AC2)
- Disposition: automate — critical path of the feature, runs on every release

### EPMCDME-14251_TC_004 — Password of exactly N characters can be submitted

**Preconditions**

- Sign Up page /auth/sign-up opened against a local stub of GET /v1/config and POST /v1/local-auth/register

1. with N=12 enter a 12 character password meeting other rules → button enabled
2. click Sign Up → one POST register request sent

- Verification: assert enabled button and one register request (spec AC3)
- Disposition: automate — critical path of the feature, runs on every release

### EPMCDME-14251_TC_005 — Never-resolving config: loading, abort near 10 s, Retry starts a new request

**Preconditions**

- Sign Up page /auth/sign-up opened against a local stub of GET /v1/config and POST /v1/local-auth/register

1. stub config request never resolves, open Sign Up → button disabled, no number shown
2. wait past about 10 s → error message with Retry shown; button disabled
3. press Retry → a new config request is sent

- Verification: assert states and request counts (spec AC4)
- Disposition: automate — critical path of the feature, runs on every release

### EPMCDME-14251_TC_006 — Config request failure shows error with Retry; Retry recovers

**Preconditions**

- Sign Up page /auth/sign-up opened against a local stub of GET /v1/config and POST /v1/local-auth/register

1. stub config returns 500, open Sign Up → error with Retry shown, button disabled, no number
2. make the stub healthy with N=12 and press Retry → Retry disabled while in flight; then error gone, 'Min. 12 characters' shown, form usable

- Verification: assert error, Retry state and recovery (spec AC5)
- Disposition: automate — critical path of the feature, runs on every release

### EPMCDME-14251_TC_007 — Item absent or numeric string gives distinct unavailable message

**Preconditions**

- Sign Up page /auth/sign-up opened against a local stub of GET /v1/config and POST /v1/local-auth/register

1. stub config without the passwordMinLength item → message 'password setting is not available' with Retry; button disabled; no number
2. stub item value as string '12' and Retry → same unavailable message

- Verification: assert distinct message (spec AC5 and Contract)
- Disposition: automate — edge case from the spec

### EPMCDME-14251_TC_008 — Password typed while loading is revalidated when N arrives

**Preconditions**

- Sign Up page /auth/sign-up opened against a local stub of GET /v1/config and POST /v1/local-auth/register

1. delay the config response, type a 10 character password meeting other rules → button disabled
2. let N=12 arrive → button stays disabled

- Verification: assert button state after arrival (spec AC8)
- Disposition: automate — edge case from the spec

### EPMCDME-14251_TC_009 — Server rejection of email is cleared by editing, button re-enabled

**Preconditions**

- Sign Up page /auth/sign-up opened against a local stub of GET /v1/config and POST /v1/local-auth/register

1. N=12, submit valid form while the register stub rejects with a field error on email → error shown, button disabled
2. edit the email → error cleared and button enabled

- Verification: assert button state after edit (spec AC7)
- Disposition: automate — critical path of the feature, runs on every release

### EPMCDME-14251_TC_010 — Server rejection of password is cleared by editing

**Preconditions**

- Sign Up page /auth/sign-up opened against a local stub of GET /v1/config and POST /v1/local-auth/register

1. register stub rejects with a field error on password → error shown, button disabled
2. edit the password to a valid one → button enabled

- Verification: assert button state after edit (spec AC7)
- Disposition: automate — edge case from the spec

