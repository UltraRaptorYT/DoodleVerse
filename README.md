# DoodleVerse

Draw something. Give it life. DoodleVerse turns freehand drawings into characters in a shared event town.

## Try the local prototype

Run this with the existing Next.js installation.

```powershell
bun run dev
```

- Open http://localhost:3000 to draw and name a character. The default event is Doodle Town.
- Open http://localhost:3000/events/doodle-town/screen in a second tab. Try Auto camera, Wide view, and Follow a character. The three sample doodles keep the scene moving before anyone submits.
- To try another isolated town, change the slug in both URLs to a lowercase name with hyphens.

### Try with phones on the same Wi-Fi

```powershell
bun run build
bun run start --hostname 0.0.0.0 --port 3030
```

Open the drawing page using your computer's Wi-Fi address on port 3030 and select **Join QR**. The QR uses the address loaded in the browser. On the projector, open `/events/doodle-town/screen` on that same server.

Submissions are saved in the ignored `.doodleverse/` directory. The screen shows the 30 most recent submissions alongside the sample doodles and checks for updates every two seconds. This prototype is for trusted local testing. Submissions appear immediately, host controls are local to the screen tab, and Cloudflare storage, AI moderation, and organizer accounts are future work.

See [DOODLEVERSE.md](DOODLEVERSE.md) for event requirements and proposed next steps.
