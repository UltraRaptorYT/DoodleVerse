"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./ui";

type Share = { url: string; qr: string };

async function createShare(event: string, preferredOrigin?: string): Promise<Share> {
  let origin = window.location.origin;
  if (preferredOrigin) {
    try {
      const preferred = new URL(preferredOrigin);
      if (preferred.protocol === "http:" || preferred.protocol === "https:") origin = preferred.origin;
    } catch {
      // Use the address the viewer opened.
    }
  }
  const url = new URL("/" + event + "/doodle", origin).href;
  try {
    const { toDataURL } = await import("qrcode");
    const qr = await toDataURL(url, { width: 288, margin: 4, color: { dark: "#2c2643", light: "#ffffff" } });
    return { url, qr };
  } catch {
    return { url, qr: "" };
  }
}

export function JoinButton({ event, projector = false, joinOrigin }: { event: string; projector?: boolean; joinOrigin?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [share, setShare] = useState<Share>();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!projector) return;
    let active = true;
    void createShare(event, joinOrigin).then((next) => {
      if (active) setShare(next);
    });
    return () => { active = false; };
  }, [event, projector, joinOrigin]);

  async function open() {
    setCopied(false);
    dialog.current?.showModal();
    if (!share) setShare(await createShare(event, joinOrigin));
  }

  return (
    <>
      {projector ? (
        <button className="projector-qr" type="button" aria-label="Enlarge join QR code" onClick={open}>
          {share?.qr ? <Image src={share.qr} alt="" width={144} height={144} unoptimized /> : <Icon name="qr" size={35} />}
          <span>Scan to draw</span>
        </button>
      ) : (
        <button className="button secondary" type="button" onClick={open}><Icon name="qr" /> Join QR</button>
      )}
      <dialog ref={dialog} className="join-dialog">
        <button className="icon-button close-dialog" aria-label="Close join dialog" onClick={() => dialog.current?.close()}><Icon name="close" /></button>
        <h2>Join this town</h2>
        <p>Scan to draw a character on your phone.</p>
        {share?.qr && <Image src={share.qr} alt="QR code for the event drawing page" width={260} height={260} unoptimized />}
        <input aria-label="Event drawing link" readOnly value={share?.url ?? ""} onFocus={(event) => event.target.select()} />
        <button className="button primary" type="button" disabled={!share} onClick={async () => {
          if (!share) return;
          try {
            await navigator.clipboard.writeText(share.url);
            setCopied(true);
          } catch {
            dialog.current?.querySelector("input")?.select();
          }
        }}>{copied ? "Copied" : "Copy drawing link"}</button>
        {share?.url.includes("://localhost") && <small>Open the screen at this computer’s network address to share the QR with phones.</small>}
      </dialog>
    </>
  );
}
