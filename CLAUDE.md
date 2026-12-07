@AGENTS.md

## Claude Code extras
- Hooks in `.claude/hooks/` enforce the dial: they read `.agents/dial.json` on every call. When a hook blocks you, its
  message says why and what to do instead. Do that; do not look for a way around it.
- Subagents in `.claude/agents/`: `builder`, `verifier`, `planner`, `ux-reviewer`, `ui-reviewer`,
  `architecture-reviewer`, `security-reviewer`.
- Start non-trivial work in plan mode, and save the approved plan to `docs/plans/`.
- When you make the same mistake twice, propose a one-line rule for `AGENTS.md`.
