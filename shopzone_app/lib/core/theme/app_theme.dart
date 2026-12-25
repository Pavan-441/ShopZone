import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import 'tokens.dart';

/// Light theme only in version 1 (see the design spec).
ThemeData buildAppTheme() {
  final touch = defaultTargetPlatform == TargetPlatform.android || defaultTargetPlatform == TargetPlatform.iOS;
  final target = touch ? SzTarget.phone : SzTarget.desktop;

  final scheme = ColorScheme.fromSeed(
    seedColor: SzColors.navy900,
    primary: SzColors.saffron700,
    onPrimary: Colors.white,
    secondary: SzColors.navy900,
    onSecondary: Colors.white,
    surface: SzColors.surface,
    onSurface: SzColors.navy900,
    error: SzColors.ledgerRed,
    outline: SzColors.line,
  );

  // Anek covers Latin plus Indian scripts. getFont also starts loading the font.
  // TODO(offline): bundle the font as an asset before the offline phase so a counter that starts
  // without internet still renders in Anek.
  final fontFamily = GoogleFonts.getFont('Anek Latin').fontFamily;
  final base = ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: SzColors.ground,
    fontFamily: fontFamily,
  );
  final textTheme = base.textTheme.apply(
    bodyColor: SzColors.navy900,
    displayColor: SzColors.navy900,
  );

  final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(SzRadius.button));
  final buttonSize = Size(64, target);

  return base.copyWith(
    textTheme: textTheme,
    appBarTheme: const AppBarTheme(backgroundColor: SzColors.navy900, foregroundColor: Colors.white, elevation: 0),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: SzColors.saffron700,
        foregroundColor: Colors.white,
        minimumSize: buttonSize,
        shape: shape,
        textStyle: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: SzColors.navy900,
        minimumSize: buttonSize,
        shape: shape,
        side: const BorderSide(color: Color(0xFFCBD2E1)),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: SzColors.surface,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(SzRadius.input)),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(SzRadius.input),
        borderSide: const BorderSide(color: Color(0xFF9AA5BF)),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(SzRadius.input),
        borderSide: const BorderSide(color: SzColors.navy900, width: 2),
      ),
    ),
    cardTheme: CardThemeData(
      color: SzColors.surface,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(SzRadius.panel),
        side: const BorderSide(color: SzColors.line),
      ),
    ),
    dividerTheme: const DividerThemeData(color: SzColors.line, space: 1),
  );
}
