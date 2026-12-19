# DoodleVerse

**Draw something. Give it life.**

The current product concept is an event-based community wall. People draw characters, submit them to a shared event, and see their own art come to life alongside everyone else's on a projector or large display.

## Original vision from 8 December

The broader idea is to draw freehand or upload a photo of a paper doodle, have the system infer its anatomy and rig it, then animate the original drawing. The standalone project could grow into a playable world where drawings have behaviors. A bird could fly, a car could be driven, and a creature could explore on its own.

The original phase ideas were automatic walking, jumping, and dancing, then keyboard control, webcam motion control, drawn objects with physics, a persistent multiplayer world, and autonomous doodles. These are ideas to evaluate after the first milestone, which is a shared town for a live event.

## Event experience

1. An organizer creates a new DoodleVerse project for each event.
2. Anyone with the event QR code can open the drawing page, draw a character freehand on their phone, and give it a name. The artwork and name stay in the browser until they tap **Submit**.
3. The proposed AI moderation flow checks the artwork and character name, holds flagged submissions for review, and publishes approved characters to the event.
4. Approved characters appear together in a 2D town. They walk around and interact with one another. The organizer can choose a town theme for the event.
5. The screen automatically zooms in on characters and interactions so the audience can see what they are doing and read their names. The host can also pick a specific character for the camera to follow.
6. The town and its approved characters remain available after the event at the same screen link.

Each event has its own ID, drawing page, and screen. The main host account creates events, and each event keeps its own submissions and camera settings.

| View | Example route | What happens there |
| --- | --- | --- |
| Manage events | `/admin` | The main host signs in and creates events with unique IDs. |
| Drawing page | `/school-fair/doodle` | Participants draw, name, and submit a character. |
| Printable sheet | `/coloring` | Participants print and colour the human template. In the drawing studio, they choose Scan paper and select the four marks in their photo. |
| My characters | `/school-fair/play` | Participants switch between characters saved in this browser, walk around town, and set a dialogue bubble for each character. |
| Event screen | `/school-fair/screen` | A projector or large display shows the shared town with an always-visible join QR and a fullscreen button. |
| Host controls | `/school-fair/admin` | The host signs in, sets the automatic close-up interval, and chooses Auto, Wide, or a character to follow. |

## First milestone

Two attendees can join the same event from separate phones, draw and name their characters, and see both walking and interacting on the shared screen. The camera automatically shows a close-up with their names and activity before returning to a wider view. The host can pick either character to follow and return the screen to automatic mode. The first walk and interaction should work with freehand drawings, including drawings without obvious limbs.

The local prototype supports freehand cutouts and a jointed human template. Props outside the outline move with the nearest body part or the part they touch. SQLite stores the admin credentials, camera settings, submissions, and review decisions. The host can review flagged drawings before they reach the projector. The projector and host pages receive live updates over Server-Sent Events. [Local testing instructions](README.md)

Scans use the same human rig and moderation flow as on-screen drawings. The play view includes approved residents from the event stream. It saves each device’s characters and dialogue in IndexedDB. Movement, dialogue, and previews of pending drawings stay in that browser. The projector keeps its own autonomous animation and displays approved drawings.

## Proposed first version and stack

- **App** — Keep the repository's installed Next.js 16.5.3 and use its App Router for the drawing page, town screen, and organizer tools. A separate Cloudflare Worker can handle the backend while the Next.js deployment path remains open.
- **Drawing** — Use Canvas 2D for the mobile editor. On submit, export a transparent image cropped to the artwork, with a bounded size. Keep the draft on the device until the upload succeeds so the attendee can retry if the venue connection drops.
- **Town** — Animate each full doodle as a cutout with a step-like bob, a slight tilt, and turns along walkable paths. When two doodles meet, they can pause, face each other, react, and carry on. Independent swinging limbs would require identifying separate parts or having the participant mark attachment points. Try the whole-cutout movement with real doodles before committing to a rigging workflow.
- **Projector camera** — Start in automatic mode with a wide town view. Briefly follow a new arrival, frame a pair when they interact, or spotlight an active character during a quiet stretch. Show names during close-ups and ease back to the wide view while the town keeps moving. Give the host a searchable list of approved characters to select from. A manual selection takes priority until the host resumes automatic mode or the selected character becomes unavailable. Offer a wide-view hold as an additional host control.
- **Themes** — Start with built-in towns the organizer can select per event. A theme defines the scenery, walkable paths, and places where characters can meet.
- **Storage** — Use D1 for event records, selected themes, character names, and submission and moderation states. Use private R2 storage for the image files. Serve only approved characters through the event screen. [D1](https://developers.cloudflare.com/d1/) · [R2](https://developers.cloudflare.com/r2/)
- **Moderation** — Use Cloudflare Queues to check images and character names after upload and buffer bursts of event submissions. Publish low-risk results automatically once the screening policy is tested on representative doodles and names. Hold flagged, uncertain, and failed checks for review. Give the organizer approve, reject, and remove controls. [Cloudflare Queues](https://developers.cloudflare.com/queues/)
- **Screen updates** — Keep animation running in the display browser. Start with the screen asking for new approvals every few seconds. Use a [Durable Object with WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) per event if polling proves too slow or a large audience watches online and needs push updates.
- **Scale** — Drawing itself generates no server traffic. Test the peak rate of submissions, moderation turnaround, and how many doodles the projector browser can render smoothly. Keep all approved drawings attached to the event and rotate characters through the town when the scene is crowded, if rotation is acceptable.

## Automatic rigging experiment

The recommended experiment is to take one freehand humanoid drawn on the canvas, estimate its joints, and apply one walking loop. Try it across several deliberately different drawings and record when the motion reads clearly, when joints need correction, and when the artwork distorts. Use a whole-cutout animation when the rig is unusable. A photo-upload experiment would also need to isolate the doodle from the page.

Meta's Animated Drawings is a reference for human-figure detection, segmentation, pose estimation, and retargeting. Segment Anything can supply image masks. Joint locations, skeleton structure, and believable deformation still need to be evaluated. A humanoid walk is the first test. Birds, cars, and other forms may require their own controls and movement rules. [Animated Drawings paper](https://arxiv.org/abs/2303.12741) · [Segment Anything](https://github.com/facebookresearch/segment-anything)

The original stack named Fabric.js or Canvas API for drawing, SAM for segmentation, a vision-language model for anatomy, custom skeleton generation, PixiJS or custom mesh deformation for animation, Matter.js for physics, MediaPipe for webcam motion capture, and WebSockets or Durable Objects for multiplayer. These are untested candidates. Pick a rigging approach once the first experiment shows which parts of the pipeline need a model or a library.

## Questions for the next round

Reply here by number or fill in the answers below. “Yes” accepts the recommendation, and “undecided” is fine. A description of a real first event is enough to ground the discussion.

### 1. How should a freehand doodle walk and interact?

**Recommendation** — Start with a whole-cutout walk. Give characters a distinct reaction when they meet, such as turning to face each other and doing a small hop. Decide whether independently swinging limbs are essential for the first event. If they are, we need to decide whether attendees can spend a few extra seconds marking joints.

**Your answer**

### 2. How should organizers choose a town?

**Recommendation** — Offer a small set of built-in themes first. Say if the first event needs its own scenery or branding.

**Your answer**

### 3. Who handles flagged drawings, and who can watch?

**Recommendation** — Let the organizer handle flagged drawings and remove anything that slips through. Decide whether the screen link is for the projector, shareable with anyone who has the link, or publicly listed. QR-code access to draw is already agreed.

**Your answer**

### 4. How should the town behave when it fills up or the event closes?

**Recommendation** — Keep the town running at the same link with all approved drawings eligible to reappear. Rotate them through the scene as it fills, and give the organizer a way to close submissions while keeping the screen open. Say if every approved doodle must be visible at the same time.

**Your answer**

### 5. What does the first real event look like?

**Recommendation** — Assume phones for drawing and a laptop browser for projection. For a first capacity target, estimate how many people may hit **Submit** in the busiest minute, how many screens might be open, and how long the audience can wait for an approved doodle to appear. Note any constraints from the venue internet or deadline.

**Your answer**
