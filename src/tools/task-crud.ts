import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { TaskStore } from "../storage/task-store.js";
import {
  CreateTaskParamsSchema,
  CreateSubtaskParamsSchema,
  UpdateTaskParamsSchema,
  TaskIdParamsSchema,
  MoveSubtaskParamsSchema,
} from "../types/task.js";

export function registerCrudTools(
  server: McpServer,
  store: TaskStore
) {
  // create_task
  server.tool(
    "create_task",
    "Create a new task with title, description, priority, and other optional fields",
    CreateTaskParamsSchema.shape,
    async (params: z.infer<typeof CreateTaskParamsSchema>) => {
      try {
        const task = await store.createTask({
          title: params.title,
          description: params.description,
          priority: params.priority,
          tags: params.tags,
          dependencies: params.dependencies,
          success_criteria: params.success_criteria,
          post_validation: params.post_validation,
        });

        return {
          content: [
            {
              type: "text" as const,
              text: `Created task ${task.id}: "${task.title}"`,
            },
          ],
          structuredContent: { task_id: task.id, task },
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `Failed to create task: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    }
  );

  // create_subtask
  server.tool(
    "create_subtask",
    "Create a subtask under a parent task",
    CreateSubtaskParamsSchema.shape,
    async (params: z.infer<typeof CreateSubtaskParamsSchema>) => {
      try {
        // Verify parent exists
        const parent = await store.getTask(params.parent_id);
        if (!parent) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: `Parent task ${params.parent_id} not found`,
              },
            ],
          };
        }

        const task = await store.createTask({
          title: params.title,
          description: params.description,
          priority: params.priority || parent.priority, // Inherit priority from parent
          tags: params.tags || parent.tags, // Inherit tags from parent
          parent: params.parent_id,
          dependencies: params.dependencies,
          success_criteria: params.success_criteria,
          post_validation: params.post_validation,
        });

        return {
          content: [
            {
              type: "text" as const,
              text: `Created subtask ${task.id}: "${task.title}" under ${parent.id}`,
            },
          ],
          structuredContent: { task_id: task.id, parent_id: parent.id, task },
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `Failed to create subtask: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    }
  );

  // get_task
  server.tool(
    "get_task",
    "Get full details of a task by its ID",
    TaskIdParamsSchema.shape,
    async (params: z.infer<typeof TaskIdParamsSchema>) => {
      try {
        const task = await store.getTask(params.task_id);
        if (!task) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: `Task ${params.task_id} not found`,
              },
            ],
          };
        }

        // Get subtasks if any
        const subtasks = await store.getSubtasks(params.task_id);
        const subtaskSummary = subtasks.map((s) => ({
          id: s.id,
          title: s.title,
          status: s.status,
        }));

        return {
          content: [
            {
              type: "text" as const,
              text: formatTaskDetails(task, subtaskSummary),
            },
          ],
          structuredContent: { task, subtasks: subtaskSummary },
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `Failed to get task: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    }
  );

  // update_task
  server.tool(
    "update_task",
    "Update task fields like title, description, priority, tags, etc.",
    UpdateTaskParamsSchema.shape,
    async (params: z.infer<typeof UpdateTaskParamsSchema>) => {
      try {
        const { task_id, ...updates } = params;

        // Remove undefined values
        const cleanUpdates = Object.fromEntries(
          Object.entries(updates).filter(([_, v]) => v !== undefined)
        );

        if (Object.keys(cleanUpdates).length === 0) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: "No updates provided",
              },
            ],
          };
        }

        const task = await store.updateTask(task_id, cleanUpdates);
        if (!task) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: `Task ${task_id} not found`,
              },
            ],
          };
        }

        return {
          content: [
            {
              type: "text" as const,
              text: `Updated task ${task.id}: "${task.title}"`,
            },
          ],
          structuredContent: { task },
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `Failed to update task: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    }
  );

  // delete_task
  server.tool(
    "delete_task",
    "Delete a task by its ID",
    TaskIdParamsSchema.shape,
    async (params: z.infer<typeof TaskIdParamsSchema>) => {
      try {
        // Check for subtasks first
        const subtasks = await store.getSubtasks(params.task_id);
        if (subtasks.length > 0) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: `Cannot delete task ${params.task_id}: it has ${subtasks.length} subtask(s). Delete or move subtasks first.`,
              },
            ],
          };
        }

        const deleted = await store.deleteTask(params.task_id);
        if (!deleted) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: `Task ${params.task_id} not found`,
              },
            ],
          };
        }

        return {
          content: [
            {
              type: "text" as const,
              text: `Deleted task ${params.task_id}`,
            },
          ],
          structuredContent: { deleted: true, task_id: params.task_id },
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `Failed to delete task: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    }
  );

  // move_subtask
  server.tool(
    "move_subtask",
    "Move a subtask to a different parent or promote to top-level",
    MoveSubtaskParamsSchema.shape,
    async (params: z.infer<typeof MoveSubtaskParamsSchema>) => {
      try {
        const task = await store.getTask(params.task_id);
        if (!task) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: `Task ${params.task_id} not found`,
              },
            ],
          };
        }

        // Verify new parent exists (if not promoting to top-level)
        if (params.new_parent) {
          const newParent = await store.getTask(params.new_parent);
          if (!newParent) {
            return {
              isError: true,
              content: [
                {
                  type: "text" as const,
                  text: `New parent task ${params.new_parent} not found`,
                },
              ],
            };
          }

          // Prevent circular reference
          if (params.new_parent === params.task_id) {
            return {
              isError: true,
              content: [
                {
                  type: "text" as const,
                  text: "A task cannot be its own parent",
                },
              ],
            };
          }
        }

        const updated = await store.updateTask(params.task_id, {
          parent: params.new_parent,
        });

        const action = params.new_parent
          ? `Moved task ${params.task_id} under ${params.new_parent}`
          : `Promoted task ${params.task_id} to top-level`;

        return {
          content: [
            {
              type: "text" as const,
              text: action,
            },
          ],
          structuredContent: { task: updated },
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `Failed to move subtask: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    }
  );
}

function formatTaskDetails(
  task: any,
  subtasks: Array<{ id: string; title: string; status: string }>
): string {
  let text = `# ${task.title} (${task.id})\n\n`;
  text += `**Status:** ${task.status} | **Priority:** ${task.priority}\n`;
  if (task.parent) {
    text += `**Parent:** ${task.parent}\n`;
  }
  if (task.tags.length > 0) {
    text += `**Tags:** ${task.tags.join(", ")}\n`;
  }
  text += `**Created:** ${task.created_at} | **Updated:** ${task.updated_at}\n\n`;

  if (task.description) {
    text += `## Description\n\n${task.description}\n\n`;
  }

  if (task.dependencies.length > 0) {
    text += `## Dependencies\n\n${task.dependencies.map((d: string) => `- ${d}`).join("\n")}\n\n`;
  }

  if (task.success_criteria.length > 0) {
    text += `## Success Criteria\n\n${task.success_criteria.map((c: string) => `- [ ] ${c}`).join("\n")}\n\n`;
  }

  if (task.post_validation.length > 0) {
    text += `## Post-Validation\n\n${task.post_validation.map((v: string) => `- [ ] ${v}`).join("\n")}\n\n`;
  }

  if (subtasks.length > 0) {
    text += `## Subtasks\n\n`;
    for (const sub of subtasks) {
      const check = sub.status === "completed" ? "x" : " ";
      text += `- [${check}] ${sub.id}: ${sub.title} (${sub.status})\n`;
    }
    text += "\n";
  }

  if (task.notes) {
    text += `## Notes\n\n${task.notes}\n`;
  }

  return text;
}
