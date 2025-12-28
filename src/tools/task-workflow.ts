import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { TaskStore } from "../storage/task-store.js";
import {
  TaskIdParamsSchema,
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
                text: `Task ${params.task_id} is blocked. Use update_task to change status first.`,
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
