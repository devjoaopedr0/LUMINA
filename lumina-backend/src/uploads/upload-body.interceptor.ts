import { BadRequestException, CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { UPLOAD_HEADER } from './upload-rules';
import { UploadsService } from './uploads.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Troca o corpo da requisição pelo que chegou em partes. Roda depois dos
 * guards (o usuário já está autenticado) e antes da validação do DTO, que
 * confere o conteúdo como em qualquer outra requisição.
 */
@Injectable()
export class UploadBodyInterceptor implements NestInterceptor {
  constructor(private readonly uploads: UploadsService) {}

  async intercept(context: ExecutionContext, next: CallHandler) {
    if (context.getType() === 'http') {
      const request = context.switchToHttp().getRequest<Request & { user?: { id?: string } }>();
      const id = request.headers?.[UPLOAD_HEADER];
      const userId = request.user?.id;
      if (id !== undefined && request.method === 'POST' && userId) {
        if (typeof id !== 'string' || !UUID.test(id)) throw new BadRequestException('Envio inválido.');
        request.body = await this.uploads.consume(userId, id, request.path);
      }
    }
    return next.handle();
  }
}
