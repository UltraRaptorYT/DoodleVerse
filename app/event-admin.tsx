"use client";

import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { townFriends, type Character, type TownEvent } from "./events";
import { EventDashboard } from "./event-dashboard";
import { defaultScreenSettings, maxAutoInterval, minAutoInterval, type ScreenSettings } from "./screen-settings";
import type { ReviewItem, TownMessage } from "./town-live";
import { Header, Icon } from "./ui";

type Session = { configured: boolean; authenticated: boolean; cloud?: boolean };

async function responseError(response: Response, fallback: string) {
  return (await response.json().catch(() => null))?.error ?? fallback;
}

export function EventAdmin({ town }: { town?: TownEvent }) {
  const [session, setSession] = useState<Session>();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const expire = useCallback(() => setSession((current) => ({ ...current, configured: true, authenticated: false })), []);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/session", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(await responseError(response, "Couldn’t load admin access."));
        const status: Session = await response.json();
        if (!controller.signal.aborted) setSession(status);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Couldn’t load admin access.");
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
        body: JSON.stringify({ password }),
      });
      if (!response.ok) throw new Error(await responseError(response, "Couldn’t sign in."));
      setSession(await response.json());
      setPassword("");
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
        {town && <><Link href="/admin" className="button secondary admin-events-link">All events</Link><Link href={`/${town.id}/screen`} className="button secondary"><Icon name="screen" /> Screen</Link></>}
        {session?.authenticated && <button type="button" className="button secondary" disabled={busy} onClick={signOut}>Sign out</button>}
      </Header>
      <main className="admin-page page-shell">
        <div className="admin-heading">
          {town && <div className="event-label">{town.name}</div>}
          <h1>{town ? "Host controls" : "Manage events"}</h1>
          <p>{town ? "Manage what the audience sees on the town screen." : "Create an event and open its drawing page, screen, or host controls."}</p>
        </div>
        {session?.authenticated ? (town ? <CameraSettings event={town.id} expire={expire} /> : <EventDashboard expire={expire} />)
          : session?.configured ? (
            <form className="admin-card card" onSubmit={authenticate}>
              <h2>Sign in</h2>
              <label>Password
                <input type="password" autoComplete="current-password"
                  minLength={10} maxLength={128} value={password} required onChange={(e) => setPassword(e.target.value)} />
              </label>
              <button type="submit" className="button primary" disabled={busy}>{busy ? "Checking…" : "Sign in"}</button>
            </form>
          ) : session ? (
            <section className="admin-card card">
              <h2>Host password required</h2>
              <p>Set <code>ADMIN_PASSWORD</code> to a password of at least 10 characters in {session.cloud ? "your Cloudflare Worker’s secrets" : <code>.env.local</code>}.</p>
              <button type="button" className="button secondary" onClick={() => setLoadAttempt(loadAttempt + 1)}>Check again</button>
            </section>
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
