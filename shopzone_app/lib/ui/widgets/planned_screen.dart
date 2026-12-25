import 'package:flutter/material.dart';

import '../../core/theme/tokens.dart';

/// Placeholder for a screen that is designed (see the ShopZone UI design spec) but not built yet.
class PlannedScreen extends StatelessWidget {
  const PlannedScreen({super.key, required this.title, required this.phase, this.summary});

  final String title;
  final String phase;
  final String? summary;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(SzSpace.xl),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(title, style: text.headlineMedium?.copyWith(fontWeight: FontWeight.w700)),
              const SizedBox(height: SzSpace.sm),
              Text('Designed, not built yet. Planned for $phase.',
                  style: text.bodyLarge?.copyWith(color: SzColors.mutedInk), textAlign: TextAlign.center),
              if (summary != null) ...[
                const SizedBox(height: SzSpace.sm),
                Text(summary!, style: text.bodyMedium?.copyWith(color: SzColors.mutedInk), textAlign: TextAlign.center),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
