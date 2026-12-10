# Build-time only. The editor window never launches this optional MCP runtime.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node.exe -ErrorAction Stop).Source
$version = & $node --version
$arch = & $node -p 'process.arch'
$platform = & $node -p 'process.platform'
if ($LASTEXITCODE -ne 0 -or $arch -ne 'x64' -or $platform -ne 'win32' -or $version -notmatch '^v24\.\d+\.\d+$') {
  throw 'Use the Windows x64 Node.js 24 LTS distribution to build the installer.'
}
$license = Join-Path (Split-Path -Parent $node) 'LICENSE'
if (!(Test-Path -LiteralPath $license -PathType Leaf)) {
  throw 'The Node.js license was not found next to node.exe. Use the official Windows ZIP or actions/setup-node.'
}
$dest = Join-Path $root '.desktop-runtime'
New-Item -ItemType Directory -Path $dest -Force | Out-Null
Copy-Item -LiteralPath $node -Destination (Join-Path $dest 'node.exe') -Force
Copy-Item -LiteralPath $license -Destination (Join-Path $dest 'NODE-LICENSE.txt') -Force
Write-Host "Staged official Windows x64 Node.js $version and its license for optional MCP."
