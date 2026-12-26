import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { debounce } from "./debounce";

describe("debounce", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("delays execution until after the specified wait time", () => {
    const fn = vi.fn();
    const debounced = debounce(fn, 200);

    debounced("first");
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(199);
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith("first");
  });

  it("resets the timer on repeated calls and only invokes with the latest arguments", () => {
    const fn = vi.fn();
    const debounced = debounce(fn, 150);

    debounced(1);
    vi.advanceTimersByTime(100);
    debounced(2);
    vi.advanceTimersByTime(100);
    debounced(3);

    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(150);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith(3);
  });

  it("keeps timers independent across separate debounced functions", () => {
    const fnA = vi.fn();
    const fnB = vi.fn();
    const debouncedA = debounce(fnA, 100);
    const debouncedB = debounce(fnB, 200);

    debouncedA("a");
    debouncedB("b");

    vi.advanceTimersByTime(100);
    expect(fnA).toHaveBeenCalledWith("a");
    expect(fnB).not.toHaveBeenCalled();

    vi.advanceTimersByTime(100);
    expect(fnB).toHaveBeenCalledWith("b");
  });
});
