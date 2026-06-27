import { createZodDto } from 'nestjs-zod';
import {
  RegisterSchema,
  LoginSchema,
  LoginGoogleSchema,
  LoginWithCodeSchema,
} from '@findkids/ts-types';

export class RegisterDto extends createZodDto(RegisterSchema) {}
export class LoginDto extends createZodDto(LoginSchema) {}
export class LoginGoogleDto extends createZodDto(LoginGoogleSchema) {}
export class LoginWithCodeDto extends createZodDto(LoginWithCodeSchema) {}
