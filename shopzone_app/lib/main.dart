import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_web_plugins/url_strategy.dart';

import 'app.dart';

void main() {
  // Real paths on the web (/pos, /reports) instead of /#/pos, so links work like the React app.
  // The web server must rewrite unknown paths to index.html.
  usePathUrlStrategy();
  runApp(const ProviderScope(child: ShopZoneApp()));
}
