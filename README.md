# Task MCP Server

An MCP (Model Context Protocol) server for agent-driven task management with human-readable YAML persistence.

## Features

- **YAML-based storage**: All tasks stored as `.yaml` files - human-readable and git-friendly
- **Subtasks**: Break down complex tasks into smaller pieces
- **Dependencies**: Track task dependencies with smart next-task selection
- **Success criteria**: Define per-task and global success criteria
- **Project guidelines**: Global coding standards and validation steps
- **Agent-optimized**: `get_success_criteria` combines task + global criteria in one call

## Installation

```bash
git clone <repo>
cd task-mcp
bun install
```

That's it! No build step required - Bun runs TypeScript directly.

## Configuration

Add to your Claude Code config (`.mcp.json` in project root or `~/.claude.json`):

```json
{
  "mcpServers": {
    "task-mcp": {
      "command": "bun",
      "args": ["run", "/path/to/task-mcp/src/index.ts"],
      "env": {
        "TASKS_DIR": "./tasks"
      }
    }
  }
}
```

The `TASKS_DIR` environment variable is optional - defaults to `./tasks` relative to the current working directory.

## File Structure

When tasks are created, the following structure is created in your project:

```
tasks/
├── index.yaml           # Task index with IDs and statuses
├── guidelines.yaml      # Global project guidelines
├── task-001.yaml        # Individual task files
├── task-002.yaml
└── ...
```

## Available Tools

### CRUD Operations
| Tool | Description |
|------|-------------|
| `create_task` | Create a new task |
| `get_task` | Get task details by ID |
| `update_task` | Update task fields |
| `delete_task` | Delete a task |

### Workflow
| Tool | Description |
|------|-------------|
| `start_task` | Mark task as in_progress |
| `complete_task` | Mark task as completed |
| `block_task` | Mark task as blocked |
| `unblock_task` | Remove blocked status |
| `add_note` | Append a note to a task |

### Queries
| Tool | Description |
|------|-------------|
| `list_tasks` | List tasks with filters |
| `get_next_task` | Get highest priority ready task |
| `search_tasks` | Search by keyword |
| `get_subtasks` | Get subtasks of a parent |
| `get_task_tree` | Get task with dependencies |

### Subtasks
| Tool | Description |
|------|-------------|
| `create_subtask` | Create a subtask |
| `move_subtask` | Move/promote subtask |

### Context (Agent-Optimized)
| Tool | Description |
|------|-------------|
| `get_success_criteria` | Combined task + global criteria |
| `get_project_overview` | Project stats summary |
| `get_guidelines` | Get project guidelines |
| `update_guidelines` | Update guidelines |

## Task Schema

```yaml
id: task-001
title: "Implement feature X"
description: |
  Markdown description with details.
  Supports mermaid diagrams etc.
priority: high  # high, medium, low
status: open    # open, in_progress, completed, blocked
created_at: 2025-01-15T10:30:00Z
updated_at: 2025-01-15T10:30:00Z
tags:
  - feature
  - api
parent: null              # task-id for subtasks
dependencies:
  - task-002              # must complete first
blocked_by: null          # blocking task ID
success_criteria:
  - Criteria 1
  - Criteria 2
post_validation:
  - Run tests
  - Manual verification
notes: ""
```

## Example Usage

```
# Create a task
create_task(title: "Add user auth", priority: "high", success_criteria: ["JWT works", "Tests pass"])

# Get next actionable task
get_next_task()

# Start working on it
start_task(task_id: "task-001")

# Get combined success criteria
get_success_criteria(task_id: "task-001")

# Complete when done
complete_task(task_id: "task-001")
```

## Smart Features

### get_next_task
Returns the highest priority task that:
- Has status "open"
- Has all dependencies completed
- Is not blocked

### get_success_criteria
Combines for a single call:
- Task-specific success criteria
- Task-specific validation steps
- Global success criteria (from guidelines)
- Global validation steps (from guidelines)

## License

MIT
