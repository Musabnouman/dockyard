# Deletes the local cluster. Images stay in Docker's cache, so the next dev-up.ps1 is fast.
k3d cluster delete dockyard
