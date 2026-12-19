import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { Metadata } from "next";
import { EventAdmin } from "../../../event-admin";
import { isEventSlug } from "../../../events";

export const metadata: Metadata = { title: "Host controls | DoodleVerse", robots: { index: false, follow: false } };

async function Admin({ params }: PageProps<"/events/[event]/admin">) {
  const { event } = await params;
  if (!isEventSlug(event)) notFound();
  return <EventAdmin key={event} event={event} />;
}

export default function Page(props: PageProps<"/events/[event]/admin">) {
  return <Suspense fallback={null}><Admin {...props} /></Suspense>;
}
