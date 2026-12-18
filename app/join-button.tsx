"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { Icon } from "./ui";

export function JoinButton({ event }: { event: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [url, setUrl] = useState("");
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);

  async function open() {
    const joinUrl = new URL("/events/" + event, window.location.origin).href;
    setUrl(joinUrl);
    setCopied(false);
    dialog.current?.showModal();
    try {
      const { toDataURL } = await import("qrcode");
      setQr(await toDataURL(joinUrl, { width: 224, margin: 2, color: { dark: "#2c2643", light: "#ffffff" } }));
    } catch {
      setQr("");
    }
  }

  return (
    <>
      <button className="button secondary" type="button" onClick={open}><Icon name="qr" /> Join QR</button>
      <dialog ref={dialog} className="join-dialog">
        <button className="icon-button close-dialog" aria-label="Close join dialog" onClick={() => dialog.current?.close()}><Icon name="close" /></button>
        <h2>Join this town</h2>
        <p>Scan to draw a character on your phone.</p>
        {qr && <Image src={qr} alt="QR code for the event drawing page" width={224} height={224} unoptimized />}
        <input aria-label="Event drawing link" readOnly value={url} onFocus={(event) => event.target.select()} />
        <button className="button primary" type="button" onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
          } catch {
            dialog.current?.querySelector("input")?.select();
          }
        }}>{copied ? "Copied" : "Copy drawing link"}</button>
        {url.includes("://localhost") && <small>For phones, open this page with your computer’s network address before sharing the QR.</small>}
      </dialog>
    </>
  );
}
