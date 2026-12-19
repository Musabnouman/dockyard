<#
.SYNOPSIS
    Brings up the local Dockyard platform: images, cluster, Argo CD, repo access, root app.
.DESCRIPTION
    Safe to re-run: each step checks what already exists.
    Needs Docker Desktop running, plus k3d, helm, kubectl, gh (logged in) and ssh-keygen.
#>
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

$Cluster          = 'dockyard'
$ArgoChartVersion = '10.20.12'
$RepoSlug         = 'Musabnouman/dockyard'
$RepoUrl          = "git@github.com:$RepoSlug.git"
$KeyPath          = Join-Path $HOME '.dockyard\argocd-deploy-key'

# Every image the platform needs, pinned by digest. A tag (the part after ':') can be moved to
# point at different content; a digest (sha256:...) is a fingerprint of the exact bytes and
# cannot. Each image is pulled once by digest into Docker's cache and given its usual name.
$NodeImages = [ordered]@{   # k3d builds the cluster itself from these
    'rancher/k3s:v1.35.5-k3s1'       = 'sha256:2074403abe1bded11ef3dde09d457e13be8e0b64c218b1c4f8269b4565cfbc65'
    'ghcr.io/k3d-io/k3d-proxy:5.9.0' = 'sha256:7be40abfeb6ac9a81d0d4157a7cbf3aacc68a64a1780ca2efb160f1aea915177'
    'ghcr.io/k3d-io/k3d-tools:5.9.0' = 'sha256:c57abce697e66feeb826922718738fe186b47779312d49d4e51e6fb9b8a6f34d'
}
$AppImages = [ordered]@{    # copied into the cluster for the pods, so the cluster never downloads them
    'quay.io/argoproj/argocd:v3.6.6'                       = 'sha256:f9e5538c04b2939ba54b4b880af4eeefd5cd8a87b4c64c8eb7bafb2e7fa057dc'
    'ecr-public.aws.com/docker/library/redis:8.6.4-alpine' = 'sha256:2cc044fc5a07c9b701f8f1255a309ae9ad7856e694ac03513bf3648c01e40763'
    'ghcr.io/stefanprodan/podinfo:7.0.0'                   = 'sha256:c65807f0db417acb213e4e982c1be730f93a58f34a06ff5115c81b0fc0fa8ddf'
    # Same digest as ghcr.io/dexidp/dex:v2.46.1; Docker Hub's copy was reachable when GitHub's was not.
    'dexidp/dex:v2.46.1'                                   = 'sha256:65b72ca0f4b0bf6d4ada84ec21da8851782563404ac7b8f926923d27ceced9ab'
}

function Step([string]$Message) { Write-Host "==> $Message" -ForegroundColor Cyan }

# Programs like docker, k3d and helm report failure through an exit code, not an exception.
function Assert-Ok([string]$What) {
    if ($LASTEXITCODE -ne 0) { throw "$What failed (exit code $LASTEXITCODE)" }
}

# Inside the cluster, Docker Hub images carry their full name: "dexidp/dex" is "docker.io/dexidp/dex".
function Get-FullImageName([string]$Name) {
    $first = $Name.Split('/')[0]
    if ($Name.Contains('/') -and ($first.Contains('.') -or $first.Contains(':'))) { return $Name }
    if (-not $Name.Contains('/')) { return "docker.io/library/$Name" }
    return "docker.io/$Name"
}

# A random secret of letters and digits, from the operating system's secure random generator.
function New-RandomSecret {
    $bytes = New-Object byte[] 48
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    [Convert]::ToBase64String($bytes) -replace '[^A-Za-z0-9]', ''
}

# Sets NAME=value in a .env file, replacing an existing line for NAME.
function Set-EnvLine([string]$Path, [string]$Name, [string]$Value) {
    $lines = @(if (Test-Path $Path) { Get-Content $Path | Where-Object { $_ -notmatch "^$Name=" } })
    $lines += "$Name=$Value"
    $lines | Set-Content -Encoding ascii $Path
}

# Makes sure Docker has the image with exactly this digest under this name.
function Get-PinnedImage([string]$Name, [string]$Digest) {
    $repo = $Name.Substring(0, $Name.LastIndexOf(':'))
    $pinned = $false
    if (docker image ls -q $Name) {
        $pinned = (docker image inspect --format '{{json .RepoDigests}}' $Name) -match [regex]::Escape("$repo@$Digest")
    }
    if (-not $pinned) {
        docker pull "$repo@$Digest"
        Assert-Ok "docker pull $repo@$Digest"
        docker tag "$repo@$Digest" $Name
        Assert-Ok "docker tag $Name"
    }
}

Step 'Images: pinned by digest, downloaded once'
foreach ($set in $NodeImages, $AppImages) {
    foreach ($name in $set.Keys) { Get-PinnedImage $name $set[$name] }
}

Step 'Cluster'
$names = @(k3d cluster list -o json | ConvertFrom-Json | ForEach-Object { $_.name })
if ($names -notcontains $Cluster) {
    k3d cluster create --config infra/k3d/cluster.yaml
    Assert-Ok 'k3d cluster create'
}
kubectl config use-context "k3d-$Cluster" | Out-Null
Assert-Ok 'kubectl config use-context'

Step 'Copy app images into every cluster node (no network needed)'
# Done by hand rather than with "k3d image import": on Windows that command mangles the file
# path, copies nothing, and still exits with 0 (success).
$tar   = Join-Path $env:TEMP 'dockyard-images.tar'
$nodes = (kubectl get nodes -o jsonpath='{.items[*].metadata.name}') -split ' '
docker save --platform linux/amd64 -o $tar @($AppImages.Keys)
Assert-Ok 'docker save'
foreach ($node in $nodes) {
    docker cp $tar "${node}:/tmp/dockyard-images.tar"
    Assert-Ok "docker cp to $node"
    docker exec $node ctr -n k8s.io images import /tmp/dockyard-images.tar | Out-Null
    Assert-Ok "ctr import on $node"
    docker exec $node rm -f /tmp/dockyard-images.tar
}
Remove-Item $tar
# Trust the result, not the exit code: every node must now list every app image.
foreach ($node in $nodes) {
    $tags    = (docker exec $node crictl images -o json | ConvertFrom-Json).images.repoTags
    $missing = @($AppImages.Keys | Where-Object { $tags -notcontains (Get-FullImageName $_) })
    if ($missing) { throw "Images missing on ${node}: $($missing -join ', ')" }
}

Step "Share Kubernetes' own images across nodes, so a restart works without internet"
# k3s downloads its system images (CoreDNS, Traefik, ...) only onto the node that first runs
# each pod. After a restart a pod can land on the other node, which then needs the internet.
$shareTar = Join-Path $env:TEMP 'dockyard-system-image.tar'
$byNode = @{}
foreach ($node in $nodes) {
    $byNode[$node] = @((docker exec $node crictl images -o json | ConvertFrom-Json).images.repoTags |
        Where-Object { $_ -like 'docker.io/rancher/*' })
}
# Best effort: some images run on a node but cannot be exported from it, because part of their
# stored content is missing there (seen with metrics-server; the cause is NOT containerd's
# discard_unpacked_layers, which is false in this cluster). Those are reported, not fatal.
# Lasting fix (planned): pin the system images by digest in Docker's cache, like $AppImages.
$allSystemImages = @($byNode.Values | ForEach-Object { $_ } | Sort-Object -Unique)
$notShareable = @()
foreach ($target in $nodes) {
    foreach ($image in @($allSystemImages | Where-Object { $byNode[$target] -notcontains $_ })) {
        $source = @($nodes | Where-Object { $byNode[$_] -contains $image })[0]
        # No "2>$null" here: in Windows PowerShell 5.1, redirecting a program's error output
        # under $ErrorActionPreference = 'Stop' turns its error message into a crash.
        docker exec $source ctr -n k8s.io images export --platform linux/amd64 /tmp/share.tar $image
        if ($LASTEXITCODE -ne 0) {
            $notShareable += "$image (on $source only)"
            docker exec $source rm -f /tmp/share.tar
            continue
        }
        docker cp "${source}:/tmp/share.tar" $shareTar
        docker cp $shareTar "${target}:/tmp/share.tar"
        docker exec $target ctr -n k8s.io images import /tmp/share.tar | Out-Null
        Assert-Ok "import $image on $target"
        docker exec $source rm -f /tmp/share.tar
        docker exec $target rm -f /tmp/share.tar
        Write-Host "    copied $image from $source to $target"
    }
}
if (Test-Path $shareTar) { Remove-Item $shareTar }
foreach ($image in $notShareable) {
    Write-Warning "Could not copy $image to the other node: part of its stored content is missing on the source node. A pod moved there will need the internet."
}

Step 'Argo CD'
# Add the chart repository only once. Helm then installs from its local cache, so re-running
# this script does not need the internet just to re-download the repository's index.
if (-not (@(helm repo list -o json 2>$null | ConvertFrom-Json) | Where-Object { $_.name -eq 'argo' })) {
    helm repo add argo https://argoproj.github.io/argo-helm | Out-Null
    Assert-Ok 'helm repo add'
}
helm upgrade --install argocd argo/argo-cd --version $ArgoChartVersion `
    --namespace argocd --create-namespace -f platform/argocd/values.yaml --wait --timeout 10m
Assert-Ok 'helm upgrade argocd'

Step 'Read-only deploy key, so Argo CD can read this private repo (the key stays outside git)'
if (-not (Test-Path $KeyPath)) {
    New-Item -ItemType Directory -Force (Split-Path $KeyPath) | Out-Null
    ssh-keygen -q -t ed25519 -C 'argocd@dockyard-local' -N '""' -f $KeyPath
    Assert-Ok 'ssh-keygen'
    $publicKey = (Get-Content "$KeyPath.pub" -Raw).Trim()
    gh api "repos/$RepoSlug/keys" -f "title=argocd (local k3d)" -f "key=$publicKey" -F read_only=true | Out-Null
    Assert-Ok 'gh api (add deploy key)'
}
kubectl -n argocd create secret generic repo-dockyard --from-literal=type=git `
    --from-literal=url=$RepoUrl --from-file=sshPrivateKey=$KeyPath --dry-run=client -o yaml |
    kubectl apply -f - | Out-Null
Assert-Ok 'repository secret'
kubectl -n argocd label secret repo-dockyard argocd.argoproj.io/secret-type=repository --overwrite | Out-Null
Assert-Ok 'label repository secret'

Step 'Sign-in secrets: generated once per laptop, kept outside git'
# The client secret is shared by Dex (in the cluster) and the API (on this laptop).
$clientSecretFile = Join-Path $HOME '.dockyard\oidc-client-secret'
if (-not (Test-Path $clientSecretFile)) {
    New-Item -ItemType Directory -Force (Split-Path $clientSecretFile) | Out-Null
    New-RandomSecret | Set-Content -NoNewline -Encoding ascii $clientSecretFile
}
$clientSecret = (Get-Content -Raw $clientSecretFile).Trim()
kubectl create namespace dex --dry-run=client -o yaml | kubectl apply -f - | Out-Null
Assert-Ok 'namespace dex'
kubectl -n dex create secret generic dex-client --from-literal=client-secret=$clientSecret `
    --dry-run=client -o yaml | kubectl apply -f - | Out-Null
Assert-Ok 'secret dex-client'
Set-EnvLine 'api/.env' 'DOCKYARD_OIDC_CLIENT_SECRET' $clientSecret
if (-not (Select-String -Path 'api/.env' -Pattern '^DOCKYARD_SESSION_SECRET=' -Quiet)) {
    Set-EnvLine 'api/.env' 'DOCKYARD_SESSION_SECRET' (New-RandomSecret)
}

Step 'Root application: from here on, Argo CD deploys whatever git says'
kubectl apply -f gitops/root.yaml
Assert-Ok 'kubectl apply root'

Step 'Done'
Write-Host 'Hello app : http://hello.localhost:8080'
Write-Host 'Argo CD   : http://argocd.localhost:8080   (user: admin, password: .\scripts\argocd-password.ps1)'
