# Agent-made Tools run in rootless Podman containers

Agents write their own Tools, and that code is untrusted. Tools run in rootless Podman containers built from `node:22-slim` with only the step directory mounted, no network unless the Tool's manifest declares it with a reason, and CPU, memory, and time limits. A new Tool or version is registered only after it typechecks and passes its own tests inside that container. Agents themselves never get Bash, Write, or Edit; Tools are their only way to run code.

**Considered Options**: running Tools as host processes (rejected: full access to the home directory, which holds Claude, Gmail, and Drive credentials).
