param(
  [Parameter(Mandatory=$true)][string]$Installer,
  [string]$TemporaryRoot = [IO.Path]::GetTempPath()
)
$ErrorActionPreference = 'Stop'
$root = Join-Path $TemporaryRoot ('cliproom-smoke-' + [Guid]::NewGuid().ToString('N'))
$install = Join-Path $root 'installed'
$profile = Join-Path $root 'webview'
$out = Join-Path $root 'downloads'
$installerFile = (Resolve-Path -LiteralPath $Installer).Path
$mcpTest = Join-Path $PSScriptRoot 'smoke-bundled-mcp.mjs'
$desktopTest = Join-Path $PSScriptRoot 'smoke-desktop.mjs'
New-Item -ItemType Directory -Path $root,$profile | Out-Null
$oldArgs = $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS
$oldProfile = $env:WEBVIEW2_USER_DATA_FOLDER
$app = $null
try {
  # A silent install without launching the bundled app until we configure the isolated QA WebView.
  $installResult = Start-Process -FilePath $installerFile -ArgumentList @('/S', "/D=$install") -Wait -PassThru
  if ($installResult.ExitCode -ne 0) { throw "Install failed: $($installResult.ExitCode)" }
  $appFile = @(Get-ChildItem -LiteralPath $install -Filter 'ntk-cliproom.exe' -File -Recurse)
  if ($appFile.Count -ne 1) { throw 'The installer did not install exactly one Cliproom executable.' }
  $bundledNode = @(Get-ChildItem -LiteralPath $install -Filter 'node.exe' -File -Recurse)
  if ($bundledNode.Count -ne 1) { throw 'The installer did not install one private MCP runtime.' }
  $mcpRoot = $bundledNode[0].Directory.FullName
  if (!(Test-Path -LiteralPath (Join-Path $mcpRoot 'NODE-LICENSE.txt') -PathType Leaf)) { throw 'The bundled Node license is missing.' }
  & node $mcpTest $mcpRoot
  if ($LASTEXITCODE -ne 0) { throw 'Bundled MCP handshake failed.' }
  # These variables apply only to the smoke-test process. Release shortcuts use no debugging flags.
  $env:WEBVIEW2_USER_DATA_FOLDER = $profile
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=0 --autoplay-policy=no-user-gesture-required'
  $app = Start-Process -FilePath $appFile[0].FullName -WorkingDirectory $appFile[0].Directory.FullName -PassThru
  & node $desktopTest $profile $out
  if ($LASTEXITCODE -ne 0) { throw 'Installed editor smoke test failed.' }
  $app.Refresh()
  if ($app.HasExited -or !$app.CloseMainWindow() -or !$app.WaitForExit(15000)) { throw 'The installed editor did not close cleanly.' }
  if ($app.ExitCode -ne 0) { throw "The installed editor closed with code $($app.ExitCode)." }
  $uninstaller = @(Get-ChildItem -LiteralPath $install -Filter 'uninstall.exe' -File -Recurse)
  if ($uninstaller.Count -ne 1) { throw 'Could not find the installer-provided uninstaller.' }
  $removed = Start-Process -FilePath $uninstaller[0].FullName -ArgumentList @('/S') -Wait -PassThru
  if ($removed.ExitCode -ne 0 -or (Test-Path -LiteralPath $appFile[0].FullName)) { throw 'Silent uninstall failed.' }
  Write-Host 'Install, local MCP, window, WebM, clean exit, and uninstall passed.'
} finally {
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = $oldArgs
  $env:WEBVIEW2_USER_DATA_FOLDER = $oldProfile
  if ($app -and !$app.HasExited) { $app.Kill() }
  Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue
}
