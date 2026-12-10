param(
    [ValidateSet('Demo', 'Benchmark', 'Pilot')]
    [string]$Mode = 'Demo'
)

$ErrorActionPreference = 'Stop'
$env:OLLAMA_HOST = '127.0.0.1:11439'
$env:SHOPI_DEMO_OLLAMA = 'http://127.0.0.1:11439'
$env:OLLAMA_NO_CLOUD = '1'
$env:OLLAMA_NUM_PARALLEL = '1'

function Test-LocalOllama {
    try {
        $null = Invoke-RestMethod "$env:SHOPI_DEMO_OLLAMA/api/version" -TimeoutSec 2 -NoProxy
        return $true
    } catch {
        return $false
    }
}

if (Test-LocalOllama) {
    throw 'Port 11439 is already in use. Close the other demonstrator before starting.'
}
$ollama = Start-Process -FilePath (Get-Command ollama.exe).Source -ArgumentList 'serve' -WindowStyle Hidden -PassThru
try {
    for ($attempt = 0; $attempt -lt 15; $attempt++) {
        if (Test-LocalOllama) { break }
        Start-Sleep -Seconds 1
    }
    if (-not (Test-LocalOllama)) { throw 'Ollama did not start on the local port.' }
    switch ($Mode) {
        Demo { & node --experimental-transform-types (Join-Path $PSScriptRoot 'server.mjs') }
        Pilot { & node --experimental-transform-types (Join-Path $PSScriptRoot 'pilot.mjs') }
        Benchmark { & node --experimental-transform-types (Join-Path $PSScriptRoot 'benchmark.mjs') --run }
    }
    if ($LASTEXITCODE -ne 0) { throw "Local demonstrator exited with code $LASTEXITCODE" }
} finally {
    Stop-Process -Id $ollama.Id -ErrorAction SilentlyContinue
}
