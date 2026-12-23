BLOCKED
commit sha: none (pre-commit hook runs project-wide tsc and failed)
changed paths: src/pages/settings/administration/components/AddUserModal.tsx (rewritten, staged, eslint/prettier clean, no tsc errors in the file itself)
test command: none run
exports: default AddUserModal props { visible; onHide; memberIds: Set<string>; onSubmit: (AddUserFormData)=>Promise<void> }; export interface AddUserFormData { userIds: string[]; role: string; labelById: Record<string,string> }
concerns: tsc fails only on expected downstream mismatches: __tests__/AddUserModal.test.tsx (missing memberIds), ProjectMembersManager.tsx lines ~769-771 (userIdentifier) and ~1222 (missing memberIds). Hook not bypassed. Commit once those tasks land (or controller decides), message: "EPMCDME-18497: Rewrite AddUserModal as multi-user picker". Hint shows emptyFilterMessage "Refine your search". Options are shallow-copied to satisfy MultiSelectOptionType index signature.
