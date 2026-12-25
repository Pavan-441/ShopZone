/// Money is carried as whole paise (an int), never as a double, so totals are exact.
///
/// The API will send amounts as paise once the Decimal migration lands; until then
/// [Paise.fromRupees] converts the current floating-point rupee values at the edge.
extension type const Paise(int value) {
  factory Paise.fromRupees(num rupees) => Paise((rupees * 100).round());

  Paise operator +(Paise other) => Paise(value + other.value);
  Paise operator -(Paise other) => Paise(value - other.value);
  Paise times(int qty) => Paise(value * qty);

  bool get isNegative => value < 0;
}

/// Formats paise with Indian digit grouping: 12458000 -> "₹1,24,580.00".
String formatRupees(Paise amount, {bool symbol = true, bool decimals = true}) {
  final negative = amount.isNegative;
  final abs = amount.value.abs();
  final rupees = abs ~/ 100;
  final paise = abs % 100;

  final grouped = _groupIndian(rupees.toString());
  final body = decimals ? '$grouped.${paise.toString().padLeft(2, '0')}' : grouped;
  return '${negative ? '−' : ''}${symbol ? '₹' : ''}$body';
}

/// Short form for large dashboard figures: 1240000 rupees -> "₹12.4 L", 12000000 -> "₹1.2 Cr".
String formatRupeesShort(Paise amount) {
  final rupees = amount.value / 100;
  final sign = rupees < 0 ? '−' : '';
  final abs = rupees.abs();
  if (abs >= 1e7) return '$sign₹${_trim(abs / 1e7)} Cr';
  if (abs >= 1e5) return '$sign₹${_trim(abs / 1e5)} L';
  return formatRupees(amount, decimals: false);
}

String _trim(double v) {
  final s = v.toStringAsFixed(v >= 100 ? 0 : (v >= 10 ? 1 : 2));
  return s.contains('.') ? s.replaceFirst(RegExp(r'\.?0+$'), '') : s;
}

/// Last three digits, then pairs: 124580 -> 1,24,580.
String _groupIndian(String digits) {
  if (digits.length <= 3) return digits;
  final last3 = digits.substring(digits.length - 3);
  var rest = digits.substring(0, digits.length - 3);
  final parts = <String>[];
  while (rest.length > 2) {
    parts.insert(0, rest.substring(rest.length - 2));
    rest = rest.substring(0, rest.length - 2);
  }
  if (rest.isNotEmpty) parts.insert(0, rest);
  return '${parts.join(',')},$last3';
}
