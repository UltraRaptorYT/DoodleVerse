import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DrawingStudio } from "../../drawing-studio";
import { isEventSlug } from "../../events";

async function EventStudio({ params }: PageProps<"/events/[event]">) {
  const { event } = await params;
  if (!isEventSlug(event)) notFound();
  return <DrawingStudio event={event} />;
}

export default function Page(props: PageProps<"/events/[event]">) {
  return <Suspense fallback={null}><EventStudio {...props} /></Suspense>;
}
