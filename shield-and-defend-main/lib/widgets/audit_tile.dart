import 'dart:io';

import 'package:flutter/material.dart';

import '../core/theme/app_colors.dart';
import '../core/theme/app_theme.dart';
import '../core/utils/formatters.dart';
import '../models/audit_log_item.dart';
import 'status_badge.dart';

class AuditTile extends StatelessWidget {
  const AuditTile({
    super.key,
    required this.item,
    this.onTap,
    this.showChevron = true,
  });

  final AuditLogItem item;
  final VoidCallback? onTap;
  final bool showChevron;

  StatusTone get _tone {
    switch (item.status) {
      case AuditStatus.pass:
        return StatusTone.success;
      case AuditStatus.fake:
        return StatusTone.danger;
      case AuditStatus.protected:
        return StatusTone.info;
      case AuditStatus.failed:
        return StatusTone.warning;
    }
  }

  IconData get _icon {
    return item.type == AuditLogType.ekyc
        ? Icons.face_retouching_natural_rounded
        : Icons.shield_rounded;
  }

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 12),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              _Thumbnail(item: item, icon: _icon, tone: _tone),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      item.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 14.5,
                        fontWeight: FontWeight.w600,
                        color: AppColors.textPrimary,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      item.subtitle,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 12.5,
                        height: 1.4,
                        color: AppColors.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: <Widget>[
                        StatusBadge(
                          label: item.status.label,
                          tone: _tone,
                          compact: true,
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            truncateHash(item.hashId, leading: 6, trailing: 4),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: AppTheme.mono(
                              fontSize: 11.5,
                              color: AppColors.textMuted,
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Text(
                          formatRelativeTime(item.timestamp),
                          style: const TextStyle(
                            fontSize: 11.5,
                            color: AppColors.textMuted,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              if (showChevron) ...<Widget>[
                const SizedBox(width: 4),
                const Padding(
                  padding: EdgeInsets.only(top: 12),
                  child: Icon(
                    Icons.chevron_right_rounded,
                    size: 20,
                    color: AppColors.textMuted,
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _Thumbnail extends StatelessWidget {
  const _Thumbnail({
    required this.item,
    required this.icon,
    required this.tone,
  });

  final AuditLogItem item;
  final IconData icon;
  final StatusTone tone;

  @override
  Widget build(BuildContext context) {
    final String? path = item.thumbnailPath;

    return ClipRRect(
      borderRadius: BorderRadius.circular(12),
      child: Container(
        width: 48,
        height: 48,
        color: tone.color.withValues(alpha: 0.12),
        child: path == null
            ? Icon(icon, color: tone.color, size: 23)
            : Image.file(
                File(path),
                fit: BoxFit.cover,
                errorBuilder: (BuildContext context, Object error, StackTrace? stack) =>
                    Icon(icon, color: tone.color, size: 23),
              ),
      ),
    );
  }
}
