import 'package:flutter/material.dart';

import '../core/theme/app_colors.dart';

class BeforeAfterSlider extends StatefulWidget {
  const BeforeAfterSlider({
    super.key,
    required this.before,
    required this.after,
    this.beforeLabel = 'Gốc',
    this.afterLabel = 'Đã bảo vệ',
    this.initialFraction = 0.5,
  });

  final Widget before;
  final Widget after;
  final String beforeLabel;
  final String afterLabel;
  final double initialFraction;

  @override
  State<BeforeAfterSlider> createState() => _BeforeAfterSliderState();
}

class _BeforeAfterSliderState extends State<BeforeAfterSlider> {
  late double _fraction = widget.initialFraction.clamp(0.0, 1.0);

  void _updateFraction(double dx, double width) {
    if (width <= 0) {
      return;
    }
    setState(() => _fraction = (dx / width).clamp(0.04, 0.96));
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (BuildContext context, BoxConstraints constraints) {
        final double width = constraints.maxWidth;
        return GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTapDown: (TapDownDetails details) =>
              _updateFraction(details.localPosition.dx, width),
          onHorizontalDragUpdate: (DragUpdateDetails details) =>
              _updateFraction(details.localPosition.dx, width),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(14),
            child: Stack(
              fit: StackFit.expand,
              children: <Widget>[
                widget.after,
                ClipRect(
                  clipper: _LeftClipper(_fraction),
                  child: widget.before,
                ),
                Positioned(
                  left: width * _fraction - 1,
                  top: 0,
                  bottom: 0,
                  child: Container(
                    width: 2,
                    color: Colors.white.withValues(alpha: 0.92),
                  ),
                ),
                Positioned(
                  left: width * _fraction - 20,
                  top: 0,
                  bottom: 0,
                  child: Center(
                    child: Container(
                      width: 40,
                      height: 40,
                      decoration: BoxDecoration(
                        color: AppColors.backgroundPrimary.withValues(alpha: 0.9),
                        shape: BoxShape.circle,
                        border: Border.all(
                          color: AppColors.primaryAccent,
                          width: 1.5,
                        ),
                        boxShadow: <BoxShadow>[
                          BoxShadow(
                            color: Colors.black.withValues(alpha: 0.45),
                            blurRadius: 12,
                            offset: const Offset(0, 4),
                          ),
                        ],
                      ),
                      child: const Icon(
                        Icons.drag_indicator_rounded,
                        color: AppColors.primaryAccent,
                        size: 22,
                      ),
                    ),
                  ),
                ),
                Positioned(
                  left: 12,
                  top: 12,
                  child: _SliderLabel(
                    text: widget.beforeLabel,
                    color: AppColors.textPrimary,
                  ),
                ),
                Positioned(
                  right: 12,
                  top: 12,
                  child: _SliderLabel(
                    text: widget.afterLabel,
                    color: AppColors.primaryAccent,
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _LeftClipper extends CustomClipper<Rect> {
  const _LeftClipper(this.fraction);

  final double fraction;

  @override
  Rect getClip(Size size) {
    return Rect.fromLTWH(0, 0, size.width * fraction, size.height);
  }

  @override
  bool shouldReclip(_LeftClipper oldClipper) =>
      oldClipper.fraction != fraction;
}

class _SliderLabel extends StatelessWidget {
  const _SliderLabel({required this.text, required this.color});

  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
      decoration: BoxDecoration(
        color: AppColors.backgroundPrimary.withValues(alpha: 0.78),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: AppColors.borderSubtle),
      ),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 11.5,
          fontWeight: FontWeight.w700,
          color: color,
          letterSpacing: 0.2,
        ),
      ),
    );
  }
}