#!/usr/bin/env bun
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { TaskStore } from "./storage/task-store.js";
import { registerAllTools } from "./tools/index.js";
import { resolve } from "path";

// Get tasks directory from environment or use default
const tasksDir = resolve(process.env.TASKS_DIR || "./tasks");

// Create task store
const store = new TaskStore(tasksDir);

// Create MCP server
const server = new McpServer({
  name: "task-mcp",
  version: "1.0.0",
});

// Register all tools
registerAllTools(server, store);

// Start the server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`Task MCP server running. Tasks directory: ${tasksDir}`);
}

main().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});
