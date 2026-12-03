import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument, Schema as MongooseSchema } from "mongoose";

/** A post idea proposed by the content strategist, waiting for a person to approve or reject it. Kept apart from the synced contents so a background run never collides with the client's save. */
@Schema({ collection: "social_proposals", strict: true, minimize: false, timestamps: true, versionKey: false })
export class SocialProposal {
  @Prop({ required: true }) brandId!: string;
  @Prop({ required: true }) id!: string;
  /** YYYY-MM-DD */
  @Prop({ required: true }) date!: string;
  @Prop({ required: true }) format!: "single" | "carousel";
  @Prop({ default: "" }) pillar!: string;
  @Prop({ required: true }) title!: string;
  @Prop({ default: "" }) angle!: string;
  @Prop({ default: "" }) objective!: string;
  @Prop({ default: "" }) why!: string;
  /** [{ kind: news | event | occasion | pillar, label, url?, date? }] */
  @Prop({ type: MongooseSchema.Types.Mixed, default: [] }) sources!: { kind: string; label: string; url?: string; date?: string }[];
  @Prop({ required: true, default: "pending" }) status!: "pending" | "approved" | "rejected" | "expired";
  @Prop() reason?: string;
  /** The run that proposed it: { id, kind: weekly | manual, at } */
  @Prop({ type: MongooseSchema.Types.Mixed, required: true }) run!: { id: string; kind: "weekly" | "manual"; at: string };
  @Prop() contentId?: string;
  /** The approving click's nonce: the same nonce again is a retry of that click. Never sent to clients. */
  @Prop() approveNonce?: string;
  @Prop() decidedBy?: string;
  /** ISO timestamp */
  @Prop() decidedAt?: string;
}
export type SocialProposalDocument = HydratedDocument<SocialProposal>;
export const SocialProposalSchema = SchemaFactory.createForClass(SocialProposal);
SocialProposalSchema.index({ brandId: 1, status: 1, date: 1 });
SocialProposalSchema.index({ brandId: 1, id: 1 }, { unique: true });
