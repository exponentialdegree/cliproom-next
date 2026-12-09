# Cliproom Next: sources and build order

## Research that changed the design

- [Dinoctor video](https://www.youtube.com/watch?v=RUvBl4vH3OQ) and [creator FAQ](https://dinoctor.com/faq): use approachable layout choices and MCP-directed editing. The [open MCP connector](https://github.com/Dinoctor/dinoctor-mcp) does not establish that the main editor is open source or written in Rust.
- [Rust video-editor build, part 2](https://www.youtube.com/watch?v=-Msda0N-XD0) and [part 3](https://www.youtube.com/watch?v=oq5VjNtQcF4): prototype/devlog references, not proof of a complete production editor.
- [RueyMediaEditor](https://github.com/rueyday/RueyMediaEditor): developer reference for keeping HTML/CSS/JavaScript and using Tauri, Rust and native FFmpeg. [Tauri's sidecar guide](https://v2.tauri.app/develop/sidecar/) explains native packaging. [Cutlass](https://github.com/1mrnewton/cutlass) is a useful example of a local, project-scoped Rust MCP adapter.
- [FFmpeg.wasm performance notes](https://ffmpegwasm.netlify.app/docs/performance/) and [native FFmpeg distribution considerations](https://www.ffmpeg.org/legal.html): design around CPU and memory now; package only a compliant binary in the desktop release.

## Build order

1. **Current browser milestone.** Guided and Studio use one edit state. Input source, trim/split/remove, caption, frame preset, preview and export. JSON reopen is metadata-only; magic file reconnection is intentionally out of scope. MCP reads sanitized metadata and proposes reversible actions.
2. **Editing foundation.** Version the project format before introducing media IDs, multiple video/audio lanes, clip snapping, ripple trim, reorder, full undo/redo, waveforms, thumbnail proxies and autosave. Test frame accuracy, A/V sync, long exports and memory on Windows/Edge and Chrome. Add codec capability checks before offering options.
3. **Creator tools.** Editable templates with reusable slots, transitions, speed ramps, keyframes, crop/scale, overlays, transforms, masks, title styles, social presets and batch exports. Introduce subtitle generation only after testing Nigerian English and Pidgin on real examples. Keep paid or cloud features optional and clearly labeled.
4. **Studio capabilities.** Colour tools, scopes, audio ducking, stabilization, tracking and AI effects need measured performance, quality and rights checks. Prioritize by actual workflows rather than copying every menu. Keep a 720p default and one job at a time on the CPU-only laptop. 1080p opt-in after testing; no 4K promise.
5. **Desktop pilot.** Build Tauri for Windows in a separate Antigravity worktree. Reuse web controls and edit JSON. Replace the exporter with a Rust adapter to a vetted native FFmpeg build. Constrain sidecar capabilities and validate command arguments, selected paths, output overwrite and approvals. Do not expose shell or generic filesystem MCP tools. Verify packaged Windows installer, editable save/reopen paths, versioned schema roundtrip, cancellation and export on the actual laptop before declaring portable parity.

## Acceptance sample

Load the bundled 8-second demo. Switch to Social reel; preview is 720×1280. Add an opening caption, switch to Studio and save your JSON. Import the sample plan in tests; it should not change the preview until Apply. Preview the new square crop/trim/caption, then restore the prior state. Export a short clip and check actual playable video and audio. Reject malformed plans and out-of-bounds edits.
