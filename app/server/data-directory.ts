import { resolve } from "node:path";

export const dataDirectory = resolve(/* turbopackIgnore: true */ process.env.DOODLEVERSE_DATA_DIR || ".doodleverse");
