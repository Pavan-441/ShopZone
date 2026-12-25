import 'package:flutter/material.dart';

import '../../core/money.dart';
import '../../core/theme/tokens.dart';

/// The grand total: condensed bold figure over a ledger-style double rule.
/// Used for bill totals, balances and anything that is "the bottom line".
class LedgerTotal extends StatelessWidget {
  const LedgerTotal({super.key, required this.label, required this.amount, this.size = 49});

  final String label;
  final Paise amount;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.only(top: 10, bottom: 12),
      decoration: const BoxDecoration(
        border: Border(top: BorderSide(color: SzColors.navy900)),
      ),
      child: Column(
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: [
              Text(label, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
              const Spacer(),
              Text(
                formatRupees(amount),
                style: TextStyle(
                  fontSize: size,
                  height: 1,
                  fontWeight: FontWeight.w700,
                  fontVariations: const [FontVariation('wdth', 78)],
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          // Double rule under the total, as in a ledger.
          const Divider(color: SzColors.navy900, thickness: 1, height: 1),
          const SizedBox(height: 2),
          const Divider(color: SzColors.navy900, thickness: 1, height: 1),
        ],
      ),
    );
  }
}
