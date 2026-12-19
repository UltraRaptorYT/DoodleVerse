"use client";

import { useEffect, useRef, useState } from "react";
import { townFriends, type Character } from "./events";
import { JoinButton } from "./join-button";
import { defaultScreenSettings, type ScreenSettings } from "./screen-settings";
import { playTown, townHeight, townWidth } from "./town-animation";
import type { TownMessage } from "./town-live";
import { Icon } from "./ui";

export function TownScreen({ event, title, initialFocus, joinOrigin }: { event: string; title: string; initialFocus: string; joinOrigin?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const projector = useRef<HTMLElement>(null);
  const characters = useRef(townFriends);
  const town = useRef<ReturnType<typeof playTown>>(null);
  const controls = useRef<ScreenSettings>(defaultScreenSettings);
  const [camera, setCamera] = useState<ScreenSettings>(defaultScreenSettings);
  const [followedName, setFollowedName] = useState("");
  const [connected, setConnected] = useState<boolean>();
  const [fullscreen, setFullscreen] = useState(false);
  const [notice, setNotice] = useState("");
  const [welcome, setWelcome] = useState<Character | null>(null);

  useEffect(() => {
    if (!canvas.current) return;
    const animation = playTown(canvas.current, () => controls.current, setWelcome);
    town.current = animation;
    animation?.update(characters.current, false);
    return () => {
      town.current = null;
      animation?.dispose();
    };
  }, []);

  useEffect(() => {
    const update = () => setFullscreen(document.fullscreenElement === projector.current);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

  useEffect(() => {
    const source = new EventSource("/api/events/" + event + "/live");
    let shared = defaultScreenSettings;
    source.onmessage = ({ data }: MessageEvent<string>) => {
      const message: TownMessage = JSON.parse(data);
      if (message.type === "snapshot") {
        characters.current = [...townFriends, ...message.characters];
        town.current?.update(characters.current, false);
        town.current?.updateActivities(message.activities ?? [], message.serverTime);
        shared = message.settings;
      } else if (message.type === "character") {
        const submitted = characters.current.slice(townFriends.length);
        if (!submitted.some(({ id }) => id === message.character.id)) {
          characters.current = [...townFriends, ...submitted.slice(-29), message.character];
          town.current?.update(characters.current, true);
        }
      } else if (message.type === "activity") {
        town.current?.updateActivity(message.activity, message.serverTime);
        return;
      } else if (message.type === "settings") {
        shared = message.settings;
      }

      const selected = initialFocus || shared.selected;
      const target = characters.current.find(({ id }) => id === selected);
      const settings = initialFocus
        ? { ...shared, paused: false, mode: target ? "follow" as const : "auto" as const, selected: target?.id ?? "" }
        : selected && !target ? { ...shared, mode: "auto" as const, selected: "" } : shared;

      controls.current = settings;
      setCamera(settings);
      setFollowedName(target?.name ?? "");
      setConnected(true);
    };
    source.onerror = () => setConnected(false);
    return () => source.close();
  }, [event, initialFocus]);

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (projector.current?.requestFullscreen) await projector.current.requestFullscreen();
      else throw new Error("Fullscreen unavailable");
      setNotice("");
    } catch {
      setNotice("Fullscreen isn’t available in this browser.");
    }
  }

  return (
    <main className="projector-view" ref={projector} aria-label={title + " town screen"} data-camera-mode={camera.mode}>
      <canvas ref={canvas} className="projector-canvas" width={townWidth} height={townHeight}
        aria-label="Animated town with strolling doodle characters" />
      <button className="button projector-fullscreen" type="button" onClick={toggleFullscreen}>
        <Icon name="expand" /> {fullscreen ? "Exit fullscreen" : "Fullscreen"}
      </button>
      <div className="projector-join"><JoinButton event={event} projector joinOrigin={joinOrigin} /></div>
      {welcome && (
        <div className="welcome-banner">
          <Icon name="spark" size={20} />
          <div role="status"><span>New in town</span><strong>{welcome.name}</strong></div>
        </div>
      )}
      {(camera.paused || connected === false || notice) && (
        <p className="projector-notice" role="status">{notice || (connected === false ? "Reconnecting…" : "Town paused")}</p>
      )}
      <p className="sr-only" role="status">
        {followedName ? "Following " + followedName + "." : initialFocus && connected ? "That character is out of view." : ""}
      </p>
    </main>
  );
}
