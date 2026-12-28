import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../core/theme/app_colors.dart';
import '../core/theme/app_theme.dart';

/// Multi-series risk trend line chart matching the overview dashboard mockup.
class RiskTrendChart extends StatelessWidget {
  const RiskTrendChart({super.key, this.height = 175});

  final double height;

  static const List<String> _labels = <String>[
    '00:00',
    '03:00',
    '06:00',
    '09:00',
    '12:00',
    '15:00',
    '18:00',
    '21:00',
  ];

  static const List<double> _allowSeries = <double>[
    58,
    74,
    66,
    112,
    98,
    152,
    126,
    144,
  ];
  static const List<double> _warnSeries = <double>[
    22,
    30,
    44,
    36,
    58,
    46,
    64,
    52,
  ];
  static const List<double> _blockSeries = <double>[
    12,
    18,
    14,
    28,
    24,
    56,
    30,
    22,
  ];

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        SizedBox(
          height: height,
          width: double.infinity,
          child: CustomPaint(
            painter: _LineChartPainter(
              allow: _allowSeries,
              warn: _warnSeries,
              block: _blockSeries,
              labels: _labels,
            ),
          ),
        ),
        const SizedBox(height: 10),
        const Wrap(
          spacing: 16,
          runSpacing: 6,
          children: <Widget>[
            _ChartLegendDot(color: AppColors.statusSuccess, label: 'Cho phép'),
            _ChartLegendDot(color: AppColors.statusWarning, label: 'Cảnh báo'),
            _ChartLegendDot(color: AppColors.statusDanger, label: 'Chặn'),
          ],
        ),
      ],
    );
  }
}

class _LineChartPainter extends CustomPainter {
  const _LineChartPainter({
    required this.allow,
    required this.warn,
    required this.block,
    required this.labels,
  });

  final List<double> allow;
  final List<double> warn;
  final List<double> block;
  final List<String> labels;

  @override
  void paint(Canvas canvas, Size size) {
    const double leftPad = 30;
    const double rightPad = 10;
    const double topPad = 10;
    const double bottomPad = 24;

    final double chartW = math.max(1, size.width - leftPad - rightPad);
    final double chartH = math.max(1, size.height - topPad - bottomPad);
    const double maxY = 200;

    final Paint gridPaint = Paint()
      ..color = AppColors.borderSubtle.withValues(alpha: 0.7)
      ..strokeWidth = 1;

    for (int i = 0; i <= 4; i++) {
      final double y = topPad + (chartH / 4) * i;
      canvas.drawLine(Offset(leftPad, y), Offset(leftPad + chartW, y), gridPaint);
      final int value = (maxY - (maxY / 4) * i).round();
      final TextPainter tp = TextPainter(
        text: TextSpan(
          text: '$value',
          style: const TextStyle(color: AppColors.textMuted, fontSize: 10),
        ),
        textDirection: TextDirection.ltr,
      )..layout();
      tp.paint(canvas, Offset(0, y - tp.height / 2));
    }

    for (int i = 0; i < labels.length; i++) {
      final double x = leftPad + (chartW / (labels.length - 1)) * i;
      final TextPainter tp = TextPainter(
        text: TextSpan(
          text: labels[i],
          style: const TextStyle(color: AppColors.textMuted, fontSize: 10),
        ),
        textDirection: TextDirection.ltr,
      )..layout();
      tp.paint(
        canvas,
        Offset(
          (x - tp.width / 2).clamp(leftPad, size.width - tp.width),
          topPad + chartH + 6,
        ),
      );
    }

    void drawSeries(List<double> series, Color color, {bool fill = false}) {
      if (series.isEmpty) {
        return;
      }
      final Path linePath = Path();
      final Path fillPath = Path();
      final List<Offset> pts = <Offset>[];

      for (int i = 0; i < series.length; i++) {
        final double x = leftPad + (chartW / (series.length - 1)) * i;
        final double y =
            topPad + chartH - (series[i].clamp(0, maxY) / maxY) * chartH;
        pts.add(Offset(x, y));
        if (i == 0) {
          linePath.moveTo(x, y);
          fillPath.moveTo(x, topPad + chartH);
          fillPath.lineTo(x, y);
        } else {
          linePath.lineTo(x, y);
          fillPath.lineTo(x, y);
        }
      }
      fillPath.lineTo(pts.last.dx, topPad + chartH);
      fillPath.close();

      if (fill) {
        canvas.drawPath(
          fillPath,
          Paint()
            ..shader = LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: <Color>[
                color.withValues(alpha: 0.22),
                color.withValues(alpha: 0.0),
              ],
            ).createShader(Rect.fromLTWH(leftPad, topPad, chartW, chartH)),
        );
      }

      canvas.drawPath(
        linePath,
        Paint()
          ..color = color
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2.2
          ..strokeCap = StrokeCap.round
          ..strokeJoin = StrokeJoin.round,
      );

      for (final Offset pt in pts) {
        canvas.drawCircle(pt, 3.2, Paint()..color = color);
      }
    }

    drawSeries(allow, AppColors.statusSuccess, fill: true);
    drawSeries(warn, AppColors.statusWarning);
    drawSeries(block, AppColors.statusDanger);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

class _ChartLegendDot extends StatelessWidget {
  const _ChartLegendDot({required this.color, required this.label});

  final Color color;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Container(
          width: 8,
          height: 8,
          decoration: BoxDecoration(color: color, shape: BoxShape.circle),
        ),
        const SizedBox(width: 6),
        Text(
          label,
          style: const TextStyle(fontSize: 11.5, color: AppColors.textSecondary),
        ),
      ],
    );
  }
}

/// Donut distribution chart matching "Phân bố kết quả" in the mockup.
class VerdictDonutChart extends StatelessWidget {
  const VerdictDonutChart({
    super.key,
    required this.allowCount,
    required this.reviewCount,
    required this.blockCount,
  });

  final int allowCount;
  final int reviewCount;
  final int blockCount;

  @override
  Widget build(BuildContext context) {
    final int total = math.max(1, allowCount + reviewCount + blockCount);
    final double allowPct = allowCount / total * 100;
    final double reviewPct = reviewCount / total * 100;
    final double blockPct = blockCount / total * 100;

    return Row(
      children: <Widget>[
        SizedBox(
          width: 132,
          height: 132,
          child: Stack(
            alignment: Alignment.center,
            children: <Widget>[
              CustomPaint(
                size: const Size(132, 132),
                painter: _DonutPainter(
                  allow: allowCount.toDouble(),
                  review: reviewCount.toDouble(),
                  block: blockCount.toDouble(),
                ),
              ),
              Column(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  Text(
                    '${allowCount + reviewCount + blockCount}',
                    style: AppTheme.mono(
                      fontSize: 20,
                      fontWeight: FontWeight.w700,
                      color: AppColors.textPrimary,
                    ),
                  ),
                  const Text(
                    'bản ghi',
                    style: TextStyle(fontSize: 10.5, color: AppColors.textMuted),
                  ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(width: 18),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              _DonutStatRow(
                color: AppColors.statusSuccess,
                label: 'Cho phép / Bảo vệ',
                percent: allowPct,
              ),
              const SizedBox(height: 10),
              _DonutStatRow(
                color: AppColors.statusWarning,
                label: 'Cảnh báo',
                percent: reviewPct,
              ),
              const SizedBox(height: 10),
              _DonutStatRow(
                color: AppColors.statusDanger,
                label: 'Chặn',
                percent: blockPct,
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _DonutStatRow extends StatelessWidget {
  const _DonutStatRow({
    required this.color,
    required this.label,
    required this.percent,
  });

  final Color color;
  final String label;
  final double percent;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: <Widget>[
        Container(
          width: 8,
          height: 8,
          decoration: BoxDecoration(color: color, shape: BoxShape.circle),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontSize: 12,
              color: AppColors.textSecondary,
            ),
          ),
        ),
        Text(
          '${percent.toStringAsFixed(1)}%',
          style: AppTheme.mono(
            fontSize: 12,
            fontWeight: FontWeight.w700,
            color: AppColors.textPrimary,
          ),
        ),
      ],
    );
  }
}

class _DonutPainter extends CustomPainter {
  const _DonutPainter({
    required this.allow,
    required this.review,
    required this.block,
  });

  final double allow;
  final double review;
  final double block;

  @override
  void paint(Canvas canvas, Size size) {
    const double strokeWidth = 14;
    final Rect rect = Rect.fromCircle(
      center: Offset(size.width / 2, size.height / 2),
      radius: (math.min(size.width, size.height) - strokeWidth) / 2,
    );

    final double sum = allow + review + block;
    if (sum <= 0) {
      canvas.drawArc(
        rect,
        0,
        math.pi * 2,
        false,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = strokeWidth
          ..color = AppColors.borderSubtle,
      );
      return;
    }

    double start = -math.pi / 2;
    final List<({double val, Color color})> slices = <({double val, Color color})>[
      (val: allow, color: AppColors.statusSuccess),
      (val: review, color: AppColors.statusWarning),
      (val: block, color: AppColors.statusDanger),
    ];

    for (final ({double val, Color color}) slice in slices) {
      if (slice.val <= 0) {
        continue;
      }
      final double sweep = (slice.val / sum) * math.pi * 2;
      canvas.drawArc(
        rect,
        start + 0.03,
        math.max(0.02, sweep - 0.06),
        false,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = strokeWidth
          ..strokeCap = StrokeCap.round
          ..color = slice.color,
      );
      start += sweep;
    }
  }

  @override
  bool shouldRepaint(covariant _DonutPainter oldDelegate) =>
      oldDelegate.allow != allow ||
      oldDelegate.review != review ||
      oldDelegate.block != block;
}

/// Circular risk gauge (0–100) matching Panel 5 "Điểm rủi ro tổng thể".
class RiskGauge extends StatelessWidget {
  const RiskGauge({
    super.key,
    required this.score,
    this.size = 112,
  });

  final double score;
  final double size;

  Color get _tone {
    if (score >= 70) {
      return AppColors.statusDanger;
    }
    if (score >= 40) {
      return AppColors.statusWarning;
    }
    return AppColors.statusSuccess;
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: Stack(
        alignment: Alignment.center,
        children: <Widget>[
          CustomPaint(
            size: Size(size, size),
            painter: _GaugePainter(
              fraction: (score / 100).clamp(0.0, 1.0),
              color: _tone,
            ),
          ),
          Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              RichText(
                text: TextSpan(
                  children: <InlineSpan>[
                    TextSpan(
                      text: '${score.round()}',
                      style: AppTheme.mono(
                        fontSize: 26,
                        fontWeight: FontWeight.w800,
                        color: _tone,
                      ),
                    ),
                    TextSpan(
                      text: '/100',
                      style: AppTheme.mono(
                        fontSize: 11,
                        color: AppColors.textMuted,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _GaugePainter extends CustomPainter {
  const _GaugePainter({required this.fraction, required this.color});

  final double fraction;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    const double strokeWidth = 10;
    final Rect rect = Rect.fromCircle(
      center: Offset(size.width / 2, size.height / 2),
      radius: (math.min(size.width, size.height) - strokeWidth) / 2,
    );

    canvas.drawArc(
      rect,
      0,
      math.pi * 2,
      false,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = strokeWidth
        ..color = AppColors.borderSubtle,
    );

    canvas.drawArc(
      rect,
      -math.pi / 2,
      math.pi * 2 * fraction,
      false,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = strokeWidth
        ..strokeCap = StrokeCap.round
        ..color = color,
    );
  }

  @override
  bool shouldRepaint(covariant _GaugePainter oldDelegate) =>
      oldDelegate.fraction != fraction || oldDelegate.color != color;
}
