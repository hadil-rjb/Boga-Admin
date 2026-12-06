import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import { Roles } from "../common/roles.decorator";
import { CaseStudiesService } from "./case-studies.service";
import { CreateCaseStudyDto, ImportCaseStudiesDto, UpdateCaseStudyDto } from "./case-study.dto";

@Controller("case-studies")
export class CaseStudiesController {
  constructor(private s: CaseStudiesService) {}
  @Get() list() { return this.s.list(); }
  @Roles("admin", "editor") @Post("import") import(@Body() d: ImportCaseStudiesDto) { return this.s.import(d); }
  @Get(":slug") get(@Param("slug") slug: string) { return this.s.get(slug); }
  @Roles("admin", "editor") @Post() create(@Body() d: CreateCaseStudyDto) { return this.s.create(d); }
  @Roles("admin", "editor") @Patch(":slug") update(@Param("slug") slug: string, @Body() d: UpdateCaseStudyDto) { return this.s.update(slug, d); }
  @Roles("admin", "editor") @Delete(":slug") remove(@Param("slug") slug: string) { return this.s.remove(slug); }
}
