import { Body, Controller, Get, Global, Headers, HttpCode, Module, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiExcludeEndpoint, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AllowDuringSignup } from '../common/decorators/allow-during-signup.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UserWithProfile } from '../users/users.repository';
import { AsaasWebhookPayload } from './asaas-events';
import { AdminGrantDto, CancelDto, ChangeCardDto, CheckoutDto, LinkPaymentClaimDto, LinkPaymentConfirmDto } from './billing.dto';
import { BillingService } from './billing.service';
import { EntitlementsService } from './entitlements.service';
import { FoundersService } from './founders.service';
import { MercadoPagoNotification } from './mercado-pago-events';
import { MercadoPagoService } from './mercado-pago.service';
import { PaymentLinksService } from './payment-links.service';
import { PlanUsageService } from './plan-usage.service';

@ApiTags('billing')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@AllowDuringSignup()
@Controller('billing')
export class BillingController {
  constructor(private readonly billing: BillingService, private readonly links: PaymentLinksService) {}

  @Get('me')
  @ApiOperation({ summary: 'Plano em vigor, uso dos limites e assinatura do usuário.' })
  me(@CurrentUser() user: UserWithProfile) {
    return this.billing.me(user.id);
  }

  @Post('checkout')
  @ApiOperation({ summary: 'Assina o Premium no provedor em uso e devolve o link da cobrança.' })
  checkout(@CurrentUser() user: UserWithProfile, @Body() dto: CheckoutDto) {
    return this.billing.checkout(user, dto);
  }

  @Post('cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cancela a recorrência; o período pago continua valendo.' })
  cancel(@CurrentUser() user: UserWithProfile, @Body() dto: CancelDto) {
    return this.billing.cancel(user.id, undefined, dto?.refund === true);
  }

  @Post('card')
  @HttpCode(200)
  @ApiOperation({ summary: 'Troca o cartão da assinatura, sem mudar o plano nem as datas.' })
  changeCard(@CurrentUser() user: UserWithProfile, @Body() dto: ChangeCardDto) {
    return this.billing.changeCard(user.id, dto);
  }

  @Get('payments')
  @ApiOperation({ summary: 'Cobranças da assinatura no cartão.' })
  payments(@CurrentUser() user: UserWithProfile) {
    return this.billing.payments(user.id);
  }

  @Post('link-payment')
  @HttpCode(200)
  @ApiOperation({ summary: 'O aluno avisa que pagou pelo link; a administração confere antes de liberar.' })
  claimLinkPayment(@CurrentUser() user: UserWithProfile, @Body() dto: LinkPaymentClaimDto) {
    return this.billing.claimLinkPayment(user.id, dto);
  }

  @Get('admin/link-payments')
  @ApiOperation({ summary: '(Admin) Pagamentos feitos pelos links do Mercado Pago.' })
  linkPayments(@CurrentUser() user: UserWithProfile) {
    return this.links.list(user.id);
  }

  @Post('admin/link-payments/:id/confirm')
  @HttpCode(200)
  @ApiOperation({ summary: '(Admin) Pagamento conferido no Mercado Pago: libera o Premium.' })
  confirmLinkPayment(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LinkPaymentConfirmDto) {
    return this.links.confirm(user.id, id, dto.operation);
  }

  @Post('admin/link-payments/:id/reject')
  @HttpCode(200)
  @ApiOperation({ summary: '(Admin) Pagamento não encontrado: o aluno corrige os dados.' })
  rejectLinkPayment(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    return this.links.reject(user.id, id);
  }

  @Post('admin/link-payments/:id/refunded')
  @HttpCode(200)
  @ApiOperation({ summary: '(Admin) Valor já devolvido no Mercado Pago: encerra o acesso.' })
  refundedLinkPayment(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    return this.links.refunded(user.id, id);
  }

  @Get('admin/subscriptions')
  @ApiOperation({ summary: '(Admin) Assinaturas, concessões e a campanha de fundadores.' })
  adminList(@CurrentUser() user: UserWithProfile) {
    return this.billing.adminList(user.id);
  }

  @Post('admin/grants')
  @ApiOperation({ summary: '(Admin) Concede Premium a um aluno ou licença a uma instituição.' })
  adminGrant(@CurrentUser() user: UserWithProfile, @Body() dto: AdminGrantDto) {
    return this.billing.adminGrant(user.id, dto);
  }

  @Post('admin/grants/:id/revoke')
  @HttpCode(200)
  @ApiOperation({ summary: '(Admin) Revoga uma concessão manual ou de fundador.' })
  adminRevoke(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    return this.billing.adminRevoke(user.id, id);
  }
}

/** Sem JWT: o Asaas manda o header `asaas-access-token`; o Mercado Pago assina o aviso (`x-signature`). */
@Controller('billing/webhooks')
export class BillingWebhookController {
  constructor(private readonly billing: BillingService, private readonly mercadoPago: MercadoPagoService) {}

  @Post('mercado-pago')
  @HttpCode(200)
  @ApiExcludeEndpoint()
  mercadoPagoNotification(
    @Headers('x-signature') signature: string | undefined,
    @Headers('x-request-id') requestId: string | undefined,
    @Query() query: Record<string, unknown>,
    @Body() body: MercadoPagoNotification,
  ) {
    const text = (value: unknown) => (typeof value === 'string' ? value : undefined);
    return this.mercadoPago.handleWebhook({ signature, requestId, dataId: text(query['data.id']), type: text(query.type) }, body);
  }

  @Post('asaas')
  @HttpCode(200)
  @ApiExcludeEndpoint()
  asaas(@Headers('asaas-access-token') token: string | undefined, @Body() payload: AsaasWebhookPayload) {
    return this.billing.handleAsaasWebhook(token, payload);
  }
}

/** Global: os limites são checados em vários módulos (IA, simulados, flashcards, redação). */
@Global()
@Module({
  controllers: [BillingController, BillingWebhookController],
  providers: [EntitlementsService, PlanUsageService, FoundersService, MercadoPagoService, PaymentLinksService, BillingService],
  exports: [EntitlementsService, PlanUsageService, FoundersService, MercadoPagoService],
})
export class PlansModule {}
