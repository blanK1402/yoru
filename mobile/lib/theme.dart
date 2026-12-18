import 'package:flutter/material.dart';

/// The colours of the web app (`fe/src/styles/tokens.css`, dark theme): the city at night.
abstract final class Palette {
  static const bg = Color(0xFF0A0D14);
  static const panel = Color(0xFF0F141E);
  static const surface = Color(0xFF161D2B);
  static const surface2 = Color(0xFF1F2839);
  static const surface3 = Color(0xFF2A3550);
  static const line = Color(0xFF26304A);
  static const text = Color(0xFFEEF3FF);
  static const textMuted = Color(0xFF8F9AB3);
  static const accent = Color(0xFF3EE0FF);
  static const onAccent = Color(0xFF04121A);
  static const accentInk = Color(0xFF7DEBFF);
  static const accentSoft = Color(0xFF0F3340);
  static const busy = Color(0xFFB69CFF);
  static const danger = Color(0xFFFF6B7D);
  static const success = Color(0xFF6EE7A8);
}

/// The web app's typefaces: Chakra Petch for titles, IBM Plex Sans for the rest.
abstract final class Fonts {
  static const display = 'Chakra Petch';
  static const body = 'IBM Plex Sans';
}

ThemeData buildTheme() {
  const scheme = ColorScheme.dark(
    primary: Palette.accent,
    onPrimary: Palette.onAccent,
    secondary: Palette.accent,
    onSecondary: Palette.onAccent,
    tertiary: Palette.busy,
    surface: Palette.bg,
    onSurface: Palette.text,
    surfaceContainerLowest: Palette.bg,
    surfaceContainerLow: Palette.panel,
    surfaceContainer: Palette.surface,
    surfaceContainerHigh: Palette.surface2,
    surfaceContainerHighest: Palette.surface3,
    onSurfaceVariant: Palette.textMuted,
    outline: Palette.line,
    outlineVariant: Palette.line,
    error: Palette.danger,
    onError: Palette.onAccent,
  );
  final base = ThemeData(colorScheme: scheme, useMaterial3: true, fontFamily: Fonts.body, brightness: Brightness.dark);
  const display = TextStyle(fontFamily: Fonts.display, fontWeight: FontWeight.w700, color: Palette.text);
  return base.copyWith(
    scaffoldBackgroundColor: Palette.bg,
    textTheme: base.textTheme.copyWith(
      headlineLarge: base.textTheme.headlineLarge?.merge(display),
      headlineMedium: base.textTheme.headlineMedium?.merge(display),
      headlineSmall: base.textTheme.headlineSmall?.merge(display),
      titleLarge: base.textTheme.titleLarge?.merge(display),
    ),
    appBarTheme: const AppBarTheme(
      backgroundColor: Palette.bg,
      foregroundColor: Palette.text,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      titleTextStyle: TextStyle(fontFamily: Fonts.display, fontSize: 22, fontWeight: FontWeight.w700, color: Palette.text),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: Palette.panel,
      indicatorColor: Palette.accent,
      indicatorShape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
      iconTheme: WidgetStateProperty.resolveWith(
        (states) => IconThemeData(color: states.contains(WidgetState.selected) ? Palette.onAccent : Palette.textMuted),
      ),
      labelTextStyle: WidgetStateProperty.resolveWith(
        (states) => TextStyle(
          fontFamily: Fonts.body,
          fontSize: 12,
          fontWeight: states.contains(WidgetState.selected) ? FontWeight.w600 : FontWeight.w400,
          color: states.contains(WidgetState.selected) ? Palette.text : Palette.textMuted,
        ),
      ),
    ),
    cardTheme: const CardThemeData(
      color: Palette.surface,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        side: BorderSide(color: Palette.line),
        borderRadius: BorderRadius.all(Radius.circular(10)),
      ),
    ),
    inputDecorationTheme: const InputDecorationTheme(
      filled: true,
      fillColor: Palette.surface,
      border: OutlineInputBorder(borderSide: BorderSide(color: Palette.line), borderRadius: BorderRadius.all(Radius.circular(10))),
      enabledBorder: OutlineInputBorder(borderSide: BorderSide(color: Palette.line), borderRadius: BorderRadius.all(Radius.circular(10))),
      focusedBorder: OutlineInputBorder(borderSide: BorderSide(color: Palette.accent), borderRadius: BorderRadius.all(Radius.circular(10))),
      contentPadding: EdgeInsets.symmetric(horizontal: 16, vertical: 14),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: Palette.accent,
        foregroundColor: Palette.onAccent,
        textStyle: const TextStyle(fontFamily: Fonts.body, fontWeight: FontWeight.w600),
        shape: const RoundedRectangleBorder(borderRadius: BorderRadius.all(Radius.circular(10))),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: Palette.text,
        side: const BorderSide(color: Palette.line),
        shape: const RoundedRectangleBorder(borderRadius: BorderRadius.all(Radius.circular(10))),
      ),
    ),
    tabBarTheme: const TabBarThemeData(
      labelColor: Palette.text,
      unselectedLabelColor: Palette.textMuted,
      indicatorColor: Palette.accent,
      dividerColor: Palette.line,
    ),
    chipTheme: const ChipThemeData(
      backgroundColor: Palette.surface,
      side: BorderSide(color: Palette.line),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.all(Radius.circular(6))),
    ),
    snackBarTheme: const SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: Palette.surface2,
      contentTextStyle: TextStyle(fontFamily: Fonts.body, color: Palette.text),
    ),
    progressIndicatorTheme: const ProgressIndicatorThemeData(color: Palette.accent, linearTrackColor: Palette.surface2),
    dividerTheme: const DividerThemeData(color: Palette.line, space: 1),
  );
}
