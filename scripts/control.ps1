param(
    [Parameter(Mandatory=$true, Position=0)]
    [ValidateSet('start','stop')] [string] $Action,
    [switch] $NoBrowser,
    [int] $Port = 5000,
    [string] $DataDirectory = 'data',
    [switch] $RoleWindows
)
$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$serverExe = Join-Path $projectRoot 'bin\pms_server.exe'
$data = [IO.Path]::GetFullPath((Join-Path $projectRoot $DataDirectory))
$pidPath = Join-Path $data 'server.pid'
$url = "http://127.0.0.1:$Port"
function Find-ProjectServer {
    if (-not (Test-Path -LiteralPath $pidPath)) { return }
    $stamp = @((Get-Content -LiteralPath $pidPath -TotalCount 2))
    if ($stamp.Count -ne 2 -or $stamp[0] -notmatch '^\d+$') { return }
    $candidate = Get-Process -Id ([int]$stamp[0]) -ErrorAction SilentlyContinue
    if ($candidate -and $candidate.Path -eq $serverExe -and
        $candidate.StartTime.ToUniversalTime().Ticks.ToString() -eq $stamp[1]) { return $candidate }
}
function Test-Tpms {
    try {
        $health = Invoke-RestMethod -Uri ($url + '/api/v1/health') -TimeoutSec 1 -ErrorAction Stop
        return $health.data.service -eq 'TPMS'
    } catch { return $false }
}
try {
    $server = Find-ProjectServer
    if ($Action -eq 'stop') {
        if ($server) {
            $idToStop = $server.Id
            try {
                $stopEvent = [Threading.EventWaitHandle]::OpenExisting("Local\TPMS_STOP_$idToStop")
                try { [void]$stopEvent.Set() } finally { $stopEvent.Dispose() }
                if (-not $server.WaitForExit(10000)) { throw 'The server is still finishing active requests. Try again shortly.' }
            } catch [System.Threading.WaitHandleCannotBeOpenedException] {
                Stop-Process -InputObject $server
                [void]$server.WaitForExit(5000)
            }
        }
        if (Test-Path -LiteralPath $pidPath) { Remove-Item -LiteralPath $pidPath }
        Write-Host 'TPMS stopped.'
        exit 0
    }
    if (-not (Test-Path -LiteralPath $serverExe -PathType Leaf)) { throw 'Cannot find bin\pms_server.exe. Extract the entire ZIP first.' }
    [void][IO.Directory]::CreateDirectory($data)
    if (-not $server) {
        if (Test-Tpms) { throw "Another TPMS project already uses port $Port. Stop that copy first." }
        $server = Start-Process -FilePath $serverExe -WorkingDirectory $projectRoot -ArgumentList @('--port',"$Port",'--data-dir',('"' + $data + '"')) -WindowStyle Hidden -PassThru
        [IO.File]::WriteAllLines($pidPath,@($server.Id.ToString(),$server.StartTime.ToUniversalTime().Ticks.ToString()))
    }
    $ready = $false
    for ($i = 0; $i -lt 35; $i++) {
        if ($server.HasExited) { throw ('TPMS exited. See ' + (Join-Path $data 'startup.log')) }
        if (Test-Tpms) { $ready = $true; break }
        Start-Sleep -Milliseconds 120
    }
    if (-not $ready) { throw "TPMS did not become ready. Check port $Port and $data\server.log." }
    if (-not $NoBrowser) {
        $browserPaths = @(
            (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'),
            (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe'),
            (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
            (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe')
        )
        $browser = $browserPaths | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
        if ($browser -and $RoleWindows) {
            foreach ($role in @('student','teacher','admin')) {
                $profile = Join-Path $projectRoot (".demo-profiles\" + $role)
                Start-Process -FilePath $browser -ArgumentList @(('--user-data-dir="' + $profile + '"'), '--no-first-run', '--no-default-browser-check', ("--app=" + $url))
            }
        }
        elseif ($browser) { Start-Process -FilePath $browser -ArgumentList ("--app=" + $url) }
        else { Start-Process $url }
    }
    Write-Host ("TPMS is ready at " + $url)
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}

