import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DrawingStudio } from "../../drawing-studio";
import { readTownEvent } from "../../server/town-events";

async function EventStudio({ params }: PageProps<"/[event]/doodle">) {
  const { event } = await params;
  const town = await readTownEvent(event);
  if (!town) notFound();
  return <DrawingStudio event={town.id} title={town.name} joinOrigin={process.env.JOIN_ORIGIN || process.env.DOODLEVERSE_JOIN_ORIGIN} />;
}

export default function Page(props: PageProps<"/[event]/doodle">) {
  return <Suspense fallback={null}><EventStudio {...props} /></Suspense>;
}
