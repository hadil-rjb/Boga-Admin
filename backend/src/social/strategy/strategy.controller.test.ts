import { BadRequestException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { describe, expect, it, vi } from "vitest";
import { ROLES } from "../../common/roles.decorator";
import { StrategyController } from "./strategy.controller";

const req = { user: { sub: "u1", name: "Ann", role: "editor" } };
const make = () => {
  const svc: any = { plan: vi.fn(async () => ({ proposals: [], run: null })), approve: vi.fn(async () => ({})), pending: vi.fn(async () => []), trends: vi.fn(async () => ({})), runs: vi.fn(async () => []), reject: vi.fn(async () => ({})), suggest: vi.fn(async () => ({})) };
  return { svc, c: new StrategyController(svc) };
};

describe("StrategyController", () => {
  it("rejects a plan window longer than 62 days", () => {
    const { c, svc } = make();
    expect(() => c.plan(req, "b1", { from: "2026-12-01", to: "2027-03-01" })).toThrow(BadRequestException);
    expect(svc.plan).not.toHaveBeenCalled();
  });
  it("rejects malformed or inverted dates, accepts 62 days", () => {
    const { c, svc } = make();
    expect(() => c.plan(req, "b1", { from: "12/01/2026", to: "2026-12-10" })).toThrow(BadRequestException);
    expect(() => c.plan(req, "b1", { from: "2026-12-10", to: "2026-12-01" })).toThrow(BadRequestException);
    c.plan(req, "b1", { from: "2026-12-01", to: "2027-01-31" });
    expect(svc.plan).toHaveBeenCalledWith("b1", { from: "2026-12-01", to: "2027-01-31" }, { id: "u1", role: "editor", name: "Ann" }, "manual", undefined);
  });
  it("approve without contentId is a 400", () => {
    const { c } = make();
    expect(() => c.approve(req, "b1", "p1", {})).toThrow(BadRequestException);
  });
  it("validates reason, topic and clamps runs limit", () => {
    const { c, svc } = make();
    expect(() => c.reject(req, "b1", "p1", { reason: "x".repeat(301) })).toThrow(BadRequestException);
    expect(() => c.suggest(req, "b1", { date: "2026-12-05", topic: "x".repeat(201) })).toThrow(BadRequestException);
    c.runs("b1", "999");
    expect(svc.runs).toHaveBeenCalledWith("b1", 20);
    c.runs("b1", undefined);
    expect(svc.runs).toHaveBeenCalledWith("b1", 5);
  });
  it("declares pending before the :brandId routes and restricts writes to admin and editor", () => {
    const names = Object.getOwnPropertyNames(StrategyController.prototype);
    expect(names.indexOf("pending")).toBeLessThan(names.indexOf("proposals"));
    const r = new Reflector();
    const roles = (m: keyof StrategyController) => r.get(ROLES, StrategyController.prototype[m]);
    for (const m of ["plan", "approve", "reject", "reopen", "regenerate", "suggest"] as const) expect(roles(m)).toEqual(["admin", "editor"]);
  });
  it("trends is readable by viewers but only admin and editor can force a refresh", () => {
    const { c, svc } = make();
    const viewer = { user: { sub: "u2", name: "Vic", role: "viewer" } };
    c.trends(viewer, "b1", "1");
    expect(svc.trends).toHaveBeenLastCalledWith("b1", false, { id: "u2", role: "viewer", name: "Vic" });
    c.trends(req, "b1", "1");
    expect(svc.trends).toHaveBeenLastCalledWith("b1", true, { id: "u1", role: "editor", name: "Ann" });
    expect(new Reflector().get(ROLES, StrategyController.prototype.trends)).toBeUndefined();
  });
});
