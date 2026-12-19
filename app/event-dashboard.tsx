"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import type { TownEvent } from "./events";

const endpoint = "/api/admin/events";

export function EventDashboard({ expire }: { expire: () => void }) {
  const [events, setEvents] = useState<TownEvent[]>();
  const [name, setName] = useState("");
  const [id, setId] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>();

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { cache: "no-store", signal: controller.signal }).then(async (response) => {
      if (response.status === 401) { expire(); return; }
      if (!response.ok) throw new Error("Couldn’t load events.");
      const towns = await response.json() as TownEvent[];
      if (!controller.signal.aborted) setEvents(towns);
    }).catch(() => { if (!controller.signal.aborted) setLoadFailed(true); });
    return () => controller.abort();
  }, [expire, retry]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFeedback(undefined);
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, id }),
      });
      if (response.status === 401) { expire(); return; }
      const result = await response.json().catch(() => null);
      if (!response.ok || !result) throw new Error(result?.error ?? "Couldn’t create the event.");
      const town: TownEvent = result;
      setEvents((current) => [town, ...(current ?? [])]);
      setName("");
      setId("");
      setFeedback({ text: `Created ${town.name}.`, error: false });
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : "Couldn’t create the event.", error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="event-dashboard">
      <form className="admin-card card" onSubmit={create} aria-busy={busy}>
        <h2>Create an event</h2>
        <label>Event name<input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required /></label>
        <label htmlFor="event-id">Event ID <small id="event-id-hint">Optional. Use lowercase letters, numbers and hyphens.</small>
          <input id="event-id" value={id} onChange={(event) => setId(event.target.value)} maxLength={48} aria-describedby="event-id-hint" placeholder="school-fair" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        </label>
        <button className="button primary" type="submit" disabled={busy || !events}>{busy ? "Creating…" : "Create event"}</button>
        {feedback && <p className={feedback.error ? "feedback error" : "feedback"} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
      </form>
      <section className="admin-card card event-list" aria-labelledby="event-list-heading">
        <h2 id="event-list-heading">Your events</h2>
        {loadFailed ? <><p role="alert">Couldn’t load events.</p><button type="button" className="button secondary" onClick={() => { setLoadFailed(false); setRetry((count) => count + 1); }}>Try again</button></>
          : !events ? <p role="status">Loading events…</p> : events.length === 0 ? <p>No events yet.</p> : (
            <ul>{events.map((town) => (
              <li key={town.id}>
                <div><strong>{town.name}</strong><span>/{town.id}</span></div>
                <div className="event-links">
                  <Link className="button secondary" href={`/${town.id}/doodle`}>Drawing page</Link>
                  <Link className="button secondary" href={`/${town.id}/screen`}>Screen</Link>
                  <Link className="button secondary" href={`/${town.id}/admin`}>Host controls</Link>
                </div>
              </li>
            ))}</ul>
          )}
      </section>
    </div>
  );
}
