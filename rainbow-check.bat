@echo off
rem ============================================================
rem  rainbow-check.bat  -  Saba Clinics (Anas)
rem  READ-ONLY: it only looks. It changes nothing, deletes nothing,
rem  sends nothing. It writes ONE file on the Desktop:
rem      rainbow-report.txt
rem  Send that file to Claude.
rem ============================================================
title Rainbow check - please wait (1-5 minutes)
echo.
echo  Checking this PC (read-only). Please wait 1-5 minutes...
echo  When it finishes, rainbow-report.txt opens on the Desktop.
echo.
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=(Get-Content -LiteralPath '%~f0' -Raw -Encoding UTF8) -split ('#PS'+'START#'),2; Invoke-Expression $s[1]"
echo.
echo  Done. Send rainbow-report.txt (on the Desktop) to Claude.
echo.
pause
goto :eof

#PSSTART#
$ErrorActionPreference = 'SilentlyContinue'
$desk = [Environment]::GetFolderPath('Desktop')
$out  = Join-Path $desk 'rainbow-report.txt'
$R = New-Object System.Collections.Generic.List[string]
function W($s) { $R.Add([string]$s) }
function Sec($t) { W ''; W ('==== ' + $t + ' ===='); Write-Host ('  - ' + $t) }
$KEY = 'rainbow|dentium|rayscan|vatech|ezdent|easydent|dicom|pacs|xray|x-ray|pano|cephalo|sirona|carestream|planmeca|genoray|newtom|imaging'
$IMG = '\.(dcm|dicom|jpg|jpeg|bmp|png|tif|tiff|raw|img|j2k|jp2)$'

Sec 'SYSTEM'
W (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
W ('Computer: ' + $env:COMPUTERNAME + '   User: ' + $env:USERNAME)
W ([Environment]::OSVersion.VersionString + '   64bit=' + [Environment]::Is64BitOperatingSystem)
W ('PowerShell ' + $PSVersionTable.PSVersion)

Sec 'DRIVES'
Get-PSDrive -PSProvider FileSystem | ForEach-Object { W ('{0}:  used {1:N0} GB  free {2:N0} GB  {3}' -f $_.Name, ($_.Used/1GB), ($_.Free/1GB), $_.DisplayRoot) }

Sec 'INSTALLED PROGRAMS'
$apps = @()
foreach ($k in 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*','HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*','HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*') {
  $apps += Get-ItemProperty $k | Where-Object { $_.DisplayName } | Select-Object DisplayName, DisplayVersion, Publisher, InstallLocation
}
$apps | Sort-Object DisplayName -Unique | ForEach-Object { W ('{0} | {1} | {2} | {3}' -f $_.DisplayName, $_.DisplayVersion, $_.Publisher, $_.InstallLocation) }

Sec 'RUNNING PROGRAMS'
Get-Process | Sort-Object Name -Unique | ForEach-Object { W ('{0}  {1}' -f $_.Name, $_.Path) }

Sec 'SERVICES (database / imaging)'
Get-Service | Where-Object { $_.Name -match ($KEY + '|sql|firebird|interbase|mysql|maria|postgres|oracle|mongo') -or $_.DisplayName -match ($KEY + '|sql|firebird|interbase|mysql|maria|postgres|oracle|mongo') } |
  ForEach-Object { W ('{0} | {1} | {2}' -f $_.Name, $_.DisplayName, $_.Status) }

Sec 'DESKTOP / START MENU SHORTCUTS'
$sh = New-Object -ComObject WScript.Shell
$lnkDirs = @($desk, [Environment]::GetFolderPath('CommonDesktopDirectory'), [Environment]::GetFolderPath('StartMenu'), [Environment]::GetFolderPath('CommonStartMenu'))
Get-ChildItem $lnkDirs -Recurse -Filter *.lnk | ForEach-Object { $t = $sh.CreateShortcut($_.FullName); W ('{0} -> {1} {2}  (in: {3})' -f $_.BaseName, $t.TargetPath, $t.Arguments, $t.WorkingDirectory) }

Sec 'FOLDERS THAT LOOK LIKE RAINBOW / X-RAY'
$roots = Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Free -ne $null -and $_.Root -notmatch '^[AB]:' } | ForEach-Object { $_.Root }
$found = @()
foreach ($root in $roots) {
  $found += Get-ChildItem -LiteralPath $root -Directory -Recurse -Depth 3 -Force |
    Where-Object { $_.Name -match $KEY -and $_.FullName -notmatch '\\(Windows|WinSxS|\$Recycle\.Bin|System Volume Information|AppData\\Local\\Temp)\\' }
}
foreach ($a in $apps) { if ($a.InstallLocation -and $a.DisplayName -match $KEY -and (Test-Path $a.InstallLocation)) { $found += Get-Item $a.InstallLocation } }
$found = $found | Sort-Object FullName -Unique | Select-Object -First 25
foreach ($f in $found) { W $f.FullName }

$cfgRe = '\.(ini|cfg|config|conf|xml|json|properties|txt)$'
foreach ($f in $found) {
  Sec ('INSIDE: ' + $f.FullName)
  Get-ChildItem -LiteralPath $f.FullName -Force | Select-Object -First 60 | ForEach-Object {
    W ('{0}{1}  {2:N0} KB  {3:yyyy-MM-dd HH:mm}' -f $_.Name, $(if ($_.PSIsContainer) { '\' } else { '' }), ($_.Length/1KB), $_.LastWriteTime)
  }
  # settings files (passwords hidden)
  Get-ChildItem -LiteralPath $f.FullName -Recurse -Depth 2 -File -Force | Where-Object { $_.Name -match $cfgRe -and $_.Length -lt 65536 } | Select-Object -First 12 | ForEach-Object {
    W ''; W ('--- settings file: ' + $_.FullName)
    Get-Content -LiteralPath $_.FullName -TotalCount 120 | ForEach-Object { W ($_ -replace '(?i)((pass(word)?|pwd|secret|token)\s*[=:"'' >]+)[^;"''<\s]+', '$1***') }
  }
  # database files
  Get-ChildItem -LiteralPath $f.FullName -Recurse -Depth 5 -File -Force | Where-Object { $_.Name -match '\.(mdb|accdb|fdb|gdb|db|sqlite|sdf|mdf|ldf|dbf)$' } | Select-Object -First 20 |
    ForEach-Object { W ('DB file: {0}  {1:N0} MB  {2:yyyy-MM-dd HH:mm}' -f $_.FullName, ($_.Length/1MB), $_.LastWriteTime) }
}

Sec 'NEWEST IMAGE FILES (where the x-ray pictures are saved)'
$imgs = @()
$scan = @($found | ForEach-Object { $_.FullName })
if (-not $scan.Count) { $scan = $roots }
foreach ($p in $scan) {
  $imgs += Get-ChildItem -LiteralPath $p -Recurse -Depth 7 -File -Force | Where-Object { $_.Name -match $IMG -and $_.Length -gt 50KB -and $_.FullName -notmatch '\\(Windows|Program Files\\WindowsApps|AppData\\Local\\(Temp|Microsoft|Google|Packages))\\' }
}
$imgs = $imgs | Sort-Object FullName -Unique
W ('Total image files found: ' + $imgs.Count)
$imgs | Group-Object { $_.Extension.ToLower() } | Sort-Object Count -Descending | ForEach-Object { W ('  {0}: {1}' -f $_.Name, $_.Count) }
$imgs | Group-Object DirectoryName | Sort-Object Count -Descending | Select-Object -First 15 | ForEach-Object { W ('  folder: {0}  ({1} files)' -f $_.Name, $_.Count) }
W ''
$imgs | Sort-Object LastWriteTime -Descending | Select-Object -First 40 | ForEach-Object { W ('{0:yyyy-MM-dd HH:mm}  {1:N0} KB  {2}' -f $_.LastWriteTime, ($_.Length/1KB), $_.FullName) }

Sec 'SHARED / NETWORK FOLDERS'
(net share 2>&1) | ForEach-Object { W $_ }
(net use 2>&1) | ForEach-Object { W $_ }

Sec 'TOOLS ON THIS PC'
foreach ($c in 'python','py','node','curl','tar','7z') { $g = Get-Command $c; W ('{0}: {1}' -f $c, $(if ($g) { $g.Source } else { 'not found' })) }
$wa = @(Get-AppxPackage *WhatsApp* | ForEach-Object { $_.Name + ' ' + $_.Version })
if (Test-Path "$env:LOCALAPPDATA\WhatsApp") { $wa += "$env:LOCALAPPDATA\WhatsApp" }
W ('WhatsApp desktop: ' + $(if ($wa.Count) { $wa -join ', ' } else { 'not found' }))

$R | Out-File -LiteralPath $out -Encoding UTF8
Write-Host ''
Write-Host ('  Saved: ' + $out)
Start-Process notepad.exe $out
