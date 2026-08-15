import { IsEmail, IsString, MaxLength, MinLength } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";

export class RegisterDto {
  @ApiProperty({ example: "Acme" })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  organizationName!: string;

  @ApiProperty({ example: "admin@acme.test" })
  @IsEmail()
  @MaxLength(320)
  email!: string;

  @ApiProperty({ example: "a-long-local-password" })
  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password!: string;
}
