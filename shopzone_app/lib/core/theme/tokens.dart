import 'package:flutter/material.dart';

/// Colour tokens from the ShopZone UI design spec (Foundations > Tokens).
/// Names match the CSS variables used by the React storefront.
abstract final class SzColors {
  static const navy900 = Color(0xFF13204A); // text, top bars
  static const navy700 = Color(0xFF24356E); // side menu, hover
  static const saffron700 = Color(0xFFC2570A); // primary action; white text is 6.1:1
  static const saffron400 = Color(0xFFF59A2E); // highlights on navy only, never text on white
  static const ground = Color(0xFFF3F5F9); // app background
  static const surface = Color(0xFFFFFFFF); // panels, inputs
  static const line = Color(0xFFE1E5EE); // borders, rules
  static const mutedInk = Color(0xFF4F5B7A); // secondary text
  static const ledgerGreen = Color(0xFF0B6B43); // paid, in stock
  static const ledgerRed = Color(0xFFA11B12); // due, errors
  static const amber = Color(0xFF8A4B00); // expiring, warnings
  static const linkBlue = Color(0xFF1F5FBF); // links, info

  static const okBg = Color(0xFFE3F4EB);
  static const warnBg = Color(0xFFFFF0D6);
  static const badBg = Color(0xFFFDE7E4);
  static const infoBg = Color(0xFFE5EEFB);
  static const muteBg = Color(0xFFEDF0F6);
}

/// Spacing scale (px): 4, 8, 12, 16, 24, 32, 48, 64.
abstract final class SzSpace {
  static const xs = 4.0;
  static const sm = 8.0;
  static const md = 12.0;
  static const lg = 16.0;
  static const xl = 24.0;
  static const xxl = 32.0;
  static const section = 48.0;
  static const page = 64.0;
}

/// Radius by role: inputs 6, buttons 8, panels 10, dialogs 14, status chips are pills.
abstract final class SzRadius {
  static const input = 6.0;
  static const button = 8.0;
  static const panel = 10.0;
  static const dialog = 14.0;
}

/// Layout breakpoints (Foundations > Layouts). No tablet layout: under 1024 uses the phone shell.
abstract final class SzBreakpoints {
  static const desktop = 1024.0; // desktop shell, side menu folded to a rail
  static const wide = 1280.0; // full 240 px side menu
  static const phoneMaxWidth = 600.0; // phone shell is centred at this width on narrow web windows
}

/// Minimum touch targets: 44 on desktop web, 48 on phones.
abstract final class SzTarget {
  static const desktop = 44.0;
  static const phone = 48.0;
}
