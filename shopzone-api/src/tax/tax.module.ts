import { Global, Module } from '@nestjs/common';
import { GstCalculatorService } from './gst-calculator.service';

@Global()
@Module({
  providers: [GstCalculatorService],
  exports: [GstCalculatorService],
})
export class TaxModule {}
