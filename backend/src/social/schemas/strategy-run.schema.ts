import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

/** One planning run of the content strategist: the weekly background run (once per ISO week and brand) or a manual plan. */
@Schema({ collection: "social_strategy_runs", strict: true, timestamps: false, versionKey: false })
export class SocialStrategyRun {
  @Prop({ required: true }) brandId!: string;
  @Prop({ required: true }) id!: string;
  /** ISO week key of the run, e.g. 2026-W50 */
  @Prop({ required: true }) week!: string;
  @Prop({ required: true }) kind!: "weekly" | "manual";
  /** ISO timestamp */
  @Prop({ required: true }) at!: string;
  @Prop({ default: 0 }) proposed!: number;
  /** Signal sources that could not be read, or the reason the run was skipped */
  @Prop({ type: [String], default: [] }) skipped!: string[];
  @Prop() error?: string;
}
export type SocialStrategyRunDocument = HydratedDocument<SocialStrategyRun>;
export const SocialStrategyRunSchema = SchemaFactory.createForClass(SocialStrategyRun);
SocialStrategyRunSchema.index({ brandId: 1, at: -1 });
SocialStrategyRunSchema.index({ brandId: 1, week: 1, kind: 1 }, { unique: true, partialFilterExpression: { kind: "weekly" } });
