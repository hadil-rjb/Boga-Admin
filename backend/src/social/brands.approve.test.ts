import { describe, expect, it, vi } from "vitest";

vi.mock("./schemas/brand.schema", () => ({ SocialBrand: class {} }));
vi.mock("./schemas/design.schema", () => ({ SocialDesign: class {} }));
vi.mock("./schemas/post.schema", () => ({ SocialPost: class {} }));
vi.mock("./schemas/content.schema", () => ({ SocialContent: class {} }));
vi.mock("./schemas/template.schema", () => ({ SocialTemplate: class {} }));
vi.mock("./schemas/workspace.schema", () => ({ SocialWorkspace: class {}, WORKSPACE_ID: "default" }));
vi.mock("./publishing/connections.service", () => ({ ConnectionsService: class {} }));
vi.mock("./publishing/publisher.service", () => ({ PublisherService: class {} }));
vi.mock("./versions.service", () => ({ VersionsService: class {} }));
vi.mock("./comments.service", () => ({ CommentsService: class {} }));

import { BrandsService } from "./brands.service";

function setup() {
  const sets: any[] = [];
  const brands = { findByIdAndUpdate: (_id: string, u: any) => { sets.push(u.$set); return { lean: async () => ({ _id: "b1", ...u.$set }) }; } };
  const none = {};
  return { sets, svc: new BrandsService(brands as any, none as any, none as any, none as any, none as any, none as any, none as any, none as any, none as any, none as any) };
}

describe("PATCH /social/brands/:id: approveContent is Owner-only", () => {
  it("an editor's change is ignored", async () => {
    const { svc, sets } = setup();
    await svc.updateBrand("b1", { tagline: "x", approveContent: false }, { role: "editor" });
    expect(sets[0]).toEqual({ tagline: "x" });
  });
  it("an owner can change it", async () => {
    const { svc, sets } = setup();
    await svc.updateBrand("b1", { approveContent: true }, { role: "admin" });
    expect(sets[0]).toEqual({ approveContent: true });
  });
});

describe("PATCH /social/brands/:id: strategy.auto is Owner-only", () => {
  const withStored = (strategy?: any) => {
    const t = setup();
    (t.svc as any).brands.findById = () => ({ lean: async () => ({ _id: "b1", ...(strategy ? { strategy } : {}) }) });
    return t;
  };
  it("an editor's strategy change keeps the stored auto", async () => {
    const { svc, sets } = withStored({ auto: true, pillars: [] });
    await svc.updateBrand("b1", { strategy: { auto: false, pillars: [{ id: "p1", name: "Edu", share: 100 }] } }, { role: "editor" });
    expect(sets[0]).toEqual({ strategy: { auto: true, pillars: [{ id: "p1", name: "Edu", share: 100 }] } });
  });
  it("an editor can't turn it on for a brand that has none stored", async () => {
    const { svc, sets } = withStored();
    await svc.updateBrand("b1", { strategy: { auto: true, pillars: [] } }, { role: "editor" });
    expect(sets[0]).toEqual({ strategy: { auto: false, pillars: [] } });
  });
  it("dotted and $ keys never reach the update, so an editor can't set strategy.auto by path", async () => {
    const { svc, sets } = withStored({ auto: false, pillars: [] });
    await svc.updateBrand("b1", { "strategy.auto": true, "publish.x": 1, $where: "1", name: "Ok" } as any, { role: "editor" });
    expect(sets[0]).toEqual({ name: "Ok" });
  });
  it("a brand an editor creates can't carry strategy.auto by path either", async () => {
    const made: any[] = [];
    const brands = { countDocuments: async () => 0, create: async (d: any) => { made.push(d); return { toObject: () => d }; } };
    const none = {};
    const svc = new BrandsService(brands as any, none as any, none as any, none as any, none as any, none as any, none as any, none as any, none as any, none as any);
    await svc.createBrand({ name: "N", "strategy.auto": true } as any, { role: "editor" });
    expect(made[0]["strategy.auto"]).toBeUndefined();
  });
  it("a brand an editor creates starts with weekly planning off", async () => {
    const made: any[] = [];
    const brands = { countDocuments: async () => 0, create: async (d: any) => { made.push(d); return { toObject: () => d }; } };
    const none = {};
    const svc = new BrandsService(brands as any, none as any, none as any, none as any, none as any, none as any, none as any, none as any, none as any, none as any);
    await svc.createBrand({ name: "N", strategy: { auto: true, pillars: [] } } as any, { role: "editor" });
    await svc.createBrand({ name: "O", strategy: { auto: true } } as any, { role: "admin" });
    expect(made[0].strategy).toEqual({ auto: false, pillars: [] });
    expect(made[1].strategy).toEqual({ auto: true });
  });
  it("an owner can change it", async () => {
    const { svc, sets } = withStored({ auto: false });
    await svc.updateBrand("b1", { strategy: { auto: true } }, { role: "admin" });
    expect(sets[0]).toEqual({ strategy: { auto: true } });
  });
});

describe("DELETE /social/brands/:id", () => {
  it("also deletes the brand's contents", async () => {
    const calls: string[] = [];
    const coll = (name: string) => ({
      deleteOne: async (f: any) => { calls.push(`${name}.deleteOne ${JSON.stringify(f)}`); },
      deleteMany: async (f: any) => { calls.push(`${name}.deleteMany ${JSON.stringify(f)}`); },
    });
    const brands = { ...coll("brands"), findById: () => ({ lean: async () => ({ _id: "b1" }) }), exists: async () => ({ _id: "b1" }), findOne: () => ({ select: () => ({ lean: async () => ({ _id: "b1" }) }), lean: async () => ({ _id: "b1" }) }) };
    const workspaces = { findById: () => ({ lean: async () => ({ active: "b2" }) }) };
    const svc = new BrandsService(brands as any, coll("designs") as any, coll("posts") as any, coll("templates") as any, workspaces as any,
      { removeBrand: async () => {} } as any, { removeBrand: async () => {} } as any, {} as any, {} as any, coll("contents") as any);
    await svc.deleteBrand("b1");
    expect(calls).toContain('contents.deleteMany {"brandId":"b1"}');
  });
});
