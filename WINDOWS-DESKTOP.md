# NTK Cliproom for Windows

## Install

1. Open this repository’s **Releases** page. Download **NTK-Cliproom-Windows-x64-Setup.exe** from a release with a completed Windows test. If no release asset has been published yet, the installer is not yet available from Releases. GitHub’s **Source code** ZIP is not a setup file.
2. Open the setup file. It installs for the current user. Windows 10 or 11 on a 64-bit Intel or AMD PC is the supported target. Windows on ARM, older Windows, macOS and Linux installers are not included.
3. Open **NTK Cliproom** from Start. The first thing to try is **Try demo clip → Social reel → Export video**. Use **Settings** inside the app for audio-only and file-format choices.
4. To remove the app, use **Windows Settings → Apps → Installed apps → NTK Cliproom → Uninstall**. Removing the app does not delete media or exports you saved elsewhere.

Rust, Node, Python and browser setup are not steps for the user. The installer contains the Microsoft WebView2 offline installer in case the system does not already have that runtime. No separate server process is required.

## Windows warning and file verification

The open-source setup is not code-signed. Windows SmartScreen can say it protected the PC; that does not verify the publisher. Only use an official repository release and compare the setup's SHA-256 with its SHA256SUMS.txt before deciding whether to continue. If Windows or your organization blocks it, do not turn off protection. If you deliberately trust the official file and your policy allows it, Windows may offer **More info → Run anyway**. Do not continue after a checksum mismatch.

To calculate the checksum in PowerShell from your Downloads folder:

    Get-FileHash .\NTK-Cliproom-Windows-x64-Setup.exe -Algorithm SHA256

## Local editing, offline operation and file formats

Cliproom embeds the same editor as the web build. Loading clips, project JSON, the built-in demo and browser-supported native exports does not require the hosted site, an account, or a running localhost server. A browser-native **Automatic** export uses capabilities already installed in Windows/WebView2. The Windows workflow tests a real WebM export. Other format choices can need a first-use download of the existing pinned [FFmpeg.wasm core](https://github.com/ffmpegwasm/ffmpeg.wasm); the Windows installer does not redistribute FFmpeg. If the converter cannot load, the editor offers the original native recording rather than renaming it. Work on short clips first, and keep the window open until export finishes. Your source media is not uploaded.

The project file and MCP plan features are not a backup of your original video: keep the video or audio source and your project JSON together. Browser storage in the desktop app is separate from your ordinary browser.

## Optional local MCP

Ordinary editing needs no MCP client. For advanced local plan workflows, the installer also includes a private Windows Node.js runtime and the existing project-scoped bridge. It is not added to PATH. The app doesn't start it automatically. The MCP client starts it when you configure that client, and the bridge uses no port.

Find the installed app folder by opening Start and choosing **Open file location**, then opening the shortcut’s file location. Configure the client's executable as **<app folder>/mcp-runtime/node.exe** and its first argument as **<app folder>/mcp-runtime/mcp/server.mjs**. In JSON, use escaped backslashes or forward slashes. Approve only the one project JSON and the one output directory you intend to use. See the [local MCP guide](mcp/README.md).

## Build and test (developers)

Use Windows x64, Node.js 24 LTS from the official Windows distribution, Rust stable with the MSVC target, Microsoft C++ build tools, and the official Tauri [Windows prerequisites](https://v2.tauri.app/start/prerequisites/). Run from the repository root:

    npm ci --no-audit --no-fund
    npm test
    .\scripts\stage-windows-runtime.ps1
    npm run desktop:build

Output: **src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/*-setup.exe**. The **Windows desktop installer** GitHub Actions workflow builds on pull requests and can also be run manually on an authorized branch. It installs, starts and uninstalls in an isolated temporary folder, tests the bundled MCP handshake and downloads a real WebM in the installed window. Only a successful test uploads the installer/checksum workflow artifact. The workflow cannot create a public release.

Tauri and WebView2 run the app window. The Node.js license is included beside its optional runtime in the installer. Microsoft WebView2 is supplied separately by Tauri's official offline-install option. The desktop build does not bundle the optional FFmpeg.wasm library.
