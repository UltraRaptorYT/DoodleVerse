# DoodleVerse

Draw something. Give it life. DoodleVerse turns freehand drawings into characters in a shared event town.

## Try the local prototype

Run this with the existing Next.js installation and Node.js 24.

```powershell
bun run dev
```

- Open http://localhost:3000 to draw and name a character. The default event is Doodle Town.
- Choose **Human template** for a paper person with moving shoulders, elbows, hips, and knees. Draw props outside the outline to move them with a body part. **Freehand** keeps the drawing canvas open.
- Open http://localhost:3000/events/doodle-town/screen in a second tab. The town fills the browser and always shows the join QR. Select **Fullscreen** to hide the browser controls.
- After submitting, select **Find my doodle** to follow that character in your own town view. An open projector in Auto camera mode zooms in on new arrivals one at a time and shows each character waving. Wide view, manual follow, and pause hold the welcome queue until Auto resumes.
- To try another isolated town, change the slug in both URLs to a lowercase name with hyphens.

### Try with phones on the same Wi-Fi

```powershell
bun run build
bun run start --hostname 0.0.0.0 --port 3030
```

Open `/events/doodle-town/screen` using your computer's Wi-Fi address on port 3030. Phones on the same network can scan the code in the corner. The QR uses the address loaded in the browser unless `DOODLEVERSE_JOIN_ORIGIN` is set to your participant-facing origin.

### Host controls

1. Open `/admin` for Doodle Town or `/events/<event>/admin` for another town. Use localhost to sign in when testing on this computer.
2. On first setup, open `.doodleverse/admin-setup-key` on the server computer and paste the key into the setup form. Choose a password of at least 10 characters. One password unlocks the host page for each event on this server.
3. Choose Auto, Wide view, or Follow a character. Set the number of seconds between routine close-ups and select **Apply to screen**. Arrival introductions take priority in Auto camera mode.
4. Open **Drawings to review** to reveal a flagged or unchecked submission, then approve or reject it. Approved drawings are pushed to the projector over the same live connection as camera changes.

Copy [`.env.example`](.env.example) to `.env.local` to configure the standalone app. Set `SOCLAAS_API_KEY` and restart Next.js to enable screening and experimental freehand rigging. DoodleVerse uses the SoCLaaS model `qwen4:35b` for both. Flagged drawings and submissions without a screening result stay private until a host approves them. [SoCLaaS API setup](https://soclaas.comp.nus.edu.sg/guides/api.html)

For new freehand submissions, the vision model estimates limb pivots for a single standing character with two arms and two legs. The browser animates the original art around those pivots. Drawings that cannot be reliably separated into limbs keep their regular cutout animation. The drawn human template and paper scans use the existing template rig.

SQLite in the ignored `.doodleverse/` directory stores submissions, review decisions, the salted password hash, sessions, and camera settings. Artwork already saved as local JSON still appears in its town. Set `DOODLEVERSE_DATA_DIR` before starting Next.js to use a different storage directory. The projector shows the 30 most recently approved doodles with the sample characters. Its live stream reconnects and replays missed approvals while the projector stays open. The current broadcast runs on a single Next.js server.

See [DOODLEVERSE.md](DOODLEVERSE.md) for event requirements and proposed next steps.

## Cloudflare infrastructure

Cloudflare has a dedicated D1 database named `doodleverse` and a private R2 bucket named `doodleverse-artwork`. The [initial D1 migration](cloudflare/migrations/0001_initial.sql) defines character metadata, moderation state, camera settings, and the ordered publication log. PNGs use private R2 object keys such as `events/<event>/characters/<id>.png`.

The `doodleverse-api` Worker uses those resources and a Durable Object per event for the live stream. The Next.js runtime uses it when its server environment contains both `DOODLEVERSE_CLOUD_ORIGIN` and `DOODLEVERSE_BACKEND_TOKEN`. Requests stay on the Next.js origin in the browser. With both variables unset, the app uses the local prototype backend.

- Use [`.env.cloudflare.example`](.env.cloudflare.example) for the **Next.js host**. The token must match the Worker's `BACKEND_TOKEN`. `DOODLEVERSE_JOIN_ORIGIN` is optional. It controls the website the projector QR opens, for example `https://doodles.example.com` becomes `https://doodles.example.com/events/doodle-town`. By default the QR uses the address the projector is already on. Set a public or local network frontend URL when the projector itself is opened on `localhost`. The Worker API URL goes in `DOODLEVERSE_CLOUD_ORIGIN`.
- Use [`cloudflare/.env.worker.example`](cloudflare/.env.worker.example) for **local Worker development** by copying it to `cloudflare/.env.development.local`. For the deployed Worker, put the matching backend token, existing setup key, and `SOCLAAS_API_KEY` into Cloudflare's Worker secrets. The existing D1, R2, and Durable Object bindings are in [`cloudflare/cloudflare.config.ts`](cloudflare/cloudflare.config.ts).

### Try the Cloudflare backend

```powershell
bun run build
node --env-file=.doodleverse/cloudflare-preview.env node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3032
```

Open `http://localhost:3032/admin` and copy the one-time setup key from `.doodleverse/cloudflare-admin-setup-key` to choose the Cloudflare host password. This app uses the Cloudflare database and artwork bucket for new submissions. Set `SOCLAAS_API_KEY` as a Worker secret to enable automatic screening and rigging in this environment.

To update the Worker from this checkout, run `bun run cloudflare:check` from the repo root. Then run these commands from `cloudflare/`:

```powershell
node ../node_modules/cf/bin/cf d1 migrations apply dce03757-f169-42c7-b324-20c5fc5b3b18 --dir migrations
node ../node_modules/cf/bin/cf deploy --no-provision --secrets-file ../.doodleverse/cloudflare-worker-secrets.json
```

Add `--local` to the migration command when testing an isolated local Worker. The credential files are kept in the ignored local data directory. The existing website's host configuration and domain cutover are pending.
