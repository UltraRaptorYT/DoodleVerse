import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { Metadata } from "next";
import { EventAdmin } from "../../event-admin";
import { readTownEvent } from "../../server/town-events";

export const metadata: Metadata = { title: "Host controls | DoodleVerse", robots: { index: false, follow: false } };

async function Admin({ params }: PageProps<"/[event]/admin">) {
  const { event } = await params;
  const town = await readTownEvent(event);
  if (!town) notFound();
  return <EventAdmin key={event} town={town} />;
}

export default function Page(props: PageProps<"/[event]/admin">) {
  return <Suspense fallback={null}><Admin {...props} /></Suspense>;
}
