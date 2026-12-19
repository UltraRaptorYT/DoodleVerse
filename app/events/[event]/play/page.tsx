import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isEventSlug } from "../../../events";
import { TownPlayer } from "../../../town-player";

export const metadata = { title: "My characters | DoodleVerse" };

async function EventPlayer({ params, searchParams }: PageProps<"/events/[event]/play">) {
  const [{ event }, { character }] = await Promise.all([params, searchParams]);
  if (!isEventSlug(event)) notFound();
  return <TownPlayer key={event} event={event} initialCharacter={typeof character === "string" ? character : ""} />;
}

export default function Page(props: PageProps<"/events/[event]/play">) {
  return <Suspense fallback={null}><EventPlayer {...props} /></Suspense>;
}
