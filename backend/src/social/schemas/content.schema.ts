import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

/** A content item of a brand: brief, copy, carousel slides and review state. */
@Schema({ collection: "social_contents", strict: false, minimize: false, timestamps: true, versionKey: false })
export class SocialContent {
  @Prop({ required: true, index: true }) brandId!: string;
  @Prop({ required: true }) id!: string;
  @Prop({ required: true }) order!: number;
  @Prop() hash?: string;
  /** Idea | Writing | In review | Approved | In design */
  @Prop() status?: string;
}
export type SocialContentDocument = HydratedDocument<SocialContent>;
export const SocialContentSchema = SchemaFactory.createForClass(SocialContent);
SocialContentSchema.index({ brandId: 1, id: 1 }, { unique: true });
