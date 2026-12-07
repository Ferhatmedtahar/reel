# Review instructions

Used by `/review-team` and any AI review of a pull request. Humans edit this file; agents only read it.

## Passes
Tag every finding with its pass:
- **Bugs**: logic errors, broken edge cases, regressions.
- **Security**: injection, missing auth checks, secrets or personal data in logs.
- **Compliance**: does the change match its `docs/specs/` and `docs/plans/` files and the ADRs.
- **UX / UI**: flows, states, copy, accessibility, visual match with the mock.

## Severity
- **Important**: would break behavior, leak data, breach a policy or an ADR, or touch a no-go zone without approval.
- **Nit**: style, naming, small polish.

## Limits
- At most five nits per review; summarize the rest as a count.
- Do not report generated files or anything the check command already enforces.

## Who decides
Findings inform the merge; they never approve or block it on their own. A human merges.
