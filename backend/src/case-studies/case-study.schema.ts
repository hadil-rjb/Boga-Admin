import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument, SchemaTypes } from "mongoose";

export const CS_STATUSES = ["Live", "Draft"] as const;
export type CsStatus = (typeof CS_STATUSES)[number];

/**
 * Portfolio case study. `data` holds every Framer CMS field keyed by its exact column name
 * ("Project Title", "Cover", "Formatted text 3"…) so a Framer CSV round-trips without loss.
 */
@Schema({ timestamps: true, minimize: false })
export class CaseStudy {
  @Prop({ type: String, required: true, unique: true, index: true }) slug: string;
  @Prop({ type: String, default: "", index: true }) title: string; // copy of data["Project Title"], for search and sorting
  @Prop({ type: String, enum: CS_STATUSES, default: "Draft", index: true }) status: CsStatus;
  @Prop({ type: SchemaTypes.Mixed, default: {} }) data: Record<string, string>;
}
export type CaseStudyDocument = HydratedDocument<CaseStudy>;
export const CaseStudySchema = SchemaFactory.createForClass(CaseStudy);
