# Retire the automated implementation workflow

Admin still supports feedback approvals, **Copy for Codex**, and **Mark as done**.
The app retains existing feedback and historical implementation records in its database.

## Stop the Linux worker

Sign in as the Linux account that installed the worker. Check whether a job is still
running, then disable the service when it is safe to stop:

```sh
systemctl --user status madplanner-worker
systemctl --user disable --now madplanner-worker
systemctl --user is-active madplanner-worker
```

List the dedicated preview containers with
`docker ps --filter label=madplanner.preview=true --format '{{.Names}}'`.
Stop confirmed preview containers by name if they are still running. Stopping them
keeps their data volumes and leaves the Linux test app and TrueNAS app running.

## Remove the preview from Cloudflare

1. In **Networking → Tunnels → madplanner-linux-preview → Routes**, remove the
   published application route for `preview.hanerfor.cool`. This stops routing
   to the preview service before its access policy is removed.
2. In **hanerfor.cool → DNS → Records**, check for a leftover `preview` CNAME.
   Remove it if it still points to this preview tunnel.
3. In **Zero Trust → Access controls → Applications**, remove **Mad Planner Preview**
   after checking that its destinations contain only the preview hostname.
4. If the tunnel served only this preview, stop its Linux connector and delete the
   now-unused tunnel. Keep the production route for `madplanner.hanerfor.cool`,
   any shared policies, and any connector that still serves another application.

Afterward, check that the preview no longer opens and that the production Mad
Planner login still works. See the [Cloudflare Tunnel routing guide](https://developers.cloudflare.com/tunnel/concepts/routing/)
and [Cloudflare Access application guide](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/).

When updating a deployment that set `IMPLEMENTATION_WORKER_TOKEN` or
`IMPLEMENTATION_PREVIEW_URL`, remove those two settings from its environment.
