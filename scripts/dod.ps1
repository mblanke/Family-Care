# Definition of Done gate - run from anywhere; fails fast with a non-zero exit.
# ASCII only: Windows PowerShell 5.1 reads BOM-less files as ANSI.
# Windows PowerShell 5.1 compatible (no &&, no ternary).
$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $PSScriptRoot

function Invoke-Step {
    param([string]$Name, [string]$Dir, [scriptblock]$Body)
    Write-Host ""
    Write-Host "== $Name ==" -ForegroundColor Cyan
    Push-Location (Join-Path $root $Dir)
    try {
        & $Body
        if ($LASTEXITCODE -ne 0) {
            Write-Host "DoD FAILED at: $Name" -ForegroundColor Red
            exit 1
        }
    } finally {
        Pop-Location
    }
}

Invoke-Step "frontend: typecheck + build" "frontend" { npm run build }
Invoke-Step "frontend: tests"             "frontend" { npm test }
Invoke-Step "backend: tests"              "backend"  { & .\.venv\Scripts\python.exe -m pytest -q }

Write-Host ""
Write-Host "DoD PASSED - build, frontend tests, backend tests all green." -ForegroundColor Green
exit 0
