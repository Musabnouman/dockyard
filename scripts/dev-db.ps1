<#
.SYNOPSIS
    Starts the local development PostgreSQL in Docker and writes api/.env with its address.
.DESCRIPTION
    Safe to re-run. Data lives in the Docker volume "dockyard-dev-db", so it survives restarts.
    Stop it with: docker stop dockyard-dev-db
#>
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

$Name    = 'dockyard-dev-db'
$Image   = 'postgres@sha256:5a7b763f3942d5a6fb42d1d966db8b86de69dfb6ebe7a95670231bc110622a9d'  # postgres:18-alpine
# Below 49152 on purpose: Windows lends ports from 49152 up to outgoing connections and to
# Hyper-V/WSL, so a dev port up there can be taken at any moment (it happened with 55432).
$Port    = 15432
$EnvFile = 'api/.env'

function Assert-Ok([string]$What) {
    if ($LASTEXITCODE -ne 0) { throw "$What failed (exit code $LASTEXITCODE)" }
}

# One random password per laptop, kept in api/.env (ignored by git), never in the repository.
if (-not (Test-Path $EnvFile)) {
    $bytes = New-Object byte[] 24
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $password = [Convert]::ToBase64String($bytes) -replace '[^A-Za-z0-9]', ''
    @(
        "DOCKYARD_DATABASE_URL=postgresql+psycopg://dockyard:$password@127.0.0.1:$Port/dockyard"
        "DOCKYARD_TEST_DATABASE_URL=postgresql+psycopg://dockyard:$password@127.0.0.1:$Port/dockyard_test"
    ) | Set-Content -Encoding ascii $EnvFile
}
$password = (Select-String -Path $EnvFile -Pattern '^DOCKYARD_DATABASE_URL=.*dockyard:([^@]+)@').Matches[0].Groups[1].Value

$state = docker ps -a --filter "name=^${Name}$" --format '{{.State}}'
if (-not $state) {
    docker run -d --name $Name -p "127.0.0.1:${Port}:5432" `
        -e POSTGRES_USER=dockyard -e "POSTGRES_PASSWORD=$password" -e POSTGRES_DB=dockyard `
        -v dockyard-dev-db:/var/lib/postgresql $Image | Out-Null
    Assert-Ok 'docker run'
} elseif ($state -ne 'running') {
    docker start $Name | Out-Null
    Assert-Ok 'docker start'
}

# Wait until PostgreSQL accepts connections (it needs a few seconds after the container starts).
$deadline = (Get-Date).AddSeconds(60)
do {
    Start-Sleep -Milliseconds 500
    docker exec $Name pg_isready -q -U dockyard -d dockyard
} until ($LASTEXITCODE -eq 0 -or (Get-Date) -gt $deadline)
Assert-Ok 'waiting for PostgreSQL'

# A second, separate database for the tests, so they never touch development data.
$exists = docker exec $Name psql -U dockyard -d dockyard -tAc "SELECT 1 FROM pg_database WHERE datname = 'dockyard_test'"
if ($exists -ne '1') {
    docker exec $Name createdb -U dockyard dockyard_test
    Assert-Ok 'createdb dockyard_test'
}

Write-Host "PostgreSQL is ready on 127.0.0.1:$Port (databases: dockyard, dockyard_test). Settings: $EnvFile"
