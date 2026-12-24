# EPMCDME-17254 (Jira, fetched 2026-12-22)
Status: Internal Review | Type: Story
Summary: One category usage count across assistants, workflows, hosted apps and skills on the categories admin page

## Context

- Assistants, workflows and hosted apps (after EPMCDME-17249) share one platform category list, managed by platform admins on the categories admin page.
- Category usage is counted in places that disagree: the categories admin list counts assistants only (labelled as assistant counts); the per-category stats count assistants and workflows; the delete guard checks assistants, workflows and (after EPMCDME-17252) hosted apps that are not deleted.
- An admin can therefore see 0 uses for a category, try to delete it, and be refused because workflows or hosted apps use it.

## Story

**As a** platform admin managing categories, **I want** one usage count per category that covers assistants, workflows and hosted apps, **so that** I can see where a category is used before I edit or delete it.

## Acceptance Criteria

-   AC1: Given a category used by assistants, workflows and hosted apps, when a platform admin opens the categories admin page, then its usage shows how many marketplace and project assistants, workflows and hosted apps carry it.
-   AC2: Given a deleted hosted app, when usage is counted, then it is not counted.
-   AC3: Given the admin list, the per-category stats and the delete guard, when they report on the same category, then they agree: a category the page shows as unused can be deleted, and one the delete guard refuses shows as used.
-   AC4: Given the counts are no longer assistants-only, when the admin page shows them, then their labels name what is counted.

## Out of Scope

- Changing who may manage categories or the shared category list itself.
- Category support in the SDK and CodeMie Code.

## Related

- Deferred from EPMCDME-17249 (NG6, D12).

### Skills (added 2026-12-16)

Skills move from their own fixed category list to the platform categories, and count in category usage like assistants, workflows and hosted apps.

**AC-19:** Given a skill is created or edited, when categories are chosen, then they come from the platform categories managed on the categories admin page (the same list as assistants, workflows and hosted apps), and a category id that is not on that list is rejected.
**AC-20:** Given existing skills that carry categories from the old fixed skill list, when the change is released, then each is moved to a platform category, and no skill is left with a category that is not on the platform list.
**AC-21:** Given a category used by skills, when the category list, a single category, or a create or update response is returned, then it carries how many marketplace (public) and project skills use it, and the total usage includes them.
**AC-22:** Given a category used by skills, when a platform admin opens the categories admin page, then the Usage column shows marketplace and project skill counters, and their labels and tooltips say what is counted.
**AC-23:** (negative) Given a category used only by skills, when an admin deletes it, then the delete is refused and names the skills, and the admin page shows it as used with Delete unavailable.
**AC-24:** Given the Skills list, when a user opens it, then it offers a category filter built from the platform categories.
**AC-25:** Given the skill counters, when an admin clicks them, then the project skill count opens the project Skills list and the marketplace skill count opens the Skills marketplace, each with only the category filter applied.

**Open questions:**
- Private skills (visible only to their owner): do they count toward usage and block a category delete? If not, deleting a category can leave a private skill holding a deleted category.
- Old fixed skill categories with no matching platform category: create them as platform categories, map them to existing ones, or drop them?

## Comments

### Auto EPMD-EDP AIAssistant 2026-11-27T17:33:13.618+0000
## Complexity Assessment â€” Actual

**Size:** M (17/36)

|Dimension|Score|Label|
|---|---|---|
|Component Scope|3|M|
|Requirements Clarity|2|S|
|Technical Risk|3|M|
|File Change Estimate|5|XL|
|Dependencies|1|XS|
|Affected Layers|3|M|

**Reasoning:**

File Change Estimate: 10 files in the diffstat (L by the 7-10 mapping), with 2 new files (`category_usage.py` and its test) across src and tests directories plus the OpenAPI baseline. Scored 5 because of the volume of churn (457 insertions, 324 deletions).

Technical Risk: New shared helper `category_usage.py` runs grouped `jsonb_array_elements_text` queries across Assistant, WorkflowConfig and HostedApplications. It replaces per-service counting logic, and is read-only with no auth surface.

### Oleksandr Masalitin 2026-11-30T20:00:47.766+0000
Complexity estimate
- Story: M (label sdlc-factory-est-M)
- Sub-tasks: EPMCDME-18039 backend M (sdlc-factory-est-M); EPMCDME-18040 UI S (sdlc-factory-est-S)
- Source: existing estimates in this ticket. Re-estimated: no.

### Oleksandr Masalitin 2026-12-07T11:39:40.051+0000
Demo recordings for EPMCDME-17254 (local stand, backend EPMCDME-17254 and UI EPMCDME-18040).
https://jiraeu.epam.com/secure/attachment/6546816/EPMCDME-17254-One%20category%20usage%20count%20across%20assistants%2C%20workflows%20and%20hosted%20apps%20on%20the%20categories%20admin%20page*part2*compressed.mp4

 The disabled Delete tooltip; the counters open matching filtered lists; the Edit warning on a category in use; Training (used only by a deleted app) shows "-" and can be deleted.

Note: Enterprise Edition was turned on locally with a proxy that only sets the flag. All the counts come from the real API.
[~Oleh_Fylypiv@epam.com]

### Oleksandr Masalitin 2026-12-07T12:35:03.634+0000
![](screenshot-1.png) ![](screenshot-2.png) ![](screenshot-3.png) ![](screenshot-4.png)
Ihor\_Nasukho@epam.com , Hello! We had a quick question regarding the usability of this design. Currently, Marketplace Assistance, Marketplace Workflow, and Marketplace Hosted Apps use identical icons. Since these represent three different counters, do you think their visual similarity might confuse users or make it harder to distinguish between them?
[Oleh\_Fylypiv@epam.com]

### Ihor Nasukho 2026-12-07T12:40:50.675+0000
~Oleksandr_Masalitin@epam.com, yes, I agree with you.
I'll create some new icons to replace the existing ones

### Oleh Fylypiv 2026-12-07T13:43:16.981+0000
~Ihor_Nasukho@epam.com Thanks for the answer. Could you help us figure out when these new icons might be available? No pressure ;) we just need to estimate which release this entire feature could be included in.

### Ihor Nasukho 2026-12-07T13:46:53.307+0000
~Oleh_Fylypiv@epam.com It will be done by wednesday or thursday (09.12â€“10.12)

### Oleh Fylypiv 2026-12-07T14:45:24.471+0000
Oleksandr\*Masalitin@epam.com Sara\*Bacina@epam.com let's continue your internal review process. Once Ihor adds new icons, you just update MR and quickly recheck that icons are correct. But overall, icons do not block the testing.

### Sara Bacina 2026-12-08T12:38:21.685+0000
Testing done manually according to acceptance criteria in sdlc-story-story.md that is attached to the ticket:
Â 
|AC|Screenshots|Â |
|---|---|---|
|AC1|!Screenshot 2026-12-07 at 15.25.02.png|width=162,height=105!|Â |
|AC2|!Screenshot 2026-12-08 at 09.51.51.png|width=162,height=96!|Â |
|AC3|!Screenshot 2026-12-07 at 15.20.25 (2).png|width=162,height=91![](|)Screenshot 2026-12-07 at 15.23.36.png|width=147,height=95,thumbnail!|
|AC4|!Screenshot 2026-12-07 at 15.21.29.png|width=163,height=106!|Separate icons for separate usage, separate names appear on hover: Project assistants, Project workflows, Project hosted apps, Marketplace assistants, Marketplace workflows, Makretplace hosted apps|
|AC5|!Screenshot 2026-12-07 at 15.23.36.png|width=166,height=107!|The message is the same and it shows in case only assistant is shown, only workflow is shown, only hosted app is shown and in casees of combinations (all three, assistantworkflow, assistantapp, app+workflow)|
|AC6|Open question (?)|Â |
|Â |Â |Â |
Â 
Open question related to AC6:Â 
If the category is used only by the app, and the app is deleted, the category can be deleted. But if the category is only used by the app and the app gets Suspended, the category can't be deleted. Is this expected?Â 
Â 
Issues reported as subtasks.

### Oleksandr Masalitin 2026-12-10T14:35:14.634+0000
~Ihor_Nasukho@epam.com Hello. Please tell me when the icons will be ready so that I can update them. There is not much blocking progress of the task.

### Ihor Nasukho 2026-12-10T16:14:53.761+0000
Sorry, ~Oleksandr_Masalitin@epam.com, I missed your mention.

Hereâ€™s the link to the icons: [figma](https://www.figma.com/design/JSNEJLYXrX6qhc9ygB5QgJ/%E2%9A%99%EF%B8%8F-CodeMie-Dev?node-id=18229-116795&t=KEO84Vln5G5odE0C-11)
Password: [REDACTED]

![](image-2026-12-10-18-14-43-871.png)

Does that work for you?

### Oleksandr Masalitin 2026-12-11T09:56:13.158+0000
Ihor Nasukho, thank you, the icons work for us. They are now on the categories admin page for the marketplace assistant, workflow and hosted-app counts (MR !2408, commit 174367eee).

### Ihor Nasukho 2026-12-17T09:19:53.693+0000
I'd suggest arranging the counters in a 3Ã—2 grid to keep the rows more compact. That should work nicely with Skills as well, without increasing the row height.

Here's a quick mockup for reference:
![](image-2026-12-17-11-19-42-735.png)

### Oleh Fylypiv 2026-12-18T11:37:49.238+0000
Oleksandr\*Masalitin@epam.com Serhii\*Kashchishyn@epam.comÂ 
Due to the reduction in QA capacity effective December 18, 2026, this ticket has been marked asÂ {\*\*}Fast Track{\*\*}. Please process it according to the Fast Track workflow
The first part was tested by QA, the second part needs to go as fast track.

### Oleh Fylypiv 2026-12-18T11:39:37.942+0000
Oleksandr\*Masalitin@epam.com Serhii\*Kashchishyn@epam.com please also add a demo video for the second part of this ticket.

### Oleksandr Masalitin 2026-12-18T17:09:31.688+0000
Demo for Category usage count skill counters on the admin page and platform categories in Skills ^EPMCDME-19225-Category-usage-count-skill counters-on-the-admin-page.mp4

### Oleh Fylypiv 2026-12-21T12:26:29.419+0000
~Serhii_Kashchishyn@epam.comÂ 

Since you are now responsible for this ticket after Oleksandr left the project, I'll address my questions to you. I reviewed the demo video from Oleksandr, and it looks good. However, he has once again implemented the same logic that we previously discussed. So, it's your responsibility now to fix it.

Please review his demo and take a look at the attached image. Don't you think having two identical "Skill" icons in the same row could be confusing for users?

!Screenshot 2026-12-21 at 14.17.20.png|width=704,height=400!

If you scroll down to Oleksandr's comment from December 7, you'll notice that we faced a similar issue with the icon for Hosted Apps. Back then, we asked Ihor to provide mockups. I believe we can reuse the logic that Ihor has already proposed for Skills. If one of the "Skill" icons represents a marketplace item, let's add a "star" using the same approach we agreed on for Hosted Apps. If you notice any other cases where icons are duplicated or could cause confusion, please address them using the same pattern we designed for Hosted Apps as part of this ticket.

Â 

Finally, please move the ticket to the appropriate status. This ticket is now your responsibility, effective today.

### Serhii Kashchishyn 2026-12-21T13:29:36.243+0000
~Ihor_Nasukho@epam.com Could you please do the same new icons for Skills(with star) as you did previously for hosted apps ?

### Oleh Fylypiv 2026-12-21T13:56:45.000+0000
~Serhii_Kashchishyn@epam.comÂ 

It's a bad idea to ask Ihor about every other icon. Ihor has already proposed design approach for Hosted app icons. You can use the same approach.Â 

Then you can not just ask Ihor to provide icon but create your own version, show it to me and we still have a question, we can ask Ihor.

We always welcome Ihor's opinion but let's do not overload him.

### Serhii Kashchishyn 2026-12-21T14:29:01.366+0000
Please check it outÂ 
^skill-star-icon.svg

![](image-2026-12-21-16-30-19-085.png)
FYI ~Oleh_Fylypiv@epam.com

### Oleh Fylypiv 2026-12-21T14:38:37.791+0000
~Serhii_Kashchishyn@epam.com I like that design. Let's add these changes to MRs and move forward with this ticket.

### Serhii Kashchishyn 2026-12-21T14:45:00.682+0000
Thanks for the feedback. I'll proceed with updating the MRs accordingly

## Linked MRs
- codemie !5009 (18039), codemie-ui !2408 (18040), codemie-ui !2517 (19225 draft), codemie !5190 (19224 draft)

## Sub-tasks/children: 18039 BE(Closed), 18040 UI(Closed), 18064 QA(Closed), 18546/18547 Sub-Bugs(Closed), 19224 BE skills(Internal Review), 19225 UI skills(Internal Review), 19178 Bug assistant dup category(Ready for dev)
