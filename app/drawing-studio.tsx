"use client";

import Image from "next/image";
import Link from "next/link";
import * as Select from "@radix-ui/react-select";
import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from "react";
import { applyFill, collectFill, type Fill } from "./bucket-fill";
import { drawingHeight, eventTitle, maxImageSide, maxNameLength, type Character } from "./events";
import { drawHumanoidGuide, exportHumanoid } from "./humanoid-rig";
import { saveDeviceCharacter } from "./device-characters";
import { ScanBoard } from "./scan-board";
import { Icon } from "./ui";

const canvasWidth = maxImageSide;
const canvasHeight = drawingHeight;

const palette = [
  ["#003b65", "#2055a5", "#2450d8", "#201db5", "#210868"],
  ["#005775", "#077db0", "#2487ee", "#4569f0", "#5946d7", "#422384"],
  ["#267e7a", "#08aea8", "#35cccc", "#68cffd", "#8f9cf9", "#9b65e9", "#681aac"],
  ["#37903e", "#0fc369", "#56ed99", "#a7f8de", "#bbecff", "#c5afff", "#cc77f4", "#a21ab0"],
  ["#29621e", "#4eb536", "#91ed56", "#c5f99e", "#ffffff", "#ffd6fa", "#f8a0e6", "#e34ccc", "#9e1371"],
  ["#597119", "#a4bb2d", "#d0e859", "#f5f4ab", "#ffe0cb", "#ffacb9", "#f865a7", "#bc2267"],
  ["#74702b", "#bfa833", "#f7d64a", "#ffd291", "#ff9b83", "#fa595f", "#b51e39"],
  ["#89713a", "#d79a21", "#f9a32a", "#ee7335", "#e3442e", "#9e1c22"],
  ["#65401c", "#a4551d", "#b84a20", "#9e3021", "#731a1b"],
] as const;
const neutrals = ["#2b263f", "#55515b", "#8d8792", "#bbb6bf", "#e5e0e6"] as const;
const modes = { freehand: "Freehand", human: "Human template", scan: "Scan paper" };
const isDrawingMode = (value: string): value is keyof typeof modes => Object.hasOwn(modes, value);

type Point = { x: number; y: number };
type Stroke = { points: Point[]; size: number; color: string; erase: boolean };
type DrawingEdit = Stroke | Fill;
type Feedback = { error: string } | { character: Character; status: string; savedOnDevice: boolean; controlsAvailable: boolean };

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

export function DrawingStudio({ event, title = eventTitle(event) }: { event: string; title?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const guide = useRef<HTMLCanvasElement>(null);
  const active = useRef<{ id: number; stroke: Stroke } | null>(null);
  const previewTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [history, setHistory] = useState<DrawingEdit[][]>([[]]);
  const [step, setStep] = useState(0);
  const [color, setColor] = useState<string>(neutrals[0]);
  const [size, setSize] = useState(8);
  const [tool, setTool] = useState<"draw" | "erase" | "fill">("draw");
  const [mode, setMode] = useState<keyof typeof modes>("freehand");
  const [scan, setScan] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [preview, setPreview] = useState(false);
  const [message, setMessage] = useState<Feedback | null>(null);
  const edits = history[step];
  const template = mode === "human";
  const brushDiameter = tool === "erase" ? size * 2 : size * 3 / 8;

  useEffect(() => {
    const context = guide.current?.getContext("2d");
    if (template && context) drawHumanoidGuide(context);
  }, [template]);

  useEffect(() => () => clearTimeout(previewTimer.current), []);

  function previewTool() {
    clearTimeout(previewTimer.current);
    setPreview(true);
    previewTimer.current = setTimeout(() => setPreview(false), 850);
  }

  function selectTool(next: typeof tool) {
    setTool(next);
    previewTool();
  }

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
    setPreview(false);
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
    const stroke = { points: [point], color, size: brushDiameter, erase };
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
      const { id, name: savedName, status, landmarks, controlToken }: Pick<Character, "id" | "name" | "landmarks"> & { status: string; controlToken?: string } = await response.json();
      const character: Character = { id, name: savedName, image, rig, landmarks };
      const savedOnDevice = await saveDeviceCharacter(event, { ...character, status, controlToken }).then(() => true, () => false);
      if (mode === "scan") setScan("");
      else {
        redraw([]);
        setHistory([[]]);
        setStep(0);
      }
      setName("");
      setMessage({ character, status, savedOnDevice, controlsAvailable: !!controlToken });
    } catch (error) {
      setMessage({ error: error instanceof Error ? error.message : "Couldn't send your doodle. Try again." });
    } finally {
      setBusy(false);
    }
  }

  const controlsLocked = drawing || busy;

  return (
    <main className="studio page-shell">
      <form className="card editor-card" onSubmit={submit} aria-busy={busy} aria-labelledby="drawing-title">
        <div className="card-heading">
          <Select.Root value={mode} disabled={controlsLocked} onValueChange={(value) => {
            if (isDrawingMode(value)) setMode(value);
          }}>
            <Select.Trigger className="icon-button secondary" aria-label={`Drawing mode, ${modes[mode]}`} title="Drawing mode">
              <Icon name="menu" size={21} />
            </Select.Trigger>
            <Select.Portal>
              <Select.Content className="ink-menu mode-menu" position="popper" align="start" sideOffset={6} collisionPadding={8}>
                <Select.Viewport className="ink-options">
                  {Object.entries(modes).map(([value, label]) => <Select.Item className="ink-option" key={value} value={value}>
                    <Select.ItemText>{label}</Select.ItemText>
                    <Select.ItemIndicator className="ink-selected"><Icon name="check" size={16} /></Select.ItemIndicator>
                  </Select.Item>)}
                </Select.Viewport>
              </Select.Content>
            </Select.Portal>
          </Select.Root>
          <div className="studio-heading"><p className="studio-event" title={title}>{title}</p><h1 id="drawing-title">Drawing board</h1></div>
          <Link className="button secondary studio-characters" href={`/${event}/play`}>My characters</Link>
        </div>

        <div className="editor-workspace">
          {mode === "scan" && <ScanBoard image={scan} setImage={(image) => { setScan(image); setMessage(null); }} disabled={busy} />}
          <div className="draw-board" hidden={mode === "scan"}>
            <div className="toolbar" aria-label="Drawing tools">
              <div className="tool-group">
                <button className="icon-button tool" type="button" aria-pressed={tool === "draw"} disabled={controlsLocked} title="Draw" aria-label="Draw" onClick={() => selectTool("draw")}><Icon name="pen" /></button>
                <button className="icon-button tool" type="button" aria-pressed={tool === "fill"} disabled={controlsLocked} title="Paint bucket" aria-label="Paint bucket" onClick={() => selectTool("fill")}><Icon name="bucket" paint={color} /></button>
                <button className="icon-button tool" type="button" aria-pressed={tool === "erase"} disabled={controlsLocked} title="Eraser" aria-label="Eraser" onClick={() => selectTool("erase")}><Icon name="eraser" /></button>
              </div>
              <div className="tool-group history">
                <button className="icon-button" type="button" title="Undo" aria-label="Undo" disabled={step === 0 || controlsLocked} onClick={() => navigateHistory(-1)}><Icon name="undo" /></button>
                <button className="icon-button" type="button" title="Redo" aria-label="Redo" disabled={step === history.length - 1 || controlsLocked} onClick={() => navigateHistory(1)}><Icon name="redo" /></button>
              </div>
              <div className="drawing-options">
                <Select.Root value={color} disabled={controlsLocked} onValueChange={(value) => {
                  setColor(value);
                  if (tool === "erase") setTool("draw");
                  previewTool();
                }}>
                  <Select.Trigger className="ink-trigger" aria-label={`Color, ${color}`}>
                    <span className="ink-label"><span className="ink-swatch" style={{ backgroundColor: color }} aria-hidden="true" />Color</span>
                    <Select.Icon asChild><Icon name="chevronDown" size={15} /></Select.Icon>
                  </Select.Trigger>
                  <Select.Portal>
                    <Select.Content className="ink-menu honeycomb-menu" position="popper" align="start" sideOffset={6} collisionPadding={8}>
                      <Select.ScrollUpButton className="ink-scroll up"><Icon name="chevronDown" size={15} /></Select.ScrollUpButton>
                      <Select.Viewport className="honeycomb">
                        {[...palette, neutrals].map((row) => <div className="honeycomb-row" key={row[0]}>
                          {row.map((value) => <Select.Item className="honeycomb-cell" key={value} value={value} style={{ backgroundColor: value }}>
                            <Select.ItemText><span className="sr-only">{value}</span></Select.ItemText>
                              <Select.ItemIndicator className="honeycomb-check"><Icon name="check" size={14} /></Select.ItemIndicator>
                          </Select.Item>)}
                        </div>)}
                      </Select.Viewport>
                      <Select.ScrollDownButton className="ink-scroll"><Icon name="chevronDown" size={15} /></Select.ScrollDownButton>
                    </Select.Content>
                  </Select.Portal>
                </Select.Root>
                <label className="brush-size">
                  <span>Size</span>
                  <input type="range" min={2} max={26} value={size} disabled={controlsLocked || tool === "fill"} onChange={(event) => {
                    setSize(Number(event.target.value));
                    previewTool();
                  }} />
                  <span className="brush-value" aria-hidden="true">{size}</span>
                </label>
                <button className="icon-button" type="button" title="Clear drawing" aria-label="Clear drawing" disabled={!edits.length || controlsLocked} onClick={() => {
                  commit([]);
                  redraw([]);
                  setMessage(null);
                }}><Icon name="trash" size={17} /></button>
              </div>
            </div>

            <div className="drawing-area">
              <div className="paper">
                {template && <canvas className="template-guide" ref={guide} width={canvasWidth} height={canvasHeight} aria-hidden="true" />}
                {!template && !edits.length && !drawing && !preview && (
                  <div className="canvas-hint" aria-hidden="true">
                    <Icon name="pen" size={29} /><span>Start doodling here</span>
                  </div>
                )}
                <canvas ref={canvas} width={canvasWidth} height={canvasHeight} aria-label="Freehand drawing canvas"
                  onPointerDown={begin} onPointerMove={move} onPointerUp={finish}
                  onPointerCancel={finish} onLostPointerCapture={finish} />
                {preview && (
                  <div className="drawing-preview" aria-hidden="true">
                    {tool === "fill" ? <span className="bucket-preview"><Icon name="bucket" size={37} paint={color} /></span>
                      : <span className="brush-preview" style={{ width: `${brushDiameter / canvasWidth * 100}%`, background: tool === "erase" ? "transparent" : color }} />}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="submit-row">
          <label htmlFor="character-name">Character name
            <input id="character-name" placeholder="e.g. Captain Scribble" value={name} maxLength={maxNameLength} disabled={busy} onChange={(event) => setName(event.target.value)} />
          </label>
          <button className="button primary" type="submit" disabled={controlsLocked}>
            <Icon name="send" /> {busy ? "Submitting…" : "Send to town"}
          </button>
        </div>
        {message && "error" in message && <p className="feedback error" role="alert">{message.error}</p>}
        {message && "character" in message && (
          <div className="arrival-confirmation" data-status={message.status}>
            <Image className="arrival-thumbnail" src={message.character.image} alt="" width={58} height={58} unoptimized />
            <div className="arrival-copy" role="status">
              <strong>{message.status === "approved" ? `${message.character.name} is in town!`
                : message.status === "rejected" ? `${message.character.name} wasn’t added to town.` : "Pending host approval"}</strong>
              {(message.status === "review" || message.status === "pending") && <small>{message.character.name} will appear in town once the host approves it.</small>}
              {!message.savedOnDevice && <small>Your browser couldn’t save a local copy.</small>}
              {message.savedOnDevice && !message.controlsAvailable && <small>The town accepted the drawing without enabling movement controls.</small>}
              {message.savedOnDevice && <small><Link href={`/${event}/play?character=${encodeURIComponent(message.character.id)}`}>Open my character</Link></small>}
            </div>
          </div>
        )}
      </form>
    </main>
  );
}
