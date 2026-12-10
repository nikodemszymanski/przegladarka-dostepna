# Tworzy skróty na pulpicie i w menu Start, po czym uruchamia przeglądarkę.
$root = $PSScriptRoot
$exe = Join-Path $root 'runtime\electron.exe'
$shell = New-Object -ComObject WScript.Shell

foreach ($folder in 'Desktop', 'Programs') {
    $path = Join-Path ([Environment]::GetFolderPath($folder)) 'Przeglądarka dostępna.lnk'
    $link = $shell.CreateShortcut($path)
    $link.TargetPath = $exe
    $link.Arguments = "`"$root`""
    $link.WorkingDirectory = $root
    $link.Description = 'Przeglądarka z profilami dostępności'
    $link.Save()
    "Skrót: $path"
}

Start-Process $exe -ArgumentList "`"$root`""
Start-Sleep -Seconds 4
Get-Process electron -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -eq $exe -and $_.MainWindowTitle } |
    ForEach-Object { "Okno otwarte: $($_.MainWindowTitle)" }
