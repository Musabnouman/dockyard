# Prints Argo CD's initial admin password. Kubernetes stores Secret values base64-encoded.
$encoded = kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}'
if ($LASTEXITCODE -ne 0) { throw 'Could not read the secret. Is the cluster running?' }
[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($encoded))
