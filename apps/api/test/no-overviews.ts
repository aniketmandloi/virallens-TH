import { vi } from "vitest";

// Processing a document also asks the model for its overview, which only overview.test.ts is about.
vi.mock("../src/overview.ts");
