# EPMCDME-17428 Recent Assistants keeps FAQ/Chatbot name and icon Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Opening AI/Run FAQ or AI/Run Chatbot from the left-nav shortcut no longer overwrites their Recent Assistants entry's name and icon.

**Architecture:** The defect is the caller `NavigationPinnedSection.handleAssistantClick`, which sends a stripped name and no `icon_url` to the shared store action. Fix at the caller by passing the full help-assistant data. Add a store-side guard so a partial payload can never blank an existing entry. The 7 other callers pass full objects and are unaffected.

**Tech Stack:** React, TypeScript, Valtio, Vitest.

**Spec:** none (inline requirements, Jira EPMCDME-17428). Technical analysis: `technical-analysis.md` in this directory.

Commit per task using the repository's existing convention, only when the user asks for git operations. Tests are written only on explicit user request (AGENTS.md).

## Acceptance criteria

- [ ] FAQ opened from Recent Assistants or the left-nav shortcut shows "AI/Run FAQ" with its existing icon in Recent Assistants.
- [ ] Same for AI/Run Chatbot.
- [ ] Switching routes does not change the name/icon of an assistant already listed in Recent Assistants.
- [ ] The correct assistant stays open (`startNewChat(id, ...)` and `router.push({ name: 'new-chat' })` unchanged).

## Global Constraints

- `updateRecentAssistants` keeps its signature `(assistant: Pick<Assistant, 'id' | 'name' | 'icon_url'>)`.
- The nav label may stay stripped via `normalizeName`. The stored recent name must be the full, unstripped name.

### Task 1: Pass full assistant data from the pinned-section shortcut

**Files:**
- Modify: `src/components/Navigation/NavigationPinnedSection/NavigationPinnedSection.tsx:82-89` and the two `onClick` lines at 105 and 120.

**Interfaces:**
- Produces: `handleAssistantClick(a: Pick<Assistant, 'id' | 'name' | 'icon_url'>)`.

Test-first: no — tests only on explicit request. If requested, the failing test is: clicking the FAQ shortcut calls `updateRecentAssistants` with `{ id, name: 'AI/Run FAQ', icon_url }` from the fixture (fixtures at `__tests__/NavigationPinnedSection.test.tsx` ~129-137).

- [ ] Change the parameter type of `handleAssistantClick` to `Pick<Assistant, 'id' | 'name' | 'icon_url'>`. Remove the `as unknown as Assistant` cast at line 85 and pass `a` directly (`startNewChat` and `router.push` stay as they are).
- [ ] At lines 105 and 120 call `handleAssistantClick({ id: onboarding.id, name: onboarding.name, icon_url: onboarding.icon_url })`, and the same with `chatbot`. Do not change the `name` const used for the nav label and avatar.

### Task 2: Guard the store against partial overwrites

**Files:**
- Modify: `src/store/assistants.ts:386-393` (the `present` branch of `updateRecentAssistants`).

**Interfaces:**
- Consumes: the Task 1 payload (full data). Behaviour is unchanged for all full-object callers.

Test-first: no — tests only on explicit request. If requested, the failing test is: with an existing recent entry that has `icon_url`, calling `updateRecentAssistants({ id, name: 'FAQ', icon_url: undefined })` leaves the entry's `icon_url` intact.

- [ ] In the `present` branch, use `icon_url: assistant.icon_url ?? present.icon_url` so an undefined icon never erases an existing one. Keep `name: assistant.name` unchanged, since Task 1 removes the stripped-name source and an explicit rename from a full object must still apply.

## Negative-constraint pass

- "Keep the 7 other callers unaffected": Task 2 changes behaviour only when `icon_url` is nullish. Task 1 touches only the nav component.
- "Correct assistant still opened": no task alters `startNewChat` or the route push.
- Non-goal: no commits and no tests unless requested. No task adds either.
- Not addressed: the duplicate `NavigationAssistants.tsx` shortcut. It already passes full objects.
