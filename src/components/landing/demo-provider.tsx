"use client";

import { createContext, useContext, useMemo, useState } from "react";
import { parseIncome, type ScheduleKey, type SplitKey } from "@/lib/signup-plan";
import { defaultIncome, summarize, type Horizon } from "./demo-data";

function useDemoState() {
  const [horizon, setHorizon] = useState<Horizon>("all");
  const [incomeInput, setIncomeInput] = useState(String(defaultIncome));
  const [income, setIncome] = useState(defaultIncome);
  const [schedule, setSchedule] = useState<ScheduleKey>("15-30");
  const [split, setSplit] = useState<SplitKey>("50-50");
  const summaries = useMemo(() => summarize(income, split), [income, split]);

  return {
    horizon,
    setHorizon,
    income,
    incomeInput,
    incomeValid: parseIncome(incomeInput) !== null,
    /** Keeps the last valid figure on screen while the field is being edited. */
    changeIncome(value: string) {
      setIncomeInput(value);
      const parsed = parseIncome(value);
      if (parsed !== null) setIncome(parsed);
    },
    schedule,
    setSchedule,
    split,
    setSplit,
    summaries,
    reset() {
      setIncomeInput(String(defaultIncome));
      setIncome(defaultIncome);
      setSchedule("15-30");
      setSplit("50-50");
    },
  };
}

const DemoContext = createContext<ReturnType<typeof useDemoState> | null>(null);

/** Shares the sample budget between the overview cards and the live tour. */
export function DemoProvider({ children }: { children: React.ReactNode }) {
  return <DemoContext.Provider value={useDemoState()}>{children}</DemoContext.Provider>;
}

export function useDemo() {
  const value = useContext(DemoContext);
  if (!value) throw new Error("useDemo must be used inside DemoProvider");
  return value;
}
