DONE
commit: 61fe26f1a
changed: src/hooks/useUserChipSearch.ts
tests: none run
signature: useUserChipSearch({ excludeIds: Set<string>, memberCount: number })
returns: { options: {label,value}[], loading: boolean, hint: boolean, onFilter(query: string): void, rememberSelected(ids: string[]): void, labelFor(id: string): string | undefined, reset(): void }
concerns:
- Debounce uses useDebouncedApply, which fires only when the query value changes.
- rememberSelected reads current raw results, so call it before the next search replaces them.
- reset also clears retained labels.
- searchUsers result is cast to RawUser[]. Type was not checked with tsc.
