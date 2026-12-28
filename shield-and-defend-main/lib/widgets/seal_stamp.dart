import 'package:flutter/material.dart';

import '../core/theme/app_colors.dart';

/// Cinnabar verification seal used as the product's signature mark.
///
/// Stamps onto result screens with one short settle animation; skips motion
/// when the platform asks for reduced animations.
class SealStamp extends StatelessWidget {
  const SealStamp({
    super.key,
    required this.label,
    this.sublabel = 'DEFEND & SHIELD',
    this.color = AppColors.sealRed,
    this.size = 108,
  });

  final String label;
  final String sublabel;
  final Color color;
  final double size;

  @override
  Widget build(BuildContext context) {
    final bool reduceMotion = MediaQuery.disableAnimationsOf(context);
    final Widget stamp = Transform.rotate(
      angle: -0.12,
      child: Container(
        width: size,
        height: size,
        padding: const EdgeInsets.all(5),
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: color.withValues(alpha: 0.06),
          border: Border.all(color: color, width: 3),
        ),
        child: Container(
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            border: Border.all(color: color.withValues(alpha: 0.7), width: 1),
          ),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: <Widget>[
              Icon(Icons.verified_rounded, color: color, size: size * 0.2),
              SizedBox(height: size * 0.03),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8),
                child: Text(
                  label,
                  textAlign: TextAlign.center,
                  maxLines: 2,
                  style: TextStyle(
                    color: color,
                    fontSize: size * 0.115,
                    fontWeight: FontWeight.w700,
                    height: 1.15,
                    letterSpacing: 0.4,
                  ),
                ),
              ),
              SizedBox(height: size * 0.03),
              Text(
                sublabel,
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: color.withValues(alpha: 0.85),
                  fontSize: size * 0.07,
                  fontWeight: FontWeight.w600,
                  letterSpacing: 1.1,
                ),
              ),
            ],
          ),
        ),
      ),
    );

    if (reduceMotion) {
      return stamp;
    }

    return TweenAnimationBuilder<double>(
      tween: Tween<double>(begin: 0, end: 1),
      duration: const Duration(milliseconds: 220),
      curve: Curves.easeOutBack,
      builder: (BuildContext context, double t, Widget? child) {
        return Opacity(
          opacity: t.clamp(0.0, 1.0),
          child: Transform.scale(scale: 1.25 - 0.25 * t, child: child),
        );
      },
      child: stamp,
    );
  }
}
