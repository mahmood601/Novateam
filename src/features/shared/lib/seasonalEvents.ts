export type SeasonEventId = "christmas" | "new-year" | "ramadan" | "eid";

export interface MonthDay {
  month: number; // 1–12
  day: number; // 1–31
}

export interface SeasonEvent {
  id: SeasonEventId;
  start: MonthDay;
  end: MonthDay;
  /** كلاس إضافي يُضاف إلى حاوية الاسم عند تفعيل المناسبة */
  wrapperClass?: string;
}

// ── سجلّ المناسبات: أضف أي مناسبة جديدة هنا فقط ───────────────────────────
export const SEASONAL_EVENTS: SeasonEvent[] = [
  {
    id: "christmas",
    start: { month: 12, day: 18 },
    end: { month: 12, day: 28 },
    wrapperClass: "nova-christmas",
  },
  // أمثلة جاهزة لتفعيلها لاحقاً:
  // { id: "new-year", start: { month: 12, day: 29 }, end: { month: 1, day: 2 } },
];

const toMMDD = ({ month, day }: MonthDay) => month * 100 + day;

export function getActiveEvent(now = new Date()): SeasonEvent | null {
  const current = (now.getMonth() + 1) * 100 + now.getDate();
  return (
    SEASONAL_EVENTS.find((ev) => {
      const start = toMMDD(ev.start);
      const end = toMMDD(ev.end);
      // يدعم الفترات التي تعبر رأس السنة (مثلاً 12/29 ← 1/2)
      return start <= end
        ? current >= start && current <= end
        : current >= start || current <= end;
    }) ?? null
  );
}

export function resolveActiveEvent(
  forceEvent?: SeasonEventId | null,
): SeasonEvent | null {
  if (forceEvent === null) return null;
  if (forceEvent) {
    return SEASONAL_EVENTS.find((ev) => ev.id === forceEvent) ?? null;
  }
  return getActiveEvent();
}

export function isChristmasActive(forceEvent?: SeasonEventId | null): boolean {
  return resolveActiveEvent(forceEvent)?.id === "christmas";
}
