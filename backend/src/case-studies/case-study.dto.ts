import { ArrayMaxSize, IsArray, IsIn, IsObject, IsOptional, IsString, Matches, ValidateNested } from "class-validator";
import { Type } from "class-transformer";
import { PartialType } from "@nestjs/mapped-types";
import { CS_STATUSES, CsStatus } from "./case-study.schema";

export class CreateCaseStudyDto {
  @IsString() @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { message: "invalid slug (a-z, 0-9, hyphens)" }) slug: string;
  @IsOptional() @IsIn(CS_STATUSES) status?: CsStatus;
  @IsOptional() @IsObject() data?: Record<string, string>;
}
export class UpdateCaseStudyDto extends PartialType(CreateCaseStudyDto) {}
export class ImportCaseStudiesDto {
  @IsArray() @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => CreateCaseStudyDto) rows: CreateCaseStudyDto[];
  @IsIn(["skip", "update"]) mode: "skip" | "update";
}
