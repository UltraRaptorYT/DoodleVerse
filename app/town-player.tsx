"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent } from "react";
import { listDeviceCharacters, saveDeviceCharacter, type DeviceCharacter } from "./device-characters";
import { townFriends, type Character } from "./events";
import { defaultScreenSettings } from "./screen-settings";
import { playTown, townHeight, townWidth } from "./town-animation";
import type { TownMessage } from "./town-live";
import { Header } from "./ui";

const directions = [
  { name: "Up", arrow: "↑", key: "ArrowUp", x: 0, y: -1 },
  { name: "Left", arrow: "←", key: "ArrowLeft", x: -1, y: 0 },
  { name: "Down", arrow: "↓", key: "ArrowDown", x: 0, y: 1 },
  { name: "Right", arrow: "→", key: "ArrowRight", x: 1, y: 0 },
];

export function TownPlayer({ event, title, initialCharacter }: { event: string; title: string; initialCharacter: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const animation = useRef<ReturnType<typeof playTown>>(null);
  const device = useRef<DeviceCharacter[]>([]);
  const residents = useRef<Character[]>([]);
  const active = useRef({ id: "", dialogue: "" });
  const [roster, setRoster] = useState<DeviceCharacter[]>();
  const [selected, setSelected] = useState("");
  const [dialogue, setDialogue] = useState("");
  const [savedLine, setSavedLine] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [offline, setOffline] = useState(false);
  const studioHref = "/" + event + "/doodle";

  useEffect(() => {
    if (!canvas.current) return;
    active.current = { id: "", dialogue: "" };
    device.current = [];
    residents.current = [];
    const town = playTown(canvas.current, () => ({
      ...defaultScreenSettings, mode: active.current.id ? "follow" : "wide", selected: active.current.id,
    }), () => {}, () => active.current);
    animation.current = town;
    let disposed = false;

    function update() {
      const ownedIds = new Set(device.current.map(({ id }) => id));
      town?.update([...townFriends, ...residents.current.filter(({ id }) => !ownedIds.has(id)), ...device.current], false);
    }

    update();
    void listDeviceCharacters(event).then((characters) => {
      if (disposed) return;
      device.current = characters;
      setRoster(characters);
      const character = characters.find(({ id }) => id === initialCharacter) ?? characters[0];
      active.current = { id: character?.id ?? "", dialogue: character?.dialogue ?? "" };
      setSelected(active.current.id);
      setDialogue(active.current.dialogue);
      setSavedLine(active.current.dialogue);
      update();
    }).catch(() => {
      if (disposed) return;
      setRoster([]);
      setNotice("Couldn’t load characters from this browser.");
    });

    const stream = new EventSource(`/api/events/${event}/live`);
    stream.onmessage = ({ data }: MessageEvent<string>) => {
      const message: TownMessage = JSON.parse(data);
      if (message.type === "snapshot") residents.current = message.characters;
      if (message.type === "character" && !residents.current.some(({ id }) => id === message.character.id)) {
        residents.current = [...residents.current.slice(-29), message.character];
      }
      if (message.type === "snapshot" || message.type === "character") update();
      setOffline(false);
    };
    stream.onerror = () => setOffline(true);
    return () => {
      disposed = true;
      stream.close();
      town?.dispose();
      animation.current = null;
    };
  }, [event, initialCharacter]);

  function select(id: string) {
    const character = roster?.find((entry) => entry.id === id);
    if (!character) return;
    animation.current?.stopMoving();
    active.current = { id, dialogue: character.dialogue ?? "" };
    setSelected(id);
    setDialogue(active.current.dialogue);
    setSavedLine(active.current.dialogue);
    setNotice("");
  }

  async function speak(eventObject: FormEvent<HTMLFormElement>) {
    eventObject.preventDefault();
    const character = roster?.find(({ id }) => id === selected);
    if (!character || busy) return;
    const line = dialogue.trim();
    const saved = { ...character, dialogue: line };
    setBusy(true);
    setNotice("");
    try {
      await saveDeviceCharacter(event, saved);
      device.current = device.current.map((entry) => entry.id === saved.id ? saved : entry);
      setRoster(device.current);
      active.current.dialogue = line;
      setSavedLine(line);
      setDialogue(line);
    } catch {
      setNotice("Couldn’t save this dialogue to your browser.");
    } finally {
      setBusy(false);
    }
  }

  function moveCameraTarget(eventObject: MouseEvent<HTMLCanvasElement>) {
    if (!selected) return;
    const bounds = eventObject.currentTarget.getBoundingClientRect();
    animation.current?.moveTo(selected, (eventObject.clientX - bounds.left) / bounds.width, (eventObject.clientY - bounds.top) / bounds.height);
  }

  function step(x: number, y: number) {
    if (selected) animation.current?.moveBy(selected, x * 68, y * 68);
  }

  function useArrows(eventObject: KeyboardEvent<HTMLCanvasElement>) {
    const direction = directions.find(({ key }) => key === eventObject.key);
    if (!direction || !selected) return;
    eventObject.preventDefault();
    if (!eventObject.repeat) step(direction.x, direction.y);
  }

  return (
    <>
      <Header><Link className="button secondary" href={studioHref}>Create a character</Link></Header>
      <main className="player-page page-shell">
        <p className="event-label">{title}</p>
        <h1>My characters</h1>
        {roster?.length ? <label className="player-select">Character
          <select value={selected} disabled={busy} onChange={(eventObject) => select(eventObject.target.value)}>
            {roster.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label> : <p>{roster ? "Create a character on this device to start exploring." : "Loading your characters…"}</p>}
        <p id="player-instructions">{selected ? "Tap the town or use the arrow controls to move. This play view is personal to this browser." : "Watch the town while you get your first character ready."}</p>
        <canvas className="player-canvas" width={townWidth} height={townHeight} ref={canvas}
          aria-label="Town map" aria-describedby="player-instructions" tabIndex={selected ? 0 : undefined}
          onClick={moveCameraTarget} onKeyDown={useArrows} />
        {offline && <p role="status">Reconnecting to the town…</p>}
        {selected && <div className="player-toolbar">
          <div className="player-directions" role="group" aria-label="Move character">
            {directions.map(({ name, arrow, x, y }) => (
              <button key={name} className="button secondary" type="button" aria-label={`Move ${name.toLowerCase()}`} onClick={() => step(x, y)}>{arrow}</button>
            ))}
          </div>
          <form className="player-dialogue" onSubmit={speak}>
            <label>Dialogue bubble<input value={dialogue} disabled={busy} maxLength={80} placeholder="Say something…" onChange={(eventObject) => setDialogue(eventObject.target.value)} /></label>
            <button className="button primary" type="submit" disabled={busy || dialogue.trim() === savedLine}>{dialogue.trim() ? "Show" : "Clear"}</button>
          </form>
          <span className="sr-only" role="status">{savedLine ? "Your character says " + savedLine : ""}</span>
        </div>}
        {notice && <p className="feedback error" role="alert">{notice}</p>}
      </main>
    </>
  );
}
