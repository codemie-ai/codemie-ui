DONE

Changed: src/pages/settings/administration/components/__tests__/AddUserModal.test.tsx

tsc --noEmit: zero errors. eslint and prettier --check: clean. Vitest not run (per instructions).

Concerns:
- The "Refine your search" case uses a 100-member memberIds set and a 100-user response, because the hint needs a full-size response (limit = 10 + n) that is entirely filtered out. With an empty member set this is not reachable. This deviates from "memberIds={new Set()} in every case".
- Added extra cases beyond the brief: options omit members, cap at 100, Save enabled after selection, and no onSubmit call with an empty selection.
- The MultiSelect mock's onChange is called with both `target.value` and `value`, because the component reads `e.value`.
