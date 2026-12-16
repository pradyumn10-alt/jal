# Scans Jal's Windows artifacts with Microsoft Defender and prints the threat name.
# Copyright 2026 Trust Gem (Shunya Bots)
# SPDX-License-Identifier: Apache-2.0

param(
  [Parameter(Mandatory = $true)]
  [string[]]$Path,
  [switch]$RequireOneClean
)

$ErrorActionPreference = "Continue"
$ProgressPreference = "SilentlyContinue"

function Find-MpCmdRun {
  $platform = "C:\ProgramData\Microsoft\Windows Defender\Platform"
  if (Test-Path $platform) {
    $found = Get-ChildItem -Path $platform -Filter MpCmdRun.exe -Recurse -ErrorAction SilentlyContinue |
      Sort-Object FullName -Descending |
      Select-Object -First 1
    if ($found) { return $found.FullName }
  }
  $fallback = Join-Path $env:ProgramFiles "Windows Defender\MpCmdRun.exe"
  if (Test-Path -LiteralPath $fallback) { return $fallback }
  throw "MpCmdRun.exe was not found"
}

function Get-JalThreatName {
  param([string]$Target, [string]$Output)
  $names = New-Object System.Collections.Generic.List[string]
  $leaf = [IO.Path]::GetFileName($Target)
  try {
    foreach ($detection in @(Get-MpThreatDetection -ErrorAction Stop)) {
      $hit = $false
      foreach ($resource in @($detection.Resources)) {
        if ($resource -and ($resource -like "*$leaf*")) { $hit = $true }
      }
      if (-not $hit) { continue }
      $info = Get-MpThreat -ThreatID $detection.ThreatID -ErrorAction SilentlyContinue
      if ($info -and $info.ThreatName) { [void]$names.Add([string]$info.ThreatName) }
    }
  } catch {
    Write-Host "threat_lookup=$($_.Exception.Message)"
  }
  if ($names.Count -eq 0 -and $Output) {
    foreach ($line in ($Output -split "`r?`n")) {
      if ($line -match "(?i)threat(?:\s+name)?\s*[:=]\s*(.+)") {
        [void]$names.Add($Matches[1].Trim())
      }
    }
  }
  if ($names.Count -eq 0) { return "detected_name_not_reported" }
  return (($names | Select-Object -Unique) -join "; ")
}

function Invoke-JalScan {
  param([string]$Mp, [string]$Target)
  Write-Host "===== scan $Target ====="
  $output = & $Mp -Scan -ScanType 3 -File $Target -DisableRemediation 2>&1 | Out-String
  $code = $LASTEXITCODE
  Write-Host $output
  Write-Host "scan_exit=$code"
  $threat = "none"
  if ($code -ne 0) { $threat = Get-JalThreatName -Target $Target -Output $output }
  $leaf = Split-Path $Target -Leaf
  Write-Host "RESULT name=$leaf exit=$code threat=$threat"
  return [pscustomobject]@{ Name = $leaf; Exit = $code; Threat = $threat }
}

$mp = Find-MpCmdRun
Write-Host "MpCmdRun=$mp"
Get-MpComputerStatus |
  Format-List AMEngineVersion, AntivirusEnabled, AntivirusSignatureVersion, AntivirusSignatureLastUpdated, RealTimeProtectionEnabled, AMRunningMode, NISSignatureVersion

Write-Host "===== MpCmdRun -SignatureUpdate ====="
& $mp -SignatureUpdate
$signatureExit = $LASTEXITCODE
Write-Host "signature_update_exit=$signatureExit"
if ($signatureExit -ne 0) {
  Write-Host "SIGNATURE_UPDATE=failed"
  exit 1
}
Write-Host "SIGNATURE_UPDATE=ok"
Get-MpComputerStatus | Format-List AntivirusSignatureVersion, AntivirusSignatureLastUpdated

$primary = @()
foreach ($item in $Path) {
  if (-not (Test-Path -LiteralPath $item)) {
    Write-Host "RESULT name=$(Split-Path $item -Leaf) exit=1 threat=file_missing"
    $primary += [pscustomobject]@{ Name = (Split-Path $item -Leaf); Clean = $false }
    continue
  }
  $resolved = (Resolve-Path -LiteralPath $item).Path
  $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $resolved).Hash.ToLower()
  Write-Host "sha256=$hash size=$((Get-Item -LiteralPath $resolved).Length) file=$resolved"
  $fileScan = Invoke-JalScan -Mp $mp -Target $resolved
  $clean = ($fileScan.Exit -eq 0)
  if ($resolved.ToLower().EndsWith(".zip")) {
    $dest = Join-Path ([IO.Path]::GetTempPath()) ("jal-scan-" + [guid]::NewGuid().ToString("n"))
    Expand-Archive -LiteralPath $resolved -DestinationPath $dest
    $exe = Join-Path $dest "Jal.exe"
    if (Test-Path -LiteralPath $exe) {
      $inner = Invoke-JalScan -Mp $mp -Target $exe
      if ($inner.Exit -ne 0) { $clean = $false }
    } else {
      Write-Host "RESULT name=Jal.exe exit=1 threat=missing_from_zip"
      $clean = $false
    }
    $tree = Invoke-JalScan -Mp $mp -Target $dest
    if ($tree.Exit -ne 0) { $clean = $false }
  }
  $primary += [pscustomobject]@{ Name = $fileScan.Name; Clean = $clean }
}

$cleanCount = @($primary | Where-Object { $_.Clean }).Count
Write-Host "CLEAN_COUNT=$cleanCount"
Write-Host "PRIMARY_COUNT=$($primary.Count)"
foreach ($row in $primary) {
  Write-Host ("PRIMARY name={0} clean={1}" -f $row.Name, $row.Clean)
}
if ($RequireOneClean -and $cleanCount -lt 1) { exit 1 }
exit 0
