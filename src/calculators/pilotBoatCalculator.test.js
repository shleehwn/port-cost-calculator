import { describe, expect, test } from "vitest";
import {
  calculatePilotBoatFee,
  calculateRoundTripPilotBoatFee,
} from "./pilotBoatCalculator.js";

describe("인천항 도선선료", () => {
  test.each([
    ["PALMI_NORTH_PORT", { baseFee: 499860 }],
    ["PALMI_SOUTH_PORT", { baseFee: 463660 }],
    ["PALMI_INNER_HARBOR", { baseFee: 340430, carServiceFee: 54800, finalFee: 395230 }],
    ["PALMI_ANCHORAGE", { baseFee: 481760, finalFee: 481760 }],
    ["NEW_PORT", { baseFee: 735160, finalFee: 735160 }],
  ])("%s 주간 도선선료", (route, expected) => {
    const fee = calculatePilotBoatFee({
      port: "INCHEON",
      route,
      isNight: false,
      isHoliday: false,
    });
    expect(fee).toMatchObject(expected);
  });

  test("북항 입항에만 야간 할증 적용", () => {
    const roundTrip = calculateRoundTripPilotBoatFee({
      port: "INCHEON",
      pilotageRoute: "PALMI_NORTH_PORT",
      arrivalNight: true,
      arrivalHoliday: false,
      departureNight: false,
      departureHoliday: false,
    });
    expect(roundTrip.arrival.finalFee).toBe(749790);
    expect(roundTrip.departure.finalFee).toBe(499860);
    expect(roundTrip.totalPilotBoatFee).toBe(1249650);
  });
});
