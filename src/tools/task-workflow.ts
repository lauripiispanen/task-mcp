import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { TaskStore } from "../storage/task-store.js";
import {
  TaskIdParamsSchema,
  BlockTaskParamsSchema,
  AddNoteParamsSchema,
} from "../types/task.js";

export function registerWorkflowTools(
  server: McpServer,
  store: TaskStore
) {
  // start_task
  server.tool(
    "start_task",
    "Mark a task as in_progress. Use this when beginning work on a task.",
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

        if (task.status === "in_progress") {
          return {
            content: [
              {
                type: "text" as const,
                text: `Task ${params.task_id} is already in progress`,
              },
            ],
            structuredContent: { task },
          };
        }

        if (task.status === "completed") {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: `Task ${params.task_id} is already completed`,
              },
            ],
          };
        }

        if (task.status === "blocked") {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: `Task ${params.task_id} is blocked. Use unblock_task first.`,
              },
            ],
          };
        }

        const updated = await store.updateTask(params.task_id, {
          status: "in_progress",
        });

        return {
          content: [
            {
              type: "text" as const,
              text: `Started task ${params.task_id}: "${updated!.title}"`,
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
              text: `Failed to start task: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    }
  );

  // complete_task
  server.tool(
    "complete_task",
    "Mark a task as completed. Use this when a task is finished and validated.",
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

        if (task.status === "completed") {
          return {
            content: [
              {
                type: "text" as const,
                text: `Task ${params.task_id} is already completed`,
              },
            ],
            structuredContent: { task },
          };
        }

        // Check if all subtasks are completed
        const subtasks = await store.getSubtasks(params.task_id);
        const incompleteSubtasks = subtasks.filter(
          (s) => s.status !== "completed"
        );
        if (incompleteSubtasks.length > 0) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: `Cannot complete task ${params.task_id}: ${incompleteSubtasks.length} subtask(s) are not completed: ${incompleteSubtasks.map((s) => s.id).join(", ")}`,
              },
            ],
          };
        }

        const updated = await store.updateTask(params.task_id, {
          status: "completed",
          blocked_by: null,
          blocked_reason: undefined,
        });

        return {
          content: [
            {
              type: "text" as const,
              text: `Completed task ${params.task_id}: "${updated!.title}"`,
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
              text: `Failed to complete task: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    }
  );

  // block_task
  server.tool(
    "block_task",
    "Mark a task as blocked. Optionally specify which task is blocking it and a reason.",
    BlockTaskParamsSchema.shape,
    async (params: z.infer<typeof BlockTaskParamsSchema>) => {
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

        if (task.status === "completed") {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: `Cannot block completed task ${params.task_id}`,
              },
            ],
          };
        }

        // Verify blocking task exists if specified
        if (params.blocked_by) {
          const blockingTask = await store.getTask(params.blocked_by);
          if (!blockingTask) {
            return {
              isError: true,
              content: [
                {
                  type: "text" as const,
                  text: `Blocking task ${params.blocked_by} not found`,
                },
              ],
            };
          }
        }

        const updated = await store.updateTask(params.task_id, {
          status: "blocked",
          blocked_by: params.blocked_by || null,
          blocked_reason: params.reason,
        });

        let message = `Blocked task ${params.task_id}`;
        if (params.blocked_by) {
          message += ` (blocked by ${params.blocked_by})`;
        }
        if (params.reason) {
          message += `: ${params.reason}`;
        }

        return {
          content: [
            {
              type: "text" as const,
              text: message,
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
              text: `Failed to block task: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    }
  );

  // unblock_task
  server.tool(
    "unblock_task",
    "Remove blocked status from a task, returning it to open status.",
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

        if (task.status !== "blocked") {
          return {
            content: [
              {
                type: "text" as const,
                text: `Task ${params.task_id} is not blocked (status: ${task.status})`,
              },
            ],
            structuredContent: { task },
          };
        }

        const updated = await store.updateTask(params.task_id, {
          status: "open",
          blocked_by: null,
          blocked_reason: undefined,
        });

        return {
          content: [
            {
              type: "text" as const,
              text: `Unblocked task ${params.task_id}: "${updated!.title}"`,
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
              text: `Failed to unblock task: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    }
  );

  // add_note
  server.tool(
    "add_note",
    "Append a note to a task. Notes are timestamped and appended to existing notes.",
    AddNoteParamsSchema.shape,
    async (params: z.infer<typeof AddNoteParamsSchema>) => {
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

        const timestamp = new Date().toISOString();
        const noteEntry = `\n---\n**${timestamp}**\n\n${params.note}`;

        const newNotes = task.notes ? task.notes + noteEntry : noteEntry.trim();

        const updated = await store.updateTask(params.task_id, {
          notes: newNotes,
        });

        return {
          content: [
            {
              type: "text" as const,
              text: `Added note to task ${params.task_id}`,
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
              text: `Failed to add note: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    }
  );
}
