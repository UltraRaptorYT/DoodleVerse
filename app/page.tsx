import { DrawingStudio } from "./drawing-studio";
import { defaultEvent } from "./events";

export default function Home() {
  return <DrawingStudio event={defaultEvent} joinOrigin={process.env.JOIN_ORIGIN || process.env.DOODLEVERSE_JOIN_ORIGIN} />;
}
