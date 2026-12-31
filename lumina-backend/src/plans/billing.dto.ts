import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsDateString, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';

export const CHECKOUT_BILLING_TYPES = ['PIX', 'BOLETO', 'CREDIT_CARD', 'UNDEFINED'] as const;
export type CheckoutBillingType = (typeof CHECKOUT_BILLING_TYPES)[number];

/** O que o navegador recebe do Mercado Pago no lugar do cartão. O número e o código nunca passam aqui. */
export class CardDto {
  @ApiPropertyOptional({ description: 'Bandeira do cartão, para mostrar na tela.', example: 'visa' })
  @IsOptional()
  @Matches(/^[a-z_]{2,20}$/, { message: 'Bandeira inválida.' })
  cardBrand?: string;

  @ApiPropertyOptional({ description: 'Quatro últimos números, para mostrar na tela.', example: '1234' })
  @IsOptional()
  @Matches(/^\d{4}$/, { message: 'Final do cartão inválido.' })
  cardLast4?: string;

  @ApiPropertyOptional({ description: 'Identificação do aparelho criada pelo Mercado Pago contra fraude.' })
  @IsOptional()
  @Matches(/^[\w.:-]{1,200}$/, { message: 'Identificação do aparelho inválida.' })
  deviceId?: string;
}

const CARD_TOKEN = /^[\w-]{8,100}$/;
const cardTokenMessage = 'Digite os dados do cartão de novo.';

export class ChangeCardDto extends CardDto {
  @ApiProperty({ description: 'Código de uso único que o Mercado Pago cria no navegador.' })
  @Matches(CARD_TOKEN, { message: cardTokenMessage })
  cardToken!: string;
}

export class CancelDto {
  @ApiPropertyOptional({ description: 'Desistir com reembolso integral (7 primeiros dias): o acesso acaba na hora.' })
  @IsOptional()
  @IsBoolean()
  refund?: boolean;
}

export class CheckoutDto extends CardDto {
  @ApiPropertyOptional({ description: 'Código de uso único do cartão digitado no app. Sem ele, o pagamento é na página do provedor.' })
  @IsOptional()
  @Matches(CARD_TOKEN, { message: cardTokenMessage })
  cardToken?: string;

  @ApiPropertyOptional({ description: 'CPF ou CNPJ de quem paga. Obrigatório só no Asaas, para onde é repassado; não é guardado.', example: '123.456.789-09' })
  @IsOptional()
  @IsString()
  @Matches(/^[\d.\-/ ]{11,20}$/, { message: 'Informe um CPF ou CNPJ válido.' })
  cpfCnpj?: string;

  @ApiPropertyOptional({ description: 'Só no mensal do Mercado Pago: e-mail da conta de quem paga, repassado e não guardado. Padrão: o e-mail do aluno.' })
  @IsOptional()
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(254)
  payerEmail?: string;

  @ApiPropertyOptional({ enum: ['YEARLY', 'MONTHLY'], default: 'YEARLY', description: 'Anual (cartão, em até 12x, sem renovação automática) ou mensal (recorrente).' })
  @IsOptional()
  @IsIn(['YEARLY', 'MONTHLY'])
  cycle?: 'YEARLY' | 'MONTHLY';

  @ApiPropertyOptional({ description: 'Parcelas do anual (1 a 12).', default: 12 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  installments?: number;

  @ApiPropertyOptional({ enum: CHECKOUT_BILLING_TYPES, default: 'UNDEFINED', description: 'No Mercado Pago, PIX gera o código para pagar no app; os outros valores são ignorados. No Asaas, só vale no mensal: UNDEFINED deixa o aluno escolher na página dele.' })
  @IsOptional()
  @IsIn(CHECKOUT_BILLING_TYPES)
  billingType?: CheckoutBillingType;
}

export class AdminGrantDto {
  @ApiPropertyOptional({ description: 'E-mail do aluno (concessão individual Premium).' })
  @ValidateIf((dto: AdminGrantDto) => !dto.institutionId)
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ description: 'Instituição (licença institucional).' })
  @IsOptional()
  @IsUUID()
  institutionId?: string;

  @ApiPropertyOptional({ description: 'Duração em meses; sem valor = sem prazo.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(60)
  months?: number;

  @ApiPropertyOptional({ description: 'Data exata de fim (ISO); tem prioridade sobre months.' })
  @IsOptional()
  @IsDateString()
  endsAt?: string;

  @ApiProperty({ description: 'Motivo da concessão (fica registrado).' })
  @IsString()
  @MaxLength(300)
  note!: string;
}

const OPERATION = /^\d{6,20}$/;
const operationMessage = 'O número da operação tem só números, de 6 a 20.';

export class LinkPaymentClaimDto {
  @ApiProperty({ description: 'Nome de quem pagou, como aparece no Mercado Pago.' })
  @IsString()
  @MaxLength(120)
  payerName!: string;

  @ApiPropertyOptional({ description: 'Número da operação, no comprovante do Mercado Pago.' })
  @IsOptional()
  @Matches(OPERATION, { message: operationMessage })
  operation?: string;
}

export class LinkPaymentConfirmDto {
  @ApiProperty({ description: 'Número da operação conferido no painel do Mercado Pago.' })
  @Matches(OPERATION, { message: operationMessage })
  operation!: string;
}
