import { describe, expect, it } from "vitest";
import { computeScore as forgeScore } from "../src/shared/scoring";
import { computeScore as engineScore } from "../../packages/shared/src/scoring";

describe("the Forge copy of the score formula", () => {
  it("matches the platform formula on 500 random rubrics", () => {
    const levels = ["below", "partially_meets", "meets", "exceeds", "not_assessed", null] as const;
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let i = 0; i < 500; i++) {
      const ratings = Array.from({ length: 1 + Math.floor(rnd() * 8) }, (_, n) => ({
        id: String(n),
        level: levels[Math.floor(rnd() * levels.length)]!,
        weight: 1 + Math.floor(rnd() * 5),
      }));
      const coverageThreshold = [0, 0.5, 0.6, 1][Math.floor(rnd() * 4)]!;
      expect(forgeScore({ ratings, coverageThreshold })).toEqual(
        engineScore({ ratings, coverageThreshold }),
      );
    }
  });

  it("never counts 'not assessed' as zero", () => {
    const r = forgeScore({
      ratings: [
        { id: "a", level: "meets", weight: 3 },
        { id: "b", level: "not_assessed", weight: 1 },
      ],
      coverageThreshold: 0.6,
    });
    expect(r.score).toBe(75);
    expect(r.coverage).toBe(0.75);
  });
});
