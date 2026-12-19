import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { Metadata } from "next";
import { readTownEvent } from "../../server/town-events";
import { TownScreen } from "../../town-screen";

export const metadata: Metadata = { title: "Town screen | DoodleVerse" };

async function EventScreen({ params, searchParams }: PageProps<"/[event]/screen">) {
  const [{ event }, { follow }] = await Promise.all([params, searchParams]);
  const town = await readTownEvent(event);
  if (!town) notFound();
  const focus = typeof follow === "string" && /^[a-z0-9-]{1,40}$/.test(follow) ? follow : "";
  return <TownScreen key={event + ":" + focus} event={town.id} title={town.name} initialFocus={focus} joinOrigin={process.env.JOIN_ORIGIN || process.env.DOODLEVERSE_JOIN_ORIGIN} />;
}

export default function Page(props: PageProps<"/[event]/screen">) {
  return <Suspense fallback={null}><EventScreen {...props} /></Suspense>;
}
