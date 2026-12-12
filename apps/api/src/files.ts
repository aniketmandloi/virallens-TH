import { del, get } from "@vercel/blob";

export async function openFile(blobPathname: string) {
  // `get` puts the pathname in a URL as it is.
  const encodedPathname = blobPathname
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  const file = await get(encodedPathname, { access: "private" });
  return file?.stream;
}

export async function readFile(blobPathname: string) {
  const stream = await openFile(blobPathname);
  if (!stream) throw new Error("The file is not in the Blob store");
  return Buffer.from(await new Response(stream).arrayBuffer());
}

// The store refuses to delete more files than this in one request.
const maxFilesPerDelete = 1000;

// A file that is already gone is not an error.
export async function deleteFiles(blobPathnames: string[]) {
  for (
    let start = 0;
    start < blobPathnames.length;
    start += maxFilesPerDelete
  ) {
    await del(blobPathnames.slice(start, start + maxFilesPerDelete));
  }
}
