# task-mcp

MCP server for agent-driven task management with human-readable YAML persistence.

## Features

- Hierarchical tasks with subtask and dependency support
- Smart workflow - `get_next_task` returns highest priority actionable task
- YAML persistence - git-friendly, human-readable task files
- Project guidelines with global success criteria

## Installation for Claude Code

1. Clone and install:

```bash
git clone <repo-url>
cd task-mcp
bun install
```

2. Add to your project's `.mcp.json`:

```json
{
  "mcpServers": {
    "task-mcp": {
      "command": "bun",
      "args": ["run", "/path/to/task-mcp/src/index.ts"]
    }
  }
}
```

Set `TASKS_DIR` env var for custom tasks directory (defaults to `./tasks`).

## Tools

| Category | Tools |
|----------|-------|
| CRUD | `create_task`, `create_subtask`, `quick_add`, `get_task`, `update_task`, `delete_task` |
| Workflow | `start_task`, `complete_task`, `block_task`, `unblock_task`, `add_note` |
| Query | `list_tasks`, `get_next_task`, `search_tasks`, `get_subtasks`, `get_task_tree`, `get_project_overview` |
| Context | `get_success_criteria`, `get_guidelines`, `update_guidelines` |

## File Structure

```
tasks/
├── index.yaml        # Task registry
├── guidelines.yaml   # Project standards
├── task-001.yaml     # Individual tasks
└── ...
```

## Task Schema

```yaml
id: task-001
title: "Implement feature X"
description: "Markdown description"
priority: high          # high | medium | low
status: open            # open | in_progress | completed | blocked
parent: null            # parent task ID for subtasks
dependencies: []        # task IDs that must complete first
success_criteria: []
tags: []
```

## License

MIT
