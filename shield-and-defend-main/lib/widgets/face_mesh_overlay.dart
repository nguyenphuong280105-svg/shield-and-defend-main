import 'package:flutter/material.dart';

import '../core/theme/app_colors.dart';

/// Draws a Demo facial recognition bounding box and landmark mesh over a
/// camera preview or uploaded portrait.
class FaceMeshOverlay extends StatelessWidget {
  const FaceMeshOverlay({
    super.key,
    this.active = true,
    this.color = AppColors.primaryAccent,
  });

  final bool active;
  final Color color;

  @override
  Widget build(BuildContext context) {
    if (!active) {
      return const SizedBox.shrink();
    }
    return IgnorePointer(
      child: CustomPaint(
        painter: _FaceMeshPainter(color: color),
      ),
    );
  }
}

class _FaceMeshPainter extends CustomPainter {
  const _FaceMeshPainter({required this.color});

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final Rect box = Rect.fromCenter(
      center: Offset(size.width * 0.5, size.height * 0.48),
      width: size.width * 0.56,
      height: size.height * 0.62,
    );

    final Paint boxPaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.6
      ..color = color.withValues(alpha: 0.72);
    canvas.drawRRect(
      RRect.fromRectAndRadius(box, const Radius.circular(10)),
      boxPaint,
    );

    // Subtle corner highlights
    final Paint cornerPaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 3
      ..strokeCap = StrokeCap.round
      ..color = color;
    const double cLen = 16;
    // Top-left
    canvas.drawLine(box.topLeft, box.topLeft + const Offset(cLen, 0), cornerPaint);
    canvas.drawLine(box.topLeft, box.topLeft + const Offset(0, cLen), cornerPaint);
    // Top-right
    canvas.drawLine(box.topRight, box.topRight + const Offset(-cLen, 0), cornerPaint);
    canvas.drawLine(box.topRight, box.topRight + const Offset(0, cLen), cornerPaint);
    // Bottom-left
    canvas.drawLine(box.bottomLeft, box.bottomLeft + const Offset(cLen, 0), cornerPaint);
    canvas.drawLine(box.bottomLeft, box.bottomLeft + const Offset(0, -cLen), cornerPaint);
    // Bottom-right
    canvas.drawLine(box.bottomRight, box.bottomRight + const Offset(-cLen, 0), cornerPaint);
    canvas.drawLine(box.bottomRight, box.bottomRight + const Offset(0, -cLen), cornerPaint);

    // Demo landmark points inside face oval
    final Offset cx = box.center;
    final double rx = box.width * 0.36;
    final double ry = box.height * 0.42;

    final List<Offset> pts = <Offset>[];
    for (int row = -3; row <= 3; row++) {
      for (int col = -2; col <= 2; col++) {
        final double nx = col / 2.2;
        final double ny = row / 3.2;
        if (nx * nx + ny * ny <= 1.05) {
          pts.add(Offset(cx.dx + nx * rx, cx.dy + ny * ry));
        }
      }
    }

    final Paint meshPaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 0.75
      ..color = color.withValues(alpha: 0.28);

    final Paint dotPaint = Paint()
      ..style = PaintingStyle.fill
      ..color = Colors.white.withValues(alpha: 0.85);

    for (int i = 0; i < pts.length; i++) {
      for (int j = i + 1; j < pts.length; j++) {
        if ((pts[i] - pts[j]).distance < rx * 0.56) {
          canvas.drawLine(pts[i], pts[j], meshPaint);
        }
      }
      canvas.drawCircle(pts[i], 1.7, dotPaint);
    }
  }

  @override
  bool shouldRepaint(covariant _FaceMeshPainter oldDelegate) =>
      oldDelegate.color != color;
}

/// Reusable 5-item face image quality checklist matching Panels 3 & 4.
class QualityChecklistCard extends StatelessWidget {
  const QualityChecklistCard({
    super.key,
    required this.title,
    required this.ready,
    this.isDemo = true,
  });

  final String title;
  final bool ready;
  final bool isDemo;

  @override
  Widget build(BuildContext context) {
    final List<({String label, String status, bool ok})> checks =
        <({String label, String status, bool ok})>[
      (label: 'Phát hiện khuôn mặt', status: ready ? 'Đạt' : 'Chờ', ok: ready),
      (label: 'Độ sáng', status: ready ? 'Tốt' : 'Chờ', ok: ready),
      (label: 'Độ nét', status: ready ? 'Tốt' : 'Chờ', ok: ready),
      (label: 'Không che khuất', status: ready ? 'Tốt' : 'Chờ', ok: ready),
      (label: 'Vị trí khuôn mặt', status: ready ? 'Đúng' : 'Chờ', ok: ready),
    ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Row(
          children: <Widget>[
            Expanded(
              child: Text(
                title,
                style: const TextStyle(
                  fontSize: 13.5,
                  fontWeight: FontWeight.w700,
                  color: AppColors.textPrimary,
                ),
              ),
            ),
            if (isDemo)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                decoration: BoxDecoration(
                  color: AppColors.statusWarning.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(
                    color: AppColors.statusWarning.withValues(alpha: 0.4),
                  ),
                ),
                child: const Text(
                  'DEMO',
                  style: TextStyle(
                    fontSize: 9.5,
                    fontWeight: FontWeight.w700,
                    color: AppColors.statusWarning,
                  ),
                ),
              ),
          ],
        ),
        const SizedBox(height: 12),
        for (final ({String label, String status, bool ok}) item in checks)
          Padding(
            padding: const EdgeInsets.only(bottom: 9),
            child: Row(
              children: <Widget>[
                Icon(
                  item.ok
                      ? Icons.check_circle_rounded
                      : Icons.radio_button_unchecked_rounded,
                  size: 16,
                  color: item.ok ? AppColors.statusSuccess : AppColors.textMuted,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    item.label,
                    style: const TextStyle(
                      fontSize: 12,
                      color: AppColors.textSecondary,
                    ),
                  ),
                ),
                Text(
                  item.status,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: item.ok
                        ? AppColors.statusSuccess
                        : AppColors.textMuted,
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }
}
