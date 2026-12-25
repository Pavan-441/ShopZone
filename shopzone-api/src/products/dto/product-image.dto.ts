import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { MAX_IMAGE_BASE64_CHARS } from '../product-image';

export class ProductImageUploadDto {
  /** The picture, base64 encoded (a `data:image/...;base64,` prefix is accepted). At most 100 KB once decoded. */
  @IsString()
  @IsNotEmpty({ message: 'The image is required' })
  @MaxLength(MAX_IMAGE_BASE64_CHARS, {
    message: 'Image is far too large: it must be 100 KB or smaller',
  })
  dataBase64!: string;
}
