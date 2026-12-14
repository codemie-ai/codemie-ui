# EPMCDME-16606 / EPMCDME-17644: workflow conversation starters (UI) — acceptance spec

Source: the approved story `sdlc-story-story.md` attached to Jira EPMCDME-16606 (Status: Approved, 2026-11-20). AC1–AC9 are copied from it word for word. This MR is the UI half (subtask EPMCDME-17644). The backend half is codemie MR !4929.

## Acceptance Criteria

- AC1: Given a workflow author with edit permission opens the workflow configuration, in either the create/edit form or the General tab of the workflow editor, when they add one or more conversation starters and save, then the starters are stored with the workflow and shown again, unchanged, the next time the configuration is opened in either place.
- AC2: Given a workflow with configured starters, when a user opens a new chat with that workflow, then the starters appear on the chat start screen as suggestions, in the order the author entered them.
- AC3: Given the starters are shown on a new workflow chat, when the user clicks one, then its text is placed in the message box for the user to edit or send, and nothing is sent automatically.
- AC4: Given a workflow with starters, when the author edits the text of a starter or removes one and saves, then the next new chat with that workflow shows the updated list, and a removed starter no longer appears.
- AC5: Given a workflow with starters, when the author removes all of them and saves, then a new chat with that workflow shows no starters.
- AC6: Given a workflow with no configured starters (including every workflow that exists today), when a user opens a new chat with it, then the start screen and the chat behave exactly as before, with no empty suggestion area shown.
- AC7: Given a workflow author is entering starters, when they enter more than four starters, a starter longer than 200 characters, or leave a starter empty, then the form does not accept the extra or over-long entry and tells the author why, and empty entries are not saved; a workflow's stored starters never hold more than four non-empty entries of at most 200 characters, however they were submitted.
- AC8: Given a user without edit permission on a workflow, when they view it, then they cannot change its conversation starters, but they still see the starters in a new chat with that workflow.
- AC9: Given a workflow that is run from the "start execution" popup, when the author has configured both a Start Hint and conversation starters, then the popup still shows the Start Hint exactly as before.

## Split between the two MRs

- Storage, the server-side limits in AC7 ("however they were submitted") and filling starters into new workflow chats are in the backend MR !4929.
- The form fields, client-side validation and messages, and the chat start screen are in this MR. The chat start screen renders `assistantData[0].conversationStarters` through the existing `ChatPromptStarters`; this MR adds a test for the workflow case.
