@echo off
setlocal

cd /d "%~dp0" || exit /b 1

where node >nul 2>nul
if errorlevel 1 (
  echo Error: Node.js is not installed or is not available on PATH.
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo Error: npm is not installed or is not available on PATH.
  exit /b 1
)

if not exist package-lock.json (
  echo Error: package-lock.json was not found in %CD%.
  exit /b 1
)

set "INSTALL_DEPS="

if /I "%~1"=="--install" set "INSTALL_DEPS=1"
if not exist "node_modules\.bin\next.cmd" set "INSTALL_DEPS=1"

if defined INSTALL_DEPS (
  echo Installing the locked dependencies...
  call npm ci
  if errorlevel 1 goto install_error
)

:build
if exist ".next" (
  echo Removing the previous production build...
  rmdir /s /q ".next"
  if errorlevel 1 (
    echo Error: The previous production build could not be removed.
    exit /b 1
  )
)

echo Generating the updated Hostinger production build...
call npm run build
if errorlevel 1 (
  echo Error: The production build failed.
  exit /b 1
)

echo.
echo Production build generated successfully at %CD%\.next

echo Creating Hostinger source archive...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference = 'Stop';" ^
  "$archive = Join-Path (Get-Location) 'hostinger-deploy.zip';" ^
  "$staging = Join-Path $env:TEMP ('budyetti-hostinger-' + [Guid]::NewGuid().ToString('N'));" ^
  "Add-Type -AssemblyName System.IO.Compression;" ^
  "Add-Type -AssemblyName System.IO.Compression.FileSystem;" ^
  "try {" ^
  "  New-Item -ItemType Directory -Path $staging | Out-Null;" ^
  "  $excluded = @('.git', '.next', 'node_modules', 'hostinger-deploy.zip', '.env.local', '.claude', '.venv');" ^
  "  Get-ChildItem -Force | Where-Object { $excluded -notcontains $_.Name } | ForEach-Object { Copy-Item $_.FullName -Destination $staging -Recurse -Force };" ^
  "  if (Test-Path $archive) { Remove-Item $archive -Force };" ^
  "  Get-ChildItem $staging -Filter '*.zip' -File | Remove-Item -Force;" ^
  "  $stream = [IO.File]::Open($archive, [IO.FileMode]::CreateNew, [IO.FileAccess]::ReadWrite);" ^
  "  $zip = [IO.Compression.ZipArchive]::new($stream, [IO.Compression.ZipArchiveMode]::Create, $false);" ^
  "  try {" ^
  "    $directories = @(Get-ChildItem $staging -Directory -Recurse);" ^
  "    foreach ($directory in $directories) {" ^
  "      $relativePath = $directory.FullName.Substring($staging.Length).TrimStart([IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar);" ^
  "      $relative = $relativePath.Replace([string][IO.Path]::DirectorySeparatorChar, '/') + '/';" ^
  "      $entry = $zip.CreateEntry($relative);" ^
  "      $entry.ExternalAttributes = [int]([int64]0x41ed -shl 16);" ^
  "    }" ^
  "    foreach ($file in Get-ChildItem $staging -File -Recurse) {" ^
  "      $relativePath = $file.FullName.Substring($staging.Length).TrimStart([IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar);" ^
  "      $relative = $relativePath.Replace([string][IO.Path]::DirectorySeparatorChar, '/');" ^
  "      $entry = $zip.CreateEntry($relative, [IO.Compression.CompressionLevel]::Optimal);" ^
  "      $attributes = ([int64]0x81a4 -shl 16);" ^
  "      if ($attributes -gt [int]::MaxValue) { $attributes -= 4294967296 };" ^
  "      $entry.ExternalAttributes = [int]$attributes;" ^
  "      $input = [IO.File]::OpenRead($file.FullName);" ^
  "      $output = $entry.Open();" ^
  "      try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() };" ^
  "    }" ^
  "  } finally { $zip.Dispose(); $stream.Dispose() };" ^
  "} finally {" ^
  "  if (Test-Path $staging) { Remove-Item $staging -Recurse -Force };" ^
  "}"
if errorlevel 1 (
  echo Error: The Hostinger source archive could not be created.
  exit /b 1
)

echo Hostinger archive created at %CD%\hostinger-deploy.zip
echo Upload hostinger-deploy.zip; Hostinger will run npm run build on it.
exit /b 0

:install_error
echo Error: Dependency installation failed.
echo Close any running Next.js development server and try again.
exit /b 1
