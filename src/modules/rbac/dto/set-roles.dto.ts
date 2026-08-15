import { ApiProperty } from "@nestjs/swagger";
import { ArrayMinSize, IsArray, IsIn } from "class-validator";

export class SetRolesDto {
  @ApiProperty({ type: [String], example: ["member"] })
  @IsArray()
  @ArrayMinSize(1)
  @IsIn(["admin", "member", "viewer"], { each: true })
  roleCodes!: string[];
}
