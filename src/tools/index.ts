import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { TaskStore } from "../storage/task-store.js";
import { registerCrudTools } from "./task-crud.js";
import { registerWorkflowTools } from "./task-workflow.js";
import { registerQueryTools } from "./task-query.js";

export function registerAllTools(server: McpServer, store: TaskStore) {
  registerCrudTools(server, store);
  registerWorkflowTools(server, store);
  registerQueryTools(server, store);
}
