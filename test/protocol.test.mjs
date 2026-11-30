import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

test('real stdio MCP initialize, version parity, success, error and recovery', {timeout:30000}, async () => {
  const client=new Client({name:'seoguan-protocol-test',version:'1.0.0'});
  const transport=new StdioClientTransport({command:process.execPath,args:[fileURLToPath(new URL('../server.mjs',import.meta.url))],stderr:'pipe'});
  try {
    await client.connect(transport);
    const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
    assert.deepEqual(client.getServerVersion(),{name:pkg.name,version:pkg.version});
    const {tools}=await client.listTools();assert.deepEqual(tools.map(t=>t.name),['audit_redirect_mapping','organize_geo_sources']);
    const r=await client.callTool({name:'organize_geo_sources',arguments:{rows:[{url:'https://example.com/a',record_id:'r',platform:'p',question_id:'q',location:'body'}]}});
    assert.equal(JSON.parse(r.content[0].text).unique_urls.length,1);
    const bad=await client.callTool({name:'audit_redirect_mapping',arguments:{rows:[{}]}});assert.equal(bad.isError,true);
    const after=await client.callTool({name:'audit_redirect_mapping',arguments:{rows:[]}});assert.equal(JSON.parse(after.content[0].text).counts.old_urls,0);
  } finally {await client.close();}
});
