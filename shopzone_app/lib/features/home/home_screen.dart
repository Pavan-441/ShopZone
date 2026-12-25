import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/money.dart';
import '../../core/theme/tokens.dart';
import '../../ui/widgets/ledger_total.dart';

/// Starting point while the real screens are built. It shows the theme, the money format and the
/// ledger total so the foundations can be checked on Android, iOS and the web.
class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('ShopZone Business')),
      body: ListView(
        padding: const EdgeInsets.all(SzSpace.xl),
        children: [
          Text('App foundations are in place', style: text.headlineSmall?.copyWith(fontWeight: FontWeight.w700)),
          const SizedBox(height: SzSpace.sm),
          Text(
            'Theme, money formatting, routes and the phone and desktop layouts follow the design spec. '
            'Screens are added phase by phase.',
            style: text.bodyLarge?.copyWith(color: SzColors.mutedInk),
          ),
          const SizedBox(height: SzSpace.xl),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(SzSpace.xl),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text('Example bill', style: text.titleMedium?.copyWith(fontWeight: FontWeight.w600)),
                  const SizedBox(height: SzSpace.md),
                  _line('Taxable value', formatRupees(Paise(137449), symbol: false)),
                  _line('CGST', formatRupees(Paise(3175), symbol: false)),
                  _line('SGST', formatRupees(Paise(3176), symbol: false)),
                  const SizedBox(height: SzSpace.sm),
                  const LedgerTotal(label: 'Total', amount: Paise(143800)),
                ],
              ),
            ),
          ),
          const SizedBox(height: SzSpace.xl),
          Wrap(
            spacing: SzSpace.sm,
            runSpacing: SzSpace.sm,
            children: [
              FilledButton(onPressed: () => context.go('/pos'), child: const Text('Open billing')),
              OutlinedButton(onPressed: () => context.go('/lock'), child: const Text('Lock screen')),
            ],
          ),
        ],
      ),
    );
  }

  Widget _line(String label, String value) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(
          children: [
            Text(label, style: const TextStyle(color: SzColors.mutedInk, fontSize: 16)),
            const Spacer(),
            Text(value, style: const TextStyle(fontSize: 16, fontFeatures: [FontFeature.tabularFigures()])),
          ],
        ),
      );
}
