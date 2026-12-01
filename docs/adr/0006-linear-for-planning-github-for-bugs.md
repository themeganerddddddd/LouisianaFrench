# Use Linear for planning and GitHub Issues for bugs

Project planning (specs, tickets, epics, dependencies, and claims) lives in Linear, in the Bioready team. Bug reports stay in GitHub Issues, and each one must include repro steps. Pull requests link the Linear ticket they deliver, and the Linear ticket links any GitHub bug it fixes. We chose this because planning and status are easier to follow in Linear, while bugs benefit from living next to the code and pull requests.

This supersedes ADR 0004. New planning must not use GitHub Issues or a `.scratch/` tracker. Older GitHub Issues that hold specs (for example #49 and #275) stay where they are as history.
