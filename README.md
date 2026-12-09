# NTK Cliproom

A web editor you can use locally. It processes clips in the browser, rather than uploading them.

## Windows desktop installer

See the [Windows install guide](WINDOWS-DESKTOP.md) for the setup file and instructions. The browser source ZIP below remains a separate developer option.

## Use the source ZIP on Windows

1. Extract this ZIP into its own folder. Install [Node.js LTS](https://nodejs.org) if it is not already installed.
2. Open `start-windows.bat`. When it prints the local address, open **http://127.0.0.1:4173/** in Chrome or Edge. Leave the window open while editing.
3. Click **Try demo clip**, or **Choose a file** in Guided mode. Click **Social reel** for vertical video, drag the handles to trim, type an opening caption, then preview and export.
4. In **Studio**, find more precise trims, splitting and removal, framing, timed captions, SRT/VTT, and independent source and overlay audio settings. Use **Settings → Export options** to choose video or audio-only output and the file format.
5. **Save project** downloads an edit JSON. Keep the JSON next to your source video. To reopen, pick **Settings → Open project**, return to the Editor, then reattach the original file when asked. Separate audio overlays must be reattached. Keep the original filename. If you joined audio clips, save **Download joined source WAV** from Studio and use that WAV when reopening the edit.

Chrome/Edge compatibility, file size and CPU speed affect rendering. Automatic often exports WebM. Explicit formats can start a pinned FFmpeg.wasm converter on first use (about 31 MB fetched from jsDelivr); media bytes stay on your device. The recorder runs in real time, so keep the tab in front. Start with short clips at 720p on the 16 GB CPU-only laptop.

## AI edit plans (local MCP)

See [MCP setup](mcp/README.md). Save a project JSON, point the bridge at that one file and its own plans folder, then ask an MCP client to draft a trim, aspect or caption plan. Use **Settings → Import AI edit plan** in NTK Cliproom. A valid plan opens the Editor for review. Read the proposed changes and click Apply only when ready, or Dismiss. **Restore before AI plan** returns to the snapshot taken immediately before applying the plan. The bridge does not touch media, control the browser, publish, accept arbitrary paths, or provide a cloud endpoint. Local stdio and plan generation were tested, not each named desktop client or remote ChatGPT.

## What’s not in this build

Single primary media source (separate overlay audio; sequential audio join). No true multi-video tracks, keyframe editor, masks, AI auto-captioning, effects/transition marketplace, licensed stock library, or desktop executable. The three presets are editable framing layouts, not a template marketplace. No claim of parity with CapCut, Filmora, Premiere Pro or PowerDirector.

## For Antigravity: browser-to-Rust handoff

Read [BUILD-PLAN.md](BUILD-PLAN.md). Keep the HTML/CSS interface, project schema and MCP plan schema. Separate the preview/render adapter from the editing state, then add a Tauri window and native FFmpeg export. A full Rust rewrite is not a prerequisite. Run `node --test tests/editor.test.cjs mcp/server.test.mjs` for the bundled checks.

## Verify the editor and bridge

- Built-in unit and MCP checks: `node --test tests/editor.test.cjs mcp/server.test.mjs`
- Optional full browser regression: install Playwright and its Chromium test browser in a development checkout. Ensure FFmpeg and ffprobe are on PATH, then run `node --test tests/browser.test.cjs`. This uses generated/demo input, no accounts or remote MCP service. Set `CLIPROOM_CHROMIUM` to a compatible existing executable if needed.
- Project JSON contains edit instructions, not your media. In MCP, commands use original source time; captions are limited to 180 characters, and trims and captions must span at least 0.12 seconds. A proposed trim does not bring previously removed sections back into the edit.
