import { expect, test, vi } from "vitest";
import { completeChat, DailyLimitError, embedTexts } from "../src/models.ts";

// The client keeps the fetch it finds when models.ts is imported.
const fetch = vi.hoisted(() => {
  const mock = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

test("texts are embedded in batches of at most 100, in order", async () => {
  fetch.mockImplementation(async (_url, init) => {
    const { input }: { input: string[] } = JSON.parse(String(init?.body));
    return Response.json({
      data: input.map((text) => ({ embedding: [Number(text)] })),
    });
  });

  const embeddings = await embedTexts(
    Array.from({ length: 250 }, (_, index) => String(index)),
  );

  expect(fetch).toHaveBeenCalledTimes(3);
  expect(embeddings).toEqual(Array.from({ length: 250 }, (_, i) => [i]));
});

test("a used-up daily allocation is reported as a DailyLimitError", async () => {
  fetch.mockImplementation(async () =>
    Response.json(
      {
        errors: [
          {
            code: 4006,
            message:
              "you have used up your daily free allocation of 10,000 neurons",
          },
        ],
      },
      { status: 429, headers: { "x-should-retry": "false" } },
    ),
  );

  await expect(embedTexts(["text"])).rejects.toThrow(DailyLimitError);
  await expect(
    completeChat("model", [{ role: "user", content: "text" }]),
  ).rejects.toThrow(DailyLimitError);
});

test("any other rate limit is not a DailyLimitError", async () => {
  fetch.mockImplementation(async () =>
    Response.json(
      { error: { message: "Too many requests" } },
      { status: 429, headers: { "x-should-retry": "false" } },
    ),
  );

  await expect(embedTexts(["text"])).rejects.toMatchObject({ status: 429 });
});
