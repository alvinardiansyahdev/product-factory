# Claude Code subscription is the only LLM runtime

There is no Anthropic API key or API budget, so every LLM step runs as a non-interactive `claude -p` call on the user's Claude Code subscription; deterministic work (API collection, dedupe, scoring math, validation, export) runs as plain TypeScript. This caps throughput by subscription usage limits, so runs are resumable and pause on usage-limit errors instead of failing, and concurrency defaults to one agent call at a time.

**Considered Options**: Langflow or n8n agent nodes (both need an API key for their LLM nodes); reusing the subscription login token inside third-party tools (rejected: not permitted).
