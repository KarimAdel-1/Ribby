import { describe, expect, it } from "vitest";
import { parseOpenInterview } from "../src/main/open-link";

/** "Open in Ribby" links (the web app's launch page → the desktop app). */

const w = "11111111-1111-4111-8111-111111111111";
const i = "22222222-2222-4222-8222-222222222222";

describe("parseOpenInterview", () => {
  it("reads the interview and workspace", () => {
    expect(parseOpenInterview(`ribby://interview/${i}?workspace=${w}`)).toEqual({
      workspaceId: w,
      interviewId: i,
    });
    expect(parseOpenInterview(`ribby://interview/${i.toUpperCase()}/?workspace=${w}`)).toEqual({
      workspaceId: w,
      interviewId: i,
    });
  });

  it("ignores auth callbacks, other schemes, missing or malformed IDs", () => {
    for (const url of [
      `ribby://auth/callback?code=x&state=y`,
      `https://interview/${i}?workspace=${w}`,
      `ribby://interview/${i}`,
      `ribby://interview/not-a-uuid?workspace=${w}`,
      `ribby://interview/${i}?workspace=../../etc`,
      `ribby://interview/${i}/extra?workspace=${w}`,
      "not a url",
    ])
      expect(parseOpenInterview(url), url).toBeNull();
  });

  it("reads a Jira hand-off (one-time code and verifier) only when both are well formed", () => {
    const code = "c".repeat(43);
    const verifier = "v".repeat(43);
    expect(
      parseOpenInterview(`ribby://interview/${i}?workspace=${w}&code=${code}&verifier=${verifier}`),
    ).toEqual({
      workspaceId: w,
      interviewId: i,
      handoff: { code, verifier },
    });
    expect(parseOpenInterview(`ribby://interview/${i}?workspace=${w}&code=${code}`)).toEqual({
      workspaceId: w,
      interviewId: i,
    });
    expect(parseOpenInterview(`ribby://interview/${i}?workspace=${w}&code=x&verifier=y`)).toEqual({
      workspaceId: w,
      interviewId: i,
    });
    expect(
      parseOpenInterview(
        `ribby://interview/${i}?workspace=${w}&code=${code}&verifier=${"<script>".repeat(5)}`,
      ),
    ).toEqual({
      workspaceId: w,
      interviewId: i,
    });
  });
});
