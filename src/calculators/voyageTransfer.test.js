import { describe, expect, test } from "vitest";
import { calculateVoyageProfit } from "./voyageProfitCalculator.js";
import {
  applyVoyageTransfer,
  calculateFuelSnapshot,
  capturePortResult,
  convertPortCostToUSD,
  createFuelTransfer,
  createPortTransfer,
  editVoyageField,
  getTransferConflicts,
} from "./voyageTransfer.js";

const loading = "loadingPortCost";
const discharge = "dischargingPortCost";
const port = capturePortResult({ total: 13000000, anchorage: 99999 }, 14000000);
const load = createPortTransfer(port, loading, "1400");
const empty = { form: {}, origins: {} };
const fuelParams = {
  dwt: 58000, distanceNm: 5760, speedKnots: 12, seaMargin: 0,
  idleDays: "3", workingDays: "7",
  seaVlsfoDaily: 25, seaMgoDaily: 0,
  idleVlsfoDaily: 0, idleMgoDaily: 0,
  workingVlsfoDaily: 0, workingMgoDaily: 0,
  vlsfoPrice: 500, mgoPrice: 800,
};
const fuel = calculateFuelSnapshot(fuelParams).snapshot;
const all = ["bunkerCost", "seaDays", "portDays"];
const bundle = createFuelTransfer(fuel, all);

describe("항비 및 환율", () => {
  test.each([
    [14000000, 1400, 10000],
    [28000000, "1400", 20000],
    [7033600, 1400, 5024],
    [14000000, 1350, 10370.37037037037],
    [14000000, 1425.5, 9821.115398105927],
    [0, 1400, 0],
  ])("%s원, 환율 %s", (amount, rate, expected) => {
    expect(convertPortCostToUSD(amount, rate)).toBeCloseTo(expected, 10);
  });

  test.each([0, -1, "", " ", "abc", NaN, Infinity, true, null, "0x10"])(
    "환율 %s 거부", (rate) => {
      expect(() => convertPortCostToUSD(1, rate)).toThrow("exchangeRate");
    },
  );

  test.each([-1, Infinity, NaN, "", null, "12USD"])("항비 %s 거부", (value) => {
    expect(() => capturePortResult({ total: 0 }, value)).toThrow();
  });

  test("환산 오버플로 거부", () => {
    expect(() => convertPortCostToUSD(1, Number.MIN_VALUE)).toThrow("amountUSD");
  });

  test("미계산 0과 실제 0 구분", () => {
    expect(() => capturePortResult(null, 0)).toThrow();
    const zero = createPortTransfer(capturePortResult({ total: 0 }, 0), loading, 1400);
    expect(zero.values[loading]).toBe(0);
  });

  test("PDA 최종 합계만 환산하고 정박료는 제외", () => {
    expect(load.values).toEqual({ loadingPortCost: 10000 });
    expect(port.anchorageIncluded).toBe(false);
    expect(() => createPortTransfer(port, "bunkerCost", 1400)).toThrow();
  });

  test("입력 변경 및 재계산 후 이전 요청 거부", () => {
    expect(() => createPortTransfer(null, loading, 1400)).toThrow();
    expect(() => applyVoyageTransfer(empty, load, null)).toThrow();
    const next = capturePortResult({ total: 13000000 }, 14000000);
    expect(() => applyVoyageTransfer(empty, load, next)).toThrow();
  });
});

describe("단일 구간 연료비와 일수", () => {
  test.each([
    [["bunkerCost"]], [["seaDays"]], [["portDays"]],
    [["bunkerCost", "seaDays"]], [["bunkerCost", "portDays"]],
    [["seaDays", "portDays"]], [all],
  ])("선택 항목만 반영 %j", (selected) => {
    const transfer = createFuelTransfer(fuel, selected);
    const form = { bunkerCost: "1", seaDays: "2", portDays: "3", vesselName: "MV" };
    const result = applyVoyageTransfer({ form }, transfer, fuel, { replace: true });
    const expected = { bunkerCost: "250000", seaDays: "20", portDays: "10" };
    expect(result.state.form.vesselName).toBe("MV");
    for (const key of all) {
      expect(result.state.form[key]).toBe(selected.includes(key) ? expected[key] : form[key]);
    }
  });

  test.each([[[]], [["dailyHire"]], [["seaDays", "seaDays"]]])(
    "잘못된 선택 %j 거부", (keys) => {
      expect(() => createFuelTransfer(fuel, keys)).toThrow();
    },
  );

  test("동일 시점의 일수 사용, Sea Margin 한 번만 반영, 접안시간 제외", () => {
    const params = { ...fuelParams, seaMargin: 5, idleDays: 2.5, berthHours: 48 };
    const { snapshot, result } = calculateFuelSnapshot(params);
    params.workingDays = 99;
    result.totalCost = 1;
    expect(createFuelTransfer(snapshot, all).values).toEqual({
      bunkerCost: 262500, seaDays: 21, portDays: 9.5,
    });
  });

  test("계산된 0원은 허용, 결과 무효화 또는 재계산 시 이전 요청 거부", () => {
    const zero = calculateFuelSnapshot({ ...fuelParams, vlsfoPrice: 0 }).snapshot;
    expect(createFuelTransfer(zero, ["bunkerCost"]).values.bunkerCost).toBe(0);
    expect(() => createFuelTransfer(null, all)).toThrow();
    expect(() => applyVoyageTransfer(empty, bundle, null)).toThrow();
    expect(() => applyVoyageTransfer(empty, bundle, zero)).toThrow();
  });

  test.each([
    ["idleDays", -1], ["workingDays", NaN], ["idleDays", " "],
    ["vlsfoPrice", Infinity], ["mgoPrice", false], ["distanceNm", "abc"],
    ["vlsfoPrice", Number.MAX_VALUE], ["speedKnots", Number.MIN_VALUE],
  ])("%s 비정상 값 %s 거부", (key, value) => {
    expect(() => calculateFuelSnapshot({ ...fuelParams, [key]: value })).toThrow();
  });
});

describe("교체, 중복 사용 및 수동 편집", () => {
  const imported = applyVoyageTransfer(empty, load, port).state;

  test("환율이 달라도 같은 항비를 양쪽에 쓰려면 별도 확인 필요", () => {
    const other = createPortTransfer(port, discharge, 1000);
    expect(getTransferConflicts(imported, other, port)).toEqual([
      { type: "DUPLICATE_PORT", key: discharge, other: loading },
    ]);
    expect(applyVoyageTransfer(imported, other, port, { replace: true }).state).toBe(imported);
    const approved = applyVoyageTransfer(imported, other, port, { allowDuplicatePort: true });
    expect(approved.state.form).toEqual({ [loading]: "10000", [discharge]: "14000" });
    expect(applyVoyageTransfer(approved.state, other, port).state).toBe(approved.state);
  });

  test("환율 변경 시 기존 원본 식별자를 유지하고 금액만 교체", () => {
    const revised = createPortTransfer(port, loading, 1000);
    expect(applyVoyageTransfer(imported, revised, port).applied).toBe(false);
    const { state } = applyVoyageTransfer(imported, revised, port, { replace: true });
    expect(state.form[loading]).toBe("14000");
    expect(state.origins[loading].calculationId).toBe(imported.origins[loading].calculationId);
    expect(state.origins[loading].exchangeRate).toBe(1000);
  });

  test("수동 수정한 0원도 확인 없이 교체하지 않는다", () => {
    const edited = editVoyageField(imported, loading, "0");
    expect(applyVoyageTransfer(edited, load, port).state).toBe(edited);
  });

  test("금액이 같은 별도 항비는 중복으로 취급하지 않음", () => {
    const next = capturePortResult({ total: 14000000 }, 14000000);
    expect(getTransferConflicts(imported, createPortTransfer(next, discharge, 1400), next)).toEqual([]);
  });

  test("수동 수정 이력 보존 및 명시적 교체", () => {
    const edited = editVoyageField(imported, loading, "8000");
    expect(edited.origins[loading]).toMatchObject({
      status: "EDITED", appliedValue: 10000, exchangeRate: 1400, amountKRW: 14000000,
    });
    expect(applyVoyageTransfer(edited, load, port).state).toBe(edited);
    const other = createPortTransfer(port, discharge, 1400);
    expect(applyVoyageTransfer(edited, other, port, { allowDuplicatePort: true })
      .state.form[loading]).toBe("8000");
    const updated = applyVoyageTransfer(edited, load, port, { replace: true });
    expect(updated.state.form[loading]).toBe("10000");
    expect(updated.state.origins[loading].status).toBe("IMPORTED");
    expect(edited.form[loading]).toBe("8000");
  });

  test("한 항목이라도 충돌하면 다중 반영 전체 보류", () => {
    const state = editVoyageField(empty, "seaDays", "15");
    expect(state.origins.seaDays.status).toBe("MANUAL");
    const blocked = applyVoyageTransfer(state, bundle, fuel);
    expect(blocked.state).toBe(state);
    expect(blocked.conflicts[0].type).toBe("REPLACE");
    expect(state.form).toEqual({ seaDays: "15" });
  });

  test("전달 항목 변조 시 일괄 거부", () => {
    const invalid = { ...bundle, values: { ...bundle.values, portDays: NaN } };
    expect(() => applyVoyageTransfer(empty, invalid, fuel)).toThrow();
    expect(empty.form).toEqual({});
  });

  test("0으로 교체 시 확인 후 기존 손익과 오류 초기화", () => {
    const state = { ...imported, result: {}, error: "old" };
    const zero = capturePortResult({ total: 0 }, 0);
    const transfer = createPortTransfer(zero, loading, 1400);
    expect(applyVoyageTransfer(state, transfer, zero).state).toBe(state);
    expect(applyVoyageTransfer(state, transfer, zero, { replace: true }).state)
      .toMatchObject({ form: { [loading]: "0" }, result: null, error: null });
  });
});

describe("Voyage P&L 통합", () => {
  const base = {
    cargoQuantity: 50000, freightRate: 20, demurrage: 10000, despatch: 4000,
    otherRevenue: 2000, canalDues: 30000, commissionRate: 2.5,
    otherExpenses: 13000, dailyHire: 15000,
  };

  test.each([1e-8, 1e21, 14000000 / 1350])("정밀도 및 십진 문자열 호환 %s", (amount) => {
    const source = capturePortResult({ total: amount }, amount);
    const transfer = createPortTransfer(source, loading, 1);
    const { form } = applyVoyageTransfer(empty, transfer, source).state;
    expect(form[loading]).not.toMatch(/e/i);
    expect(Number(form[loading])).toBe(amount);
    expect(calculateVoyageProfit({
      ...form, cargoQuantity: 1, freightRate: 0, seaDays: 1, portDays: 0,
    }).voyageExpenses).toBe(amount);
  });

  test("양항 항비와 연료를 3회 반영해도 직접 입력과 동일하며 수동 조정 가능", () => {
    const transfers = [bundle];
    for (const [key, amount] of [[loading, 56000000], [discharge, 70000000]]) {
      transfers.push(createPortTransfer(capturePortResult({ total: amount }, amount), key, 1400));
    }
    const expected = {
      grossFreight: 1000000, totalRevenue: 1008000, commission: 25000,
      voyageExpenses: 408000, voyageContribution: 600000, totalVoyageDays: 30,
      totalHire: 450000, tce: 20000, voyageProfit: 150000,
    };
    expect(calculateVoyageProfit({
      ...base, seaDays: 20, portDays: 10, bunkerCost: 250000,
      loadingPortCost: 40000, dischargingPortCost: 50000,
    })).toEqual(expected);
    let state = { form: base };
    for (let pass = 0; pass < 3; pass++) {
      for (const transfer of transfers) {
        const next = applyVoyageTransfer(state, transfer, transfer.snapshot);
        expect(next.conflicts).toEqual([]);
        expect(next.applied).toBe(pass === 0);
        if (pass) expect(next.state).toBe(state);
        state = next.state;
      }
      const result = calculateVoyageProfit(state.form);
      expect(result).toEqual(expected);
      state = { ...state, result };
    }
    const edited = editVoyageField(state, "bunkerCost", "260000");
    expect(edited.result).toBeNull();
    expect(calculateVoyageProfit(edited.form).voyageProfit).toBe(140000);
    expect(fuel.bunkerCost).toBe(250000);
  });
});
