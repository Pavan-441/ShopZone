import { Prisma } from '@prisma/client';
import { CONVERTED_DECIMAL_FIELDS, toNumber } from './decimal-as-number';

describe('decimal-as-number', () => {
  it('converts every Decimal field in the schema (add new ones to decimal-as-number.ts)', () => {
    const inSchema = Object.fromEntries(
      Prisma.dmmf.datamodel.models
        .map(
          (m) =>
            [
              m.name,
              m.fields
                .filter((f) => f.type === 'Decimal')
                .map((f) => f.name)
                .sort(),
            ] as const,
        )
        .filter(([, fields]) => fields.length > 0),
    );
    const converted = Object.fromEntries(
      Object.entries(CONVERTED_DECIMAL_FIELDS).map(([model, fields]) => [
        model,
        [...fields].sort(),
      ]),
    );
    expect(converted).toEqual(inSchema);
  });

  it('turns aggregate and raw values into numbers', () => {
    expect(toNumber(new Prisma.Decimal('1374.49'))).toBe(1374.49);
    expect(toNumber(null)).toBe(0);
    expect(toNumber(12n)).toBe(12);
  });
});
