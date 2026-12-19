import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { Metadata } from "next";
import { isEventSlug } from "../../../events";
import { TownScreen } from "../../../town-screen";

export const metadata: Metadata = { title: "Town screen | DoodleVerse" };

async function EventScreen({ params, searchParams }: PageProps<"/events/[event]/screen">) {
  const [{ event }, { follow }] = await Promise.all([params, searchParams]);
  if (!isEventSlug(event)) notFound();
  const focus = typeof follow === "string" && /^[a-z0-9-]{1,40}$/.test(follow) ? follow : "";
  return <TownScreen key={event + ":" + focus} event={event} initialFocus={focus} joinOrigin={process.env.DOODLEVERSE_JOIN_ORIGIN} />;
}

export default function Page(props: PageProps<"/events/[event]/screen">) {
  return <Suspense fallback={null}><EventScreen {...props} /></Suspense>;
}
