function readNumber(value, field, required = false) {
  if (typeof value === "string") value = value.trim();
  if (value === undefined || value === "") {
    if (required) throw new TypeError(field + " 입력이 필요합니다.");
    return 0;
  }

  if (typeof value === "string" && /^\+?(?:\d+\.?\d*|\.\d+)$/.test(value)) {
    value = Number(value);
  }
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(field + "에 0 이상의 유효한 숫자를 입력하세요.");
  }
  return value;
}

// 금액은 USD, TCE는 USD/day. 반올림은 표시 단계에서만 처리한다.
export function calculateVoyageProfit(input = {}) {
  const seaDays = readNumber(input.seaDays, "seaDays", true);
  const portDays = readNumber(input.portDays, "portDays", true);
  const totalVoyageDays = seaDays + portDays;
  if (totalVoyageDays === 0) {
    throw new RangeError("총 항차 일수는 0일보다 커야 합니다.");
  }

  const cargoQuantity = readNumber(input.cargoQuantity, "cargoQuantity", true);
  if (cargoQuantity === 0) {
    throw new RangeError("cargoQuantity는 0보다 커야 합니다.");
  }
  const freightRate = readNumber(input.freightRate, "freightRate", true);
  const commissionRate = readNumber(input.commissionRate, "commissionRate");
  if (commissionRate > 100) {
    throw new RangeError("commissionRate는 100% 이하여야 합니다.");
  }

  const grossFreight = cargoQuantity * freightRate;
  const commission = (grossFreight * commissionRate) / 100;
  const totalRevenue =
    grossFreight +
    readNumber(input.demurrage, "demurrage") -
    readNumber(input.despatch, "despatch") +
    readNumber(input.otherRevenue, "otherRevenue");
  const voyageExpenses =
    readNumber(input.bunkerCost, "bunkerCost") +
    readNumber(input.loadingPortCost, "loadingPortCost") +
    readNumber(input.dischargingPortCost, "dischargingPortCost") +
    readNumber(input.canalDues, "canalDues") +
    commission +
    readNumber(input.otherExpenses, "otherExpenses");

  const voyageContribution = totalRevenue - voyageExpenses;
  const tce = voyageContribution / totalVoyageDays;
  const totalHire = readNumber(input.dailyHire, "dailyHire") * totalVoyageDays;
  const voyageProfit = voyageContribution - totalHire;

  const result = {
    grossFreight,
    commission,
    totalRevenue,
    voyageExpenses,
    voyageContribution,
    totalVoyageDays,
    tce,
    totalHire,
    voyageProfit,
  };
  if (!Object.values(result).every(Number.isFinite)) {
    throw new RangeError("계산 결과가 숫자 범위를 초과했습니다.");
  }
  return result;
}
