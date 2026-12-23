$ErrorActionPreference = "Continue"
$game = "C:\Users\Admin（无密码）\Desktop\大战年兽\游戏"
$aud = Join-Path $game "assets\audio"
$man = Get-Content (Join-Path $game "voice_manifest.json") -Raw -Encoding UTF8 | ConvertFrom-Json
$ok = 0; $skip = 0; $fail = @()
foreach ($p in $man.PSObject.Properties) {
  $out = Join-Path $aud $p.Name
  if (Test-Path $out) { $skip++; continue }
  try {
    Invoke-WebRequest -Uri $p.Value -OutFile $out -TimeoutSec 60
    $ok++
  } catch { $fail += $p.Name }
}
Write-Host "downloaded=$ok skipped=$skip failed=$($fail.Count)"
if ($fail.Count) { $fail | ForEach-Object { Write-Host "FAIL $_" } }
