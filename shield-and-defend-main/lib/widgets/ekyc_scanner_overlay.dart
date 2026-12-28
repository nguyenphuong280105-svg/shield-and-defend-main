import 'dart:math' as math;
import 'dart:ui' show PathMetric;

import 'package:flutter/material.dart';

import '../core/theme/app_colors.dart';

enum ScannerPhase { idle, ready, scanning, warning }

extension ScannerPhaseX on ScannerPhase {
  Color get color {
    switch (this) {
      case ScannerPhase.idle:
        return AppColors.stageAccent;
      case ScannerPhase.ready:
        return AppColors.stageAccent;
      case ScannerPhase.scanning:
        return AppColors.stageAccent;
      case ScannerPhase.warning:
        return AppColors.stageWarning;
    }
  }

  /// Matching tone for light surfaces outside the dark viewfinder stage.
  Color get lightColor {
    switch (this) {
      case ScannerPhase.idle:
        return AppColors.primaryAccent;
      case ScannerPhase.ready:
        return AppColors.statusSuccess;
      case ScannerPhase.scanning:
        return AppColors.primaryAccent;
      case ScannerPhase.warning:
        return AppColors.statusWarning;
    }
  }

  String get label {
    switch (this) {
      case ScannerPhase.idle:
        return 'Sẵn sàng';
      case ScannerPhase.ready:
        return 'Đã căn chỉnh';
      case ScannerPhase.scanning:
        return 'Đang quét';
      case ScannerPhase.warning:
        return 'Cần điều chỉnh';
    }
  }
}

class EkycScannerOverlay extends StatefulWidget {
  const EkycScannerOverlay({
    super.key,
    required this.child,
    required this.phase,
    this.progress = 0,
  });

  final Widget child;
  final ScannerPhase phase;
  final double progress;

  @override
  State<EkycScannerOverlay> createState() => _EkycScannerOverlayState();
}

class _EkycScannerOverlayState extends State<EkycScannerOverlay>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(seconds: 4),
  )..repeat();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Stack(
      fit: StackFit.expand,
      children: <Widget>[
        widget.child,
        Positioned.fill(
          child: IgnorePointer(
            child: CustomPaint(
              painter: _ScannerPainter(
                animation: _controller,
                phase: widget.phase,
                progress: widget.progress,
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _ScannerPainter extends CustomPainter {
  _ScannerPainter({
    required this.animation,
    required this.phase,
    required this.progress,
  }) : super(repaint: animation);

  final Animation<double> animation;
  final ScannerPhase phase;
  final double progress;

  @override
  void paint(Canvas canvas, Size size) {
    final Color color = phase.color;
    final Rect rect = Rect.fromLTWH(5, 5, size.width - 10, size.height - 10);
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    final Path oval = Path()..addOval(rect);

    canvas.drawOval(
      rect,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 8
        ..color = color.withValues(alpha: 0.04),
    );

    final Paint dashPaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.6
      ..strokeCap = StrokeCap.round
      ..color = color.withValues(alpha: 0.34);

    for (final PathMetric metric in oval.computeMetrics()) {
      double distance = 0;
      while (distance < metric.length) {
        final double next = math.min(distance + 9, metric.length);
        canvas.drawPath(metric.extractPath(distance, next), dashPaint);
        distance = next + 7;
      }
    }

    final double clampedProgress = progress.clamp(0.0, 1.0);
    if (clampedProgress > 0) {
      canvas.drawArc(
        rect,
        -math.pi / 2,
        math.pi * 2 * clampedProgress,
        false,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 6
          ..strokeCap = StrokeCap.round
          ..color = color.withValues(alpha: 0.1),
      );
      canvas.drawArc(
        rect,
        -math.pi / 2,
        math.pi * 2 * clampedProgress,
        false,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 3.6
          ..strokeCap = StrokeCap.round
          ..color = color,
      );
    }

    final double sweep = animation.value * math.pi * 2;
    canvas.drawArc(
      rect,
      sweep,
      1.15,
      false,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 3.2
        ..strokeCap = StrokeCap.round
        ..color = color.withValues(alpha: 0.85),
    );
    canvas.drawArc(
      rect,
      sweep - 0.7,
      0.45,
      false,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2
        ..strokeCap = StrokeCap.round
        ..color = color.withValues(alpha: 0.35),
    );

    final Offset center = rect.center;
    final double radiusX = rect.width / 2;
    final double radiusY = rect.height / 2;
    final Paint tickPaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2
      ..strokeCap = StrokeCap.round
      ..color = color.withValues(alpha: 0.65);

    for (int i = 0; i < 4; i++) {
      final double angle = -math.pi / 2 + i * math.pi / 2;
      final Offset start = Offset(
        center.dx + math.cos(angle) * radiusX * 1.0,
        center.dy + math.sin(angle) * radiusY * 1.0,
      );
      final Offset end = Offset(
        center.dx + math.cos(angle) * radiusX * 0.9,
        center.dy + math.sin(angle) * radiusY * 0.9,
      );
      canvas.drawLine(start, end, tickPaint);
    }
  }

  @override
  bool shouldRepaint(covariant _ScannerPainter oldDelegate) {
    return oldDelegate.phase != phase || oldDelegate.progress != progress;
  }
}