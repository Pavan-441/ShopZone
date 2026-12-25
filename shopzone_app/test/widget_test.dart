import 'package:flutter_test/flutter_test.dart';
import 'package:shopzone_app/core/money.dart';

void main() {
  group('formatRupees', () {
    test('uses Indian digit grouping', () {
      expect(formatRupees(const Paise(12458000)), '₹1,24,580.00');
      expect(formatRupees(const Paise(143800)), '₹1,438.00');
      expect(formatRupees(const Paise(99)), '₹0.99');
      expect(formatRupees(const Paise(1000000000)), '₹1,00,00,000.00');
    });

    test('marks refunds with a minus sign', () {
      expect(formatRupees(const Paise(-24000)), '−₹240.00');
    });

    test('can drop the symbol for receipts', () {
      expect(formatRupees(const Paise(137449), symbol: false), '1,374.49');
    });
  });

  group('Paise', () {
    test('converts rupees from the current API without float drift', () {
      expect(Paise.fromRupees(0.1) + Paise.fromRupees(0.2), const Paise(30));
      expect(Paise.fromRupees(275).times(2), const Paise(55000));
    });
  });

  group('formatRupeesShort', () {
    test('uses lakh and crore', () {
      expect(formatRupeesShort(Paise.fromRupees(1240000)), '₹12.4 L');
      expect(formatRupeesShort(Paise.fromRupees(384200)), '₹3.84 L');
      expect(formatRupeesShort(Paise.fromRupees(12000000)), '₹1.2 Cr');
      expect(formatRupeesShort(Paise.fromRupees(58940)), '₹58,940');
    });
  });
}
