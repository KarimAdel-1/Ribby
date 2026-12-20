import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, unknown>();
vi.mock("@forge/kvs", () => ({
  kvs: {
    get: async (k: string) => store.get(k),
    set: async (k: string, v: unknown) => void store.set(k, v),
    delete: async (k: string) => void store.delete(k),
  },
}));
let created = 0;
vi.mock("../src/backend/atlassian", async (orig) => ({
  ...(await orig<object>()),
  createCandidateIssue: async () => {
    created++;
    return { id: `${10000 + created}`, key: `HIRE-${created}` };
  },
}));
vi.mock("../src/backend/store", async (orig) => ({
  ...(await orig<object>()),
  getSettings: async () => ({ hiringProjectKey: "HIRE" }),
  getRole: async () => undefined,
}));

const { addCandidate } = await import("../src/backend/service");

describe("add candidate", () => {
  beforeEach(() => {
    store.clear();
    created = 0;
  });

  it("returns the first work item when the same request is sent again", async () => {
    const first = await addCandidate({ name: "Maya Okafor", requestId: "req-12345678" });
    const again = await addCandidate({ name: "Maya Okafor", requestId: "req-12345678" });
    expect(again).toEqual(first);
    expect(created).toBe(1);
  });

  it("creates one for each new request", async () => {
    await addCandidate({ name: "Maya Okafor", requestId: "req-aaaaaaaa" });
    await addCandidate({ name: "Leo Hart", requestId: "req-bbbbbbbb" });
    expect(created).toBe(2);
  });
});
