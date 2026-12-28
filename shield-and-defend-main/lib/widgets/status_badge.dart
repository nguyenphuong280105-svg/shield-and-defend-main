import 'package:flutter/material.dart';

import '../core/theme/app_colors.dart';

enum StatusTone { success, danger, warning, info, neutral }

extension StatusToneColor on StatusTone {
  Color get color {
    switch (this) {
      case StatusTone.success:
        return AppColors.statusSuccess;
      case StatusTone.danger:
        return AppColors.statusDanger;
      case StatusTone.warning:
        return AppColors.statusWarning;
      case StatusTone.info:
        return AppColors.primaryAccent;
      case StatusTone.neutral:
        return AppColors.textSecondary;
    }
  }
}

class StatusBadge extends StatelessWidget {
  const StatusBadge({
    super.key,
    required this.label,
    this.tone = StatusTone.neutral,
    this.icon,
    this.compact = false,
  });

  final String label;
  final StatusTone tone;
  final IconData? icon;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final Color color = tone.color;
    return Container(
      padding: EdgeInsets.symmetric(
        horizontal: compact ? 9 : 11,
        vertical: compact ? 5 : 6,
      ),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: color.withValues(alpha: 0.4)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          if (icon != null) ...<Widget>[
            Icon(icon, size: compact ? 13 : 15, color: color),
            const SizedBox(width: 5),
          ] else ...<Widget>[
            Container(
              width: 7,
              height: 7,
              decoration: BoxDecoration(color: color, shape: BoxShape.circle),
            ),
            const SizedBox(width: 7),
          ],
          Text(
            label,
            style: TextStyle(
              color: color,
              fontSize: compact ? 11.5 : 12.5,
              fontWeight: FontWeight.w600,
              letterSpacing: 0.1,
            ),
          ),
        ],
      ),
    );
  }
}