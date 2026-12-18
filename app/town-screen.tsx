"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { eventTitle, townFriends, type Character } from "./events";
import { JoinButton } from "./join-button";
import { playTown, townHeight, townWidth, type CameraMode, type TownControls } from "./town-animation";
import { Header, Icon } from "./ui";

export function TownScreen({ event }: { event: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const projector = useRef<HTMLElement>(null);
  const charactersRef = useRef(townFriends);
  const controls = useRef<TownControls>({ mode: "auto", selected: "", paused: false });
  const [characters, setCharacters] = useState(townFriends);
  const [mode, setMode] = useState<CameraMode>("auto");
  const [selected, setSelected] = useState("");
  const [paused, setPaused] = useState(false);
  const [connected, setConnected] = useState<boolean>();
  const [fullscreenMessage, setFullscreenMessage] = useState("");

  useEffect(() => {
    if (!canvas.current) return;
    return playTown(canvas.current, () => charactersRef.current, () => controls.current);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let etag = "";
    let next: number | undefined;
    const refresh = async () => {
      try {
        const response = await fetch("/api/events/" + event + "/characters", {
          signal: controller.signal,
          cache: "no-store",
          headers: etag ? { "If-None-Match": etag } : undefined,
        });
        if (response.status !== 304) {
          if (!response.ok) throw new Error("Town request failed");
          const submissions: Character[] = await response.json();
          if (controller.signal.aborted) return;
          etag = response.headers.get("ETag") ?? "";
          const updated = [...townFriends, ...submissions];
          charactersRef.current = updated;
          setCharacters(updated);
          const target = controls.current.selected;
          if (target && !updated.some(({ id }) => id === target)) {
            controls.current = { ...controls.current, mode: "auto", selected: "" };
            setMode("auto");
            setSelected("");
          }
        }
        setConnected(true);
      } catch {
        if (!controller.signal.aborted) setConnected(false);
      } finally {
        if (!controller.signal.aborted) next = window.setTimeout(refresh, 2000);
      }
    };
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(next);
    };
  }, [event]);

  function changeCamera(nextMode: CameraMode, nextSelected = "") {
    controls.current = { ...controls.current, mode: nextMode, selected: nextSelected };
    setMode(nextMode);
    setSelected(nextSelected);
  }

  function togglePause() {
    controls.current = { ...controls.current, paused: !paused };
    setPaused(!paused);
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (projector.current?.requestFullscreen) await projector.current.requestFullscreen();
      else throw new Error("Fullscreen unavailable");
      setFullscreenMessage("");
    } catch {
      setFullscreenMessage("Fullscreen isn’t available in this browser.");
    }
  }

  return (
    <>
      <Header>
        <JoinButton event={event} />
        <Link href={"/events/" + event} className="button secondary"><Icon name="pen" /> <span>Draw a doodle</span></Link>
      </Header>
      <main className="screen-page page-shell">
        <div className="screen-heading">
          <div>
            <div className="event-label"><span className="status-dot" /> Event screen</div>
            <h1>{eventTitle(event)}</h1>
            <p>Meet the characters living in this town.</p>
          </div>
          <div className="connection" aria-live="polite">
            <span className="status-dot" data-offline={connected === false} />
            {connected === undefined ? "Connecting" : connected ? "Live updates" : "Reconnecting"}
          </div>
        </div>

        <section className="projector card" ref={projector} aria-label="Town projector">
          <div className="world-frame">
            <canvas ref={canvas} className="world" width={townWidth} height={townHeight} aria-label="Animated town with strolling doodle characters" />
            <div className="world-status"><span className="status-dot" /> {characters.length} {characters.length === 1 ? "character" : "characters"} in town</div>
            {paused && <div className="pause-status">Town paused</div>}
          </div>
          <div className="camera-bar" aria-label="Host camera controls">
            <div className="camera-modes">
              <button type="button" className="button mode" aria-pressed={mode === "auto"} onClick={() => changeCamera("auto")}><Icon name="spark" /> Auto camera</button>
              <button type="button" className="button mode" aria-pressed={mode === "wide"} onClick={() => changeCamera("wide")}><Icon name="expand" /> Wide view</button>
            </div>
            <label className="follow-control"><Icon name="focus" />
              <select aria-label="Follow a character" value={selected} onChange={(eventObject) => {
                const id = eventObject.target.value;
                changeCamera(id ? "follow" : "auto", id);
              }}>
                <option value="">Follow a character</option>
                {[...characters].sort((a, b) => a.name.localeCompare(b.name)).map(({ id, name }) => (
                  <option value={id} key={id}>{name}</option>
                ))}
              </select>
            </label>
            <div className="camera-actions">
              <button type="button" className="icon-button" aria-label={paused ? "Resume town" : "Pause town"} title={paused ? "Resume town" : "Pause town"} onClick={togglePause}><Icon name={paused ? "play" : "pause"} /></button>
              <button type="button" className="icon-button" aria-label="Toggle fullscreen" title="Toggle fullscreen" onClick={toggleFullscreen}><Icon name="screen" /></button>
            </div>
          </div>
        </section>
        <p className="screen-note" role="status">{fullscreenMessage || "Host controls let you spotlight a character or return to the whole town."}</p>
      </main>
    </>
  );
}
