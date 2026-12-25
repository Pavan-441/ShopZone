import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import 'features/home/home_screen.dart';
import 'ui/layouts/adaptive_shell.dart';
import 'ui/widgets/planned_screen.dart';

/// Routes from the platform plan. The same paths work on the web (Windows counters and back office)
/// and in the Android and iOS app.
final routerProvider = Provider<GoRouter>((ref) {
  GoRoute planned(String path, String title, String phase, [String? summary]) => GoRoute(
        path: path,
        builder: (_, _) => PlannedScreen(title: title, phase: phase, summary: summary),
      );

  return GoRouter(
    initialLocation: '/home',
    routes: [
      // Outside the shell: sign-in and unlock.
      planned('/activate', 'Activate counter', 'Phase 1', 'Location sign-in issues a device token for this PC.'),
      planned('/login', 'Sign in', 'Phase 1', 'Phone code or email, for owners and staff on phones.'),
      planned('/lock', 'Enter your PIN', 'Phase 1', 'Works only with a registered device.'),

      ShellRoute(
        builder: (context, state, child) => AdaptiveShell(location: state.uri.path, child: child),
        routes: [
          GoRoute(path: '/home', builder: (_, _) => const HomeScreen()),
          planned('/dashboard', 'Dashboard', 'Phase 3'),
          // Counter
          planned('/pos', 'Billing', 'Phase 2'),
          planned('/pos/pay', 'Payment', 'Phase 2'),
          planned('/pos/receipt/:clientBillId', 'Receipt', 'Phase 2'),
          planned('/pos/held', 'Held bills', 'Phase 2'),
          planned('/pos/bills', "Today's bills", 'Phase 2'),
          planned('/shift/open', 'Open shift', 'Phase 2'),
          planned('/shift/close', 'Close shift', 'Phase 2'),
          planned('/sync', 'Sync', 'Phase 4'),
          // Phone-first
          planned('/approvals', 'Approvals', 'Phase 3'),
          planned('/stock-check', 'Stock check', 'Phase 3'),
          planned('/purchases/receive', 'Receive goods', 'Phase 3'),
          planned('/more', 'More', 'Phase 3'),
          // Back office
          planned('/orders', 'Online orders', 'Phase 3'),
          planned('/khata', 'Khata', 'Phase 3'),
          planned('/products', 'Products', 'Phase 5'),
          planned('/inventory', 'Inventory', 'Phase 5'),
          planned('/purchases', 'Purchases', 'Phase 5'),
          planned('/promos', 'Promos', 'Phase 5'),
          planned('/returns', 'Returns', 'Phase 5'),
          planned('/reports', 'Reports and GST', 'Phase 5'),
          planned('/customers', 'Customers', 'Phase 5'),
          planned('/messages', 'Messages', 'Phase 5'),
          planned('/staff', 'Staff, roles and devices', 'Phase 5'),
          planned('/audit', 'Audit log', 'Phase 5'),
          planned('/settings', 'Store settings', 'Phase 5'),
          planned('/settings/hardware', 'Printer and scanner', 'Phase 2'),
        ],
      ),

      // Super admin (web only).
      planned('/platform', 'Platform overview', 'Phase 5'),
      planned('/platform/tenants', 'Stores', 'Phase 5'),
      planned('/platform/plans', 'Plans and prices', 'Phase 5'),
    ],
  );
});
