import 'package:flutter/material.dart';

/// Visual tokens for the "Ấn tín số" (digital seal) light theme.
///
/// Direction: warm paper surfaces, deep ink text, indigo-teal for actions,
/// a reserved cinnabar seal red for verification marks and danger. Camera and
/// photo comparison keep a dedicated dark stage so imagery stays readable.
abstract final class AppColors {
  // Paper grounds
  static const Color backgroundPrimary = Color(0xFFF6F1E7);
  static const Color surfaceCard = Color(0xFFFFFCF5);
  static const Color surfaceElevated = Color(0xFFFFFFFF);
  static const Color surfaceSunken = Color(0xFFF0E9DC);
  static const Color borderSubtle = Color(0xFFE6DDCD);
  static const Color borderStrong = Color(0xFFCFC3AE);

  // Action + semantic colours (all pass 4.5:1 on paper)
  static const Color primaryAccent = Color(0xFF175A6B);
  static const Color primaryPressed = Color(0xFF104652);
  static const Color secondaryAccent = Color(0xFF9A5B3F);
  static const Color sealRed = Color(0xFFB23A2E);

  static const Color statusSuccess = Color(0xFF2C7A52);
  static const Color statusDanger = Color(0xFFA8261C);
  static const Color statusWarning = Color(0xFF8A5A12);

  static const Color textPrimary = Color(0xFF1D2930);
  static const Color textSecondary = Color(0xFF4A5860);
  static const Color textMuted = Color(0xFF5F6A71);

  static const Color inkOnAccent = Color(0xFFFFFFFF);

  /// Dedicated dark stage for camera viewfinder and image comparison.
  static const Color stageBackground = Color(0xFF12171A);
  static const Color stageSurface = Color(0xFF1D2529);
  static const Color stageBorder = Color(0xFF2A3338);
  static const Color stageText = Color(0xFFECF1F2);
  static const Color stageTextSecondary = Color(0xFFA9B4B8);
  static const Color stageAccent = Color(0xFF5FBFA8);
  static const Color stageDanger = Color(0xFFE0736A);
  static const Color stageWarning = Color(0xFFE0B05C);

  /// Soft warm paper sheen for the home status strip.
  static const LinearGradient heroGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: <Color>[Color(0xFFFFFDF8), Color(0xFFF3EBDA)],
  );

  /// Indigo tile gradient for primary brand icons.
  static const LinearGradient accentGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: <Color>[Color(0xFF21788C), Color(0xFF175A6B)],
  );

  /// Cinnabar tile gradient for the eKYC / seal identity.
  static const LinearGradient sealGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: <Color>[Color(0xFFC24B3D), Color(0xFF9C2F25)],
  );
}
