"use client";

import Image from "next/image";
import { useRef, useState, type MouseEvent } from "react";
import { drawingHeight, maxImageBytes, maxImageSide } from "./events";
import { exportHumanoid } from "./humanoid-rig";
import { straightenScan, type ScanPoint } from "./paper-scan";

const cornerNames = ["top left", "top right", "bottom right", "bottom left"];

export function ScanBoard({ image, setImage, disabled }: { image: string; setImage: (image: string) => void; disabled: boolean }) {
  const photo = useRef<HTMLCanvasElement>(null);
  const [corners, setCorners] = useState<ScanPoint[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const count = corners.length;

  async function load(file: File | undefined) {
    if (!file || !photo.current) return;
    const canvas = photo.current;
    const url = URL.createObjectURL(file);
    setLoading(true);
    setError("");
    try {
      const source = new window.Image();
      source.src = url;
      await source.decode();
      const ratio = Math.min(1, 1600 / Math.max(source.naturalWidth, source.naturalHeight));
      canvas.width = Math.max(1, Math.round(source.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(source.naturalHeight * ratio));
      canvas.getContext("2d")?.drawImage(source, 0, 0, canvas.width, canvas.height);
      setCorners([]);
      setLoaded(true);
      setImage("");
    } catch {
      setError("Couldn’t open that photo. Try a JPG, PNG, or an image from your camera.");
    } finally {
      URL.revokeObjectURL(url);
      setLoading(false);
    }
  }

  function mark(event: MouseEvent<HTMLCanvasElement>) {
    if (loading || disabled || count === 4) return;
    const canvas = event.currentTarget;
    const bounds = canvas.getBoundingClientRect();
    const next = [...corners, { x: (event.clientX - bounds.left) / bounds.width, y: (event.clientY - bounds.top) / bounds.height }];
    setCorners(next);
    if (next.length < 4) return;
    const output = document.createElement("canvas");
    output.width = maxImageSide;
    output.height = drawingHeight;
    if (!straightenScan(canvas, next.map(({ x, y }) => ({ x: x * canvas.width, y: y * canvas.height })), output)) {
      setError("Those corners didn’t line up. Clear the marks and tap them again in order.");
      return;
    }
    let drawing = exportHumanoid(output);
    if (drawing && drawing.length > Math.ceil(maxImageBytes / 3) * 4) {
      const smaller = document.createElement("canvas");
      smaller.width = maxImageSide / 2;
      smaller.height = drawingHeight / 2;
      smaller.getContext("2d")?.drawImage(output, 0, 0, smaller.width, smaller.height);
      const context = output.getContext("2d");
      if (context) {
        context.clearRect(0, 0, output.width, output.height);
        context.imageSmoothingEnabled = false;
        context.drawImage(smaller, 0, 0, output.width, output.height);
        drawing = exportHumanoid(output);
      }
    }
    if (!drawing || drawing.length > Math.ceil(maxImageBytes / 3) * 4) {
      setError("Couldn’t extract the drawing. Try a clearer photo with the full sheet in view.");
      return;
    }
    setError("");
    setImage(drawing);
  }

  return (
    <section className="scan-board" aria-label="Scan a colouring sheet">
      <div className="scan-actions">
        <a className="button secondary" href="/coloring" target="_blank" rel="noreferrer">Open printable sheet</a>
        <label className="scan-file">{loading ? "Opening photo…" : "Take or choose a photo"}
          <input type="file" accept="image/*" disabled={disabled || loading} onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            void load(file);
          }} />
        </label>
      </div>
      {!loaded && !image && <p>Keep all four corner marks visible in the photo.</p>}
      {loaded && !image && <p role="status">{count < 4 ? `Tap the ${cornerNames[count]} mark (${count + 1} of 4).` : "Check the four alignment marks."}</p>}
      <div className="scan-media" hidden={!loaded && !image}>
        <div className="scan-frame" hidden={!loaded || !!image}>
          <canvas className="scan-photo" ref={photo} aria-label="Sheet photo for selecting four alignment marks" onClick={mark} />
          {corners.map(({ x, y }, index) => (
            <span key={index} className="scan-mark" aria-hidden="true"
              style={{ left: `${x * 100}%`, top: `${y * 100}%` }}>{index + 1}</span>
          ))}
        </div>
        {image && <Image className="scan-result" src={image} alt="Straightened character scan" width={maxImageSide} height={drawingHeight} unoptimized />}
      </div>
      {loaded && count > 0 && <button type="button" className="button secondary" disabled={disabled} onClick={() => {
        setCorners([]);
        setImage("");
        setError("");
      }}>Adjust corners</button>}
      {error && <p className="feedback error" role="alert">{error}</p>}
    </section>
  );
}
