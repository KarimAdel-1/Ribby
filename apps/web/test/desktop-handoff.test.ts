import { describe, expect, it } from "vitest";
import { desktopLinkFromHash } from "@/components/desktop/desktop-handoff";

describe("desktopLinkFromHash", () => {
  const link =
    "ribby://interview/5887cddd-e835-4aab-9c8c-9f5fbc9f0b98?workspace=e1b917c7-8975-44ea-ae3a-317f4140a206&code=abc_DEF-1&verifier=xyz";

  it("accepts the interview link Forge puts in the fragment", () => {
    expect(desktopLinkFromHash(`#${encodeURIComponent(link)}`)).toBe(link);
  });

  it("refuses anything else", () => {
    expect(desktopLinkFromHash("")).toBeNull();
    expect(desktopLinkFromHash("#javascript:alert(1)")).toBeNull();
    expect(desktopLinkFromHash(`#${encodeURIComponent("https://evil.example/")}`)).toBeNull();
    expect(desktopLinkFromHash("#ribby://auth?code=1&state=2")).toBeNull();
    expect(desktopLinkFromHash("#%E0%A4%A")).toBeNull();
  });
});
