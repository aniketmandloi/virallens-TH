import { registerHooks } from "node:module";

// Loaded with --import before the api. The Blob client reads files from a fixed host whatever
// NEXT_PUBLIC_VERCEL_BLOB_API_URL says, so it gets this file's fetch in place of undici's.
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    specifier === "undici" && context.parentURL?.includes("/@vercel/blob/")
      ? { url: import.meta.url, shortCircuit: true }
      : nextResolve(specifier, context),
});

export function fetch(input: string, init?: RequestInit) {
  const url = input.replace(
    /^https:\/\/[^/]+\.private\.blob\.vercel-storage\.com/,
    process.env.NEXT_PUBLIC_VERCEL_BLOB_API_URL ?? "",
  );
  return globalThis.fetch(url, init);
}
