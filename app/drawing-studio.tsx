"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from "react";
import { applyFill, collectFill, type Fill } from "./bucket-fill";
import { drawingHeight, eventTitle, maxImageSide, maxNameLength, type Character } from "./events";
import { drawHumanoidGuide, exportHumanoid } from "./humanoid-rig";
import { saveDeviceCharacter } from "./device-characters";
import { JoinButton } from "./join-button";
import { ScanBoard } from "./scan-board";
import { Header, Icon } from "./ui";

const canvasWidth = maxImageSide;
const canvasHeight = drawingHeight;

const colors = [
  ["Ink", "#2b263f"], ["Grey", "#8d8792"], ["White", "#ffffff"],
  ["Red", "#db404d"], ["Orange", "#f1a15b"], ["Yellow", "#f3ce55"], ["Peach", "#ffc1a1"],
  ["Leaf", "#5e956b"], ["Mint", "#69c8a3"], ["Teal", "#237f7f"], ["Blue", "#509ac3"], ["Navy", "#334d8e"],
  ["Violet", "#8061cf"], ["Lavender", "#b69bea"], ["Rose", "#ed7791"], ["Brown", "#835540"],
] as const;

type Point = { x: number; y: number };
type Stroke = { points: Point[]; size: number; color: string; erase: boolean };
type DrawingEdit = Stroke | Fill;
type Feedback = { error: string } | { character: Character; status: string; savedOnDevice: boolean };

function paint(context: CanvasRenderingContext2D, stroke: Stroke, from: Point, to: Point) {
  context.globalCompositeOperation = stroke.erase ? "destination-out" : "source-over";
  context.strokeStyle = stroke.color;
  context.lineWidth = stroke.size;
  context.lineCap = "round";
  context.beginPath();
  context.moveTo(from.x, from.y);
  context.lineTo(to.x + (to.x === from.x && to.y === from.y ? 0.01 : 0), to.y);
  context.stroke();
}

function exportCharacter(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d");
  if (!context) return null;
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  let left = canvas.width;
  let right = -1;
  let top = canvas.height;
  let bottom = -1;

  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      if (pixels[(y * canvas.width + x) * 4 + 3] === 0) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }

  if (right < left) return null;

  const artwork = document.createElement("canvas");
  artwork.width = Math.min(maxImageSide, right - left + 17);
  artwork.height = bottom - top + 17;
  const inset = Math.floor((artwork.width - (right - left + 1)) / 2);
  artwork.getContext("2d")?.drawImage(canvas, left, top, right - left + 1, bottom - top + 1, inset, 8, right - left + 1, bottom - top + 1);
  return artwork.toDataURL("image/png");
}

export function DrawingStudio({ event, title = eventTitle(event), joinOrigin }: { event: string; title?: string; joinOrigin?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const guide = useRef<HTMLCanvasElement>(null);
  const confirmation = useRef<HTMLDivElement>(null);
  const active = useRef<{ id: number; stroke: Stroke } | null>(null);
  const [history, setHistory] = useState<DrawingEdit[][]>([[]]);
  const [step, setStep] = useState(0);
  const [color, setColor] = useState<string>(colors[0][1]);
  const [size, setSize] = useState(8);
  const [tool, setTool] = useState<"draw" | "erase" | "fill">("draw");
  const [mode, setMode] = useState<"freehand" | "human" | "scan">("freehand");
  const [scan, setScan] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [message, setMessage] = useState<Feedback | null>(null);
  const edits = history[step];
  const screenHref = "/" + event + "/screen";
  const playHref = "/" + event + "/play";
  const template = mode === "human";

  useEffect(() => {
    if (message && "character" in message) confirmation.current?.scrollIntoView({ block: "nearest" });
  }, [message]);

  useEffect(() => {
    const context = guide.current?.getContext("2d");
    if (template && context) drawHumanoidGuide(context);
  }, [template]);

  function redraw(next: DrawingEdit[]) {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, canvasWidth, canvasHeight);
    for (const edit of next) {
      if ("spans" in edit) applyFill(context, edit);
      else for (let i = 0; i < edit.points.length; i++) {
        paint(context, edit, edit.points[Math.max(0, i - 1)], edit.points[i]);
      }
    }
  }

  function commit(next: DrawingEdit[]) {
    setHistory([...history.slice(0, step + 1), next]);
    setStep(step + 1);
  }

  function position(event: PointerEvent<HTMLCanvasElement>): Point {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * canvasWidth / bounds.width,
      y: (event.clientY - bounds.top) * canvasHeight / bounds.height,
    };
  }

  function begin(event: PointerEvent<HTMLCanvasElement>) {
    if (busy || active.current || event.button !== 0) return;
    const context = event.currentTarget.getContext("2d");
    if (!context) return;
    const point = position(event);
    if (tool === "fill") {
      const fill = collectFill(event.currentTarget, point.x, point.y, color, guide.current);
      if (fill) {
        applyFill(context, fill);
        commit([...edits, fill]);
        setMessage(null);
      }
      return;
    }
    const erase = tool === "erase";
    const stroke = { points: [point], color, size: erase ? size * 2 : size, erase };
    event.currentTarget.setPointerCapture(event.pointerId);
    active.current = { id: event.pointerId, stroke };
    setDrawing(true);
    setMessage(null);
    paint(context, stroke, point, point);
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const current = active.current;
    const context = event.currentTarget.getContext("2d");
    if (!current || current.id !== event.pointerId || !context) return;
    const { stroke } = current;
    const point = position(event);
    paint(context, stroke, stroke.points[stroke.points.length - 1], point);
    stroke.points.push(point);
  }

  function finish(event: PointerEvent<HTMLCanvasElement>) {
    if (active.current?.id !== event.pointerId) return;
    const { stroke } = active.current;
    active.current = null;
    setDrawing(false);
    commit([...edits, stroke]);
  }

  function navigateHistory(offset: number) {
    setStep(step + offset);
    redraw(history[step + offset]);
    setMessage(null);
  }

  async function submit(eventObject: FormEvent<HTMLFormElement>) {
    eventObject.preventDefault();
    if (!canvas.current || active.current || busy) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setMessage({ error: "Give your character a name first." });
      return;
    }
    const image = mode === "scan" ? scan : template ? exportHumanoid(canvas.current) : exportCharacter(canvas.current);
    if (!image) {
      setMessage({ error: mode === "scan" ? "Scan your colouring sheet first." : "Draw something on the paper first." });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const rig = mode === "freehand" ? undefined : "humanoid";
      const response = await fetch("/api/events/" + event + "/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmedName, image, rig }),
      });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        throw new Error(error?.error ?? "Couldn't send your doodle. Your drawing is still here.");
      }
      const { id, name: savedName, status, landmarks }: Pick<Character, "id" | "name" | "landmarks"> & { status: string } = await response.json();
      const character: Character = { id, name: savedName, image, rig, landmarks };
      const savedOnDevice = await saveDeviceCharacter(event, character).then(() => true, () => false);
      if (mode === "scan") setScan("");
      else {
        redraw([]);
        setHistory([[]]);
        setStep(0);
      }
      setName("");
      setMessage({ character, status, savedOnDevice });
    } catch (error) {
      setMessage({ error: error instanceof Error ? error.message : "Couldn't send your doodle. Try again." });
    } finally {
      setBusy(false);
    }
  }

  const controlsLocked = drawing || busy;

  return (
    <>
      <Header>
        <JoinButton event={event} joinOrigin={joinOrigin} />
        <Link href={screenHref} className="button secondary"><Icon name="screen" /> <span>Town screen</span></Link>
      </Header>
      <main className="studio page-shell">
        <section className="intro">
          <div className="event-label"><span className="status-dot" /> {title}</div>
          <h1>Draw something.<br /><em>Give it life.</em></h1>
          <p>Sketch a character, give it a name, and send it into the town to meet everyone else’s doodles.</p>
          <Link href={playHref} className="button secondary studio-play-link"><Icon name="play" size={17} /> My characters</Link>
          <Image className="intro-mascot" src="/town/poppy.png" alt="" width={116} height={120} loading="eager" unoptimized />
          <span className="intro-spark" aria-hidden="true"><Icon name="spark" size={25} /></span>
        </section>

        <div className="studio-grid">
          <form className="card editor-card" onSubmit={submit} aria-busy={busy}>
            <div className="card-heading">
              <div><h2>Drawing board</h2><p>Draw freehand with a finger, mouse, or pen.</p></div>
              {mode !== "scan" && <button className="button clear-button" type="button" disabled={!edits.length || controlsLocked} onClick={() => {
                commit([]);
                redraw([]);
                setMessage(null);
              }}><Icon name="trash" size={17} /> Clear</button>}
            </div>

            <div className="template-selector">
              <div className="template-options" role="group" aria-label="Drawing style">
                <button className="button mode" type="button" aria-pressed={mode === "freehand"} disabled={controlsLocked} onClick={() => setMode("freehand")}>Freehand</button>
                <button className="button mode" type="button" aria-pressed={template} disabled={controlsLocked} onClick={() => setMode("human")}>Human template</button>
                <button className="button mode" type="button" aria-pressed={mode === "scan"} disabled={controlsLocked} onClick={() => setMode("scan")}>Scan paper</button>
              </div>
              {template && <p>Draw on or around the outline. Hats, clothes, and props move with the nearest body part.</p>}
            </div>

            {mode === "scan" && <ScanBoard image={scan} setImage={(image) => { setScan(image); setMessage(null); }} disabled={busy} />}
            <div hidden={mode === "scan"}>
            <div className="toolbar" aria-label="Drawing tools">
              <div className="tool-group">
                <button className="icon-button tool" type="button" aria-pressed={tool === "draw"} disabled={controlsLocked} title="Draw" aria-label="Draw" onClick={() => setTool("draw")}><Icon name="pen" /></button>
                <button className="icon-button tool" type="button" aria-pressed={tool === "fill"} disabled={controlsLocked} title="Paint bucket" aria-label="Paint bucket" onClick={() => setTool("fill")}><Icon name="bucket" /></button>
                <button className="icon-button tool" type="button" aria-pressed={tool === "erase"} disabled={controlsLocked} title="Eraser" aria-label="Eraser" onClick={() => setTool("erase")}><Icon name="eraser" /></button>
              </div>
              <label className="brush-size">
                <span>Size</span><input type="range" min={2} max={26} value={size} disabled={controlsLocked || tool === "fill"} onChange={(event) => setSize(Number(event.target.value))} />
              </label>
              <div className="tool-group history">
                <button className="icon-button" type="button" title="Undo" aria-label="Undo" disabled={step === 0 || controlsLocked} onClick={() => navigateHistory(-1)}><Icon name="undo" /></button>
                <button className="icon-button" type="button" title="Redo" aria-label="Redo" disabled={step === history.length - 1 || controlsLocked} onClick={() => navigateHistory(1)}><Icon name="redo" /></button>
              </div>
              <div className="palette" role="group" aria-label="Ink color">
                {colors.map(([label, value]) => (
                  <button className="swatch" style={{ "--ink": value } as React.CSSProperties} type="button" key={value}
                    title={label} aria-label={label} aria-pressed={color === value && tool !== "erase"} disabled={controlsLocked}
                    onClick={() => { setColor(value); if (tool === "erase") setTool("draw"); }}>
                    <span />
                  </button>
                ))}
              </div>
            </div>

            <div className="paper">
              {template && <canvas className="template-guide" ref={guide} width={canvasWidth} height={canvasHeight} aria-hidden="true" />}
              {!template && !edits.length && !drawing && (
                <div className="canvas-hint" aria-hidden="true">
                  <Icon name="pen" size={29} /><span>Start doodling here</span>
                </div>
              )}
              <canvas ref={canvas} width={canvasWidth} height={canvasHeight} aria-label="Freehand drawing canvas"
                onPointerDown={begin} onPointerMove={move} onPointerUp={finish}
                onPointerCancel={finish} onLostPointerCapture={finish} />
            </div>
            </div>

            <div className="submit-row">
              <label htmlFor="character-name">Character name
                <input id="character-name" placeholder="e.g. Captain Scribble" value={name} maxLength={maxNameLength} disabled={busy} onChange={(event) => setName(event.target.value)} />
              </label>
              <button className="button primary" type="submit" disabled={controlsLocked}>
                <Icon name="spark" /> {busy ? "Sending…" : "Send to town"}
              </button>
            </div>
            {message && "error" in message && <p className="feedback error" role="alert">{message.error}</p>}
            {message && "character" in message && (
              <div className="arrival-confirmation" ref={confirmation}>
                <Image className="arrival-thumbnail" src={message.character.image} alt="" width={58} height={58} unoptimized />
                <div className="arrival-copy" role="status">
                  <strong>{message.character.name} {message.status === "approved" ? "is in town!"
                    : message.status === "rejected" ? "wasn’t added to the town." : "was sent for review."}</strong>
                  {!message.savedOnDevice && <small>Browser storage is unavailable. This character could not be saved to My characters.</small>}
                </div>
                {message.savedOnDevice && (
                  <Link className="button arrival-link" href={playHref + "?character=" + encodeURIComponent(message.character.id)}>
                    Play my character <Icon name="arrow" size={17} />
                  </Link>
                )}
              </div>
            )}
          </form>

          <aside className="studio-sidebar" aria-label="About the town">
            <section className="card town-card">
              <div className="town-preview">
                <Image className="map-preview" src="/town/map.webp" alt="An illustrated town with winding paths and a fountain" fill sizes="(max-width: 800px) 90vw, 320px" loading="eager" unoptimized />
                <Image className="preview-friend poppy" src="/town/poppy.png" alt="" width={61} height={64} loading="eager" unoptimized />
                <Image className="preview-friend bean" src="/town/bean.png" alt="" width={62} height={65} loading="eager" unoptimized />
                <Image className="preview-friend sprout" src="/town/sprout.png" alt="" width={48} height={51} loading="eager" unoptimized />
              </div>
              <div className="town-card-content">
                <h2>A town full of doodles</h2>
                <p>Watch your doodle wander, meet other characters, and get its moment in the spotlight.</p>
                <Link href={screenHref} className="button town-link"><Icon name="screen" /> Open town screen <Icon name="external" size={17} /></Link>
              </div>
            </section>
            <section className="note-card">
              <span className="note-icon"><Icon name="spark" size={20} /></span>
              <div><h2>Anything can be a character</h2><p>A floating blob, a three-eyed cat, or whatever comes out of your pen.</p></div>
            </section>
          </aside>
        </div>
      </main>
      <footer className="site-footer">DoodleVerse <span>·</span> A shared town for your drawings</footer>
    </>
  );
}
