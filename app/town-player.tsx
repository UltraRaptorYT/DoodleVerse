"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { listDeviceCharacters, type DeviceCharacter } from "./device-characters";
import { townFriends } from "./events";
import { defaultScreenSettings } from "./screen-settings";
import { playTown, townHeight, townWidth } from "./town-animation";
import { maxDialogueLength, presets } from "./town-controls";
import type { TownMessage } from "./town-live";
import { Header } from "./ui";

const emotes = [
  ["wave", "Wave"], ["celebrate", "Celebrate"], ["heart", "Heart"], ["laugh", "Laugh"],
] as const;
const phrases = ["hello", "nice", "together", "thanks"] as const;

export function TownPlayer({ event, initialCharacter }: { event: string; initialCharacter: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const animation = useRef<ReturnType<typeof playTown>>(null);
  const active = useRef("");
  const paused = useRef(false);
  const [roster, setRoster] = useState<DeviceCharacter[]>();
  const [onlineIds, setOnlineIds] = useState<string[]>([]);
  const [selected, setSelected] = useState("");
  const [dialogue, setDialogue] = useState("");
  const [emotesOpen, setEmotesOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [moving, setMoving] = useState(false);
  const [notice, setNotice] = useState("");
  const [connected, setConnected] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const character = roster?.find(({ id }) => id === selected);
  const approved = onlineIds.includes(selected);
  const canControl = !!character?.controlToken && approved && connected && !isPaused;

  useEffect(() => {
    if (!canvas.current) return;
    active.current = "";
    paused.current = false;
    const town = playTown(canvas.current, () => ({
      ...defaultScreenSettings, paused: paused.current, mode: active.current ? "follow" : "wide", selected: active.current,
    }), () => {});
    animation.current = town;
    let disposed = false;
    let residents: typeof townFriends = [];
    town?.update(townFriends, false);

    void listDeviceCharacters(event).then((characters) => {
      if (disposed) return;
      setRoster(characters);
      setSelected((characters.find(({ id }) => id === initialCharacter) ?? characters[0])?.id ?? "");
    }).catch(() => {
      if (disposed) return;
      setRoster([]);
      setNotice("Couldn’t load characters from this browser.");
    });

    const stream = new EventSource(`/api/events/${event}/live`);
    stream.onmessage = ({ data }: MessageEvent<string>) => {
      const message: TownMessage = JSON.parse(data);
      if (message.type === "snapshot" || message.type === "settings") {
        paused.current = message.settings.paused;
        setIsPaused(paused.current);
      }
      if (message.type === "snapshot") {
        residents = message.characters;
        town?.update([...townFriends, ...residents], false);
        town?.updateActivities(message.activities ?? [], message.serverTime);
        setOnlineIds(residents.map(({ id }) => id));
      } else if (message.type === "character" && !residents.some(({ id }) => id === message.character.id)) {
        residents = [...residents.slice(-29), message.character];
        town?.update([...townFriends, ...residents], false);
        setOnlineIds(residents.map(({ id }) => id));
      } else if (message.type === "activity") town?.updateActivity(message.activity, message.serverTime);
      setConnected(true);
    };
    stream.onerror = () => setConnected(false);
    return () => {
      disposed = true;
      stream.close();
      town?.dispose();
      animation.current = null;
    };
  }, [event, initialCharacter]);

  useEffect(() => {
    active.current = approved ? selected : "";
  }, [approved, selected]);

  async function send(payload: Record<string, unknown>, id: string, token: string) {
    setNotice("");
    try {
      const response = await fetch(`/api/events/${event}/activity`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, id, token }),
      });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        setNotice(error?.error ?? "Couldn’t update your character.");
        return false;
      }
      return true;
    } catch {
      setNotice("Couldn’t reach the town. Try again when connected.");
      return false;
    }
  }

  async function move(eventObject: MouseEvent<HTMLCanvasElement>) {
    const token = character?.controlToken;
    if (!canControl || !token || moving) return;
    const bounds = eventObject.currentTarget.getBoundingClientRect();
    const target = animation.current?.pointAt((eventObject.clientX - bounds.left) / bounds.width, (eventObject.clientY - bounds.top) / bounds.height);
    if (!target) return;
    setMoving(true);
    await send({ action: "move", ...target }, selected, token);
    setMoving(false);
  }

  async function speak(preset?: keyof typeof presets) {
    const token = character?.controlToken;
    if (!canControl || !token || sending || (!preset && !dialogue.trim())) return;
    setSending(true);
    if (await send({ action: "speak", ...(preset ? { preset } : { text: dialogue }) }, selected, token)) {
      if (preset) setEmotesOpen(false);
      else setDialogue("");
    }
    setSending(false);
  }

  function submitDialogue(eventObject: FormEvent<HTMLFormElement>) {
    eventObject.preventDefault();
    void speak();
  }

  return (
    <>
      <Header><Link className="button secondary" href={`/${event}/doodle`}>Create a character</Link></Header>
      <main className="player-page page-shell">
        <h1>My characters</h1>
        {roster?.length ? <label className="player-select">Character
          <select value={selected} onChange={(eventObject) => {
            setSelected(eventObject.target.value);
            setDialogue("");
            setEmotesOpen(false);
            setNotice("");
          }}>
            {roster.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label> : <p>{roster ? "Create a character to start exploring." : "Loading your characters…"}</p>}
        <p id="player-instructions" role="status">
          {!character ? "Watch the town while you get your first character ready."
            : !character.controlToken ? "Movement and dialogue are unavailable for this drawing. Submit a new character from this device to use those controls."
            : !connected ? "Connecting to the town…"
            : !approved ? character.status === "approved" ? "This character is outside the current town roster." : "Waiting for approval before this character can move or speak."
            : isPaused ? "The host has paused the town." : "Tap the town to move."}
        </p>
        <canvas className="player-canvas" width={townWidth} height={townHeight} ref={canvas}
          aria-label="Town map" aria-describedby="player-instructions" onClick={move} />
        {canControl && <div className="player-toolbar">
          <button className="button secondary" type="button" aria-expanded={emotesOpen} aria-controls="player-emotes"
            onClick={() => setEmotesOpen(!emotesOpen)}>Emotes</button>
          <div className="player-emotes" id="player-emotes" hidden={!emotesOpen}>
            <div className="player-presets" role="group" aria-label="Emotes">
              {emotes.map(([id, label]) => <button key={id} type="button" className="button secondary" aria-label={label} disabled={sending} onClick={() => void speak(id)}>{presets[id]}</button>)}
            </div>
            <div className="player-presets" role="group" aria-label="Suggested dialogue">
              {phrases.map((id) => <button key={id} type="button" className="button secondary" disabled={sending} onClick={() => void speak(id)}>{presets[id]}</button>)}
            </div>
          </div>
          <form className="player-dialogue" onSubmit={submitDialogue}>
            <label>Dialogue bubble<input value={dialogue} disabled={sending} maxLength={maxDialogueLength} placeholder="Say something…" onChange={(eventObject) => setDialogue(eventObject.target.value)} /></label>
            <button className="button primary" type="submit" disabled={sending || !dialogue.trim()}>{sending ? "Sending…" : "Send"}</button>
          </form>
        </div>}
        {notice && <p className="feedback error" role="alert">{notice}</p>}
      </main>
    </>
  );
}
