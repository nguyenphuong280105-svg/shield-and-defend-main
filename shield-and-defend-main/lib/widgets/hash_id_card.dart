import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../core/theme/app_colors.dart';
import '../core/theme/app_theme.dart';

class HashIdCard extends StatefulWidget {
  const HashIdCard({
    super.key,
    required this.hashId,
    this.label = 'Mã kiểm toán',
  });

  final String hashId;
  final String label;

  @override
  State<HashIdCard> createState() => _HashIdCardState();
}

class _HashIdCardState extends State<HashIdCard> {
  bool _copied = false;
  Timer? _resetTimer;

  @override
  void dispose() {
    _resetTimer?.cancel();
    super.dispose();
  }

  Future<void> _copy() async {
    await Clipboard.setData(ClipboardData(text: widget.hashId));
    if (!mounted) {
      return;
    }
    setState(() => _copied = true);
    _resetTimer?.cancel();
    _resetTimer = Timer(const Duration(seconds: 2), () {
      if (mounted) {
        setState(() => _copied = false);
      }
    });
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        const SnackBar(content: Text('Đã sao chép Hash-chain ID.')),
      );
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(16, 14, 8, 14),
      decoration: BoxDecoration(
        color: AppColors.surfaceSunken,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.borderSubtle),
      ),
      child: Row(
        children: <Widget>[
          const Icon(
            Icons.link_rounded,
            size: 18,
            color: AppColors.primaryAccent,
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(
                  widget.label,
                  style: const TextStyle(
                    fontSize: 12,
                    color: AppColors.textMuted,
                    fontWeight: FontWeight.w600,
                    letterSpacing: 0.3,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  widget.hashId,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: AppTheme.mono(
                    fontSize: 12,
                    color: AppColors.textPrimary,
                    height: 1.35,
                  ),
                ),
              ],
            ),
          ),
          IconButton(
            onPressed: _copy,
            tooltip: 'Sao chép',
            icon: Icon(
              _copied ? Icons.check_rounded : Icons.copy_rounded,
              size: 19,
              color: _copied
                  ? AppColors.statusSuccess
                  : AppColors.textSecondary,
            ),
          ),
        ],
      ),
    );
  }
}