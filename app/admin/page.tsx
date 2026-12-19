import { redirect } from "next/navigation";
import { defaultEvent } from "../events";

export default function Page() {
  redirect("/events/" + defaultEvent + "/admin");
}
