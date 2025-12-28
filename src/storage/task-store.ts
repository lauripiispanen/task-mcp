import { YamlStore } from "./yaml-store.js";
import {
  Task,
  TaskSchema,
  TaskIndex,
  TaskIndexSchema,
  Guidelines,
  GuidelinesSchema,
  TaskStatus,
  Priority,
} from "../types/task.js";

const INDEX_FILE = "index.yaml";
const GUIDELINES_FILE = "guidelines.yaml";
const TASK_FILE_PATTERN = /^task-\d+\.yaml$/;

export class TaskStore {
  private store: YamlStore;
  private initialized = false;

  constructor(tasksDir: string) {
    this.store = new YamlStore(tasksDir);
  }

  private async ensureInitialized(): Promise<void> {
    if (this.initialized && this.store.dirExists()) {
      return;
    }

    if (!this.store.exists(INDEX_FILE)) {
      const defaultIndex: TaskIndex = {
        version: 1,
        next_id: 1,
        tasks: {},
      };
      this.store.write(INDEX_FILE, defaultIndex);
    }

    if (!this.store.exists(GUIDELINES_FILE)) {
      const defaultGuidelines: Guidelines = {
        version: 1,
        project: {
          name: "",
          description: "",
        },
        global_success_criteria: [
          "All tests must pass",
          "No linting errors",
          "Code follows existing patterns",
        ],
        global_validation_steps: [
          "Run test suite",
          "Check for type errors",
          "Review changes manually",
        ],
        coding_standards: [
          "Follow existing code style",
          "Add comments for complex logic",
          "Keep functions small and focused",
        ],
      };
      this.store.write(GUIDELINES_FILE, defaultGuidelines);
    }

    this.initialized = true;
  }

  private getTaskFilename(taskId: string): string {
    return `${taskId}.yaml`;
  }

  private formatTaskId(num: number): string {
    return `task-${String(num).padStart(3, "0")}`;
  }

  // Index operations
  async getIndex(): Promise<TaskIndex> {
    await this.ensureInitialized();
    const data = this.store.read<unknown>(INDEX_FILE);
    return TaskIndexSchema.parse(data);
  }

  private async saveIndex(index: TaskIndex): Promise<void> {
    this.store.write(INDEX_FILE, index);
  }

  // Task CRUD
  async createTask(params: {
    title: string;
    description?: string;
    priority?: Priority;
    tags?: string[];
    parent?: string | null;
    dependencies?: string[];
    success_criteria?: string[];
    post_validation?: string[];
    test_plan?: string | null;
  }): Promise<Task> {
    await this.ensureInitialized();
    const index = await this.getIndex();

    const taskId = this.formatTaskId(index.next_id);
    const now = new Date().toISOString();

    const task: Task = {
      id: taskId,
      title: params.title,
      description: params.description || "",
      priority: params.priority || "medium",
      status: "open",
      created_at: now,
      updated_at: now,
      tags: params.tags || [],
      parent: params.parent || null,
      dependencies: params.dependencies || [],
      blocked_by: null,
      success_criteria: params.success_criteria || [],
      post_validation: params.post_validation || [],
      test_plan: params.test_plan ?? null,
      notes: "",
    };

    // Validate the task
    TaskSchema.parse(task);

    // Save task file
    this.store.write(this.getTaskFilename(taskId), task);

    // Update index
    index.next_id++;
    index.tasks[taskId] = { status: task.status };
    await this.saveIndex(index);

    return task;
  }

  async getTask(taskId: string): Promise<Task | null> {
    await this.ensureInitialized();
    const filename = this.getTaskFilename(taskId);
    if (!this.store.exists(filename)) {
      return null;
    }
    const data = this.store.read<unknown>(filename);
    return TaskSchema.parse(data);
  }

  async updateTask(
    taskId: string,
    updates: Partial<Omit<Task, "id" | "created_at">>
  ): Promise<Task | null> {
    const task = await this.getTask(taskId);
    if (!task) {
      return null;
    }

    const updatedTask: Task = {
      ...task,
      ...updates,
      id: task.id, // Ensure ID can't be changed
      created_at: task.created_at, // Ensure created_at can't be changed
      updated_at: new Date().toISOString(),
    };

    // Validate
    TaskSchema.parse(updatedTask);

    // Save task file
    this.store.write(this.getTaskFilename(taskId), updatedTask);

    // Update index if status changed
    if (updates.status) {
      const index = await this.getIndex();
      if (index.tasks[taskId]) {
        index.tasks[taskId].status = updates.status;
        await this.saveIndex(index);
      }
    }

    return updatedTask;
  }

  async deleteTask(taskId: string): Promise<boolean> {
    await this.ensureInitialized();
    const filename = this.getTaskFilename(taskId);

    if (!this.store.exists(filename)) {
      return false;
    }

    // Delete the file
    this.store.delete(filename);

    // Remove from index
    const index = await this.getIndex();
    delete index.tasks[taskId];
    await this.saveIndex(index);

    return true;
  }

  // Query operations
  async listTasks(filters?: {
    status?: TaskStatus;
    priority?: Priority;
    tags?: string[];
    parent?: string | null;
    includeCompleted?: boolean;
  }): Promise<Task[]> {
    await this.ensureInitialized();
    const index = await this.getIndex();
    const tasks: Task[] = [];

    for (const taskId of Object.keys(index.tasks)) {
      const task = await this.getTask(taskId);
      if (!task) continue;

      // Apply filters
      if (filters) {
        if (filters.status && task.status !== filters.status) continue;
        if (filters.priority && task.priority !== filters.priority) continue;
        if (
          filters.tags &&
          filters.tags.length > 0 &&
          !filters.tags.some((t) => task.tags.includes(t))
        )
          continue;
        if (filters.parent !== undefined && task.parent !== filters.parent) continue;
        if (!filters.includeCompleted && task.status === "completed") continue;
      }

      tasks.push(task);
    }

    return tasks;
  }

  async getNextTask(filters?: {
    priority?: Priority;
    tags?: string[];
  }): Promise<{ task: Task | null; reason?: string }> {
    await this.ensureInitialized();
    const allTasks = await this.listTasks({ includeCompleted: false });

    // Get all completed task IDs for dependency checking
    const completedIds = new Set(
      allTasks.filter((t) => t.status === "completed").map((t) => t.id)
    );
    const allIndex = await this.getIndex();
    for (const [id, entry] of Object.entries(allIndex.tasks)) {
      if (entry.status === "completed") {
        completedIds.add(id);
      }
    }

    // Priority order
    const priorityOrder: Priority[] = ["high", "medium", "low"];

    // Filter to actionable tasks
    const actionableTasks = allTasks.filter((task) => {
      // Must be open (not in_progress, not blocked, not completed)
      if (task.status !== "open") return false;

      // All dependencies must be completed
      if (task.dependencies.length > 0) {
        const allDepsComplete = task.dependencies.every((dep) => completedIds.has(dep));
        if (!allDepsComplete) return false;
      }

      // Apply priority filter
      if (filters?.priority) {
        const minPriorityIndex = priorityOrder.indexOf(filters.priority);
        const taskPriorityIndex = priorityOrder.indexOf(task.priority);
        if (taskPriorityIndex > minPriorityIndex) return false;
      }

      // Apply tag filter
      if (filters?.tags && filters.tags.length > 0) {
        if (!filters.tags.some((t) => task.tags.includes(t))) return false;
      }

      return true;
    });

    if (actionableTasks.length === 0) {
      // Check why no tasks are available
      const openTasks = allTasks.filter((t) => t.status === "open");
      if (openTasks.length === 0) {
        const inProgressTasks = allTasks.filter((t) => t.status === "in_progress");
        if (inProgressTasks.length > 0) {
          return {
            task: null,
            reason: `No open tasks. ${inProgressTasks.length} task(s) currently in progress.`,
          };
        }
        return { task: null, reason: "No open tasks available." };
      }

      // Check if all open tasks have incomplete dependencies
      const blockedByDeps = openTasks.filter(
        (t) =>
          t.dependencies.length > 0 &&
          !t.dependencies.every((dep) => completedIds.has(dep))
      );
      if (blockedByDeps.length === openTasks.length) {
        return {
          task: null,
          reason: `All ${openTasks.length} open task(s) are waiting on dependencies.`,
        };
      }

      return { task: null, reason: "No tasks match the specified filters." };
    }

    // Sort by priority (high first), then by creation date (oldest first)
    actionableTasks.sort((a, b) => {
      const priorityDiff =
        priorityOrder.indexOf(a.priority) - priorityOrder.indexOf(b.priority);
      if (priorityDiff !== 0) return priorityDiff;
      return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    });

    return { task: actionableTasks[0] };
  }

  async searchTasks(
    query: string,
    includeCompleted = false
  ): Promise<Task[]> {
    const allTasks = await this.listTasks({ includeCompleted });
    const lowerQuery = query.toLowerCase();

    return allTasks.filter(
      (task) =>
        task.title.toLowerCase().includes(lowerQuery) ||
        task.description.toLowerCase().includes(lowerQuery) ||
        task.tags.some((t) => t.toLowerCase().includes(lowerQuery))
    );
  }

  async getSubtasks(parentId: string): Promise<Task[]> {
    return this.listTasks({ parent: parentId, includeCompleted: true });
  }

  async getTaskTree(taskId: string): Promise<{
    task: Task;
    dependencies: Task[];
    subtasks: Task[];
  } | null> {
    const task = await this.getTask(taskId);
    if (!task) return null;

    const dependencies: Task[] = [];
    for (const depId of task.dependencies) {
      const dep = await this.getTask(depId);
      if (dep) dependencies.push(dep);
    }

    const subtasks = await this.getSubtasks(taskId);

    return { task, dependencies, subtasks };
  }

  // Guidelines operations
  async getGuidelines(): Promise<Guidelines> {
    await this.ensureInitialized();
    const data = this.store.read<unknown>(GUIDELINES_FILE);
    return GuidelinesSchema.parse(data);
  }

  async updateGuidelines(
    updates: Partial<Omit<Guidelines, "version">>
  ): Promise<Guidelines> {
    const guidelines = await this.getGuidelines();

    const updated: Guidelines = {
      ...guidelines,
      ...updates,
      project: updates.project
        ? { ...guidelines.project, ...updates.project }
        : guidelines.project,
    };

    this.store.write(GUIDELINES_FILE, updated);
    return updated;
  }

  async getSuccessCriteria(taskId: string): Promise<{
    task_id: string;
    task_title: string;
    task_criteria: string[];
    task_validation: string[];
    global_criteria: string[];
    global_validation: string[];
    combined_checklist: string[];
  } | null> {
    const task = await this.getTask(taskId);
    if (!task) return null;

    const guidelines = await this.getGuidelines();

    const combined = [
      ...task.success_criteria.map((c) => `[Task] ${c}`),
      ...guidelines.global_success_criteria.map((c) => `[Global] ${c}`),
      ...task.post_validation.map((v) => `[Validation] ${v}`),
      ...guidelines.global_validation_steps.map((v) => `[Global Validation] ${v}`),
    ];

    return {
      task_id: task.id,
      task_title: task.title,
      task_criteria: task.success_criteria,
      task_validation: task.post_validation,
      global_criteria: guidelines.global_success_criteria,
      global_validation: guidelines.global_validation_steps,
      combined_checklist: combined,
    };
  }

  async getProjectOverview(): Promise<{
    project: { name: string; description: string };
    stats: {
      total: number;
      open: number;
      in_progress: number;
      completed: number;
      blocked: number;
    };
    by_priority: { high: number; medium: number; low: number };
    recent_tasks: Array<{ id: string; title: string; status: TaskStatus; priority: Priority }>;
  }> {
    await this.ensureInitialized();
    const guidelines = await this.getGuidelines();
    const index = await this.getIndex();

    const stats = {
      total: 0,
      open: 0,
      in_progress: 0,
      completed: 0,
      blocked: 0,
    };

    const byPriority = { high: 0, medium: 0, low: 0 };
    const recentTasks: Array<{
      id: string;
      title: string;
      status: TaskStatus;
      priority: Priority;
    }> = [];

    const allTasks = await this.listTasks({ includeCompleted: true });

    for (const task of allTasks) {
      stats.total++;
      stats[task.status]++;
      byPriority[task.priority]++;
    }

    // Get 5 most recently updated non-completed tasks
    const recent = allTasks
      .filter((t) => t.status !== "completed")
      .sort(
        (a, b) =>
          new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
      )
      .slice(0, 5);

    for (const task of recent) {
      recentTasks.push({
        id: task.id,
        title: task.title,
        status: task.status,
        priority: task.priority,
      });
    }

    return {
      project: guidelines.project,
      stats,
      by_priority: byPriority,
      recent_tasks: recentTasks,
    };
  }
}
