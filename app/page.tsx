import { DrawingStudio } from "./drawing-studio";
import { defaultEvent } from "./events";

export default function Home() {
  return <DrawingStudio event={defaultEvent} />;
}
