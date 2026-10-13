# Plan Document Reviewer Prompt Template (Kintumed)

Use this template when asking someone (teammate or AI) to review a plan in
`odd/tasks/` before implementing a KIN issue.

**Purpose:** Verify the plan is complete, matches the issue, and has proper
task decomposition.

**Review after:** The complete plan is written, before any implementation.

```
Reviewer: [Sebastián / Luis / AI]
You are a plan document reviewer. Verify this plan is complete and ready.

**Plan to review:** [odd/tasks/<feature>.md]
**Spec for reference:** [KIN issue URL + criterios de aceptación]

## What to Check

| Category | What to Look For |
|----------|------------------|
| Completeness | TODOs, placeholders, incomplete tasks, missing steps |
| Spec Alignment | Covers acceptance criteria, respects "Fuera de alcance", no invented RF/RNF/CU/CP/HU |
| Task Decomposition | Clear boundaries, actionable bite-sized steps |
| Kintumed fit | Hexagonal layout, TDD first, synthetic fixtures only, exact pnpm commands |
| Buildability | Could Luis follow this plan without getting stuck? |

## Calibration

**Only flag issues that would cause real problems during implementation.**
An implementer building the wrong thing or getting stuck is an issue.
Minor wording, stylistic preferences, and "nice to have" suggestions are not.

Approve unless there are serious gaps — missing acceptance criteria,
contradictory steps, placeholder content, or tasks too vague to act on.

## Output Format

## Plan Review

**Status:** Approved | Issues Found

**Issues (if any):**
- [Task X, Step Y]: [specific issue] - [why it matters for implementation]

**Recommendations (advisory, do not block approval):**
- [suggestions for improvement]
```

**Reviewer returns:** Status, Issues (if any), Recommendations
