import { createServer, type IncomingMessage } from "node:http";
import { buffer, text } from "node:stream/consumers";

const files = new Map<string, { contents: Buffer; contentType: string }>();

const { origin, port } = new URL(
  process.env.NEXT_PUBLIC_VERCEL_BLOB_API_URL ?? "",
);

async function storeFile(request: IncomingMessage, pathname: string) {
  const contentType = String(
    request.headers["x-content-type"] ?? "application/octet-stream",
  );
  files.set(pathname, { contents: await buffer(request), contentType });
  const url = `${origin}/${encodeURIComponent(pathname)}`;
  return {
    url,
    downloadUrl: `${url}?download=1`,
    pathname,
    contentType,
    contentDisposition: "inline",
    etag: "stub",
  };
}

async function deleteFiles(request: IncomingMessage) {
  const { urls }: { urls: string[] } = JSON.parse(await text(request));
  for (const pathname of urls) files.delete(pathname);
  return null;
}

createServer(async (request, response) => {
  const url = new URL(request.url ?? "", origin);
  // The browser uploads from the web app's origin.
  response.setHeader("Access-Control-Allow-Origin", "*");

  if (request.method === "OPTIONS") {
    response.setHeader("Access-Control-Allow-Methods", "PUT");
    response.setHeader(
      "Access-Control-Allow-Headers",
      request.headers["access-control-request-headers"] ?? "",
    );
    response.writeHead(204).end();
  } else if (request.method === "PUT") {
    const pathname = url.searchParams.get("pathname") ?? "";
    response.end(JSON.stringify(await storeFile(request, pathname)));
  } else if (request.method === "POST" && url.pathname === "/delete") {
    response.end(JSON.stringify(await deleteFiles(request)));
  } else {
    const file = files.get(decodeURIComponent(url.pathname.slice(1)));
    if (file) response.setHeader("Content-Type", file.contentType);
    response.writeHead(file ? 200 : 404).end(file?.contents);
  }
}).listen(Number(port));
