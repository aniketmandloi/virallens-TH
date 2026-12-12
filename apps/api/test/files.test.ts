import { del } from "@vercel/blob";
import { expect, test, vi } from "vitest";
import { deleteFiles } from "../src/files.ts";

vi.mock("@vercel/blob");

test("files are deleted in requests of at most 1,000", async () => {
  const pathnames = Array.from({ length: 1001 }, (_, i) => `${i}/handbook.md`);

  await deleteFiles(pathnames);

  expect(vi.mocked(del).mock.calls).toEqual([
    [pathnames.slice(0, 1000)],
    [pathnames.slice(1000)],
  ]);
});
