import { notFound } from "next/navigation";
import { Suspense } from "react";
import { readTownEvent } from "../../server/town-events";
import { TownPlayer } from "../../town-player";

export const metadata = { title: "My characters | DoodleVerse" };

async function EventPlayer({ params, searchParams }: PageProps<"/[event]/play">) {
  const [{ event }, { character }] = await Promise.all([params, searchParams]);
  const town = await readTownEvent(event);
  if (!town) notFound();
  return <TownPlayer key={event} event={town.id} title={town.name} initialCharacter={typeof character === "string" ? character : ""} />;
}

export default function Page(props: PageProps<"/[event]/play">) {
  return <Suspense fallback={null}><EventPlayer {...props} /></Suspense>;
}
