# NTK Cliproom local MCP bridge

**Windows desktop installation:** Use the private executable and bridge paths described in the [Windows install guide](../WINDOWS-DESKTOP.md). No separate Node.js setup is needed for the installed desktop build.

Use a local MCP client to read an optional NTK Cliproom project summary and create a **draft edit plan**. This bridge does not control the live editor, render a video, read media files, or start a network server. Import the plan into NTK Cliproom yourself and review it before exporting.

## Setup

1. Install Node.js 20 or newer if needed. No npm install is required for the bridge.
2. In NTK Cliproom, open a video and click **Save project** to download its snapshot. Move the downloaded JSON to a folder you own.
3. Create a separate folder for proposed plans. Use ordinary files and folders, not shortcuts or symbolic links.
4. Add a **local stdio** MCP server in your client, using its settings or its documented configuration syntax. Here is the common JSON shape. Replace the example paths with yours:

```json
{
  "mcpServers": {
    "cliproom": {
      "command": "node",
      "args": ["C:/ntk-cliproom/mcp/server.mjs"],
      "env": {
        "CLIPROOM_PROJECT_FILE": "C:/ntk-cliproom/Projects/my-project.json",
        "CLIPROOM_PLAN_DIR": "C:/ntk-cliproom/Plans"
      }
    }
  }
}
```

If opening a pilot copy, point the command at its actual extracted folder. The two environment variables are optional: the project file enables reading and timing checks; the plan folder is needed only for saving. To change the approved paths, or if you replace rather than update the configured snapshot file, restart the server. No API key is needed. Use only a client you trust: although the bridge is local, the client may send the approved project title, captions and edit metadata to its model provider.

Try: **“Read my NTK Cliproom project, then draft a vertical social clip using the first five seconds and a bottom caption that reads ‘Made in Lagos.’ Save the plan for review.”** Then open the intended source video in NTK Cliproom, use its **Import edit plan** control and pick the new file. A plan edits the source already open in NTK Cliproom; it does not contain media or identify which source you should open.

## Tools

- `cliproom_read_project`: summarizes only the configured `cliproom-project/v1` snapshot. Returns selected fields, never source names or file paths.
- `cliproom_create_edit_plan`: validates a title and 1–30 commands; defaults to preview only. `save: true` creates a fresh JSON file in the approved output folder and returns the filename. It never overwrites a previous plan.
- Times are seconds on the original source. With a snapshot configured, time ranges are checked against its source duration. Review how a caption intersects the chosen edit before export.

Example plan:

```json
{
  "schema": "cliproom-edit-plan/v1",
  "title": "Lagos social cut",
  "commands": [
    {"op": "set_aspect", "value": "9:16"},
    {"op": "trim", "start": 0, "end": 5},
    {"op": "set_caption", "text": "Made in Lagos", "start": 0, "end": 3, "position": "bottom"}
  ]
}
```

## Verification and limits

Run `node --test mcp/server.test.mjs` from the NTK Cliproom folder. It spawns the real bridge and tests the legacy 2025 initialize/list/call handshake, snapshot filtering, plan creation and path protections. Tested on Node 24. It implements newline-delimited stdio and the negotiated [legacy MCP protocol](https://ts.sdk.modelcontextprotocol.io/v2/serving/stdio); the newer stateless MCP protocol and remote ChatGPT connectors are not implemented. The standalone bridge has been tested with a protocol client harness, not signed-in Codex, Antigravity, OpenCode or ChatGPT. Different clients may use different config formats.
