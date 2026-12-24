import { useLayoutEffect, useRef, useState } from "react";
import { calculateVoyageProfit } from "../calculators/voyageProfitCalculator";

import {
  applyVoyageTransfer, editVoyageField, getTransferConflicts,
} from "../calculators/voyageTransfer";

const sections = [
  ["Voyage Information", [
    ["vesselName", "Vessel Name"],
    ["seaDays", "Sea Days", "days", true],
    ["portDays", "Port Days", "days", true],
  ]],
  ["Voyage Revenue", [
    ["cargoQuantity", "Cargo Quantity", "MT", true],
    ["freightRate", "Freight Rate", "USD/MT", true],
    ["demurrage", "Demurrage", "USD"],
    ["despatch", "Despatch", "USD"],
    ["otherRevenue", "Other Revenue", "USD"],
  ]],
  ["Voyage Expenses", [
    ["bunkerCost", "Bunker Cost", "USD"],
    ["loadingPortCost", "Loading Port Cost", "USD"],
    ["dischargingPortCost", "Discharging Port Cost", "USD"],
    ["canalDues", "Canal Dues", "USD"],
    ["commissionRate", "Brokerage Commission", "%"],
    ["otherExpenses", "Other Expenses", "USD"],
  ]],
  ["Charter Hire", [["dailyHire", "Daily Hire", "USD/Day"]]],
];

const fields = sections.flatMap(([, items]) => items);
const initialForm = Object.fromEntries(fields.map(([key]) => [key, ""]));
const money = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: "negative",
});
const days = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });

// 운임 입력 전에도 기간과 용선료만 미리 조회한다.
function previewHire({ seaDays, portDays, dailyHire }) {
  try {
    return calculateVoyageProfit({
      seaDays, portDays, dailyHire, cargoQuantity: 1, freightRate: 0,
    });
  } catch {
    return null;
  }
}

function displayInput(value) {
  if (!/^\d+(\.\d*)?$/.test(value)) return value;
  const [integer, fraction] = value.split(".");
  return integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",") +
    (fraction === undefined ? "" : "." + fraction);
}

function Summary({ result, vesselName }) {
  const rows = [
    ["Gross Freight", "grossFreight"],
    ["Total Revenue", "totalRevenue"],
    ["Brokerage Commission", "commission"],
    ["Total Voyage Expenses", "voyageExpenses"],
    ["Voyage Contribution", "voyageContribution"],
    ["Total Voyage Days", "totalVoyageDays"],
    ["Total Charter Hire", "totalHire"],
  ];
  const profit = result && money.format(result.voyageProfit);
  const neutral = !result || profit === "0.00";
  const loss = !neutral && result.voyageProfit < 0;

  return (
    <section id="voyage-summary" aria-live="polite"
      className="min-w-0 self-start rounded-xl border border-slate-200 bg-slate-50 p-4 md:sticky md:top-4">
      <h2 className="text-lg font-bold text-blue-900">Voyage Summary</h2>
      <p className="mb-4 break-words text-sm text-slate-600">
        {vesselName.trim() || "Voyage Charter"} · USD
      </p>
      <div className="rounded-lg bg-blue-900 p-4 text-white">
        <p className="text-sm font-semibold">TCE · USD/Day</p>
        <p className="break-all text-2xl font-bold tabular-nums">
          {result ? money.format(result.tce) : "—"}
        </p>
        <p className="text-xs text-blue-100">Before charter hire</p>
      </div>
      <div className={`mt-3 rounded-lg p-4 ${neutral ? "bg-slate-200 text-slate-800"
        : loss ? "bg-red-100 text-red-900" : "bg-emerald-100 text-emerald-900"}`}>
        <p className="text-sm font-semibold">Voyage P&amp;L · USD/Voyage</p>
        <p className="break-all text-2xl font-bold tabular-nums">{profit ?? "—"}</p>
        <p className="text-xs">{!result ? "After charter hire" :
          neutral ? "Break-even" : loss ? "Loss after charter hire" : "Profit after charter hire"}</p>
      </div>
      <dl className="mt-3 divide-y divide-slate-200 text-sm">
        {rows.map(([label, key]) => (
          <div key={key} className="flex flex-wrap justify-between gap-x-2 py-2.5">
            <dt>{label}</dt>
            <dd className="ml-auto break-all font-semibold tabular-nums">
              {!result ? "—" : key === "totalVoyageDays"
                ? days.format(result[key]) + " days" : money.format(result[key])}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const labels = Object.fromEntries(fields.map(([key, label]) => [key, label]));

function formatTransfer(key, value) {
  if (value == null || value === "") return "—";
  if (!Number.isFinite(Number(value))) return String(value);
  return key.endsWith("Days") ? days.format(value) + " days" : "USD " + money.format(value);
}

export function TransferReview({ voyage, transfer, snapshot, partial, onApply }) {
  const conflicts = transfer ? getTransferConflicts(voyage, transfer, snapshot) : [];
  const duplicate = conflicts.find(({ type }) => type === "DUPLICATE_PORT");
  const replacements = conflicts.filter(({ type }) => type === "REPLACE");
  const rows = Object.entries(transfer?.values ?? {});
  const warnings = [];
  if (partial) warnings.push("부분 예상항비입니다. 미산출 항목을 확인하세요.");
  if (duplicate) warnings.push(labels[duplicate.other] + "에 이미 사용한 항비입니다. 양쪽에 중복 반영됩니다.");
  if (replacements.length) {
    warnings.push("기존 값을 교체합니다: " + replacements.map(({ key }) => labels[key]).join(", "));
  }

  function apply() {
    if (!transfer) return;
    if (warnings.length && !window.confirm([...warnings, "계속하시겠습니까?"].join("\n"))) return;
    const next = applyVoyageTransfer(voyage, transfer, snapshot, {
      replace: replacements.length > 0,
      allowDuplicatePort: Boolean(duplicate),
    });
    // 새 출처라도 실제 입력 금액이 같으면 유효한 계산 결과를 유지한다.
    const unchanged = rows.every(([key, value]) => Number(voyage.form[key]) === value);
    onApply({
      ...next.state,
      result: unchanged ? voyage.result : next.state.result,
      notice: rows.map(([key, value]) => labels[key] + " · " + formatTransfer(key, value)),
    });
  }

  return (
    <>
      {rows.length > 0 && (
        <div className="my-3 divide-y divide-blue-100 rounded-lg bg-white px-3 text-sm">
          <p className="py-2 text-xs font-semibold text-slate-600">Current → New</p>
          {rows.map(([key, value]) => (
            <div key={key} className="flex flex-wrap justify-between gap-1 py-3">
              <strong>{labels[key]}</strong>
              <span className="break-all tabular-nums">
                {formatTransfer(key, voyage.form[key])} → <b>{formatTransfer(key, value)}</b>
              </span>
            </div>
          ))}
        </div>
      )}
      {warnings.map((warning) => <p key={warning} className="mt-2 text-sm font-medium text-amber-900">{warning}</p>)}
      <button type="button" disabled={!transfer} onClick={apply}
        className="mt-4 w-full rounded-lg bg-blue-900 p-3 font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-400">
        Apply to Voyage P&amp;L
      </button>
    </>
  );
}

function Origin({ origin }) {
  const status = origin?.status === "EDITED" ? "Manually adjusted"
    : origin?.status === "IMPORTED" ? "Imported" : "Manual";
  return (
    <span className="mt-1 block break-words text-xs text-slate-600">
      {status}
      {origin?.source === "FUEL" && " · Fuel Estimator"}
      {origin?.source === "PORT" && (
        <> · Port Cost · KRW {displayInput(String(origin.amountKRW))} / {displayInput(String(origin.exchangeRate))} KRW per USD</>
      )}
    </span>
  );
}

export default function VoyageProfitCalculator({ voyage, onChange }) {
  const { result, error, origins, notice } = voyage;
  const form = { ...initialForm, ...voyage.form };
  const [focused, setFocused] = useState(null);
  const preview = previewHire(form);
  const duration = preview ?? previewHire({ ...form, dailyHire: "" });
  const formRef = useRef(null);

  // 쉼표를 제거한 후 전체 선택을 복원해 기존 금액을 바로 교체할 수 있게 한다.
  useLayoutEffect(() => {
    if (focused && focused !== "vesselName") {
      formRef.current.elements.namedItem(focused).select();
    }
  }, [focused]);

  function submit(event) {
    event.preventDefault();
    try {
      onChange({ ...voyage, result: calculateVoyageProfit(form), error: null, notice: null });
      document.getElementById("voyage-summary").scrollIntoView({ block: "nearest" });
    } catch (err) {
      const field = fields.find(([key]) => err.message.startsWith(key));
      const key = field?.[0] ?? (err.message.includes("항차 일수") ? "seaDays" : null);
      let message = err.message;
      if (field) {
        if (!form[key].trim()) message = field[1] + " 값을 입력하세요.";
        else if (key === "commissionRate") message = "중개 수수료율은 0~100%로 입력하세요.";
        else if (key === "cargoQuantity") message = "화물량은 0보다 큰 숫자로 입력하세요.";
        else message = field[1] + " 항목에 0 이상의 숫자를 입력하세요.";
      }
      onChange({ ...voyage, result: null, error: { key, message }, notice: null });
      if (key) event.currentTarget.elements.namedItem(key).focus();
    }
  }

  return (
    <>
      <h1 className="text-2xl font-bold text-blue-900">Voyage P&amp;L / TCE Calculator</h1>
      <p className="mb-6 mt-1 text-sm text-slate-600">
        Bulk carrier voyage charter · Enter all costs in USD. * Required
      </p>
      {notice && (
        <div role="status" className="mb-5 rounded-lg bg-blue-50 p-4 text-sm text-blue-900">
          <strong>{result ? "Values unchanged" : "Applied · Calculate Voyage P&L to update results"}</strong>
          {notice.map((line) => <div key={line} className="break-all">{line}</div>)}
        </div>
      )}
      <div className="grid gap-6 md:grid-cols-[1.5fr_1fr]">
        <form ref={formRef} noValidate onSubmit={submit} className="min-w-0 space-y-6">
          {sections.map(([title, items]) => (
            <fieldset key={title} className="min-w-0">
              <legend className="mb-3 w-full border-b border-slate-200 pb-2 text-lg font-bold">{title}</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {items.map(([key, label, unit, required]) => (
                  <label key={key} className={`min-w-0 text-sm font-medium ${!unit ? "sm:col-span-2" : ""}`}>
                    {label}{required && " *"}
                    <span className={`mt-1 flex items-center rounded border px-3 focus-within:ring-2 focus-within:ring-blue-700 ${error?.key === key ? "border-red-600" : "border-slate-300"}`}>
                      <input
                        className="min-w-0 flex-1 py-2.5 text-base font-normal outline-none"
                        name={key} required={required} inputMode={unit ? "decimal" : "text"}
                        placeholder={!unit ? "MV EXAMPLE" : required ? "" : "0"}
                        aria-invalid={error?.key === key}
                        aria-describedby={error?.key === key ? "voyage-error" : undefined}
                        value={!unit || focused === key ? form[key]
                          : origins[key]?.status === "IMPORTED"
                            ? (unit === "days" ? days : money).format(form[key])
                            : displayInput(form[key])}
                        onFocus={() => setFocused(key)}
                        onBlur={() => setFocused(null)}
                        onChange={({ target }) => {
                          const value = target.value;
                          const grouped = unit && /^\d{1,3}(,\d{3})+(\.\d*)?$/.test(value);
                          const raw = grouped ? value.replaceAll(",", "") : value;
                          onChange({ ...editVoyageField(voyage, key, raw), notice: null });
                        }}
                      />
                      <span className="text-xs text-slate-500">{unit}</span>
                    </span>
                    {["seaDays", "portDays", "bunkerCost", "loadingPortCost", "dischargingPortCost"].includes(key) &&
                      <Origin origin={origins[key]} />}
                    {error?.key === key && <span id="voyage-error" role="alert" className="text-red-700">{error.message}</span>}
                  </label>
                ))}
                {title === "Charter Hire" && (
                  <div className="rounded-lg bg-slate-100 p-2 text-sm">
                    Total Charter Hire
                    <div className="break-all font-bold text-blue-900">{preview ? "USD " + money.format(preview.totalHire) : "—"}</div>
                  </div>
                )}
              </div>
              {title === "Voyage Information" && (
                <div className="mt-3 flex flex-wrap justify-between rounded-lg bg-slate-100 p-3 text-sm">
                  Total Voyage Days
                  <strong className="break-all text-blue-900">{duration ? days.format(duration.totalVoyageDays) + " days" : "—"}</strong>
                </div>
              )}
            </fieldset>
          ))}
          {error && !error.key && <p role="alert" className="text-red-700">{error.message}</p>}
          <div className="flex gap-3">
            <button type="submit" className="flex-1 rounded-lg bg-blue-900 p-3 font-semibold text-white hover:bg-blue-800">Calculate Voyage P&amp;L</button>
            <button type="button" onClick={() => onChange({ form: {}, origins: {}, result: null, error: null })} className="rounded-lg border border-slate-300 px-4 font-semibold hover:bg-slate-100">Reset</button>
          </div>
        </form>
        <Summary result={result} vesselName={form.vesselName} />
      </div>
    </>
  );
}
