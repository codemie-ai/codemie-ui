# Technical Research

**Task**: recent assistants faq chatbot navigation icon
**Generated**: 2026-12-02
**Research path**: filesystem

---

## 1. Original Context

Recent Assistants loses AI/Run FAQ and Chatbot names and icons after opening them from left navigation. On the Chats page, clicking the FAQ or Chatbot left-navigation shortcut changes the assistant's entry under Recent Assistants although the same assistant stays open. Actual: AI/Run FAQ becomes 'FAQ' with a text-placeholder avatar (FA); AI/Run Chatbot becomes 'Chatbot' with avatar (CH). The full name and icon still show correctly in the open chat view. Separate from EPMCDME-14420. Expected: the Recent Assistants entry retains its existing icon and full name regardless of which route (Recent Assistants entry or left-nav shortcut) was used. Acceptance criteria: 1) Opening AI/Run FAQ from Recent Assistants or its left-nav shortcut shows AI/Run FAQ with its existing icon in Recent Assistants. 2) Same for AI/Run Chatbot. 3) Switching between routes does not change the displayed name/icon of an assistant already listed in Recent Assistants. 4) The correct assistant remains open throughout.

---

## 2. Codebase Findings

### Existing Implementations

Purpose: keep a Recent Assistants entry's name and icon stable however the assistant is opened.

- Recent list store: `src/store/assistants.ts:384-410` `updateRecentAssistants(assistant: Pick<Assistant,'id'|'name'|'icon_url'>)`. If the id is present it replaces the entry with `{...present, icon_url: assistant.icon_url, name: assistant.name, id}` (lines 388-393), so name and icon_url are overwritten unconditionally, including with undefined. Otherwise it unshifts `{icon_url,name,id}`. It trims to MAX_RECENT_ASSISTANTS and saves only IDs to the profile (`recent_assistant_ids`). Full objects are re-fetched on load (`getRecentAssistants`, ~412-467).
- Left-nav shortcut A, the likely culprit: `src/components/Navigation/NavigationPinnedSection/NavigationPinnedSection.tsx:82-89` `handleAssistantClick(a: {id,name})` calls `startNewChat`, then `updateRecentAssistants(a as unknown as Assistant)`, then `router.push('new-chat')`. For the static FAQ (onboarding) and Chatbot items (lines 94-122) it is called as `handleAssistantClick({ id, name })` with `name = normalizeName(...)`. `normalizeName` (`pinnedSectionUtils.ts:32`) is `name.replace('AI/Run','')`. No icon_url is passed. The result is a recent entry with a stripped name ("FAQ", "Chatbot") and icon_url undefined, so the avatar falls back to initials ("FA", "CH"). This matches the reported symptom exactly. Pinned items (line 135) pass the full pinned assistant object, so they are unaffected.
- Left-nav shortcut B: `src/components/Navigation/NavigationAssistants.tsx:55-98` builds links to route `start-assistant-chat` by slug. `src/pages/assistants/AssistantChatStartPage.tsx:39-46` fetches the full assistant with `getAssistantBySlug` and passes it to `updateRecentAssistants`. This one passes the full name and icon.
- Other callers of `updateRecentAssistants` with full objects: `ChatSidebarAssistants.tsx:84`, `StartNewChatModal.tsx:87`, `RecentAssistantsPickerPopup.tsx:93`, `AssistantCard.tsx:145`, `AssistantDetailsPage.tsx:76`, `src/store/chatGeneration.ts:1080` (`_updateChatMetadata`, on send).
- Help assistants source: `assistantsStore.helpAssistants` / `getHelpAssistants` (`assistants.ts:1032-1056`). Slugs come from `CHATBOT_ASSISTANT_SLUG` (`src/constants/assistants.ts:20`, env `VITE_CHATBOT_ASSISTANT_SLUG`) and `ONBOARDING_ASSISTANT_SLUG`. Items are fetched with full objects, so `icon_url` and the unstripped name are available at the call site (`NavigationPinnedSection.tsx:94,109`).
- Recent avatar readers: `src/pages/chat/hooks/useChatItemAvatar.ts` and `ChatSidebarAssistants.tsx` read `recentAssistants`. `src/store/utils/chatAvatarData.ts:24` uses recentAssistants ids as a known set.

### Decisions Already in the Code
- `updateRecentAssistants` overwrites name and icon on every call (`assistants.ts:388-393`). No merge or guard against partial input. Reason: none found.
- The nav displays the stripped name ("AI/Run" removed) via `normalizeName` for the shortcut label. The same stripped value is reused as the stored name. Reason: none found.
- The store signature accepts a `Pick<Assistant,'id'|'name'|'icon_url'>`, but the interface (line 103) declares `(assistant: Assistant)`. The nav caller casts with `as unknown as Assistant` to bypass this.

### Task Statements Checked Against the Code
- "Clicking the left-nav shortcut changes the entry": holds (`NavigationPinnedSection.tsx:85,105,120`).
- "Full name and icon still show in the open chat view": holds, since the chat reads the assistant by id and not the recent entry. Not traced in detail.
- "Separate from EPMCDME-14420": unverified (tracker is outside the repo).
- "Switching routes must not change an already-listed entry": contradicted for the pinned-section path. Overwrite semantics at `assistants.ts:388-393`.
- Route via Recent Assistants entry (`ChatSidebarAssistants.tsx:82-85`) passes the full recent object, so it holds.

### Consumers of Changed Contracts
- `updateRecentAssistants` has 7 call sites (listed above). `NavigationPinnedSection.tsx:85` is the only one passing a partial object with a normalized name. Tests mock it (`NavigationPinnedSection.test.tsx:63`, `vi.fn()`) and none assert its arguments. `assistants.test.ts` has no `updateRecentAssistants` coverage.
- `recentAssistants` readers: `ChatSidebarAssistants.tsx`, `RecentAssistantsPickerPopup.tsx`, `useChatItemAvatar.ts`, `chatAvatarData.ts`, `chatGeneration.ts`, `assistants.ts:900-907`.

### Architecture and Layers Affected
Navigation component layer (`components/Navigation/NavigationPinnedSection`), Valtio store (`store/assistants.ts`), route page (`AssistantChatStartPage`).

### Integration Points
Profile settings API (`saveProfileSettings`, ids only), `chatsStore.startNewChat`, the vue-router bridge (`router.push`).

### Patterns and Conventions
Valtio store actions mutate proxy state directly. Components read via `useSnapshot`. Name normalization is local to the Navigation folder.

---

## 3. Documentation Findings

### Guides and Architecture Docs
Guides exist under `.ai-run/guides/` (state-management, components, testing). They were not read in depth for this narrow bug.

### Architectural Decisions
None found for recent-assistant update semantics.

### Derived Conventions
Callers generally pass the full Assistant object to `updateRecentAssistants`.

---

## 4. Testing Landscape

### Existing Coverage
- `src/components/Navigation/NavigationPinnedSection/__tests__/NavigationPinnedSection.test.tsx`: mocks the store (`updateRecentAssistants: vi.fn()`, line 63) and has FAQ and Chatbot fixtures with `icon_url` (lines ~129-137).
- `src/store/__tests__/assistants.test.ts`: recent-assistant related tests exist, none for `updateRecentAssistants`.
- `ChatSidebarAssistants.test.tsx`, `useChatItemAvatar.test.ts`.

### Testing Framework and Patterns
Vitest with Testing Library, `vi.fn()` store mocks.

### Coverage Gaps
No test asserts what `updateRecentAssistants` is called with from the nav shortcut, or the merge behaviour on an existing entry.

---

## 5. Configuration and Environment

### Environment Variables
`VITE_CHATBOT_ASSISTANT_SLUG` (`constants/assistants.ts:20`). The onboarding slug is in the same file.

### Configuration Files
None relevant.

### Feature Flags and Deployment Concerns
`isGeneratedAvatarsEnabled` selects the generated-initials avatar versus `DefaultIconPng` fallback in nav items. Pinned section toggle: `usePinnedAssistantsEnabled`.

---

## 6. Risk Indicators

- `NavigationPinnedSection.tsx:85` is the only caller passing a partial object. Casting with `as unknown as Assistant` hides the type mismatch.
- `updateRecentAssistants` is shared by 7 callers. Any change to its overwrite semantics affects all of them. See Consumers of Changed Contracts.
- Two parallel left-nav shortcut implementations (`NavigationAssistants.tsx` and `NavigationPinnedSection.tsx`) with different recent-update behaviour. Which one renders depends on the `Navigation.tsx` feature toggles (lines ~272-281), not fully traced.
- Speculative: a persisted-state concern. Only ids are saved and objects are re-fetched on load, so a corrupted entry likely heals on reload. Not verified.
- No test covers this path, so the regression guard is absent.

---

## 7. Summary for Complexity Assessment

The bug is in the Navigation component layer and the assistants store. `NavigationPinnedSection.handleAssistantClick` sends `{id, name}` with a name stripped of "AI/Run" and no `icon_url` for the static FAQ and Chatbot shortcuts. `assistantsStore.updateRecentAssistants` then overwrites the existing recent entry's name and icon with those values. The other entry routes pass full assistant objects. The change surface found is one nav component, one store action and the tests around them.

There is no novelty. The patterns are plain Valtio and React. The `updateRecentAssistants` contract is shared by 7 callers, which is the main blast radius. Test coverage is thin: the store action is untested and the nav test mocks it without checking arguments.

Main risks are the shared store contract and the duplicate nav implementations. Two shortcut components exist, and only one was confirmed to carry the defect.

---

## 8. External References

None named by the task.
