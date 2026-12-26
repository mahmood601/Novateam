import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { calcStreak, countActiveDays, recordActivityToday } from "./streak";

const STORAGE_KEY = "activity_days";

function toDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function dayOffset(offsetDays: number): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  return toDateStr(d);
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe("streak service", () => {
  const hadLocalStorage = typeof globalThis.localStorage !== "undefined";
  const originalLocalStorage = hadLocalStorage ? globalThis.localStorage : undefined;

  beforeAll(() => {
    if (typeof globalThis.localStorage === "undefined") {
      Object.defineProperty(globalThis, "localStorage", {
        value: createMemoryStorage(),
        configurable: true,
        writable: true,
      });
    }
  });

  afterAll(() => {
    if (!hadLocalStorage) {
      delete (globalThis as Record<string, unknown>).localStorage;
    } else if (originalLocalStorage) {
      Object.defineProperty(globalThis, "localStorage", {
        value: originalLocalStorage,
        configurable: true,
        writable: true,
      });
    }
  });

  beforeEach(() => {
    globalThis.localStorage.clear();
  });

  it("returns 0 streak and 0 active days when storage is empty", () => {
    expect(calcStreak()).toBe(0);
    expect(countActiveDays()).toBe(0);
  });

  it("records today only once even if called multiple times", () => {
    const today = dayOffset(0);
    recordActivityToday();
    recordActivityToday();
    expect(countActiveDays()).toBe(1);
    expect(calcStreak()).toBe(1);
    expect(JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY) ?? "[]")).toEqual([
      today,
    ]);
  });

  it("calculates consecutive days ending today", () => {
    globalThis.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([dayOffset(-2), dayOffset(-1), dayOffset(0)]),
    );
    expect(calcStreak()).toBe(3);
  });

  it("keeps streak alive when the last activity was yesterday", () => {
    globalThis.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([dayOffset(-3), dayOffset(-2), dayOffset(-1)]),
    );
    expect(calcStreak()).toBe(3);
  });

  it("resets streak to 0 when there is a gap before yesterday", () => {
    globalThis.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([dayOffset(-3), dayOffset(-2)]),
    );
    expect(calcStreak()).toBe(0);
    expect(countActiveDays()).toBe(2);
  });

  it("handles corrupted JSON or non-array values gracefully", () => {
    globalThis.localStorage.setItem(STORAGE_KEY, "{not-valid-json");
    expect(calcStreak()).toBe(0);
    expect(countActiveDays()).toBe(0);

    globalThis.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ day: dayOffset(0) }),
    );
    expect(calcStreak()).toBe(0);
  });

  it("caps stored history to the latest 365 days on save", () => {
    const manyDays: string[] = [];
    for (let i = 380; i >= 1; i--) {
      manyDays.push(dayOffset(-i));
    }
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(manyDays));
    recordActivityToday();

    const saved = JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY) ?? "[]");
    expect(saved).toHaveLength(365);
    expect(saved[saved.length - 1]).toBe(dayOffset(0));
  });
});
