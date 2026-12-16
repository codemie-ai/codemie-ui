**EPMCDME-17329**: Transform node: Constant Value displays an array of objects as [object Object],[object Object]

- **Type:** Bug
- **Status:** In Progress
- **Assignee:** Volha Makarava (Volha_Makarava@epam.com)
- **Epic Link:** EPMCDME-13288
- **Link:** https://jiraeu.epam.com/browse/EPMCDME-17329

**Full description (verbatim, Jira wiki markup as stored):**

```
h2. Summary

The Transform node's Constant Value control does not correctly display structured arrays of objects.

h2. Description

When a Transform mapping contains an array of objects as a constant value, the visual editor displays JavaScript object string representations instead of the objects' fields and values (see Actual Result).

The YAML supports the structured value, but the Constant Value control treats it as text. Users cannot inspect or edit the object fields through this control.

h2. Preconditions

A workflow contains a Transform node with a constant mapping whose value is an array of objects.

h2. Steps to Reproduce

*1.* Create a workflow with a Transform node.
*2.* In the workflow YAML, configure this mapping:

{noformat}
mappings:
  - output_field: items
    type: constant
    value:
      - x: first
      - x: second
{noformat}

*3.* Apply the YAML.
*4.* Open the Transform node configuration.
*5.* Expand the {{items}} mapping.
*6.* Inspect Constant Value.

h2. Expected Result

The editor displays the complete structured value, for example:

{code:json}
[{"x":"first"},{"x":"second"}]
{code}

Editing and saving preserve the array and object types. If the control cannot edit structured values, it directs the user to the YAML editor without changing the value.

h2. Actual Result

Constant Value displays:

{noformat}
[object Object],[object Object]
{noformat}

The user cannot inspect or edit the object fields through this control.

h2. Affected Areas

* Workflow visual editor → Transform node → Constant mappings.
* {{codemie-ui/src/pages/workflows/editor/configPanels/components/MappingRow.tsx}}, line 258.

*Reported cause:* {{mapping.value}} is passed directly to a text input, causing conversion to text. The change handler assigns {{e.target.value}}, which is a string and can replace the structured value.

h2. Acceptance Criteria

# The example array is displayed with both objects' fields and values, not JavaScript object string representations.
# Opening and saving the configuration without edits preserves the original array and object types.
# If structured editing is supported, editing and saving preserve those types.
# If structured editing is unsupported, the control provides clear guidance to use the YAML editor and does not overwrite the structured value with a string.
```

**Acceptance Criteria (verbatim, from the description):**

1. The example array is displayed with both objects' fields and values, not JavaScript object string representations.
2. Opening and saving the configuration without edits preserves the original array and object types.
3. If structured editing is supported, editing and saving preserve those types.
4. If structured editing is unsupported, the control provides clear guidance to use the YAML editor and does not overwrite the structured value with a string.

**Comments:** None (0 comments).

**Links:** None (no issue links).

**Attachments:** 1 image, `NzY0ODIyLjI2MjU4ODIzOTIxNzk0ODQxODIxMDYy.png` (ID 6511649, uploaded by Auto EPMD-EDP AIAssistant).
