# DoodleVerse

Draw something. Give it life. DoodleVerse turns freehand drawings into characters in a shared event town.

## Try the local prototype

Run this with the existing Next.js installation and Node.js 24.

```powershell
bun run dev
```

- Open http://localhost:3000 to draw and name a character. The default event is Doodle Town.
- Choose **Human template** for a paper person with moving shoulders, elbows, hips, and knees. Draw props outside the outline to move them with a body part. **Freehand** keeps the drawing canvas open.
- Open http://localhost:3000/doodle-town/screen in a second tab. The town fills the browser and always shows the join QR. Select **Fullscreen** to hide the browser controls.
- After submitting, select **Find my doodle** to follow that character in your own town view. An open projector in Auto camera mode zooms in on new arrivals one at a time and shows each character waving. Wide view, manual follow, and pause hold the welcome queue until Auto resumes.
- To try another isolated town, change the slug in both URLs to a lowercase name with hyphens.

### Try with phones on the same Wi-Fi

```powershell
bun run build
bun run start --hostname 0.0.0.0 --port 3030
```

Open `/doodle-town/screen` using your computer's Wi-Fi address on port 3030. Phones on the same network can scan the code in the corner. The QR uses the address loaded in the browser unless `JOIN_ORIGIN` is set to your participant-facing origin.

### Host controls

1. Sign in at `/admin` with the main host account. Create an event by entering a name and, optionally, a short event ID. Use localhost to sign in when testing on this computer.
2. Set `ADMIN_PASSWORD` on the backend. Enter that password on `/admin` to manage all events. A host password saved by an earlier version continues to work when `ADMIN_PASSWORD` is blank.
3. Choose Auto, Wide view, or Follow a character. Set the number of seconds between routine close-ups and select **Apply to screen**. Arrival introductions take priority in Auto camera mode.
4. Open **Drawings to review** for flagged submissions or submissions without a screening result. Approve or reject them there. The projector receives both automatic and manual approvals over its live connection.

An event ID such as `school-fair` creates `/school-fair/doodle` for participants, `/school-fair/screen` for the projector, and `/school-fair/admin` for signed-in hosts. Existing `/events/...` links redirect to these pages. Each event has separate artwork and camera settings.

A subdomain such as `doodleverse.sohhongyu.dev` points to the Next.js site. All event IDs work on that same subdomain. The event ID is the first part of the path, so creating an event never requires a new DNS record.

Copy [`.env.example`](.env.example) to `.env.local` at the repository root. Both Next.js and the local Cloudflare Worker read it. Set `SOCLAAS_API_KEY` and restart the service to enable screening and experimental freehand rigging. DoodleVerse uses the SoCLaaS model `qwen4:35b` for both. Drawings that pass screening appear in town automatically. Flagged drawings and submissions without a screening result stay private until host approval. [SoCLaaS API setup](https://soclaas.comp.nus.edu.sg/guides/api.html)

For new freehand submissions, the vision model estimates limb pivots for a single standing character with two arms and two legs. The browser animates the original art around those pivots. Drawings that cannot be reliably separated into limbs keep their regular cutout animation. The drawn human template and paper scans use the existing template rig.

SQLite in the ignored `.doodleverse/` directory stores submissions, review decisions, the salted password hash, sessions, and camera settings. Artwork already saved as local JSON still appears in its town. Set `DATA_DIR` before starting Next.js to use a different storage directory. The projector shows the 30 most recently approved doodles with the sample characters. Its live stream reconnects and replays missed approvals while the projector stays open. The current broadcast runs on a single Next.js server.

See [DOODLEVERSE.md](DOODLEVERSE.md) for event requirements and proposed next steps.

## Cloudflare infrastructure

Cloudflare has a dedicated D1 database named `doodleverse` and a private R2 bucket named `doodleverse-artwork`. The [initial D1 migration](cloudflare/migrations/0001_initial.sql) defines character metadata, moderation state, camera settings, and the ordered publication log. PNGs use private R2 object keys such as `events/<event>/characters/<id>.png`.

The `doodleverse-api` Worker uses those resources and a Durable Object per event for the live stream. Set `CLOUD_ORIGIN` to the Worker URL and `BACKEND_TOKEN` to the shared credential. Requests stay on the Next.js origin in the browser. A standalone Next.js server with both variables unset uses the local SQLite backend.

- For **local development**, use the root `.env.local`. Both Next.js and the local Worker read the same `BACKEND_TOKEN`. To run the Worker on your computer, set `CLOUD_ORIGIN=http://localhost:8788` and run `node ../node_modules/cf/bin/cf dev --port 8788` from `cloudflare/`.
- On **Vercel**, open **Settings ? Environment Variables**. For Production, set `CLOUD_ORIGIN` to `https://doodleverse-api.ultraraptor.workers.dev` and add `BACKEND_TOKEN` as a secret using the existing Worker token. `JOIN_ORIGIN` is optional and controls the public website in the projector QR. Redeploy after saving. The earlier prefixed variable names are still accepted.
- On the **deployed Worker**, open **Settings ? Variables and Secrets**. Use secrets for `BACKEND_TOKEN`, `ADMIN_PASSWORD`, and `SOCLAAS_API_KEY` (if using AI). The existing D1, R2, and Durable Object bindings are in [`cloudflare/cloudflare.config.ts`](cloudflare/cloudflare.config.ts).

### Try the Cloudflare backend

```powershell
bun run build
bun run start --hostname 127.0.0.1 --port 3032
```

Fill in the backend origin and token in the root `.env.local` before starting the preview. At `http://localhost:3032/admin`, sign in with the password configured on the connected Worker. For SQLite-only development, leave `CLOUD_ORIGIN` and `BACKEND_TOKEN` blank and use the `ADMIN_PASSWORD` in `.env.local`.

To update the Worker from this checkout, run `bun run cloudflare:check` from the repo root. Then run these commands from `cloudflare/`:

```powershell
node ../node_modules/cf/bin/cf d1 migrations apply dce03757-f169-42c7-b324-20c5fc5b3b18 --dir migrations
node ../node_modules/cf/bin/cf deploy --no-provision
```

Add `--local` to the migration command when testing an isolated local Worker. Use the Cloudflare dashboard to change deployed Worker secrets. Keep `.env.local` private. The existing website's host configuration and domain cutover are pending.
