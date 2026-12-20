$ErrorActionPreference = "Stop"

$root = $PSScriptRoot
$manifest = Get-Content (Join-Path $root "manifest.json") -Raw | ConvertFrom-Json
$version = $manifest.version

$dist = Join-Path $root "dist"
New-Item -ItemType Directory -Force -Path $dist | Out-Null

$xpiPath = Join-Path $dist "youtube-live-stream-latency-mitigator-android-$version.xpi"
if (Test-Path $xpiPath) { Remove-Item -Force $xpiPath }

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$excludeDirs = @(".git", "dist")
$excludeFiles = @(".gitignore", "build-xpi.ps1")

$zip = [System.IO.Compression.ZipFile]::Open($xpiPath, [System.IO.Compression.ZipArchiveMode]::Create)
try {
    $files = Get-ChildItem -Path $root -Recurse -File | Where-Object {
        $rel = $_.FullName.Substring($root.Length + 1).Replace('\', '/')
        $topDir = $rel.Split('/')[0]
        ($excludeDirs -notcontains $topDir) -and ($excludeFiles -notcontains $_.Name) -and ($_.Extension -notin @(".xpi", ".zip"))
    }
    foreach ($file in $files) {
        $rel = $file.FullName.Substring($root.Length + 1).Replace('\', '/')
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
            $zip,
            $file.FullName,
            $rel,
            [System.IO.Compression.CompressionLevel]::Optimal
        ) | Out-Null
    }
} finally {
    $zip.Dispose()
}

Write-Host "Built: $xpiPath"
