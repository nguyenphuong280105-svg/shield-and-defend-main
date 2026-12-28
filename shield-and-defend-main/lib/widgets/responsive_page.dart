import 'package:flutter/material.dart';

/// Centers page content on wide browser viewports so mobile-first cards
/// maintain readable proportions on desktop Web.
class ResponsiveCenter extends StatelessWidget {
  const ResponsiveCenter({
    super.key,
    required this.child,
    this.maxWidth = 780,
  });

  final Widget child;
  final double maxWidth;

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.topCenter,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: maxWidth),
        child: child,
      ),
    );
  }
}

/// Constrains tall 4:5 media frames (viewfinder, before/after slider) so they
/// fit comfortably in desktop browser windows without stretching full-width.
class ConstrainedMediaBox extends StatelessWidget {
  const ConstrainedMediaBox({
    super.key,
    required this.child,
    this.maxWidth = 440,
  });

  final Widget child;
  final double maxWidth;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: maxWidth),
        child: child,
      ),
    );
  }
}
