import { describe, expect, test } from "vitest";
import { calculateVoyageProfit } from "./voyageProfitCalculator.js";

const voyage = {
  seaDays: 20,
  portDays: 10,
  cargoQuantity: 50000,
  freightRate: 20,
  demurrage: 10000,
  despatch: 4000,
  otherRevenue: 2000,
  bunkerCost: 250000,
  loadingPortCost: 40000,
  dischargingPortCost: 50000,
  canalDues: 30000,
  commissionRate: 2.5,
  otherExpenses: 13000,
  dailyHire: 15000,
};

const calculate = (changes) => calculateVoyageProfit({ ...voyage, ...changes });

describe("항차 손익", () => {
  test("기준 항차의 매출, 비용, TCE 및 용선료 차감 후 손익", () => {
    expect(calculateVoyageProfit(voyage)).toEqual({
      grossFreight: 1000000,
      commission: 25000,
      totalRevenue: 1008000,
      voyageExpenses: 408000,
      voyageContribution: 600000,
      totalVoyageDays: 30,
      tce: 20000,
      totalHire: 450000,
      voyageProfit: 150000,
    });
  });

  test.each([
    ["demurrage", 998000],
    ["despatch", 1012000],
    ["otherRevenue", 1006000],
    ["freightRate", 8000],
  ])("%s 제외 시 매출", (field, expected) => {
    expect(calculate({ [field]: 0 }).totalRevenue).toBe(expected);
  });

  test.each([
    ["bunkerCost", 158000],
    ["loadingPortCost", 368000],
    ["dischargingPortCost", 358000],
    ["canalDues", 378000],
    ["otherExpenses", 395000],
  ])("%s 제외 시 운항비", (field, expected) => {
    expect(calculate({ [field]: 0 }).voyageExpenses).toBe(expected);
  });

  test.each([
    [0, 0],
    [1.25, 12500],
    [100, 1000000],
  ])("총 운임에만 %s%% 수수료 적용", (commissionRate, expected) => {
    expect(calculate({ commissionRate }).commission).toBe(expected);
  });

  test.each([
    [0, 600000],
    [10000, 300000],
    [15000, 150000],
    [20000, 0],
    [25000, -150000],
    [30000, -300000],
  ])("일일 용선료 %i USD에서도 TCE 유지", (dailyHire, voyageProfit) => {
    expect(calculate({ dailyHire })).toMatchObject({
      voyageContribution: 600000,
      tce: 20000,
      voyageProfit,
    });
  });

  test("운항비가 매출을 초과하면 음수 TCE 허용", () => {
    expect(calculate({ bunkerCost: 1000000 })).toMatchObject({
      voyageContribution: -150000,
      tce: -5000,
      voyageProfit: -600000,
    });
  });

  test.each([[30, 0], [0, 30], [20.5, 9.5]])(
    "항해 %s일, 정박 %s일",
    (seaDays, portDays) => {
      expect(calculate({ seaDays, portDays })).toMatchObject({
        totalVoyageDays: 30,
        tce: 20000,
      });
    },
  );

  test("숫자 문자열을 변환하고 선택 입력 공란과 누락은 0으로 처리", () => {
    expect(calculateVoyageProfit({
      seaDays: " 1 ",
      portDays: ".5",
      cargoQuantity: "10",
      freightRate: "3.75",
      bunkerCost: "",
      dailyHire: " ",
    })).toMatchObject({ voyageExpenses: 0, totalHire: 0, tce: 25, voyageProfit: 37.5 });
  });

  test("소수점 운임, 수수료, 일수 및 용선료를 중간 반올림하지 않는다", () => {
    const result = calculateVoyageProfit({
      seaDays: 2.5,
      portDays: 0.75,
      cargoQuantity: 1.25,
      freightRate: 8.01,
      commissionRate: "2.5",
      dailyHire: 1.11,
    });
    expect(result.grossFreight).toBeCloseTo(10.0125, 10);
    expect(result.commission).toBeCloseTo(0.2503125, 10);
    expect(result.voyageContribution).toBeCloseTo(9.7621875, 10);
    expect(result.tce).toBeCloseTo(3.00375, 10);
    expect(result.totalHire).toBeCloseTo(3.6075, 10);
    expect(result.voyageProfit).toBeCloseTo(6.1546875, 10);
  });

  test("나누어떨어지지 않는 TCE는 표시 전 정밀도를 유지", () => {
    expect(calculate({ portDays: 5.5 }).tce).toBeCloseTo(23529.41176470588, 9);
  });
});

describe("항차 입력 검증", () => {
  test.each(Object.keys(voyage))("%s 음수 거부", (field) => {
    expect(() => calculate({ [field]: -0.01 })).toThrow(field);
  });

  test.each(["seaDays", "portDays", "cargoQuantity", "freightRate"])(
    "%s 필수 입력 누락 및 공백 거부",
    (field) => {
      for (const value of [undefined, "", " "]) {
        expect(() => calculate({ [field]: value })).toThrow(field);
      }
    },
  );

  test.each([NaN, Infinity, -Infinity, "abc", "12USD", "0x10", null, true, []])(
    "잘못된 선택 입력 %s 거부",
    (value) => {
      expect(() => calculate({ otherExpenses: value })).toThrow("otherExpenses");
    },
  );

  test("항차 0일 거부", () => {
    expect(() => calculate({ seaDays: 0, portDays: "0" })).toThrow("총 항차 일수");
  });

  test("화물량 0 거부", () => {
    expect(() => calculate({ cargoQuantity: 0 })).toThrow("cargoQuantity");
  });

  test("수수료 100% 초과 거부", () => {
    expect(() => calculate({ commissionRate: 100.01 })).toThrow("commissionRate");
  });

  test("계산 결과 오버플로 거부", () => {
    expect(() => calculate({ freightRate: Number.MAX_VALUE })).toThrow("숫자 범위");
  });
});
