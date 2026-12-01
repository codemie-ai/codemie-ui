# MCP Workflows Count Badge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Show linked Workflows count as a third badge in the MCP list Assignments column.

**Architecture:** Add optional `linked_workflows_count` to `MCPConfig`, render a third `ResourceCounterBadge` in `MCPResourceCounters` (icon/tooltip as in `ProjectResourceCounters`), widen the Assignments column so three badges fit.

**Tech Stack:** React, TypeScript, Tailwind.

**Requirements source:** inline (follow-up to EPMCDME-15629). Commit per task using the repository's existing convention (ticket EPMCDME-15629).

## Acceptance criteria

- `MCPConfig` has optional `linked_workflows_count?: number`, next to the other `linked_*` counts.
- The Assignments column shows a third badge: workflow icon, tooltip "Workflows", count from `linked_workflows_count` (0 when undefined).
- Three badges fit the Assignments column without wrapping at normal table widths.
- No new tests added (not requested); scope limited to these files.

## Task 1: Type field and Workflows badge

**Files:**
- Modify: `src/types/entity/mcp.ts:57-58`
- Modify: `src/pages/settings/administration/components/MCPResourceCounters.tsx:18-36`

**Test-first:** no — tests were not requested (AGENTS.md: tests only on explicit ask) and no existing test covers `MCPResourceCounters`; verify by type-check.

- [ ] Add `linked_workflows_count?: number` after `linked_skills_count` in `MCPConfig`. In `MCPResourceCounters`, add `import WorkflowSvg from '@/assets/icons/workflow.svg?react'` (same import as `ProjectResourceCounters`) and a third `<ResourceCounterBadge icon={WorkflowSvg} count={config.linked_workflows_count} tooltip="Workflows" />` after the Skills badge. Match the tooltip string style already used there ("Assistants", "Skills").

## Task 2: Widen Assignments column

**Files:**
- Modify: `src/pages/settings/administration/MCPManagementPage.tsx:50-61`

**Test-first:** no — pure layout class change, not unit-testable.

- [ ] Three `w-[68px]` badges with `gap-2` need about 220px, which overflows 18% on typical widths and triggers `flex-wrap`. Change the Assignments `headClassNames` from `w-[18%]` to `w-[24%]` and Description from `w-[22%]` to `w-[16%]`, so widths still sum to 100 (20+15+16+24+10+10+5). Leave `fullWidthInCard: true` as is. Check visually in the running app that the badges stay on one line and the description still truncates acceptably.

## Negative-constraint pass

- "No assumptions beyond this" / "keep scope minimal": only three files touched; no backend, store, or renderer changes (Tasks 1-2).
- "Tests only if Test-first rule requires": both tasks marked `no` with reasons; no test tasks.
- No link (`to`) is passed to the new badge, consistent with the existing two.
