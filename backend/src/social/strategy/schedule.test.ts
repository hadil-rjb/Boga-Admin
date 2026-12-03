import { describe, expect, it } from "vitest";
import { dueWeek } from "./schedule";

const TZ = "Africa/Tunis";
describe("dueWeek", () => {
  it("waits for Monday 07:00 local time", () => {
    expect(dueWeek(new Date("2026-12-06T23:30:00Z"), TZ)).toBeNull(); // Mon 00:30 Tunis
  });
  it("is due from Monday 07:00", () => {
    expect(dueWeek(new Date("2026-12-07T06:30:00Z"), TZ)).toBe("2026-W50");
  });
  it("is not due twice for the same week", () => {
    expect(dueWeek(new Date("2026-12-07T06:30:00Z"), TZ, "2026-W50")).toBeNull();
  });
  it("catches up later in the week after downtime", () => {
    expect(dueWeek(new Date("2026-12-09T10:00:00Z"), TZ, "2026-W49")).toBe("2026-W50");
  });
  it("falls back to Africa/Tunis on an invalid zone", () => {
    expect(dueWeek(new Date("2026-12-07T06:30:00Z"), "Nope/Zone")).toBe("2026-W50");
  });
  it("uses the ISO year at the year boundary", () => {
    expect(dueWeek(new Date("2027-01-02T10:00:00Z"), TZ)).toBe("2026-W53");
  });
});
