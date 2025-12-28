import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { TaskStore } from "../storage/task-store.js";
import {
  ListTasksParamsSchema,
  GetNextTaskParamsSchema,
  SearchTasksParamsSchema,
  TaskIdParamsSchema,
  UpdateGuidelinesParamsSchema,
  Task,
} from "../types/task.js";

export function registerQueryTools(
  server: McpServer,
  store: TaskStore
) {
  // list_tasks
  server.tool(
    "list_tasks",
    "List tasks with optional filters for status, priority, tags, and parent",
    ListTasksParamsSchema.shape,
    async (params: z.infer<typeof ListTasksParamsSchema>) => {
      try {
        const tasks = await store.listTasks({
          status: params.status,
          priority: params.priority,
          tags: params.tags,
          parent: params.parent,
          includeCompleted: params.include_completed,
        });

        if (tasks.length === 0) {
          return {
            content: [
              {
                type: "text" as const,
                text: "No tasks found matching the filters",
              },
            ],
            structuredContent: { tasks: [], count: 0 },
          };
        }

        // Sort by priority then by creation date
        const priorityOrder = { high: 0, medium: 1, low: 2 };
        tasks.sort((a, b) => {
          const priorityDiff = priorityOrder[a.priority] - priorityOrder[b.priority];
          if (priorityDiff !== 0) return priorityDiff;
          return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        });

        const text = formatTaskList(tasks);

        return {
          content: [
            {
              type: "text" as const,
              text,
            },
          ],
          structuredContent: {
            tasks: tasks.map(summarizeTask),
            count: tasks.length,
          },
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `Failed to list tasks: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    }
  );

  // get_next_task
  server.tool(
    "get_next_task",
    "Get the highest priority open task that is ready to work on (all dependencies completed, not blocked)",
    GetNextTaskParamsSchema.shape,
    async (params: z.infer<typeof GetNextTaskParamsSchema>) => {
      try {
        const result = await store.getNextTask({
          priority: params.priority,
          tags: params.tags,
        });

        if (!result.task) {
          return {
            content: [
              {
                type: "text" as const,
                text: result.reason || "No actionable tasks available",
              },
            ],
            structuredContent: { task: null, reason: result.reason },
          };
        }

        const text = `## Next Task: ${result.task.title} (${result.task.id})\n\n` +
          `**Priority:** ${result.task.priority} | **Status:** ${result.task.status}\n\n` +
          (result.task.description ? `${result.task.description}\n\n` : "") +
          (result.task.success_criteria.length > 0
            ? `**Success Criteria:**\n${result.task.success_criteria.map((c) => `- [ ] ${c}`).join("\n")}\n`
            : "");

        return {
          content: [
            {
              type: "text" as const,
              text,
            },
          ],
          structuredContent: { task: result.task },
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `Failed to get next task: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    }
  );

  // search_tasks
  server.tool(
    "search_tasks",
    "Search tasks by keyword in title, description, or tags",
    SearchTasksParamsSchema.shape,
    async (params: z.infer<typeof SearchTasksParamsSchema>) => {
      try {
        const tasks = await store.searchTasks(
          params.query,
          params.include_completed
        );

        if (tasks.length === 0) {
          return {
            content: [
              {
                type: "text" as const,
                text: `No tasks found matching "${params.query}"`,
              },
            ],
            structuredContent: { tasks: [], count: 0, query: params.query },
          };
        }

        const text = `Found ${tasks.length} task(s) matching "${params.query}":\n\n` +
          formatTaskList(tasks);

        return {
          content: [
            {
              type: "text" as const,
              text,
            },
          ],
          structuredContent: {
            tasks: tasks.map(summarizeTask),
            count: tasks.length,
            query: params.query,
          },
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `Failed to search tasks: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    }
  );

  // get_subtasks
  server.tool(
    "get_subtasks",
    "Get all subtasks of a parent task",
    TaskIdParamsSchema.shape,
    async (params: z.infer<typeof TaskIdParamsSchema>) => {
      try {
        // Verify parent exists
        const parent = await store.getTask(params.task_id);
        if (!parent) {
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

        const subtasks = await store.getSubtasks(params.task_id);

        if (subtasks.length === 0) {
          return {
            content: [
              {
                type: "text" as const,
                text: `Task ${params.task_id} has no subtasks`,
              },
            ],
            structuredContent: {
              parent_id: params.task_id,
              subtasks: [],
              count: 0,
            },
          };
        }

        const completed = subtasks.filter((s) => s.status === "completed").length;
        const text = `## Subtasks of ${parent.title} (${parent.id})\n\n` +
          `Progress: ${completed}/${subtasks.length} completed\n\n` +
          formatTaskList(subtasks);

        return {
          content: [
            {
              type: "text" as const,
              text,
            },
          ],
          structuredContent: {
            parent_id: params.task_id,
            subtasks: subtasks.map(summarizeTask),
            count: subtasks.length,
            completed,
          },
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `Failed to get subtasks: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    }
  );

  // get_task_tree
  server.tool(
    "get_task_tree",
    "Get a task with all its dependencies and subtasks",
    TaskIdParamsSchema.shape,
    async (params: z.infer<typeof TaskIdParamsSchema>) => {
      try {
        const tree = await store.getTaskTree(params.task_id);
        if (!tree) {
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

        let text = `## Task Tree: ${tree.task.title} (${tree.task.id})\n\n`;
        text += `**Status:** ${tree.task.status} | **Priority:** ${tree.task.priority}\n\n`;

        if (tree.dependencies.length > 0) {
          text += `### Dependencies (${tree.dependencies.length})\n\n`;
          for (const dep of tree.dependencies) {
            const status = dep.status === "completed" ? "[x]" : "[ ]";
            text += `- ${status} ${dep.id}: ${dep.title} (${dep.status})\n`;
          }
          text += "\n";
        }

        if (tree.subtasks.length > 0) {
          const completed = tree.subtasks.filter((s) => s.status === "completed").length;
          text += `### Subtasks (${completed}/${tree.subtasks.length} completed)\n\n`;
          for (const sub of tree.subtasks) {
            const status = sub.status === "completed" ? "[x]" : "[ ]";
            text += `- ${status} ${sub.id}: ${sub.title} (${sub.status})\n`;
          }
          text += "\n";
        }

        return {
          content: [
            {
              type: "text" as const,
              text,
            },
          ],
          structuredContent: {
            task: tree.task,
            dependencies: tree.dependencies.map(summarizeTask),
            subtasks: tree.subtasks.map(summarizeTask),
          },
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `Failed to get task tree: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    }
  );

  // get_success_criteria
  server.tool(
    "get_success_criteria",
    "Get combined success criteria and validation steps for a task (includes global guidelines)",
    TaskIdParamsSchema.shape,
    async (params: z.infer<typeof TaskIdParamsSchema>) => {
      try {
        const criteria = await store.getSuccessCriteria(params.task_id);
        if (!criteria) {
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

        let text = `## Success Criteria for: ${criteria.task_title} (${criteria.task_id})\n\n`;

        if (criteria.task_criteria.length > 0) {
          text += `### Task-Specific Criteria\n\n`;
          for (const c of criteria.task_criteria) {
            text += `- [ ] ${c}\n`;
          }
          text += "\n";
        }

        if (criteria.global_criteria.length > 0) {
          text += `### Global Criteria\n\n`;
          for (const c of criteria.global_criteria) {
            text += `- [ ] ${c}\n`;
          }
          text += "\n";
        }

        if (criteria.task_validation.length > 0) {
          text += `### Task Validation Steps\n\n`;
          for (const v of criteria.task_validation) {
            text += `- [ ] ${v}\n`;
          }
          text += "\n";
        }

        if (criteria.global_validation.length > 0) {
          text += `### Global Validation Steps\n\n`;
          for (const v of criteria.global_validation) {
            text += `- [ ] ${v}\n`;
          }
          text += "\n";
        }

        return {
          content: [
            {
              type: "text" as const,
              text,
            },
          ],
          structuredContent: criteria,
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `Failed to get success criteria: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    }
  );

  // get_project_overview
  server.tool(
    "get_project_overview",
    "Get a summary of the project including task statistics and recent activity",
    {},
    async () => {
      try {
        const overview = await store.getProjectOverview();

        let text = `# Project Overview\n\n`;

        if (overview.project.name) {
          text += `**${overview.project.name}**\n\n`;
        }
        if (overview.project.description) {
          text += `${overview.project.description}\n\n`;
        }

        text += `## Task Statistics\n\n`;
        text += `| Status | Count |\n`;
        text += `|--------|-------|\n`;
        text += `| Open | ${overview.stats.open} |\n`;
        text += `| In Progress | ${overview.stats.in_progress} |\n`;
        text += `| Blocked | ${overview.stats.blocked} |\n`;
        text += `| Completed | ${overview.stats.completed} |\n`;
        text += `| **Total** | **${overview.stats.total}** |\n\n`;

        text += `## By Priority\n\n`;
        text += `| Priority | Count |\n`;
        text += `|----------|-------|\n`;
        text += `| High | ${overview.by_priority.high} |\n`;
        text += `| Medium | ${overview.by_priority.medium} |\n`;
        text += `| Low | ${overview.by_priority.low} |\n\n`;

        if (overview.recent_tasks.length > 0) {
          text += `## Recent Active Tasks\n\n`;
          for (const task of overview.recent_tasks) {
            const priorityIcon = task.priority === "high" ? "!" : task.priority === "medium" ? "-" : ".";
            text += `- [${priorityIcon}] ${task.id}: ${task.title} (${task.status})\n`;
          }
        }

        return {
          content: [
            {
              type: "text" as const,
              text,
            },
          ],
          structuredContent: overview,
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `Failed to get project overview: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    }
  );

  // get_guidelines
  server.tool(
    "get_guidelines",
    "Get the global project guidelines including coding standards and validation steps",
    {},
    async () => {
      try {
        const guidelines = await store.getGuidelines();

        let text = `# Project Guidelines\n\n`;

        if (guidelines.project.name) {
          text += `**Project:** ${guidelines.project.name}\n\n`;
        }
        if (guidelines.project.description) {
          text += `${guidelines.project.description}\n\n`;
        }

        if (guidelines.global_success_criteria.length > 0) {
          text += `## Global Success Criteria\n\n`;
          for (const c of guidelines.global_success_criteria) {
            text += `- ${c}\n`;
          }
          text += "\n";
        }

        if (guidelines.global_validation_steps.length > 0) {
          text += `## Global Validation Steps\n\n`;
          for (const v of guidelines.global_validation_steps) {
            text += `- ${v}\n`;
          }
          text += "\n";
        }

        if (guidelines.coding_standards.length > 0) {
          text += `## Coding Standards\n\n`;
          for (const s of guidelines.coding_standards) {
            text += `- ${s}\n`;
          }
        }

        return {
          content: [
            {
              type: "text" as const,
              text,
            },
          ],
          structuredContent: guidelines,
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `Failed to get guidelines: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    }
  );

  // update_guidelines
  server.tool(
    "update_guidelines",
    "Update the global project guidelines",
    UpdateGuidelinesParamsSchema.shape,
    async (params: z.infer<typeof UpdateGuidelinesParamsSchema>) => {
      try {
        const updates: any = {};

        if (params.project_name !== undefined || params.project_description !== undefined) {
          updates.project = {};
          if (params.project_name !== undefined) {
            updates.project.name = params.project_name;
          }
          if (params.project_description !== undefined) {
            updates.project.description = params.project_description;
          }
        }

        if (params.global_success_criteria !== undefined) {
          updates.global_success_criteria = params.global_success_criteria;
        }
        if (params.global_validation_steps !== undefined) {
          updates.global_validation_steps = params.global_validation_steps;
        }
        if (params.coding_standards !== undefined) {
          updates.coding_standards = params.coding_standards;
        }

        if (Object.keys(updates).length === 0) {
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

        const guidelines = await store.updateGuidelines(updates);

        return {
          content: [
            {
              type: "text" as const,
              text: "Updated project guidelines",
            },
          ],
          structuredContent: guidelines,
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `Failed to update guidelines: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    }
  );
}

function summarizeTask(task: Task) {
  return {
    id: task.id,
    title: task.title,
    status: task.status,
    priority: task.priority,
    tags: task.tags,
    parent: task.parent,
  };
}

function formatTaskList(tasks: Task[]): string {
  const statusIcons: Record<string, string> = {
    open: "○",
    in_progress: "◐",
    completed: "●",
    blocked: "⊘",
  };

  const priorityIcons: Record<string, string> = {
    high: "!!!",
    medium: "!!",
    low: "!",
  };

  let text = "";
  for (const task of tasks) {
    const status = statusIcons[task.status] || "?";
    const priority = priorityIcons[task.priority] || "";
    text += `${status} [${priority}] ${task.id}: ${task.title}`;
    if (task.parent) {
      text += ` (parent: ${task.parent})`;
    }
    if (task.tags.length > 0) {
      text += ` [${task.tags.join(", ")}]`;
    }
    text += "\n";
  }
  return text;
}
