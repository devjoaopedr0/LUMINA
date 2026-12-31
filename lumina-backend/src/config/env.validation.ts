import { Type, plainToInstance } from 'class-transformer';
import {
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
  ValidateIf,
  validateSync,
} from 'class-validator';

/**
 * Valida process.env no boot da aplicação. Se faltar (ou for inválida)
 * qualquer variável obrigatória, a aplicação falha imediatamente ao subir,
 * com uma mensagem clara — em vez de falhar de forma confusa mais tarde,
 * no meio de uma requisição (ex: JWT_SECRET undefined ao assinar um token).
 */
/** Valida só quando a variável tem valor: vazio no .env conta como ausente. */
const IfSet = (key: string) =>
  ValidateIf((env: Record<string, unknown>) => env[key] !== undefined && env[key] !== null && String(env[key]) !== '');

class EnvironmentVariables {
  @IsString()
  DATABASE_URL: string;

  // @Type explícito (em vez de depender só de enableImplicitConversion) —
  // esbuild (usado pelo `tsx`, no `start:dev`) não emite a metadata de
  // decorators que o class-transformer usaria pra inferir o tipo sozinho;
  // sem isso, PORT chega como string "3001" e falha em @IsInt/@Min/@Max.
  // tsc (build de produção) e SWC (testes) emitem essa metadata
  // corretamente, por isso o bug só aparecia em dev.
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number;

  @IsString()
  CORS_ORIGIN: string;

  @IsString()
  @MinLength(16, { message: 'JWT_SECRET deve ter pelo menos 16 caracteres.' })
  JWT_SECRET: string;

  @IsString()
  JWT_EXPIRES_IN: string;

  @IsString()
  @MinLength(16, { message: 'JWT_REFRESH_SECRET deve ter pelo menos 16 caracteres.' })
  JWT_REFRESH_SECRET: string;

  @IsString()
  JWT_REFRESH_EXPIRES_IN: string;

  @IsString()
  GOOGLE_CLIENT_ID: string;

  @IsString()
  GOOGLE_CLIENT_SECRET: string;

  @IsString()
  GOOGLE_CALLBACK_URL: string;

  @IsString()
  FRONTEND_URL: string;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1000)
  RATE_LIMIT_TTL_MS?: number;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  RATE_LIMIT_MAX?: number;

  // Protege a rota das tarefas agendadas na Vercel (docs/DEPLOY_CLOUDFLARE.md).
  @IfSet('CRON_SECRET')
  @IsString()
  @MinLength(16, { message: 'CRON_SECRET deve ter pelo menos 16 caracteres.' })
  CRON_SECRET?: string;

  // Chave que só o Worker da Cloudflare envia (docs/DEPLOY_CLOUDFLARE.md).
  @IfSet('PROXY_SECRET')
  @IsString()
  @MinLength(32, { message: 'PROXY_SECRET deve ter pelo menos 32 caracteres.' })
  PROXY_SECRET?: string;

  // Opcionais: provedor usado antes da Brevo, ainda disponível.
  @IsOptional()
  @IsString()
  RESEND_API_KEY?: string;

  @IsOptional()
  @IsString()
  RESEND_FROM_EMAIL?: string;

  // E-mails (docs/EMAILS.md). Os liga/desliga ficam como texto: com a conversão
  // automática de tipos, o texto "false" viraria true.
  @IfSet('EMAIL_ENABLED')
  @IsIn(['true', 'false'])
  EMAIL_ENABLED?: string;

  @IfSet('EMAIL_PROVIDER')
  @IsIn(['brevo', 'resend', 'dual', 'preview'])
  EMAIL_PROVIDER?: string;

  @IsOptional()
  @IsString()
  BREVO_API_KEY?: string;

  @IfSet('EMAIL_FROM_NOTIFICATIONS')
  @IsEmail()
  EMAIL_FROM_NOTIFICATIONS?: string;

  @IfSet('EMAIL_FROM_SUPPORT')
  @IsEmail()
  EMAIL_FROM_SUPPORT?: string;

  @IfSet('EMAIL_FROM_CONTACT')
  @IsEmail()
  EMAIL_FROM_CONTACT?: string;

  @IfSet('EMAIL_REPLY_TO')
  @IsEmail()
  EMAIL_REPLY_TO?: string;

  @IfSet('EMAIL_REVIEW_REMINDER_ENABLED')
  @IsIn(['true', 'false'])
  EMAIL_REVIEW_REMINDER_ENABLED?: string;

  @IfSet('EMAIL_WEEKLY_SUMMARY_ENABLED')
  @IsIn(['true', 'false'])
  EMAIL_WEEKLY_SUMMARY_ENABLED?: string;

  @IfSet('EMAIL_REENGAGEMENT_ENABLED')
  @IsIn(['true', 'false'])
  EMAIL_REENGAGEMENT_ENABLED?: string;

  @IfSet('EMAIL_MARKETING_ENABLED')
  @IsIn(['true', 'false'])
  EMAIL_MARKETING_ENABLED?: string;

  // Planos e cobrança. Opcionais: sem a chave do provedor em uso ou sem preço, o
  // app funciona e a assinatura aparece como "em breve".
  // Videoaulas da LuminIA (YouTube Data API v3). Sem ela, o app mostra só o link da busca.
  @IsOptional()
  @IsString()
  YOUTUBE_API_KEY?: string;

  @IfSet('PAYMENT_PROVIDER')
  @IsIn(['MERCADO_PAGO', 'ASAAS'])
  PAYMENT_PROVIDER?: string;

  @IsOptional()
  @IsString()
  MERCADO_PAGO_ACCESS_TOKEN?: string;

  @IsOptional()
  @IsString()
  MERCADO_PAGO_PUBLIC_KEY?: string;

  @IsOptional()
  @IsString()
  MERCADO_PAGO_WEBHOOK_SECRET?: string;

  @IsOptional()
  @IsString()
  MERCADO_PAGO_MONTHLY_LINK?: string;

  @IsOptional()
  @IsString()
  MERCADO_PAGO_YEARLY_LINK?: string;

  @IsOptional()
  @IsString()
  ASAAS_API_KEY?: string;

  @IfSet('ASAAS_ENVIRONMENT')
  @IsIn(['sandbox', 'production'])
  ASAAS_ENVIRONMENT?: string;

  @IsOptional()
  @IsString()
  ASAAS_WEBHOOK_TOKEN?: string;

  @IfSet('PLAN_PREMIUM_MONTHLY_PRICE')
  @Matches(/^\d+([.,]\d{1,2})?$/, { message: 'PLAN_PREMIUM_MONTHLY_PRICE deve ser um valor como 29.90' })
  PLAN_PREMIUM_MONTHLY_PRICE?: string;

  @IfSet('PLAN_PREMIUM_YEARLY_PRICE')
  @Matches(/^\d+([.,]\d{1,2})?$/, { message: 'PLAN_PREMIUM_YEARLY_PRICE deve ser um valor como 299.00' })
  PLAN_PREMIUM_YEARLY_PRICE?: string;

  @Type(() => Number)
  @IfSet('PLAN_YEARLY_MAX_INSTALLMENTS')
  @IsInt()
  @Min(1)
  @Max(12)
  PLAN_YEARLY_MAX_INSTALLMENTS?: number;

  @Type(() => Number)
  @IfSet('FOUNDER_STUDENT_SLOTS')
  @IsInt()
  @Min(0)
  FOUNDER_STUDENT_SLOTS?: number;

  @Type(() => Number)
  @IfSet('FOUNDER_GRANT_MONTHS')
  @IsInt()
  @Min(1)
  FOUNDER_GRANT_MONTHS?: number;

  @IfSet('FOUNDER_CAMPAIGN_STARTS_AT')
  @IsDateString()
  FOUNDER_CAMPAIGN_STARTS_AT?: string;

  @IfSet('FOUNDER_CAMPAIGN_ENDS_AT')
  @IsDateString()
  FOUNDER_CAMPAIGN_ENDS_AT?: string;
}

export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(validatedConfig, { skipMissingProperties: false });

  if (errors.length > 0) {
    const messages = errors
      .map((error) => Object.values(error.constraints ?? {}).join(', '))
      .join('\n');
    throw new Error(`Configuração de ambiente inválida:\n${messages}`);
  }

  return validatedConfig;
}
