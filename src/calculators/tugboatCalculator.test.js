import { describe, expect, test } from "vitest";
import {
  distributeTugboatHorsepower,
  calculateTugboatWorkBaseFee,
  calculateRoundTripTugboatBaseFee,
  calculateTugboatTimeFee,
  calculateTugboatGateTimeFee,
  calculateTugboatSurcharge,
  calculateTugboatWorkFee,
  calculateRoundTripTugboatFee,
} from "./tugboatCalculator.js";

describe("인천항 예선료", () => {
  test.each([
    { hp: 5500, count: 2, expected: [3000, 2500] },
    { hp: 8000, count: 3, expected: [3000, 2500, 2500] },
    { hp: 7000, count: 3, expected: [2500, 2500, 2000] },
    { hp: 2600, count: 2, expected: [1500, 1500] },
  ])("$hp HP / $count척 마력 배분", ({ hp, count, expected }) => {
    expect(distributeTugboatHorsepower(hp, count)).toEqual(expected);
  });

  test("북항 접안 기본료", () => {
    const northPort = calculateTugboatWorkBaseFee({
      port: "INCHEON",
      vesselType: "OCEAN",
      totalHp: 5500,
      count: 2,
    });
    expect(northPort.totalBaseFee).toBe(1740210);
  });

  test("북항 왕복 기본료", () => {
    const roundTrip = calculateRoundTripTugboatBaseFee({
      port: "INCHEON",
      grt: 20000,
      vesselType: "OCEAN",
      pilotageRoute: "PALMI_NORTH_PORT",
    });
    expect(roundTrip.arrivalTotal).toBe(1740210);
    expect(roundTrip.departureTotal).toBe(1740210);
    expect(roundTrip.totalBaseFee).toBe(3480420);
  });

  test.each([
    { minutes: 60, expected: 100000 },
    { minutes: 61, expected: 150000 },
    { minutes: 90, expected: 150000 },
    { minutes: 91, expected: 200000 },
    { minutes: 120, expected: 200000 },
  ])("일반 $minutes분 사용료", ({ minutes, expected }) => {
    expect(calculateTugboatTimeFee(100000, minutes).totalFee).toBe(expected);
  });

  test.each([
    { minutes: 1, expected: 50000 },
    { minutes: 30, expected: 50000 },
    { minutes: 31, expected: 100000 },
    { minutes: 60, expected: 100000 },
    { minutes: 61, expected: 150000 },
    { minutes: 90, expected: 150000 },
    { minutes: 120, expected: 200000 },
  ])("갑문 $minutes분 사용료", ({ minutes, expected }) => {
    expect(calculateTugboatGateTimeFee(100000, minutes).totalFee).toBe(expected);
  });

  test.each([
    {
      name: "야간",
      options: { isNight: true },
      expected: 30000,
    },
    {
      name: "휴일",
      options: { isHoliday: true },
      expected: 30000,
    },
    {
      name: "야간+휴일",
      options: { isNight: true, isHoliday: true },
      expected: 30000,
    },
    {
      name: "야간+위험화물",
      options: { isNight: true, isDangerousCargo: true },
      expected: 60000,
    },
    {
      name: "야간+휴일+위험화물",
      options: {
        isNight: true,
        isHoliday: true,
        isDangerousCargo: true,
      },
      expected: 60000,
    },
  ])("$name 할증", ({ options, expected }) => {
    const result = calculateTugboatSurcharge({ baseFee: 100000, ...options });
    expect(result.totalSurcharge).toBe(expected);
  });

  test("북항 야간 접안 90분", () => {
    const workFee = calculateTugboatWorkFee({
      port: "INCHEON",
      vesselType: "OCEAN",
      type: "BERTHING",
      totalHp: 5500,
      count: 2,
      minutes: 90,
      isNight: true,
    });
    expect(workFee).toMatchObject({
      totalBaseFee: 1740210,
      timeFee: 2610315,
      nightFee: 522063,
      totalFee: 3132378,
    });
  });

  test("북항 야간 입항 및 주간 출항 합계", () => {
    const roundTripFee = calculateRoundTripTugboatFee({
      port: "INCHEON",
      grt: 20000,
      vesselType: "OCEAN",
      pilotageRoute: "PALMI_NORTH_PORT",

      arrival: {
        berthingMinutes: 90,
        isNight: true,
      },

      departure: {
        berthingMinutes: 60,
        isNight: false,
      },
    });
    expect(roundTripFee.arrivalTotal).toBe(3132378);
    expect(roundTripFee.departureTotal).toBe(1740210);
    expect(roundTripFee.totalTugboatFee).toBe(4872588);
  });
});
