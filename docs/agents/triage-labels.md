# Triage Labels

## GitHub bug issues

These labels apply only to GitHub Issues, which hold bugs.

| GitHub label      | Meaning                                           |
| ----------------- | ------------------------------------------------- |
| `needs-triage`    | Maintainer evaluation is required                 |
| `needs-info`      | More information is required, such as repro steps |
| `ready-for-agent` | Reproduced and safe for an agent to fix           |
| `ready-for-human` | Requires human implementation or a human decision |
| `wontfix`         | Will not be actioned                              |

Apply exactly one of these labels to each open bug issue.

## Linear planning tickets

Linear (team Bioready) does not use the labels above. Statuses and labels replace them.

| GitHub label      | In Linear                                                         |
| ----------------- | ----------------------------------------------------------------- |
| `needs-triage`    | Status Backlog                                                    |
| `needs-info`      | Status Backlog, plus a comment that asks the question             |
| `ready-for-agent` | Status Todo, with acceptance criteria and no open blockers        |
| `ready-for-human` | Assign the ticket to a person                                     |
| `wontfix`         | Status Canceled (or Duplicate)                                    |

Work in progress uses In Progress and In Review. Finished work uses Done.

Linear labels are Feature, Improvement, and Bug. They describe the kind of work, not its readiness.
