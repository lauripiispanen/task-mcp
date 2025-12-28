import { z } from "zod";

// Priority levels
export const PrioritySchema = z.enum(["high", "medium", "low"]);
export type Priority = z.infer<typeof PrioritySchema>;

// Task status
export const TaskStatusSchema = z.enum(["open", "in_progress", "completed", "blocked"]);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

// Task schema for validation
export const TaskSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().optional().default(""),
  priority: PrioritySchema.default("medium"),
  status: TaskStatusSchema.default("open"),
  created_at: z.string(),
  updated_at: z.string(),
  tags: z.array(z.string()).default([]),
  parent: z.string().nullable().default(null),
  dependencies: z.array(z.string()).default([]),
  blocked_by: z.string().nullable().default(null),
  blocked_reason: z.string().optional(),
  success_criteria: z.array(z.string()).default([]),
  post_validation: z.array(z.string()).default([]),
  test_plan: z.string().nullable().default(null),
  notes: z.string().optional().default(""),
});

export type Task = z.infer<typeof TaskSchema>;

// Index file schema
export const TaskIndexEntrySchema = z.object({
  status: TaskStatusSchema,
});

export const TaskIndexSchema = z.object({
  version: z.number().default(1),
  next_id: z.number().default(1),
  tasks: z.record(z.string(), TaskIndexEntrySchema).default({}),
});

export type TaskIndex = z.infer<typeof TaskIndexSchema>;
export type TaskIndexEntry = z.infer<typeof TaskIndexEntrySchema>;

// Guidelines schema
export const GuidelinesSchema = z.object({
  version: z.number().default(1),
  project: z.object({
    name: z.string().default(""),
    description: z.string().default(""),
  }).default({}),
  global_success_criteria: z.array(z.string()).default([]),
  global_validation_steps: z.array(z.string()).default([]),
  coding_standards: z.array(z.string()).default([]),
});

export type Guidelines = z.infer<typeof GuidelinesSchema>;

// Tool parameter schemas
export const CreateTaskParamsSchema = z.object({
  title: z.string().describe("Task title"),
  description: z.string().optional().describe("Task description (supports markdown)"),
  priority: PrioritySchema.optional().describe("Task priority: high, medium, or low"),
  tags: z.array(z.string()).optional().describe("Tags for categorization"),
  dependencies: z.array(z.string()).optional().describe("Task IDs this task depends on"),
  success_criteria: z.array(z.string()).optional().describe("Criteria for task completion"),
  post_validation: z.array(z.string()).optional().describe("Validation steps after completion"),
  test_plan: z.string().nullable().optional().describe("Description of what tests are needed, null if none"),
});

export const QuickAddParamsSchema = z.object({
  title: z.string().describe("Task title"),
  priority: PrioritySchema.optional().describe("Task priority: high, medium, or low (default: medium)"),
  tags: z.array(z.string()).optional().describe("Tags for categorization"),
  parent: z.string().optional().describe("Parent task ID to make this a subtask"),
});

export const CreateSubtaskParamsSchema = CreateTaskParamsSchema.extend({
  parent_id: z.string().describe("Parent task ID"),
});

export const UpdateTaskParamsSchema = z.object({
  task_id: z.string().describe("Task ID to update"),
  title: z.string().optional().describe("New title"),
  description: z.string().optional().describe("New description"),
  priority: PrioritySchema.optional().describe("New priority"),
  tags: z.array(z.string()).optional().describe("New tags (replaces existing)"),
  dependencies: z.array(z.string()).optional().describe("New dependencies (replaces existing)"),
  success_criteria: z.array(z.string()).optional().describe("New success criteria (replaces existing)"),
  post_validation: z.array(z.string()).optional().describe("New validation steps (replaces existing)"),
  test_plan: z.string().nullable().optional().describe("Description of what tests are needed, null if none"),
  parent: z.string().nullable().optional().describe("New parent task ID (null to promote to top-level)"),
  status: TaskStatusSchema.optional().describe("New status"),
  blocked_by: z.string().nullable().optional().describe("Task ID that is blocking this task"),
  blocked_reason: z.string().optional().describe("Reason for blocking"),
});

export const TaskIdParamsSchema = z.object({
  task_id: z.string().describe("Task ID"),
});

export const AddNoteParamsSchema = z.object({
  task_id: z.string().describe("Task ID"),
  note: z.string().describe("Note to append"),
});

export const ListTasksParamsSchema = z.object({
  status: TaskStatusSchema.optional().describe("Filter by status"),
  priority: PrioritySchema.optional().describe("Filter by priority"),
  tags: z.array(z.string()).optional().describe("Filter by tags (any match)"),
  parent: z.string().nullable().optional().describe("Filter by parent (null for top-level only)"),
  include_completed: z.boolean().optional().default(false).describe("Include completed tasks"),
});

export const GetNextTaskParamsSchema = z.object({
  priority: PrioritySchema.optional().describe("Filter by minimum priority"),
  tags: z.array(z.string()).optional().describe("Filter by tags"),
});

export const SearchTasksParamsSchema = z.object({
  query: z.string().describe("Search query (searches title and description)"),
  include_completed: z.boolean().optional().default(false).describe("Include completed tasks"),
});

