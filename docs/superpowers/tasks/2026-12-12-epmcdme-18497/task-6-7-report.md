DONE

Changed: src/pages/settings/administration/projectsManagement/ProjectMembersManager.tsx
- fetchAllUsersPages(filters) useCallback (page size 100, cap 50 pages); fetchAllMatchingUsers delegates.
- memberIds state + effect with cancel flag; reset to empty Set when modal closes.
- handleAddUserSubmit uses assignUsersToProjectBulk, buildAddedMessage, formatBulkAssignFailure, rethrows.
- memberIds passed to AddUserModal.

Checks: prettier OK, eslint OK. tsc: only errors in AddUserModal.test.tsx (missing memberIds).
Concerns: fetchAllUsersPages is a useCallback (not module helper); closed-state reset happens in the same effect (setMemberIds on every close, cheap).
