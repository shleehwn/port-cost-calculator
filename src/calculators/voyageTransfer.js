import { calculateFuelCostByOperation } from "./fuelConsumptionCalculator.js";

const ports = ["loadingPortCost", "dischargingPortCost"];
const fuelFields = ["bunkerCost", "seaDays", "portDays"];

function nonNegative(value, field) {
  if (typeof value === "string" && /^\+?(?:\d+\.?\d*|\.\d+)$/.test(value.trim())) {
    value = Number(value);
  }
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(field + " 값이 올바르지 않습니다.");
  }
  return value;
}

// Phase 1은 지수 표기 문자열을 받지 않으므로 유효 숫자를 그대로 풀어 쓴다.
function decimal(value) {
  const [digits, exponent] = String(value).split("e");
  if (!exponent) return digits;
  const plain = digits.replace(".", "");
  const point = 1 + Number(exponent);
  if (point <= 0) return "0." + "0".repeat(-point) + plain;
  if (point >= plain.length) return plain.padEnd(point, "0");
  return plain.slice(0, point) + "." + plain.slice(point);
}

export function convertPortCostToUSD(amountKRW, exchangeRate) {
  const rate = nonNegative(exchangeRate, "exchangeRate");
  if (!rate) throw new RangeError("exchangeRate는 0보다 커야 합니다.");
  return nonNegative(nonNegative(amountKRW, "amountKRW") / rate, "amountUSD");
}

// 원본 입력 변경 또는 계산 실패 시 호출 측에서 현재 snapshot을 null로 지운다.
// 환율과 전달 대상 변경은 새 항비 계산이 아니다.
export function capturePortResult(result, totalEstimatedCost) {
  if (!result || !Number.isFinite(result.total) || result.total < 0) {
    throw new Error("항비를 먼저 계산하세요.");
  }
  return Object.freeze({
    source: "PORT",
    calculationId: Symbol("PORT"),
    amountKRW: nonNegative(totalEstimatedCost, "totalEstimatedCost"),
    anchorageIncluded: false,
  });
}

// 기존 엔진 호출을 감싸 계산에 사용한 체류 일수와 결과를 한 번에 확보한다.
export function calculateFuelSnapshot(params) {
  const inputs = { ...params };
  for (const key of [
    "dwt", "distanceNm", "speedKnots", "seaMargin", "idleDays", "workingDays",
    "vlsfoPrice", "mgoPrice", "seaVlsfoDaily", "seaMgoDaily", "idleVlsfoDaily",
    "idleMgoDaily", "workingVlsfoDaily", "workingMgoDaily",
  ]) {
    if (inputs[key] !== undefined) inputs[key] = nonNegative(inputs[key], key);
  }
  const { idleDays = 0, workingDays = 0 } = inputs;
  const result = calculateFuelCostByOperation(inputs);
  const snapshot = Object.freeze({
    source: "FUEL",
    calculationId: Symbol("FUEL"),
    bunkerCost: nonNegative(result.totalCost, "totalCost"),
    seaDays: nonNegative(result.seaDays, "seaDays"),
    idleDays,
    workingDays,
    portDays: nonNegative(idleDays + workingDays, "portDays"),
  });
  return { result, snapshot };
}

function requireSnapshot(snapshot, source) {
  if (snapshot?.source !== source || typeof snapshot.calculationId !== "symbol") {
    throw new Error("원본을 다시 계산하세요.");
  }
}

export function createPortTransfer(snapshot, target, exchangeRate) {
  requireSnapshot(snapshot, "PORT");
  if (!ports.includes(target)) throw new Error("항비 반영 대상을 선택하세요.");
  const amount = convertPortCostToUSD(snapshot.amountKRW, exchangeRate);
  return Object.freeze({
    snapshot,
    exchangeRate: Number(exchangeRate),
    values: Object.freeze({ [target]: amount }),
  });
}

export function createFuelTransfer(snapshot, selected) {
  requireSnapshot(snapshot, "FUEL");
  if (!Array.isArray(selected) || !selected.length ||
      new Set(selected).size !== selected.length) {
    throw new Error("연계 항목을 중복 없이 선택하세요.");
  }
  const values = {};
  for (const key of selected) {
    if (!fuelFields.includes(key)) throw new Error("잘못된 연료 연계 항목입니다.");
    values[key] = nonNegative(snapshot[key], key);
  }
  return Object.freeze({ snapshot, values: Object.freeze(values) });
}

function alreadyApplied(state, transfer, key, value) {
  const origin = state.origins?.[key];
  return origin?.calculationId === transfer.snapshot.calculationId &&
    origin.exchangeRate === transfer.exchangeRate &&
    origin.status === "IMPORTED" && origin.appliedValue === value &&
    state.form[key] === decimal(value);
}

// current는 미리보기 당시 값이 아닌 반영 시점의 최신 원본이다.
export function getTransferConflicts(state, transfer, current) {
  const { form, origins = {} } = state;
  if (!current || current !== transfer.snapshot) {
    throw new Error("원본이 변경되었습니다. 다시 계산하고 선택하세요.");
  }
  // 확인 창을 거친 요청도 전체 항목을 재검증한 뒤에만 반영한다.
  const keys = Object.keys(transfer.values);
  const expected = current.source === "PORT"
    ? createPortTransfer(current, keys[0], transfer.exchangeRate)
    : createFuelTransfer(current, keys);
  if (keys.some((key) => !Object.hasOwn(expected.values, key) ||
      expected.values[key] !== transfer.values[key])) {
    throw new Error("전달 값이 원본과 일치하지 않습니다.");
  }
  const conflicts = [];
  for (const [key, value] of Object.entries(transfer.values)) {
    const old = form[key];
    const origin = origins[key];
    if (alreadyApplied(state, transfer, key, value)) continue;
    const hasValue = old !== undefined && old !== "";
    if (origin?.status === "EDITED" ||
        (hasValue && Number(old) !== value && (Number(old) !== 0 || origin))) {
      conflicts.push({ type: "REPLACE", key, old, value });
    }
    if (current.source === "PORT") {
      const other = ports.find((port) => port !== key);
      if (origins[other]?.calculationId === current.calculationId) {
        conflicts.push({ type: "DUPLICATE_PORT", key, other });
      }
    }
  }
  return conflicts;
}

export function applyVoyageTransfer(state, transfer, current, options = {}) {
  const conflicts = getTransferConflicts(state, transfer, current);
  const blocked = conflicts.some(({ type }) => type === "REPLACE"
    ? options.replace !== true : options.allowDuplicatePort !== true);
  if (blocked) return { state, conflicts, applied: false };

  const form = { ...state.form };
  const origins = { ...state.origins };
  let changed = false;
  for (const [key, value] of Object.entries(transfer.values)) {
    if (alreadyApplied(state, transfer, key, value)) continue;


    form[key] = decimal(value);
    origins[key] = {
      ...current,
      exchangeRate: transfer.exchangeRate,
      appliedValue: value,
      status: "IMPORTED",
    };
    changed = true;
  }
  const next = changed ? { ...state, form, origins, result: null, error: null } : state;
  return { state: next, conflicts, applied: changed };
}

export function editVoyageField(state, key, value) {
  if (state.form[key] === value) return state;
  const origins = { ...state.origins };
  origins[key] = origins[key]
    ? { ...origins[key], status: origins[key].source ? "EDITED" : "MANUAL" }
    : { status: "MANUAL" };
  return { ...state, form: { ...state.form, [key]: value }, origins, result: null, error: null };
}
