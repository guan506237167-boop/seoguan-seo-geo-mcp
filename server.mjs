#!/usr/bin/env node
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { TOOLS, callTool } from './lib.mjs';

const server = new Server({name:'seoguan-seo-geo-mcp',version:'1.0.0'}, {capabilities:{tools:{}}});
server.setRequestHandler(ListToolsRequestSchema, async () => ({tools:TOOLS}));
server.setRequestHandler(CallToolRequestSchema, async request => callTool(request.params.name, request.params.arguments));
await server.connect(new StdioServerTransport());
