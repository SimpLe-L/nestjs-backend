import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsObject, IsOptional, IsString, Length } from "class-validator";

export class CreateTaskDto {
  @ApiProperty({ example: "report-export", maxLength: 80 })
  @IsString()
  @Length(2, 80)
  type!: string;

  @ApiPropertyOptional({ example: { format: "csv", month: "2026-08" } })
  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;
}
