# Every agent is a contract plus Skills, a Playbook, and a Toolbox

Agents must behave like trained specialists and the same way on every call. Each agent has a contract (`agent.md`), Skills built only from traced Sources by the Skill Forge (never from model memory), a Playbook whose steps are reported in a `playbook_trace` that the runner validates, and a Toolbox of tested, versioned Tools it must search and reuse before creating new ones. Skills live outside `.claude/` and are injected by the runner, so an agent can only ever see the Skills it owns.

**Consequences**: the Skill Forge has a bootstrap problem — its own generation-0 Skills are built by hand with full traces and user review, then rebuilt by the Forge once it works.
