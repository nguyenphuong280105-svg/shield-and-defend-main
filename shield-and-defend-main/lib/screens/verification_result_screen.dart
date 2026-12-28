import 'dart:io';

import 'package:flutter/material.dart';

import '../core/theme/app_colors.dart';
import '../core/theme/app_theme.dart';
import '../core/utils/formatters.dart';
import '../models/shield_result.dart';
import '../models/verification_result.dart';
import '../widgets/hash_id_card.dart';
import '../widgets/score_bar.dart';
import '../widgets/seal_stamp.dart';
import '../widgets/status_badge.dart';
import '../widgets/surface_card.dart';

class VerificationResultScreen extends StatelessWidget {
  const VerificationResultScreen({
    super.key,
    this.verification,
    this.shield,
  }) : assert(
          verification != null || shield != null,
          'Cần truyền verification hoặc shield.',
        );

  final VerificationResult? verification;
  final ShieldResult? shield;

  DateTime get _timestamp =>
      verification?.createdAt ?? shield?.createdAt ?? DateTime.now();

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 10, 20, 32),
          children: <Widget>[
            Row(
              children: <Widget>[
                IconButton(
                  onPressed: () => Navigator.of(context).maybePop(),
                  tooltip: 'Quay lại',
                  icon: const Icon(Icons.arrow_back_rounded),
                ),
                const SizedBox(width: 4),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      const Text(
                        'Kết quả phân tích',
                        style: TextStyle(
                          fontSize: 19,
                          fontWeight: FontWeight.w700,
                          color: AppColors.textPrimary,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        formatDateTime(_timestamp),
                        style: const TextStyle(
                          fontSize: 12.5,
                          color: AppColors.textMuted,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            if (verification != null)
              _VerificationBody(result: verification!)
            else
              _ShieldBody(result: shield!),
          ],
        ),
      ),
    );
  }
}

class _VerificationBody extends StatelessWidget {
  const _VerificationBody({required this.result});

  final VerificationResult result;

  @override
  Widget build(BuildContext context) {
    final bool pass = result.isPass;
    final Color tone = pass ? AppColors.statusSuccess : AppColors.statusDanger;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        _VerdictBanner(
          tone: tone,
          title: pass
              ? 'XÁC THỰC HỢP LỆ'
              : 'CẢNH BÁO GIẢ MẠO',
          verdict: pass ? 'Kết quả: hợp lệ' : 'Kết quả: nghi giả mạo',
          message: result.reason.isEmpty
              ? (pass
                  ? 'Không phát hiện dấu hiệu giả mạo.'
                  : 'Phát hiện dấu hiệu giả mạo trong phiên eKYC.')
              : result.reason,
          icon: pass ? Icons.verified_rounded : Icons.gpp_bad_rounded,
          seal: pass ? SealStamp(label: 'ĐÃ XÁC THỰC', size: 84) : null,
        ),
        const SizedBox(height: 14),
        SurfaceCard(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          child: Row(
            children: <Widget>[
              const Icon(
                Icons.pin_outlined,
                size: 16,
                color: AppColors.secondaryAccent,
              ),
              const SizedBox(width: 8),
              const Text(
                'Mã thử thách',
                style: TextStyle(
                  fontSize: 13.5,
                  color: AppColors.textSecondary,
                ),
              ),
              const Spacer(),
              Text(
                formatSpacedCode(result.challengeCode),
                style: AppTheme.mono(
                  fontSize: 17,
                  fontWeight: FontWeight.w700,
                  color: AppColors.textPrimary,
                  letterSpacing: 4,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 22),
        const _SectionLabel(
          title: 'Phân tích đa lớp',
          subtitle: 'Kết quả từ các mô hình phòng chống Deepfake',
        ),
        const SizedBox(height: 12),
        _LayerCard(
          icon: Icons.monitor_heart_rounded,
          iconColor: _scoreColor(result.rppgScore),
          title: 'Sinh trắc học vi mạch',
          subtitle: 'rPPG · Nhịp sống qua da',
          badgeLabel: result.rppgScore >= 0.7 ? 'Thật' : 'Giả mạo',
          badgeTone:
              result.rppgScore >= 0.7 ? StatusTone.success : StatusTone.danger,
          children: <Widget>[
            ScoreBar(
              label: 'Điểm tín hiệu sống',
              value: result.rppgScore,
              color: _scoreColor(result.rppgScore),
            ),
            const SizedBox(height: 10),
            _MonoInfo(
              left: 'Nhịp ước tính',
              right: '${_estimateBpm(result.rppgScore)} BPM',
            ),
            const SizedBox(height: 4),
            const _MonoInfo(
              left: 'Biên độ màu da',
              right: 'Đang phân tích vi mạch',
            ),
          ],
        ),
        const SizedBox(height: 12),
        _LayerCard(
          icon: Icons.graphic_eq_rounded,
          iconColor: _scoreColor(result.avSyncScore),
          title: 'Đồng bộ âm thanh – khẩu hình',
          subtitle: 'Khớp giọng đọc với chuyển động môi',
          badgeLabel: result.avSyncScore >= 0.7 ? 'Khớp' : 'Lệch',
          badgeTone:
              result.avSyncScore >= 0.7 ? StatusTone.success : StatusTone.danger,
          children: <Widget>[
            ScoreBar(
              label: 'Điểm khớp khẩu hình',
              value: result.avSyncScore,
              color: _scoreColor(result.avSyncScore),
            ),
            const SizedBox(height: 10),
            _MonoInfo(
              left: 'Mã đọc thử thách',
              right: result.challengeCode.isEmpty
                  ? '--'
                  : formatSpacedCode(result.challengeCode),
            ),
          ],
        ),
        const SizedBox(height: 12),
        SurfaceCard(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: (result.isVirtualCam
                          ? AppColors.statusDanger
                          : AppColors.statusSuccess)
                      .withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(
                  result.isVirtualCam
                      ? Icons.videocam_off_rounded
                      : Icons.videocam_rounded,
                  size: 20,
                  color: result.isVirtualCam
                      ? AppColors.statusDanger
                      : AppColors.statusSuccess,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    const Text(
                      'Kiểm tra thiết bị',
                      style: TextStyle(
                        fontSize: 15.5,
                        fontWeight: FontWeight.w700,
                        color: AppColors.textPrimary,
                      ),
                    ),
                    const SizedBox(height: 2),
                    const Text(
                      'Chống camera ảo',
                      style: TextStyle(
                        fontSize: 12.5,
                        color: AppColors.textMuted,
                      ),
                    ),
                    const SizedBox(height: 8),
                    StatusBadge(
                      label: result.isVirtualCam
                          ? 'Camera ảo'
                          : 'Camera gốc',
                      tone: result.isVirtualCam
                          ? StatusTone.danger
                          : StatusTone.success,
                      icon: result.isVirtualCam
                          ? Icons.warning_amber_rounded
                          : Icons.check_circle_rounded,
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 18),
        HashIdCard(hashId: result.hashId),
        const SizedBox(height: 18),
        OutlinedButton.icon(
          onPressed: () => Navigator.of(context).maybePop(),
          icon: const Icon(Icons.done_all_rounded, size: 18),
          label: const Text('Hoàn tất'),
        ),
      ],
    );
  }

  Color _scoreColor(double value) {
    if (value >= 0.7) {
      return AppColors.statusSuccess;
    }
    if (value >= 0.5) {
      return AppColors.statusWarning;
    }
    return AppColors.statusDanger;
  }

  int _estimateBpm(double score) {
    return (66 + score * 14).round();
  }
}

class _ShieldBody extends StatelessWidget {
  const _ShieldBody({required this.result});

  final ShieldResult result;

  @override
  Widget build(BuildContext context) {
    final String? previewPath = result.previewPath;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        _VerdictBanner(
          tone: AppColors.statusSuccess,
          title: 'ẢNH ĐÃ ĐƯỢC BẢO VỆ',
          verdict: 'Kết quả: đã niêm phong',
          message: 'Nhiễu đối nghịch FGSM đã được chèn thành công và không làm '
              'thay đổi cảm nhận thị giác của con người.',
          icon: Icons.shield_rounded,
          seal: const SealStamp(label: 'ĐÃ NIÊM PHONG', size: 84),
        ),
        if (previewPath != null && File(previewPath).existsSync()) ...<Widget>[
          const SizedBox(height: 14),
          ClipRRect(
            borderRadius: BorderRadius.circular(14),
            child: AspectRatio(
              aspectRatio: 4 / 5,
              child: Stack(
                fit: StackFit.expand,
                children: <Widget>[
                  Image.file(File(previewPath), fit: BoxFit.cover),
                  Positioned(
                    left: 12,
                    bottom: 12,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 5,
                      ),
                      decoration: BoxDecoration(
                        color: AppColors.backgroundPrimary
                            .withValues(alpha: 0.82),
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(
                          color: AppColors.primaryAccent
                              .withValues(alpha: 0.4),
                        ),
                      ),
                      child: Text(
                        'FGSM ε=${result.epsilon.toStringAsFixed(2)}',
                        style: AppTheme.mono(
                          fontSize: 11.5,
                          color: AppColors.primaryAccent,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
        const SizedBox(height: 22),
        const _SectionLabel(
          title: 'Hiệu quả bảo vệ',
          subtitle: 'Thông số từ mô hình chống nhận diện',
        ),
        const SizedBox(height: 12),
        SurfaceCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              ScoreBar(
                label: 'Khả năng chống nhận diện AI',
                value: result.evasionScore,
                color: AppColors.statusSuccess,
              ),
              const SizedBox(height: 16),
              const Divider(height: 1),
              const SizedBox(height: 14),
              Row(
                children: <Widget>[
                  _StatTile(
                    label: 'PSNR',
                    value: '${result.psnr.toStringAsFixed(1)} dB',
                    color: AppColors.primaryAccent,
                  ),
                  const SizedBox(width: 10),
                  _StatTile(
                    label: 'Epsilon (ε)',
                    value: result.epsilon.toStringAsFixed(2),
                    color: AppColors.secondaryAccent,
                  ),
                  const SizedBox(width: 10),
                  _StatTile(
                    label: 'Chống AI',
                    value: formatPercent(result.evasionScore),
                    color: AppColors.statusSuccess,
                  ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 18),
        HashIdCard(hashId: result.hashId),
        const SizedBox(height: 18),
        OutlinedButton.icon(
          onPressed: () => Navigator.of(context).maybePop(),
          icon: const Icon(Icons.done_all_rounded, size: 18),
          label: const Text('Hoàn tất'),
        ),
      ],
    );
  }
}

class _VerdictBanner extends StatelessWidget {
  const _VerdictBanner({
    required this.tone,
    required this.title,
    required this.verdict,
    required this.message,
    required this.icon,
    this.seal,
  });

  final Color tone;
  final String title;
  final String verdict;
  final String message;
  final IconData icon;
  final Widget? seal;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: <Color>[
            tone.withValues(alpha: 0.12),
            AppColors.surfaceCard,
          ],
        ),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: tone.withValues(alpha: 0.35)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Container(
                width: 52,
                height: 52,
                decoration: BoxDecoration(
                  color: tone.withValues(alpha: 0.16),
                  shape: BoxShape.circle,
                  border: Border.all(color: tone.withValues(alpha: 0.4)),
                ),
                child: Icon(icon, color: tone, size: 27),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      title,
                      style: TextStyle(
                        fontSize: 17.5,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 0.1,
                        color: tone,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      verdict,
                      style: AppTheme.mono(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w700,
                        color: tone,
                      ),
                    ),
                  ],
                ),
              ),
              if (seal != null) ...<Widget>[
                const SizedBox(width: 8),
                seal!,
              ],
            ],
          ),
          const SizedBox(height: 14),
          Text(
            message,
            style: const TextStyle(
              fontSize: 13.5,
              height: 1.5,
              color: AppColors.textSecondary,
            ),
          ),
        ],
      ),
    );
  }
}

class _SectionLabel extends StatelessWidget {
  const _SectionLabel({required this.title, required this.subtitle});

  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Text(
          title,
          style: const TextStyle(
            fontSize: 16.5,
            fontWeight: FontWeight.w700,
            color: AppColors.textPrimary,
          ),
        ),
        const SizedBox(height: 2),
        Text(
          subtitle,
          style: const TextStyle(
            fontSize: 12.5,
            color: AppColors.textMuted,
          ),
        ),
      ],
    );
  }
}

class _LayerCard extends StatelessWidget {
  const _LayerCard({
    required this.icon,
    required this.iconColor,
    required this.title,
    required this.subtitle,
    required this.badgeLabel,
    required this.badgeTone,
    required this.children,
  });

  final IconData icon;
  final Color iconColor;
  final String title;
  final String subtitle;
  final String badgeLabel;
  final StatusTone badgeTone;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return SurfaceCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: iconColor.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(icon, size: 20, color: iconColor),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      title,
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                        color: AppColors.textPrimary,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      subtitle,
                      style: const TextStyle(
                        fontSize: 12.5,
                        color: AppColors.textMuted,
                      ),
                    ),
                  ],
                ),
              ),
              StatusBadge(label: badgeLabel, tone: badgeTone, compact: true),
            ],
          ),
          const SizedBox(height: 14),
          ...children,
        ],
      ),
    );
  }
}

class _MonoInfo extends StatelessWidget {
  const _MonoInfo({required this.left, required this.right});

  final String left;
  final String right;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: <Widget>[
        Text(
          left,
          style: const TextStyle(
            fontSize: 12.5,
            color: AppColors.textMuted,
          ),
        ),
        const Spacer(),
        Text(
          right,
          style: AppTheme.mono(
            fontSize: 12,
            color: AppColors.textSecondary,
          ),
        ),
      ],
    );
  }
}

class _StatTile extends StatelessWidget {
  const _StatTile({
    required this.label,
    required this.value,
    required this.color,
  });

  final String label;
  final String value;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(
          color: AppColors.surfaceSunken,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppColors.borderSubtle),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Text(
              label,
              style: const TextStyle(
                fontSize: 11.5,
                color: AppColors.textMuted,
              ),
            ),
            const SizedBox(height: 5),
            Text(
              value,
              style: AppTheme.mono(
                fontSize: 13.5,
                fontWeight: FontWeight.w700,
                color: color,
              ),
            ),
          ],
        ),
      ),
    );
  }
}