import { ApiProperty } from "@nestjs/swagger";
import { IsIn } from "class-validator";

export class AssignRoleDto {
  @ApiProperty({ enum: ["admin", "member", "viewer"], example: "viewer" })
  @IsIn(["admin", "member", "viewer"])
  roleCode!: string;
}
