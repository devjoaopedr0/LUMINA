import { PickType } from '@nestjs/swagger';
import { RegisterDto } from './register.dto';

/** Mesmas regras de e-mail do cadastro. */
export class ChangeSignupEmailDto extends PickType(RegisterDto, ['email'] as const) {}
