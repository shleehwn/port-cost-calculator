import { describe, expect, test } from "vitest";
import {
  getEstimatedTugboatStandard,
  getTugboatWorkStandards,
} from "./tugboatStandardsCalculator.js";

describe("인천항 예선 사용 기준", () => {
  test.each([
    { gt: 5000, gate: "gate10k", hp: 2800, count: 2 },
    { gt: 9999, gate: "gate10k", hp: 4800, count: 2 },
    { gt: 10000, gate: "gate50k", hp: 6000, count: 3 },
    { gt: 20000, gate: "gate50k", hp: 8000, count: 3 },
  ])("$gt GT 갑문 및 입항 기준", ({ gt, gate, hp, count }) => {
    expect(getEstimatedTugboatStandard("INCHEON", gt)).toMatchObject({
      gate,
      gateArrival: { hp, count },
    });
  });

  test("내항 20,000GT 작업별 마력", () => {
    const inner = getTugboatWorkStandards("INCHEON", 20000, "PALMI_INNER_HARBOR");
    expect(inner.arrival).toHaveLength(2);
    expect(inner.arrival[0].hp).toBe(8000);
    expect(inner.arrival[1].hp).toBe(5500);
    expect(inner.departure[1].hp).toBe(7000);
  });

  test("북항 20,000GT 작업 기준", () => {
    const north = getTugboatWorkStandards("INCHEON", 20000, "PALMI_NORTH_PORT");
    expect(north.arrival).toHaveLength(1);
    expect(north.arrival[0].hp).toBe(5500);
    expect(north.departure[0].count).toBe(2);
  });
});
