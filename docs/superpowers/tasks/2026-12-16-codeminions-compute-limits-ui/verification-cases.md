# Verification scenarios — EPMCDME-19131

6 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-19131_TC_001 | Each limit refusal reason shows its own message | P1 | e2e_ui | AC-1, AC-2 |
| EPMCDME-19131_TC_002 | Unknown limit-like reason shows generic limit text | P2 | e2e_ui | AC-3 |
| EPMCDME-19131_TC_003 | Limit stop shows quota notice under continue, closed and answer | P1 | e2e_ui | AC-4 |
| EPMCDME-19131_TC_004 | Continue is possible on a limit-stopped session | P1 | e2e_ui | AC-5 |
| EPMCDME-19131_TC_005 | Answer on a quota-stopped session is not an error | P2 | e2e_ui | AC-6 |
| EPMCDME-19131_TC_006 | Clear on a limit-stopped session sends no resume | P2 | e2e_ui | AC-7, AC-8 |

### EPMCDME-19131_TC_001 — Each limit refusal reason shows its own message

**Preconditions**

- CodeMinion chat open
- backend returns the stated response (mock feed or real API)

1. send a message when the API answers 422 with each of the five limit reasons → a distinct message per reason; the ceiling message differs from the other four
2. inspect prompt and history → typed text restored, no optimistic turn remains

- Verification: assert displayed text per reason and prompt value
- Disposition: automate — UI behavior of the change

### EPMCDME-19131_TC_002 — Unknown limit-like reason shows generic limit text

**Preconditions**

- CodeMinion chat open
- backend returns the stated response (mock feed or real API)

1. send a message when the API answers 422 with reason foo_quota and a message → generic limit text including the backend message

- Verification: assert text is not blank
- Disposition: automate — UI behavior of the change

### EPMCDME-19131_TC_003 — Limit stop shows quota notice under continue, closed and answer

**Preconditions**

- CodeMinion chat open
- backend returns the stated response (mock feed or real API)

1. open a session with stop_reason limit for each input → quota message shown, never 'The session failed.'
2. reload the chat → notice still shown

- Verification: assert notice text before and after reload
- Disposition: automate — UI behavior of the change

### EPMCDME-19131_TC_004 — Continue is possible on a limit-stopped session

**Preconditions**

- CodeMinion chat open
- backend returns the stated response (mock feed or real API)

1. type a message in continue mode and send → prompt is enabled and the send is issued

- Verification: assert prompt enabled and request sent
- Disposition: automate — UI behavior of the change

### EPMCDME-19131_TC_005 — Answer on a quota-stopped session is not an error

**Preconditions**

- CodeMinion chat open
- backend returns the stated response (mock feed or real API)

1. submit an answer → no error toast or refusal; answer text not restored to prompt

- Verification: assert absence of toast and prompt empty
- Disposition: automate — UI behavior of the change

### EPMCDME-19131_TC_006 — Clear on a limit-stopped session sends no resume

**Preconditions**

- CodeMinion chat open
- backend returns the stated response (mock feed or real API)

1. clear the session → Clear succeeds and no resume request for the old agent session is sent

- Verification: assert network requests after Clear
- Disposition: automate — UI behavior of the change

