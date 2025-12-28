import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { TaskStore } from "../storage/task-store.js";
import {
  CreateTaskParamsSchema,
  CreateSubtaskParamsSchema,
  UpdateTaskParamsSchema,
  TaskIdParamsSchema,
  QuickAddParamsSchema,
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
          test_plan: params.test_plan,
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
          test_plan: params.test_plan,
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

  // quick_add
  server.tool(
    "quick_add",
    "Quickly add a task with minimal fields. Use for fast bug/idea capture.",
    QuickAddParamsSchema.shape,
    async (params: z.infer<typeof QuickAddParamsSchema>) => {
      try {
        // If parent is specified, verify it exists
        if (params.parent) {
          const parent = await store.getTask(params.parent);
          if (!parent) {
            return {
              isError: true,
              content: [
                {
                  type: "text" as const,
                  text: `Parent task ${params.parent} not found`,
                },
              ],
            };
          }
        }

        const task = await store.createTask({
          title: params.title,
          priority: params.priority,
          tags: params.tags,
          parent: params.parent || null,
        });

        const message = params.parent
          ? `Added ${task.id}: "${task.title}" under ${params.parent}`
          : `Added ${task.id}: "${task.title}"`;

        return {
          content: [
            {
              type: "text" as const,
              text: message,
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
              text: `Failed to quick add task: ${error instanceof Error ? error.message : String(error)}`,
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
    "Update task fields like title, description, priority, tags, parent, status, etc. Use status='blocked' with blocked_by to block a task.",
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

        // Verify task exists
        const existingTask = await store.getTask(task_id);
        if (!existingTask) {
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

        // Validate parent field if provided
        if (cleanUpdates.parent !== undefined && cleanUpdates.parent !== null) {
          // Prevent circular reference
          if (cleanUpdates.parent === task_id) {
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

          // Verify new parent exists
          const newParent = await store.getTask(cleanUpdates.parent);
          if (!newParent) {
            return {
              isError: true,
              content: [
                {
                  type: "text" as const,
                  text: `Parent task ${cleanUpdates.parent} not found`,
                },
              ],
            };
          }
        }

        // Validate blocked_by if provided
        if (cleanUpdates.blocked_by !== undefined && cleanUpdates.blocked_by !== null) {
          const blockingTask = await store.getTask(cleanUpdates.blocked_by);
          if (!blockingTask) {
            return {
              isError: true,
              content: [
                {
                  type: "text" as const,
                  text: `Blocking task ${cleanUpdates.blocked_by} not found`,
                },
              ],
            };
          }
        }

        const task = await store.updateTask(task_id, cleanUpdates);

        return {
          content: [
            {
              type: "text" as const,
              text: `Updated task ${task!.id}: "${task!.title}"`,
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

  if (task.test_plan) {
    text += `## Test Plan\n\n${task.test_plan}\n\n`;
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
