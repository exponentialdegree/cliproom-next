# NTK Cliproom for Windows: native editor preview

This is a separate app from Cliproom on the web and the earlier Windows installer. It uses Windows desktop controls (WPF) and Windows media components. No browser, WebView2, web server, online account, or FFmpeg is used by the app.

## Try the first cut

1. Save **NTK-Cliproom-Windows-x64-Native.exe** in a folder you control and double-click it. There is no installer and no separate .NET download. The self-contained executable may extract its Microsoft .NET components to the Windows temporary folder at launch.
2. Click **Open video** and choose an MP4. Normal H.264 video with AAC audio is the intended starting format. Codec support depends on Windows.
3. Drag the timeline, then click **Mark start** and **Mark end**. Click **Preview cut** to watch the selected section. If you know exact times, turn on **Studio · exact times**, enter seconds, then click **Apply times**.
4. Click **Export MP4** and choose a new file name. The original video and existing files are never overwritten. The MP4 keeps the source shape and limits the long edge to 1280 pixels.

Target: Windows 11 x64 with normal Windows media components. The app targets Windows build 19041 or newer, but older Windows versions are not part of this initial verification. Windows N editions may need Microsoft's **Media Feature Pack** enabled before playing or exporting. An unsigned preview may trigger SmartScreen; don't disable it and don't run an unexpected copy. Check the release source and SHA-256 first. No network is needed by the editor.

**First preview only:** single-video import, preview, scrub, in/out trim and H.264/AAC MP4 are the scope. Multi-clip edits, split/remove/undo, captions, audio-only/overlay/speed, other export formats, project files, MCP and Recorder/Wordstream integration are not implemented here. Keep using your previous editor for those features.

## Build/verify

Use .NET 10 on Windows (developer build only):

```powershell
dotnet publish native/Cliproom.Windows/Cliproom.Windows.csproj -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true -p:DebugType=None -o native/publish
```

The Windows workflow checks that exactly one executable is produced, then launches that executable from a folder containing no other files. In the smoke test, the real WPF application loads video via Windows playback, exercises Play/Pause, scrub, mark, reset and exact-time controls (including invalid times), trims 3 seconds of generated media to 1.5 seconds, exports MP4 through Windows media APIs, reopens the file, checks that the input was unchanged, and has FFprobe independently check the saved codecs and duration. FFmpeg is a **test tool only**, not an app dependency. GitHub's Actions artifact is a transport container, not the user-facing release format; the deliverable inside is one EXE, with a SHA-256 text checksum.
