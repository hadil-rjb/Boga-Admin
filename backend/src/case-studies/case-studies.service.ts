import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { CaseStudy, CaseStudyDocument } from "./case-study.schema";
import { CreateCaseStudyDto, ImportCaseStudiesDto, UpdateCaseStudyDto } from "./case-study.dto";

/** Keeps string values only (Framer fields are all text), caps key count and key length */
export function cleanData(d: unknown): Record<string, string> {
  if (d == null) return {};
  if (typeof d !== "object" || Array.isArray(d)) throw new BadRequestException("data must be an object");
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(d as Record<string, unknown>).slice(0, 200)) {
    if (!k || k.length > 120 || k.startsWith("$") || k.includes(".")) continue;
    if (v == null) out[k] = "";
    else if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") out[k] = String(v);
  }
  return out;
}

@Injectable()
export class CaseStudiesService {
  constructor(@InjectModel(CaseStudy.name) private model: Model<CaseStudyDocument>) {}

  list() { return this.model.find().sort({ updatedAt: -1 }).lean(); }

  async get(slug: string) {
    const c = await this.model.findOne({ slug }).lean();
    if (!c) throw new NotFoundException("Case study not found");
    return c;
  }

  async create(dto: CreateCaseStudyDto) {
    const data = cleanData(dto.data);
    try {
      return await this.model.create({ slug: dto.slug, status: dto.status ?? "Draft", data, title: data["Project Title"] || "" });
    } catch (e: any) {
      if (e?.code === 11000) throw new ConflictException(`The slug “${dto.slug}” already exists`);
      throw e;
    }
  }

  async update(slug: string, dto: UpdateCaseStudyDto) {
    const $set: Record<string, unknown> = {};
    if (dto.slug) $set.slug = dto.slug;
    if (dto.status) $set.status = dto.status;
    if (dto.data) { const data = cleanData(dto.data); $set.data = data; $set.title = data["Project Title"] || ""; }
    try {
      const c = await this.model.findOneAndUpdate({ slug }, { $set }, { new: true }).lean();
      if (!c) throw new NotFoundException("Case study not found");
      return c;
    } catch (e: any) {
      if (e?.code === 11000) throw new ConflictException("This slug already exists");
      throw e;
    }
  }

  async remove(slug: string) {
    const r = await this.model.deleteOne({ slug });
    if (!r.deletedCount) throw new NotFoundException("Case study not found");
    return { ok: true };
  }

  /** Bulk import (Framer CSV): creates new slugs; existing ones are skipped or overwritten */
  async import({ rows, mode }: ImportCaseStudiesDto) {
    const out = { created: 0, updated: 0, skipped: 0 };
    for (const r of rows) {
      const data = cleanData(r.data);
      const exists = await this.model.exists({ slug: r.slug });
      if (exists && mode === "skip") { out.skipped++; continue; }
      await this.model.updateOne({ slug: r.slug }, { $set: { data, title: data["Project Title"] || "", ...(r.status ? { status: r.status } : {}) }, $setOnInsert: r.status ? {} : { status: "Live" } }, { upsert: true });
      exists ? out.updated++ : out.created++;
    }
    return out;
  }
}
