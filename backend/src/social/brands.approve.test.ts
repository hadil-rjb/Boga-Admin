import { describe, expect, it, vi } from "vitest";

vi.mock("./schemas/brand.schema", () => ({ SocialBrand: class {} }));
vi.mock("./schemas/design.schema", () => ({ SocialDesign: class {} }));
vi.mock("./schemas/post.schema", () => ({ SocialPost: class {} }));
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
  return { sets, svc: new BrandsService(brands as any, none as any, none as any, none as any, none as any, none as any, none as any, none as any, none as any) };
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
