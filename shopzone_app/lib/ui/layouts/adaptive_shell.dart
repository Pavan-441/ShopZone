import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/tokens.dart';
import 'nav_items.dart';

/// Two layouts only (no tablet layout):
/// - 1024 px and wider: desktop shell with a side menu (folded to an icon rail under 1280 px).
/// - narrower: phone shell with bottom navigation, centred at 600 px on wide-but-narrow web windows.
class AdaptiveShell extends StatelessWidget {
  const AdaptiveShell({super.key, required this.location, required this.child});

  final String location;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final width = MediaQuery.sizeOf(context).width;
    if (width >= SzBreakpoints.desktop) {
      return _DesktopShell(location: location, extended: width >= SzBreakpoints.wide, child: child);
    }
    return _PhoneShell(location: location, child: child);
  }
}

int _indexFor(List<NavItem> items, String location) {
  final i = items.indexWhere((n) => location == n.path || location.startsWith('${n.path}/'));
  return i < 0 ? 0 : i;
}

class _DesktopShell extends StatelessWidget {
  const _DesktopShell({required this.location, required this.extended, required this.child});

  final String location;
  final bool extended;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Row(
        children: [
          NavigationRail(
            backgroundColor: SzColors.navy900,
            extended: extended,
            minExtendedWidth: 240,
            selectedIndex: _indexFor(desktopNav, location),
            indicatorColor: SzColors.navy700,
            unselectedIconTheme: const IconThemeData(color: Color(0xFFC9D2EA)),
            selectedIconTheme: const IconThemeData(color: Colors.white),
            unselectedLabelTextStyle: const TextStyle(color: Color(0xFFC9D2EA), fontSize: 15),
            selectedLabelTextStyle: const TextStyle(color: Colors.white, fontSize: 15, fontWeight: FontWeight.w600),
            leading: Padding(
              padding: const EdgeInsets.symmetric(vertical: SzSpace.lg),
              child: Text(
                extended ? 'ShopZone' : 'SZ',
                style: const TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w700),
              ),
            ),
            destinations: [
              for (final n in desktopNav) NavigationRailDestination(icon: Icon(n.icon), label: Text(n.label)),
            ],
            onDestinationSelected: (i) => context.go(desktopNav[i].path),
          ),
          Expanded(child: child),
        ],
      ),
    );
  }
}

class _PhoneShell extends StatelessWidget {
  const _PhoneShell({required this.location, required this.child});

  final String location;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: SzColors.ground,
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: SzBreakpoints.phoneMaxWidth),
          child: Scaffold(
            body: child,
            bottomNavigationBar: NavigationBar(
              selectedIndex: _indexFor(phoneNav, location),
              indicatorColor: SzColors.warnBg,
              destinations: [
                for (final n in phoneNav) NavigationDestination(icon: Icon(n.icon), label: n.label),
              ],
              onDestinationSelected: (i) => context.go(phoneNav[i].path),
            ),
          ),
        ),
      ),
    );
  }
}
