import { readFile } from "node:fs/promises";

export function readFixture(name: string) {
  return readFile(new URL(`fixtures/${name}`, import.meta.url));
}
