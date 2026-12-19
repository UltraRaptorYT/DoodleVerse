"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import { eventTitle, townFriends, type Character } from "./events";
import { defaultScreenSettings, maxAutoInterval, minAutoInterval, type ScreenSettings } from "./screen-settings";
import type { ReviewItem, TownMessage } from "./town-live";
import { Header, Icon } from "./ui";

type Session = { configured: boolean; authenticated: boolean; cloud?: boolean };

async function responseError(response: Response, fallback: string) {
  return (await response.json().catch(() => null))?.error ?? fallback;
}

export function EventAdmin({ event }: { event: string }) {
  const [session, setSession] = useState<Session>();
  const [password, setPassword] = useState("");
  const [setupKey, setSetupKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/session", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Couldn’t load admin access.");
        const status: Session = await response.json();
        if (!controller.signal.aborted) setSession(status);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Couldn’t load admin access.");
      });
    return () => controller.abort();
  }, [loadAttempt]);

  async function authenticate(eventObject: FormEvent<HTMLFormElement>) {
    eventObject.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, setupKey: setupKey.trim() }),
      });
      if (!response.ok) throw new Error(await responseError(response, "Couldn’t sign in."));
      setSession(await response.json());
      setPassword("");
      setSetupKey("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn’t sign in.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/session", { method: "DELETE" });
      if (!response.ok) throw new Error("Couldn’t sign out.");
      setSession(await response.json());
    } catch {
      setError("Couldn’t sign out. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Header>
        <Link href={"/events/" + event + "/screen"} className="button secondary"><Icon name="screen" /> Town screen</Link>
        {session?.authenticated && <button type="button" className="button secondary" disabled={busy} onClick={signOut}>Sign out</button>}
      </Header>
      <main className="admin-page page-shell">
        <div className="admin-heading">
          <div className="event-label">{eventTitle(event)}</div>
          <h1>Host controls</h1>
          <p>Manage what the audience sees on the town screen.</p>
        </div>
        {session?.authenticated ? <CameraSettings event={event} expire={() => setSession({ configured: true, authenticated: false })} />
          : session ? (
            <form className="admin-card card" onSubmit={authenticate}>
              <h2>{session.configured ? "Sign in" : "Set up admin access"}</h2>
              {!session.configured && <p>Copy the setup key from <code>{session.cloud
                ? ".doodleverse/cloudflare-admin-setup-key" : ".doodleverse/admin-setup-key"}</code> on the computer used for setup. Then choose the host password.</p>}
              {!session.configured && (
                <label>Setup key
                  <input autoComplete="off" value={setupKey} required onChange={(e) => setSetupKey(e.target.value)} />
                </label>
              )}
              <label>Password
                <input type="password" autoComplete={session.configured ? "current-password" : "new-password"}
                  minLength={10} maxLength={128} value={password} required onChange={(e) => setPassword(e.target.value)} />
              </label>
              {!session.configured && <small>Use at least 10 characters. This password unlocks host controls for all events on this server.</small>}
              <button type="submit" className="button primary" disabled={busy}>
                {busy ? "Checking…" : session.configured ? "Sign in" : "Set password"}
              </button>
            </form>
          ) : !error ? <p role="status">Loading host controls…</p> : (
            <button type="button" className="button secondary" onClick={() => { setError(""); setLoadAttempt(loadAttempt + 1); }}>Try again</button>
          )}
        {error && <p className="feedback error" role="alert">{error}</p>}
      </main>
    </>
  );
}

function CameraSettings({ event, expire }: { event: string; expire: () => void }) {
  const [settings, setSettings] = useState<ScreenSettings>(defaultScreenSettings);
  const [seconds, setSeconds] = useState(String(defaultScreenSettings.autoInterval));
  const [roster, setRoster] = useState<Pick<Character, "id" | "name">[]>(townFriends);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ text: string; error: boolean }>();
  const [review, setReview] = useState<ReviewItem[]>([]);
  const [reviewing, setReviewing] = useState("");
  const [reviewResult, setReviewResult] = useState<{ text: string; error: boolean }>();
  const [disconnected, setDisconnected] = useState(false);
  const endpoint = "/api/events/" + event;

  useEffect(() => {
    const stream = new EventSource(endpoint + "/live?host=1");
    let initialized = false;
    stream.onmessage = ({ data }: MessageEvent<string>) => {
      const message: TownMessage = JSON.parse(data);
      if (message.type === "snapshot") {
        setRoster([...townFriends, ...message.characters.map(({ id, name }) => ({ id, name }))]);
        setReview(message.review ?? []);
        if (!initialized) {
          setSettings(message.settings);
          setSeconds(String(message.settings.autoInterval));
          setLoaded(true);
          initialized = true;
        }
      } else if (message.type === "character") {
        const { id, name } = message.character;
        setRoster((current) => current.some((character) => character.id === id)
          ? current : [...townFriends, ...current.slice(townFriends.length).slice(-29), { id, name }]);
      } else if (message.type === "review") {
        const { id, item } = message;
        setReview((current) => [
          ...current.filter(({ character }) => character.id !== id),
          ...(item ? [item] : []),
        ]);
      }
      setDisconnected(false);
    };
    stream.onerror = () => setDisconnected(true);
    return () => stream.close();
  }, [endpoint]);

  async function decide(id: string, action: "approve" | "reject") {
    setReviewing(id);
    setReviewResult(undefined);
    try {
      const response = await fetch(endpoint + "/moderation", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      if (response.status === 401) {
        expire();
        return;
      }
      if (!response.ok) throw new Error(await responseError(response, "Couldn’t save your decision."));
      setReview((current) => current.filter(({ character }) => character.id !== id));
      setReviewResult({ error: false, text: action === "approve" ? "Approved and sent to town." : "Drawing rejected." });
    } catch (failure) {
      setReviewResult({ error: true, text: failure instanceof Error ? failure.message : "Couldn’t save your decision." });
    } finally {
      setReviewing("");
    }
  }

  async function save(eventObject: FormEvent<HTMLFormElement>) {
    eventObject.preventDefault();
    setBusy(true);
    setResult(undefined);
    try {
      const response = await fetch(endpoint + "/screen-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...settings, autoInterval: Number(seconds) }),
      });
      if (response.status === 401) {
        expire();
        return;
      }
      if (!response.ok) throw new Error(await responseError(response, "Couldn’t save the camera settings."));
      setSettings(await response.json());
      setResult({ error: false, text: "Saved. The projector will update in a moment." });
    } catch (failure) {
      setResult({ error: true, text: failure instanceof Error ? failure.message : "Couldn’t save the camera settings." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="host-dashboard">
      {disconnected && <p role="status">Live updates disconnected. Reconnecting…</p>}
      <form className="admin-card camera-settings card" onSubmit={save}>
        <h2>Projector camera</h2>
        <fieldset className="admin-mode-group" disabled={!loaded || busy}>
          <legend>Camera mode</legend>
          {(["auto", "wide", "follow"] as const).map((mode) => (
            <label key={mode} className="admin-mode">
              <input type="radio" name="mode" checked={settings.mode === mode} onChange={() => setSettings({ ...settings, mode })} />
              {mode === "auto" ? "Auto camera" : mode === "wide" ? "Wide view" : "Follow a character"}
            </label>
          ))}
        </fieldset>
        <div className="admin-fields">
          {settings.mode === "follow" && (
            <label>Character to follow
              <select value={settings.selected} disabled={!loaded || busy} required
                onChange={(e) => setSettings({ ...settings, selected: e.target.value })}>
                <option value="">Choose a character</option>
                {settings.selected && !roster.some(({ id }) => id === settings.selected) &&
                  <option value={settings.selected} disabled>Character out of view</option>}
                {[...roster].sort((a, b) => a.name.localeCompare(b.name)).map(({ id, name }) => (
                  <option value={id} key={id}>{name}</option>
                ))}
              </select>
            </label>
          )}
          <label>Seconds between routine close-ups
            <input type="number" min={minAutoInterval} max={maxAutoInterval} step={1} value={seconds}
              disabled={!loaded || busy} required onChange={(e) => setSeconds(e.target.value)} />
            <small>Choose {minAutoInterval} to {maxAutoInterval} seconds. New-arrival introductions take priority in Auto mode.</small>
          </label>
        </div>
        <label className="admin-checkbox">
          <input type="checkbox" checked={settings.paused} disabled={!loaded || busy}
            onChange={(e) => setSettings({ ...settings, paused: e.target.checked })} /> Pause town animation
        </label>
        <button type="submit" className="button primary" disabled={!loaded || busy}>{busy ? "Saving…" : "Apply to screen"}</button>
        {result && <p className={result.error ? "feedback error" : "feedback"} role={result.error ? "alert" : "status"}>{result.text}</p>}
      </form>
      <section className="admin-card camera-settings card moderation-card" aria-labelledby="review-heading">
        <h2 id="review-heading">Drawings to review</h2>
        <p>Approve a drawing to send it to town, or reject it to keep it off the projector.</p>
        {loaded && !review.length && <p>No drawings awaiting review.</p>}
        {review.map(({ character, status, reason }) => (
          <article key={character.id} className="review-item">
            <h3>{character.name}</h3>
            <p>{status === "pending" ? "AI screening is pending." : reason}</p>
            <Image src={character.image} alt={"Drawing of " + character.name} width={240} height={160} unoptimized />
            <div className="review-actions">
              <button type="button" className="button primary" disabled={!!reviewing} onClick={() => decide(character.id, "approve")}>Approve</button>
              <button type="button" className="button secondary" disabled={!!reviewing} onClick={() => decide(character.id, "reject")}>Reject</button>
            </div>
          </article>
        ))}
        {reviewResult && <p className={reviewResult.error ? "feedback error" : "feedback"} role={reviewResult.error ? "alert" : "status"}>{reviewResult.text}</p>}
      </section>
    </div>
  );
}
