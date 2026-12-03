import { BadRequestException, HttpException, HttpStatus, Injectable, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import { SharedLimitsService } from '../common/shared-limits.service';
import { largeBodyLimit } from '../common/large-bodies';
import { PrismaService } from '../database/prisma.service';
import { MAX_OPEN_UPLOADS, PART_BYTES, UPLOADS_PER_HOUR, UPLOAD_TTL_MS, partCount, partSize } from './upload-rules';

const NOT_FOUND = 'Envio não encontrado ou expirado. Envie o arquivo de novo.';

@Injectable()
export class UploadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: SharedLimitsService,
  ) {}

  async start(userId: string, target: string, totalBytes: number) {
    const limit = largeBodyLimit(target);
    if (!limit) throw new BadRequestException('Esta ação não aceita arquivos grandes.');
    if (totalBytes > limit) throw new PayloadTooLargeException('O arquivo passa do limite permitido.');
    if (!(await this.limits.allow('upload', userId, UPLOADS_PER_HOUR, 60 * 60_000))) {
      throw new HttpException('Você enviou muitos arquivos. Aguarde um pouco e tente de novo.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const now = new Date();
    await this.prisma.pendingUpload.deleteMany({ where: { userId, expiresAt: { lte: now } } });
    // Envios abandonados não travam a pessoa: o mais antigo dá lugar ao novo.
    const open = await this.prisma.pendingUpload.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, select: { id: true } });
    const extra = open.slice(MAX_OPEN_UPLOADS - 1).map(({ id }) => id);
    if (extra.length) await this.prisma.pendingUpload.deleteMany({ where: { id: { in: extra } } });

    const upload = await this.prisma.pendingUpload.create({
      data: { userId, target, totalBytes, expiresAt: new Date(now.getTime() + UPLOAD_TTL_MS) },
      select: { id: true },
    });
    return { id: upload.id, partBytes: PART_BYTES, parts: partCount(totalBytes) };
  }

  async savePart(userId: string, id: string, index: number, body: unknown): Promise<void> {
    const upload = await this.prisma.pendingUpload.findFirst({ where: { id, userId, expiresAt: { gt: new Date() } }, select: { totalBytes: true } });
    if (!upload) throw new NotFoundException(NOT_FOUND);
    // O tamanho exato de cada parte impede passar do total declarado.
    if (index < 0 || index >= partCount(upload.totalBytes) || !Buffer.isBuffer(body) || body.length !== partSize(upload.totalBytes, index)) {
      throw new BadRequestException('Parte do arquivo inválida.');
    }
    const data = new Uint8Array(body);
    await this.prisma.pendingUploadPart.upsert({
      where: { uploadId_index: { uploadId: id, index } },
      create: { uploadId: id, index, data },
      update: { data },
    });
  }

  /** Junta as partes e apaga o envio. Só o dono usa, só na rota declarada e só uma vez. */
  async consume(userId: string, id: string, target: string): Promise<unknown> {
    const upload = await this.prisma.pendingUpload.findFirst({
      where: { id, userId, target, expiresAt: { gt: new Date() } },
      include: { parts: { orderBy: { index: 'asc' } } },
    });
    if (!upload) throw new NotFoundException(NOT_FOUND);
    const complete = upload.parts.length === partCount(upload.totalBytes) && upload.parts.every((part, i) => part.index === i);
    if (!complete) throw new BadRequestException('O arquivo não chegou inteiro. Envie de novo.');
    const { count } = await this.prisma.pendingUpload.deleteMany({ where: { id, userId } });
    if (!count) throw new NotFoundException(NOT_FOUND);

    const bytes = Buffer.concat(upload.parts.map((part) => Buffer.from(part.data)));
    let body: unknown;
    try {
      body = JSON.parse(bytes.toString('utf8'));
    } catch {
      throw new BadRequestException('O arquivo enviado é inválido.');
    }
    if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new BadRequestException('O arquivo enviado é inválido.');
    return body;
  }

  async cleanup(now = new Date()): Promise<void> {
    await this.prisma.pendingUpload.deleteMany({ where: { expiresAt: { lte: now } } });
  }
}
