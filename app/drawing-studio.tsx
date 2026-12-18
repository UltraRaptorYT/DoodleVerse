"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState, type FormEvent, type PointerEvent } from "react";
import { eventTitle, maxImageSide, maxNameLength } from "./events";
import { JoinButton } from "./join-button";
import { Header, Icon } from "./ui";

const canvasWidth = maxImageSide;
const canvasHeight = 420;

const colors = [
  ["Ink", "#2b263f"], ["Violet", "#8061cf"], ["Rose", "#ed7791"],
  ["Orange", "#f1a15b"], ["Leaf", "#5e956b"], ["Blue", "#509ac3"],
] as const;

type Point = { x: number; y: number };
type Stroke = { points: Point[]; size: number; color: string; erase: boolean };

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

export function DrawingStudio({ event }: { event: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const active = useRef<{ id: number; stroke: Stroke } | null>(null);
  const [history, setHistory] = useState<Stroke[][]>([[]]);
  const [step, setStep] = useState(0);
  const [color, setColor] = useState<string>(colors[0][1]);
  const [size, setSize] = useState(8);
  const [erase, setErase] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const strokes = history[step];
  const screenHref = "/events/" + event + "/screen";

  function redraw(next: Stroke[]) {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, canvasWidth, canvasHeight);
    for (const stroke of next) {
      for (let i = 0; i < stroke.points.length; i++) {
        paint(context, stroke, stroke.points[Math.max(0, i - 1)], stroke.points[i]);
      }
    }
  }

  function commit(next: Stroke[]) {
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
    commit([...strokes, stroke]);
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
      setMessage({ text: "Give your character a name first.", error: true });
      return;
    }
    const image = exportCharacter(canvas.current);
    if (!image) {
      setMessage({ text: "Draw something on the paper first.", error: true });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/events/" + event + "/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmedName, image }),
      });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        throw new Error(error?.error ?? "Couldn't send your doodle. Your drawing is still here.");
      }
      redraw([]);
      setHistory([[]]);
      setStep(0);
      setName("");
      setMessage({ text: trimmedName + " is on the way to town!", error: false });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Couldn't send your doodle. Try again.", error: true });
    } finally {
      setBusy(false);
    }
  }

  const controlsLocked = drawing || busy;

  return (
    <>
      <Header>
        <JoinButton event={event} />
        <Link href={screenHref} className="button secondary"><Icon name="screen" /> <span>Town screen</span></Link>
      </Header>
      <main className="studio page-shell">
        <section className="intro">
          <div className="event-label"><span className="status-dot" /> {eventTitle(event)}</div>
          <h1>Draw something.<br /><em>Give it life.</em></h1>
          <p>Sketch a character, give it a name, and send it into the town to meet everyone else’s doodles.</p>
          <Image className="intro-mascot" src="/town/poppy.png" alt="" width={116} height={120} loading="eager" unoptimized />
          <span className="intro-spark" aria-hidden="true"><Icon name="spark" size={25} /></span>
        </section>

        <div className="studio-grid">
          <form className="card editor-card" onSubmit={submit} aria-busy={busy}>
            <div className="card-heading">
              <div><h2>Drawing board</h2><p>Draw freehand with a finger, mouse, or pen.</p></div>
              <button className="button clear-button" type="button" disabled={!strokes.length || controlsLocked} onClick={() => {
                commit([]);
                redraw([]);
                setMessage(null);
              }}><Icon name="trash" size={17} /> Clear</button>
            </div>

            <div className="toolbar" aria-label="Drawing tools">
              <div className="tool-group">
                <button className="icon-button tool" type="button" aria-pressed={!erase} disabled={controlsLocked} title="Draw" aria-label="Draw" onClick={() => setErase(false)}><Icon name="pen" /></button>
                <button className="icon-button tool" type="button" aria-pressed={erase} disabled={controlsLocked} title="Eraser" aria-label="Eraser" onClick={() => setErase(true)}><Icon name="eraser" /></button>
              </div>
              <div className="palette" aria-label="Ink color">
                {colors.map(([label, value]) => (
                  <button className="swatch" style={{ "--ink": value } as React.CSSProperties} type="button" key={value}
                    title={label} aria-label={label} aria-pressed={color === value && !erase} disabled={controlsLocked}
                    onClick={() => { setColor(value); setErase(false); }}>
                    <span />
                  </button>
                ))}
              </div>
              <label className="brush-size">
                <span>Size</span><input type="range" min={2} max={26} value={size} disabled={controlsLocked} onChange={(event) => setSize(Number(event.target.value))} />
              </label>
              <div className="tool-group history">
                <button className="icon-button" type="button" title="Undo" aria-label="Undo" disabled={step === 0 || controlsLocked} onClick={() => navigateHistory(-1)}><Icon name="undo" /></button>
                <button className="icon-button" type="button" title="Redo" aria-label="Redo" disabled={step === history.length - 1 || controlsLocked} onClick={() => navigateHistory(1)}><Icon name="redo" /></button>
              </div>
            </div>

            <div className="paper">
              {!strokes.length && !drawing && (
                <div className="canvas-hint" aria-hidden="true">
                  <Icon name="pen" size={29} /><span>Start doodling here</span>
                </div>
              )}
              <canvas ref={canvas} width={canvasWidth} height={canvasHeight} aria-label="Freehand drawing canvas"
                onPointerDown={begin} onPointerMove={move} onPointerUp={finish}
                onPointerCancel={finish} onLostPointerCapture={finish} />
            </div>

            <div className="submit-row">
              <label htmlFor="character-name">Character name
                <input id="character-name" placeholder="e.g. Captain Scribble" value={name} maxLength={maxNameLength} disabled={busy} onChange={(event) => setName(event.target.value)} />
              </label>
              <button className="button primary" type="submit" disabled={controlsLocked}>
                <Icon name="spark" /> {busy ? "Sending…" : "Send to town"}
              </button>
            </div>
            {message && <p className={message.error ? "feedback error" : "feedback"} role={message.error ? "alert" : "status"}>
              {message.text} {!message.error && <Link href={screenHref}>See the town <Icon name="external" size={14} /></Link>}
            </p>}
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
