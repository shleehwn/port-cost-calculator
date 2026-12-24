import { describe, expect, test } from "vitest";
import {
  calculatePilotage,
  calculateRoundTripPilotage,
  calculateBerthingSurcharge,
  calculateRoundTripBerthingSurcharge,
  calculateFinalPilotageFee,
  calculateFinalRoundTripPilotage,
  calculateTimeSurcharge,
  calculateDangerousCargoSurcharge,
} from "./pilotageCalculator.js";

const voyage = {
  port: "INCHEON",
  pilotageRoute: "PALMI_NORTH_PORT",
  grt: 20000,
  arrivalDraft: 10,
  departureDraft: 6,
};

// pilotageRates.js 북항 163,940원, 항내이동 97,800원.
// GT 초과 19단위, 흘수 초과 입항 24단위 / 출항 10단위로 각각 530%, 390%.
describe("인천 북항 도선료", () => {
  test("입항 기본료와 GT·흘수 초과료", () => {
    expect(calculatePilotage({
      port: "INCHEON",
      route: "PALMI_NORTH_PORT",
      grt: 20000,
      draft: 10,
    })).toMatchObject({
      baseRate: 163940,
      extraGtUnits: 19,
      extraDraftUnits: 24,
      gtSurcharge: 311486,
      draftSurcharge: 393456,
      subtotal: 868882,
    });
  });

  test("입출항 흘수별 소계와 왕복 합계", () => {
    expect(calculateRoundTripPilotage(voyage)).toMatchObject({
      arrival: { subtotal: 868882 },
      departure: { extraDraftUnits: 10, draftSurcharge: 163940, subtotal: 639366 },
      subtotal: 1508248,
      totalPilotageFee: 1508248,
    });
  });

  test("1,000GT, 흘수 3m는 편도마다 최저 도선료 적용", () => {
    const result = calculateRoundTripPilotage({
      ...voyage,
      grt: 1000,
      arrivalDraft: 3,
      departureDraft: 3,
    });
    expect(result).toMatchObject({
      arrival: { subtotal: 163940, pilotageFee: 270000 },
      departure: { subtotal: 163940, pilotageFee: 270000 },
      totalPilotageFee: 540000,
    });
  });

  test("접안 가산료는 항내이동요금의 30%", () => {
    const result = calculateBerthingSurcharge({
      port: "INCHEON",
      grt: 20000,
      draft: 10,
    });
    expect(result).toMatchObject({ movementFee: 518340, surcharge: 155502 });
  });

  test.each([
    ["기본 접·이안", {}, 381420, 114426, 269928],
    ["접안만", { arrivalBerthing: true, departureUnberthing: false }, 0, 0, 155502],
  ])("%s 가산료", (_, options, movementFee, surcharge, totalSurcharge) => {
    const result = calculateRoundTripBerthingSurcharge({ ...voyage, ...options });
    expect(result).toMatchObject({
      arrival: { movementFee: 518340, surcharge: 155502 },
      departure: { movementFee, surcharge },
      totalSurcharge,
    });
  });

  test("접안 가산료 합산 후 최저 도선료 적용", () => {
    const result = calculateFinalPilotageFee({
      basicPilotage: 200000,
      berthingSurcharge: 60000,
    });
    expect(result).toMatchObject({
      calculatedFee: 260000,
      minimumFee: 270000,
      finalFee: 270000,
    });
  });

  test.each([
    ["평일 주간", {}, 0],
    ["야간", { isNight: true }, 434441],
    ["공휴일 주간", { isHoliday: true }, 260664],
    ["공휴일 야간", { isHoliday: true, isNight: true }, 434441],
  ])("%s 시간 할증", (_, options, expected) => {
    const result = calculateTimeSurcharge({ basicPilotage: 868882, ...options });
    expect(result.surcharge).toBe(expected);
  });

  test.each([
    [true, 173776],
    [false, 0],
  ])("위험물 여부 %s에 따른 할증", (isDangerousCargo, expected) => {
    const result = calculateDangerousCargoSurcharge({
      basicPilotage: 868882,
      isDangerousCargo,
    });
    expect(result.surcharge).toBe(expected);
  });
});

describe("인천 북항 접·이안 포함 최종 도선료", () => {
  const trip = { ...voyage, arrivalBerthing: true, departureUnberthing: true };

  test("일반 왕복", () => {
    expect(calculateFinalRoundTripPilotage(trip)).toMatchObject({
      arrival: { finalFee: 1024384 },
      departure: { finalFee: 753792 },
      totalFinalPilotageFee: 1778176,
    });
  });

  test("입항 야간 50%, 출항 공휴일 30% 할증", () => {
    const result = calculateFinalRoundTripPilotage({
      ...trip,
      arrivalNight: true,
      arrivalHoliday: false,
      departureNight: false,
      departureHoliday: true,
    });
    expect(result).toMatchObject({
      arrivalTime: { surcharge: 434441 },
      departureTime: { surcharge: 191809 },
      totalTimeSurcharge: 626250,
      arrival: { finalFee: 1458825 },
      departure: { finalFee: 945601 },
      totalFinalPilotageFee: 2404426,
    });
  });

  test("입항에만 위험물 20% 할증", () => {
    const result = calculateFinalRoundTripPilotage({
      ...trip,
      arrivalNight: false,
      arrivalHoliday: false,
      departureNight: false,
      departureHoliday: false,
      arrivalDangerousCargo: true,
      departureDangerousCargo: false,
    });
    expect(result).toMatchObject({
      arrivalDangerous: { surcharge: 173776 },
      departureDangerous: { surcharge: 0 },
      totalDangerousSurcharge: 173776,
      arrival: { finalFee: 1198160 },
      departure: { finalFee: 753792 },
      totalFinalPilotageFee: 1951952,
    });
  });
});
