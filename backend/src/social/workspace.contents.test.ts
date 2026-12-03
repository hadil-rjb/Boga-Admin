import { describe, expect, it, vi } from "vitest";

vi.mock("./schemas/brand.schema", () => ({ SocialBrand: class {} }));
vi.mock("./schemas/design.schema", () => ({ SocialDesign: class {} }));
vi.mock("./schemas/post.schema", () => ({ SocialPost: class {} }));
vi.mock("./schemas/content.schema", () => ({ SocialContent: class {} }));
vi.mock("./schemas/template.schema", () => ({ SocialTemplate: class {} }));
vi.mock("./schemas/workspace.schema", () => ({ SocialWorkspace: class {}, WORKSPACE_ID: "default" }));
vi.mock("./publishing/connections.service", () => ({ ConnectionsService: class {} }));
vi.mock("./publishing/publisher.service", () => ({ PublisherService: class {} }));
vi.mock("./notion/notion.service", () => ({ NotionService: class {} }));
vi.mock("./versions.service", () => ({ VersionsService: class {} }));
vi.mock("./comments.service", () => ({ CommentsService: class {} }));

import { WorkspaceService } from "./workspace.service";

const matches = (doc: any, f: Record<string, any>): boolean =>
  Object.entries(f).every(([k, v]) => {
    if (k === "$or") return v.some((x: any) => matches(doc, x));
    if (v && typeof v === "object" && "$in" in v) return v.$in.includes(doc[k]);
    if (v && typeof v === "object" && "$nin" in v) return !v.$nin.includes(doc[k]);
    return doc[k] === v;
  });

/** In-memory collection: find/sort/lean, bulkWrite (replaceOne, updateOne $set) and deleteMany */
function collection(docs: any[] = [], key = "id") {
  const q = (rows: any[]) => { const o: any = { select: () => o, sort: () => (rows = [...rows].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)), o), lean: async () => structuredClone(rows) }; return o; };
  const same = (d: any, f: any) => matches(d, f);
  return {
    docs,
    find: (f: any = {}) => q(docs.filter((d) => same(d, f))),
    bulkWrite: async (ops: any[]) => {
      for (const op of ops) {
        if (op.replaceOne) {
          const { filter, replacement } = op.replaceOne, i = docs.findIndex((d) => same(d, filter));
          if (i >= 0) docs[i] = structuredClone(replacement); else docs.push(structuredClone(replacement));
        } else if (op.updateOne) {
          const d = docs.find((x) => same(x, op.updateOne.filter));
          if (d) Object.assign(d, op.updateOne.update.$set);
        }
      }
      return {};
    },
    deleteMany: async (f: any) => { for (let i = docs.length - 1; i >= 0; i--) if (same(docs[i], f)) docs.splice(i, 1); return {}; },
    replaceOne: async () => ({ matchedCount: 1 }),
    updateOne: async () => ({}),
    findByIdAndUpdate: async () => ({}),
    findById: () => ({ lean: async () => null }),
    key,
  };
}

function setup(brandRows: any[] = [{ _id: "b1", order: 0, approveContent: true }], contentRows: any[] = []) {
  const brands = collection(brandRows), contents = collection(contentRows), none = collection([]);
  const gone = { removeBrand: async () => {}, removeBrands: async () => {} };
  const svc = new WorkspaceService(
    brands as any, none as any, none as any, none as any, none as any,
    gone as any, gone as any, { reconcileSoon() {} } as any, { removeFor: async () => {} } as any, { removeFor: async () => {} } as any,
    contents as any,
  );
  return { svc, brands, contents };
}

const upsert = (item: Record<string, any>) => ({ contents: [{ brandId: "b1", item }] }) as any;

describe("contents storage", () => {
  it("get() returns each brand's contents in order", async () => {
    const { svc } = setup(undefined, [
      { brandId: "b1", id: "late", order: 1, status: "Idea" },
      { brandId: "b1", id: "early", order: 0, status: "Idea" },
      { brandId: "b2", id: "other", order: 0 },
    ]);
    const ws = await svc.get();
    expect(ws!.data.b1.contents.map((c: any) => c.id)).toEqual(["early", "late"]);
  });

  it("delta saves contents and order, deletes removed ones", async () => {
    const { svc } = setup();
    await svc.applyDelta({ contents: [{ brandId: "b1", item: { id: "c1", status: "Writing" } }, { brandId: "b1", item: { id: "c2", status: "Idea" } }], contentOrder: { b1: ["c2", "c1"] } } as any, { role: "editor" });
    expect((await svc.get())!.data.b1.contents.map((c: any) => c.id)).toEqual(["c2", "c1"]);
    await svc.applyDelta({ deleted: { contents: [{ brandId: "b1", id: "c2" }] } } as any, { role: "editor" });
    expect((await svc.get())!.data.b1.contents.map((c: any) => c.id)).toEqual(["c1"]);
  });
});

describe("approval guard", () => {
  const stored = (status: string, review?: any) => [{ brandId: "b1", id: "c1", order: 0, status, ...(review ? { review } : {}) }];

  it("an editor can't approve through the sync", async () => {
    const { svc } = setup(undefined, stored("In review", { by: "x" }));
    const r: any = await svc.applyDelta(upsert({ id: "c1", status: "Approved", copy: { hook: "new" }, review: { by: "me" } }), { role: "editor" });
    expect(r.refused).toEqual([{ brandId: "b1", id: "c1" }]);
    const c = (await svc.get())!.data.b1.contents[0];
    expect(c.status).toBe("In review"); expect(c.review).toEqual({ by: "x" }); expect(c.copy.hook).toBe("new");
  });

  it("an owner can approve", async () => {
    const { svc } = setup(undefined, stored("In review"));
    const r: any = await svc.applyDelta(upsert({ id: "c1", status: "Approved" }), { role: "admin" });
    expect(r.refused).toBeUndefined();
    expect((await svc.get())!.data.b1.contents[0].status).toBe("Approved");
  });

  it("an editor can set Approved when the brand doesn't require owner approval", async () => {
    const { svc } = setup([{ _id: "b1", order: 0, approveContent: false }], stored("In review"));
    const r: any = await svc.applyDelta(upsert({ id: "c1", status: "Approved" }), { role: "editor" });
    expect(r.refused).toBeUndefined();
    expect((await svc.get())!.data.b1.contents[0].status).toBe("Approved");
  });

  it("no guard when approveContent is absent", async () => {
    const { svc } = setup([{ _id: "b1", order: 0 }], stored("In review"));
    await svc.applyDelta(upsert({ id: "c1", status: "Approved" }), { role: "editor" });
    expect((await svc.get())!.data.b1.contents[0].status).toBe("Approved");
  });

  it("an editor can't move to In design unless already Approved or In design", async () => {
    const a = setup(undefined, stored("Writing"));
    const r: any = await a.svc.applyDelta(upsert({ id: "c1", status: "In design" }), { role: "editor" });
    expect(r.refused).toEqual([{ brandId: "b1", id: "c1" }]);
    expect((await a.svc.get())!.data.b1.contents[0].status).toBe("Writing");
    const b = setup(undefined, stored("Approved"));
    expect(((await b.svc.applyDelta(upsert({ id: "c1", status: "In design" }), { role: "editor" })) as any).refused).toBeUndefined();
    expect((await b.svc.get())!.data.b1.contents[0].status).toBe("In design");
    const c = setup(undefined, stored("In design"));
    expect(((await c.svc.applyDelta(upsert({ id: "c1", status: "In design", designId: "d2" }), { role: "editor" })) as any).refused).toBeUndefined();
    const saved = (await c.svc.get())!.data.b1.contents[0];
    expect(saved.status).toBe("In design"); expect(saved.designId).toBe("d2");
  });

  describe("an editor changing approved text sends it back to Writing", () => {
    const row = (status: string, extra: Record<string, any> = {}) => [{ brandId: "b1", id: "c1", order: 0, status, review: { by: "Owner", at: 1 }, brief: { message: "m", pf: ["ig"] }, copy: { hook: "h", cta: "go" }, slides: [{ id: "s1", title: "t" }], ...extra }];
    const same = { brief: { pf: ["ig"], message: "m" }, copy: { cta: "go", hook: "h" }, slides: [{ title: "t", id: "s1" }] };

    it.each(["Approved", "In design"])("%s with a copy change → Writing, review kept", async (status) => {
      const { svc } = setup(undefined, row(status));
      const r: any = await svc.applyDelta(upsert({ id: "c1", status, ...same, copy: { hook: "changed", cta: "go" }, review: { by: "me" } }), { role: "editor" });
      expect(r.refused).toEqual([{ brandId: "b1", id: "c1" }]);
      const c = (await svc.get())!.data.b1.contents[0];
      expect(c.status).toBe("Writing"); expect(c.copy.hook).toBe("changed"); expect(c.review).toEqual({ by: "Owner", at: 1 });
    });

    it.each([["brief", { ...same, brief: { message: "other", pf: ["ig"] } }], ["slides", { ...same, slides: [{ id: "s1", title: "new" }] }]])("a %s change counts too", async (_k, body) => {
      const { svc } = setup(undefined, row("In design"));
      await svc.applyDelta(upsert({ id: "c1", status: "In design", ...body }), { role: "editor" });
      expect((await svc.get())!.data.b1.contents[0].status).toBe("Writing");
    });

    it("the same text (keys in another order) keeps the status", async () => {
      const { svc } = setup(undefined, row("Approved"));
      const r: any = await svc.applyDelta(upsert({ id: "c1", status: "In design", ...same, designId: "d1" }), { role: "editor" });
      expect(r.refused).toBeUndefined();
      expect((await svc.get())!.data.b1.contents[0].status).toBe("In design");
    });

    it("an Owner may change approved text", async () => {
      const { svc } = setup(undefined, row("Approved"));
      await svc.applyDelta(upsert({ id: "c1", status: "Approved", ...same, copy: { hook: "x" } }), { role: "admin" });
      expect((await svc.get())!.data.b1.contents[0].status).toBe("Approved");
    });

    it("no change of status when the brand doesn't require approval", async () => {
      const { svc } = setup([{ _id: "b1", order: 0, approveContent: false }], row("Approved"));
      await svc.applyDelta(upsert({ id: "c1", status: "Approved", ...same, copy: { hook: "x" } }), { role: "editor" });
      expect((await svc.get())!.data.b1.contents[0].status).toBe("Approved");
    });
  });

  it("a new item with a refused status is saved as Writing", async () => {
    const { svc } = setup();
    const r: any = await svc.applyDelta(upsert({ id: "n1", status: "Approved" }), { role: "editor" });
    expect(r.refused).toEqual([{ brandId: "b1", id: "n1" }]);
    expect((await svc.get())!.data.b1.contents[0].status).toBe("Writing");
  });
});

describe("full replace", () => {
  it("contents never land in the brand's extraData, and are stored", async () => {
    const { svc, brands, contents } = setup([]);
    brands.bulkWrite = async (ops: any[]) => { brands.docs.push(...ops.map((o: any) => o.replaceOne.replacement)); return {}; };
    await svc.replace({ brands: [{ id: "b1", name: "B" }], data: { b1: { designs: [], posts: [], contents: [{ id: "c1", status: "Idea" }] } }, active: "b1" } as any, { role: "admin" });
    expect(brands.docs[0].extraData.contents).toBeUndefined();
    expect(contents.docs.map((c: any) => c.id)).toEqual(["c1"]);
  });
});

describe("owner-only fields", () => {
  const stored = (status: string, review?: any) => [{ brandId: "b1", id: "c1", order: 0, status, ...(review ? { review } : {}) }];

  it("an editor's review is replaced by the stored one even when the status is allowed", async () => {
    const { svc } = setup(undefined, stored("Writing", { by: "owner" }));
    const r: any = await svc.applyDelta(upsert({ id: "c1", status: "In review", review: { by: "me" } }), { role: "editor" });
    expect(r.refused).toBeUndefined();
    const c = (await svc.get())!.data.b1.contents[0];
    expect(c.status).toBe("In review"); expect(c.review).toEqual({ by: "owner" });
    const n = setup();
    await n.svc.applyDelta(upsert({ id: "n", status: "Idea", review: { by: "me" } }), { role: "editor" });
    expect((await n.svc.get())!.data.b1.contents[0].review).toBeUndefined();
  });

  it("an editor can't switch approval off in the same delta, and the content is refused", async () => {
    const { svc, brands } = setup(undefined, stored("In review"));
    const r: any = await svc.applyDelta({ brands: [{ id: "b1", kit: { name: "B", approveContent: false } }], contents: [{ brandId: "b1", item: { id: "c1", status: "Approved" } }] } as any, { role: "editor" });
    expect(r.refused).toEqual([{ brandId: "b1", id: "c1" }]);
    expect(brands.docs.find((b: any) => b._id === "b1").approveContent).toBe(true);
    expect((await svc.get())!.data.b1.contents[0].status).toBe("In review");
  });

  it("an owner can change the flag; a new brand from an editor gets false", async () => {
    const { svc, brands } = setup();
    await svc.applyDelta({ brands: [{ id: "b1", kit: { name: "B", approveContent: false } }] } as any, { role: "admin" });
    expect(brands.docs.find((b: any) => b._id === "b1").approveContent).toBe(false);
    await svc.applyDelta({ brands: [{ id: "b9", kit: { name: "N", approveContent: true } }] } as any, { role: "editor" });
    expect(brands.docs.find((b: any) => b._id === "b9").approveContent).toBe(false);
  });

  it("an editor's full replace is guarded and keeps the flag", async () => {
    const { svc, brands, contents } = setup(undefined, stored("In review", { by: "owner" }));
    brands.bulkWrite = async (ops: any[]) => { for (const o of ops) { const i = brands.docs.findIndex((d: any) => d._id === o.replaceOne.filter._id); if (i >= 0) brands.docs[i] = o.replaceOne.replacement; else brands.docs.push(o.replaceOne.replacement); } return {}; };
    const r: any = await svc.replace({ brands: [{ id: "b1", name: "B", approveContent: false }], data: { b1: { contents: [{ id: "c1", status: "Approved", review: { by: "me" } }, { id: "n1", status: "In design" }] } }, active: "b1" } as any, { role: "editor" });
    expect(r.refused).toEqual([{ brandId: "b1", id: "c1" }, { brandId: "b1", id: "n1" }]);
    expect(brands.docs[0].approveContent).toBe(true);
    const byId = Object.fromEntries(contents.docs.map((c: any) => [c.id, c]));
    expect(byId.c1.status).toBe("In review"); expect(byId.c1.review).toEqual({ by: "owner" });
    expect(byId.n1.status).toBe("Writing");
  });
});

describe("strategy.auto is Owner-only in the sync", () => {
  const kit = (auto: boolean) => ({ name: "B", strategy: { auto, pillars: [{ id: "p1", name: "Edu", share: 100 }] } });
  const replaceAll = (brands: any) => { brands.bulkWrite = async (ops: any[]) => { for (const o of ops) { const i = brands.docs.findIndex((d: any) => d._id === o.replaceOne.filter._id); if (i >= 0) brands.docs[i] = o.replaceOne.replacement; else brands.docs.push(o.replaceOne.replacement); } return {}; }; };

  it("an editor's delta keeps the stored auto but the rest of the strategy is saved", async () => {
    const { svc, brands } = setup([{ _id: "b1", order: 0, strategy: { auto: true, pillars: [] } }]);
    await svc.applyDelta({ brands: [{ id: "b1", kit: kit(false) }] } as any, { role: "editor" });
    const b = brands.docs.find((x: any) => x._id === "b1");
    expect(b.strategy.auto).toBe(true);
    expect(b.strategy.pillars).toEqual([{ id: "p1", name: "Edu", share: 100 }]);
  });

  it("an editor can't turn it on, nor on a new brand; an owner can", async () => {
    const { svc, brands } = setup([{ _id: "b1", order: 0, strategy: { auto: false } }]);
    await svc.applyDelta({ brands: [{ id: "b1", kit: kit(true) }, { id: "b9", kit: kit(true) }] } as any, { role: "editor" });
    expect(brands.docs.find((x: any) => x._id === "b1").strategy.auto).toBe(false);
    expect(brands.docs.find((x: any) => x._id === "b9").strategy.auto).toBe(false);
    await svc.applyDelta({ brands: [{ id: "b1", kit: kit(true) }] } as any, { role: "admin" });
    expect(brands.docs.find((x: any) => x._id === "b1").strategy.auto).toBe(true);
  });

  it("an editor's kit without a strategy doesn't switch a stored auto off", async () => {
    const { svc, brands } = setup([{ _id: "b1", order: 0, strategy: { auto: true } }]);
    await svc.applyDelta({ brands: [{ id: "b1", kit: { name: "B" } }] } as any, { role: "editor" });
    expect(brands.docs.find((x: any) => x._id === "b1").strategy).toEqual({ auto: true });
  });

  it("an editor's full replace keeps the stored auto", async () => {
    const { svc, brands } = setup([{ _id: "b1", order: 0, strategy: { auto: true } }]);
    replaceAll(brands);
    await svc.replace({ brands: [{ id: "b1", ...kit(false) }], data: { b1: {} }, active: "b1" } as any, { role: "editor" });
    expect(brands.docs[0].strategy).toEqual({ auto: true, pillars: [{ id: "p1", name: "Edu", share: 100 }] });
  });
});
