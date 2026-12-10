import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import path from "node:path";
import assert from "node:assert/strict";
const [root] = process.argv.slice(2);
if (!root) throw new Error("Provide the installed private MCP runtime directory.");
const env = { ...process.env };
delete env.CLIPROOM_PROJECT_FILE;
delete env.CLIPROOM_PLAN_DIR;
const p = spawn(path.join(root, "node.exe"), [path.join(root, "mcp", "server.mjs")], {
  env, stdio: ["pipe", "pipe", "inherit"], windowsHide: true
});
const lines = createInterface({ input: p.stdout })[Symbol.asyncIterator]();
const timer = setTimeout(() => p.kill(), 10_000);
async function run(id, method, params) {
  p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params })+"\n");
  const message = await lines.next();
  assert.equal(message.done,false,"Bundled MCP closed before replying.");
  const response=JSON.parse(message.value);
  assert.equal(response.id,id);
  assert.ok(response.result);
  return response.result;
}
try {
  const init=await run(1,"initialize",{protocolVersion:"2025-11-25",capabilities:{},clientInfo:{name:"installer-smoke",version:"1"}});
  assert.ok(init.capabilities.tools);
  p.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  const {tools}=await run(2,"tools/list",{});
  assert.deepEqual(tools.map(t=>t.name).sort(),["cliproom_create_edit_plan","cliproom_read_project"]);
  console.log("Verified the bundled Node runtime and local Cliproom MCP handshake.");
} finally {
  clearTimeout(timer);
  p.stdin.end();
  p.kill();
}
