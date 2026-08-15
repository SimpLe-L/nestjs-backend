import { IsEmail, IsString, MaxLength, MinLength } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";

export class LoginDto {
  @ApiProperty({ example: "admin@acme.test" })
  @IsEmail()
  @MaxLength(320)
  email!: string;

  @ApiProperty({ example: "a-long-local-password" })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;
}
