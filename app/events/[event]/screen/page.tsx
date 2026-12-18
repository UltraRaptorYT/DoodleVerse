import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { Metadata } from "next";
import { isEventSlug } from "../../../events";
import { TownScreen } from "../../../town-screen";

export const metadata: Metadata = { title: "Town screen | DoodleVerse" };

async function EventScreen({ params }: PageProps<"/events/[event]/screen">) {
  const { event } = await params;
  if (!isEventSlug(event)) notFound();
  return <TownScreen event={event} />;
}

export default function Page(props: PageProps<"/events/[event]/screen">) {
  return <Suspense fallback={null}><EventScreen {...props} /></Suspense>;
}
