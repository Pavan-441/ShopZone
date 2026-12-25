import {
  BadRequestException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { PlatformPrismaService } from '../prisma/platform-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  DecodeResult,
  DecodedImage,
  ImageMime,
  MAX_IMAGE_BYTES,
  decodeImageUpload,
  detectImageMime,
  imagePathFor,
  kilobytes,
} from './product-image';

export interface StoredImage {
  readonly mimeType: ImageMime;
  readonly data: Uint8Array<ArrayBuffer>;
  readonly updatedAt: Date;
}

const toImage = (result: DecodeResult): DecodedImage => {
  if (result.ok) return result.image;
  switch (result.reason) {
    case 'TOO_LARGE':
      throw new PayloadTooLargeException(
        `Image must be ${kilobytes(MAX_IMAGE_BYTES)} or smaller (this one is ${kilobytes(result.sizeBytes)})`,
      );
    case 'UNSUPPORTED_TYPE':
      throw new BadRequestException(
        'Only JPEG, PNG or WebP pictures are accepted',
      );
    case 'NOT_BASE64':
      throw new BadRequestException('The image must be base64 encoded');
    case 'EMPTY':
      throw new BadRequestException('The image is empty');
  }
};

@Injectable()
export class ProductImagesService {
  // `platform` is only for the public picture route: an <img> tag cannot send the x-store-id header, and a product id is
  // unique across all stores, so the picture is found by id alone. Uploading and removing use the store-scoped client.
  constructor(
    private readonly prisma: PrismaService,
    private readonly platform: PlatformPrismaService,
  ) {}

  async upload(
    productId: number,
    base64: string,
  ): Promise<{ imageUrl: string; sizeBytes: number }> {
    const image = toImage(decodeImageUpload(base64));
    // Scoped lookup: a product of another store is simply "not found", so a picture can never be attached to it.
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true, active: true },
    });
    if (!product || !product.active)
      throw new NotFoundException(`Product not found with ID ${productId}`);

    const imageUrl = imagePathFor(productId, Date.now().toString(36));
    await this.prisma.$transaction(async (tx) => {
      await tx.productImage.upsert({
        where: { productId: product.id },
        create: {
          productId: product.id,
          sizeBytes: image.data.length,
          data: image.data,
        },
        update: { sizeBytes: image.data.length, data: image.data },
      });
      await tx.product.update({
        where: { id: product.id },
        data: { imageUrl },
      });
    });
    return { imageUrl, sizeBytes: image.data.length };
  }

  async remove(productId: number): Promise<{ message: string }> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true, active: true },
    });
    if (!product || !product.active)
      throw new NotFoundException(`Product not found with ID ${productId}`);
    await this.prisma.$transaction(async (tx) => {
      await tx.productImage.deleteMany({ where: { productId: product.id } });
      await tx.product.update({
        where: { id: product.id },
        data: { imageUrl: '' },
      });
    });
    return { message: 'Image removed' };
  }

  async read(productId: number): Promise<StoredImage> {
    const row = await this.platform.productImage.findUnique({
      where: { productId: BigInt(productId) },
    });
    if (!row) throw new NotFoundException('No image for this product');
    const data = new Uint8Array(row.data);
    // The type is read from the bytes again on the way out, so what is served always matches what is stored.
    const mimeType = detectImageMime(data);
    if (mimeType === null)
      throw new NotFoundException('No image for this product');
    return { mimeType, data, updatedAt: row.updatedAt };
  }
}
