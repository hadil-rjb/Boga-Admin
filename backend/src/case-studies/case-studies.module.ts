import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { CaseStudy, CaseStudySchema } from "./case-study.schema";
import { CaseStudiesController } from "./case-studies.controller";
import { CaseStudiesService } from "./case-studies.service";

@Module({
  imports: [MongooseModule.forFeature([{ name: CaseStudy.name, schema: CaseStudySchema }])],
  controllers: [CaseStudiesController],
  providers: [CaseStudiesService],
})
export class CaseStudiesModule {}
