import 'dart:async';

import 'package:flutter/material.dart';

import '../core/constants/api_endpoints.dart';
import '../core/theme/app_colors.dart';
import '../core/theme/app_theme.dart';
import '../core/utils/formatters.dart';
import '../models/audit_log_item.dart';
import '../models/verification_result.dart';
import '../services/api_service.dart';
import '../services/audit_store.dart';
import '../widgets/audit_tile.dart';
import '../widgets/status_badge.dart';
import '../widgets/surface_card.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, required this.onNavigate});

  final ValueChanged<int> onNavigate;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  Timer? _pingTimer;
  bool _checking = true;
  bool _connected = false;

  ApiService get _api => ApiService.instance;

  @override
  void initState() {
    super.initState();
    _refreshConnection();
    _pingTimer = Timer.periodic(
      const Duration(seconds: 25),
      (_) => _refreshConnection(silent: true),
    );
  }

  @override
  void dispose() {
    _pingTimer?.cancel();
    super.dispose();
  }

  Future<void> _refreshConnection({bool silent = false}) async {
    if (!silent) {
      setState(() => _checking = true);
    }
    final bool connected = await _api.checkConnection();
    if (!mounted) {
      return;
    }
    setState(() {
      _connected = connected;
      _checking = false;
    });
  }

  Future<void> _openConfig() async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (BuildContext context) => const _BackendConfigSheet(),
    );
    await _refreshConnection();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 32),
          children: <Widget>[
            _buildHeader(),
            const SizedBox(height: 20),
            AnimatedBuilder(
              animation: AuditStore.instance,
              builder: (BuildContext context, _) => _buildHeroCard(),
            ),
            const SizedBox(height: 24),
            const _SectionTitle(
              title: 'Hành động nhanh',
              subtitle: 'Chọn một lớp phòng thủ để bắt đầu',
            ),
            const SizedBox(height: 12),
            _buildQuickActions(),
            const SizedBox(height: 24),
            AnimatedBuilder(
              animation: AuditStore.instance,
              builder: (BuildContext context, _) => _buildRecentActivity(),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildHeader() {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: <Widget>[
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Text(
                'Defend & Shield',
                style: Theme.of(context).textTheme.headlineSmall,
              ),
              const SizedBox(height: 3),
              const Text(
                'Chống Deepfake · Bảo vệ ảnh',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 12.5,
                  color: AppColors.textSecondary,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(width: 8),
        _ConnectionPill(
          mock: _api.mockMode,
          connected: _connected,
          checking: _checking,
          onTap: _openConfig,
        ),
        IconButton(
          onPressed: _openConfig,
          tooltip: 'Cấu hình máy chủ API',
          icon: const Icon(
            Icons.tune_rounded,
            color: AppColors.textSecondary,
            size: 22,
          ),
        ),
      ],
    );
  }

  Widget _buildHeroCard() {
    final AuditStore store = AuditStore.instance;
    final VerificationResult? latest = store.latestVerification;

    return SurfaceCard(
      onTap: () => widget.onNavigate(3),
      padding: const EdgeInsets.all(20),
      gradient: AppColors.heroGradient,
      borderColor: AppColors.borderStrong,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  gradient: AppColors.accentGradient,
                  borderRadius: BorderRadius.circular(15),
                ),
                child: const Icon(
                  Icons.shield_rounded,
                  color: AppColors.inkOnAccent,
                  size: 24,
                ),
              ),
              const Spacer(),
              const StatusBadge(
                label: 'Đang bảo vệ',
                tone: StatusTone.success,
                icon: Icons.verified_user_rounded,
              ),
            ],
          ),
          const SizedBox(height: 18),
          Text(
            'Hệ thống đang bảo vệ',
            style: Theme.of(context).textTheme.titleLarge,
          ),
          const SizedBox(height: 6),
          const Text(
            'Hai lớp phòng thủ đang hoạt động: FGSM chống nhận diện AI và '
            'eKYC chống giả mạo khuôn mặt.',
            style: TextStyle(
              fontSize: 13.5,
              height: 1.5,
              color: AppColors.textSecondary,
            ),
          ),
          const SizedBox(height: 18),
          const Divider(height: 1),
          const SizedBox(height: 16),
          Row(
            children: <Widget>[
              _HeroMetric(
                value: '${store.protectedCount}',
                label: 'Ảnh đã bảo vệ',
              ),
              _HeroDivider(),
              _HeroMetric(
                value: '${store.verifiedCount}',
                label: 'Phiên eKYC',
              ),
              _HeroDivider(),
              _HeroMetric(
                value: latest == null ? '--' : latest.verdict.label,
                label: 'Lần cuối',
                mono: false,
                valueColor: latest == null
                    ? AppColors.textSecondary
                    : (latest.isPass
                        ? AppColors.statusSuccess
                        : AppColors.statusDanger),
              ),
            ],
          ),
          const SizedBox(height: 16),
          _HeroFooter(latest: latest),
        ],
      ),
    );
  }

  Widget _buildQuickActions() {
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Expanded(
            child: _QuickActionCard(
              icon: Icons.auto_awesome_rounded,
              title: 'Bảo vệ ảnh',
              subtitle: 'Shield',
              description:
                  'Chèn nhiễu FGSM để AI không nhận diện được ảnh.',
              accent: AppColors.primaryAccent,
              onTap: () => widget.onNavigate(1),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: _QuickActionCard(
              icon: Icons.face_retouching_natural_rounded,
              title: 'Xác thực danh tính',
              subtitle: 'eKYC · Defend',
              description:
                  'Đo nhịp tim qua da và khớp khẩu hình với giọng đọc.',
              accent: AppColors.secondaryAccent,
              onTap: () => widget.onNavigate(2),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildRecentActivity() {
    final List<AuditLogItem> recent = AuditStore.instance.recentItems;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Row(
          children: <Widget>[
            const Expanded(
              child: _SectionTitle(
                title: 'Hoạt động gần đây',
                subtitle: 'Nhật ký gần nhất',
              ),
            ),
            TextButton(
              onPressed: () => widget.onNavigate(3),
              child: const Text('Xem tất cả'),
            ),
          ],
        ),
        const SizedBox(height: 8),
        if (recent.isEmpty)
          const SurfaceCard(
            padding: EdgeInsets.all(18),
            child: Text(
              'Chưa có hoạt động nào. Hãy bảo vệ một ảnh hoặc xác thực eKYC.',
              style: TextStyle(
                color: AppColors.textSecondary,
                fontSize: 13.5,
                height: 1.5,
              ),
            ),
          )
        else
          SurfaceCard(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
            child: Column(
              children: <Widget>[
                for (int i = 0; i < recent.length; i++) ...<Widget>[
                  AuditTile(
                    item: recent[i],
                    onTap: () => widget.onNavigate(3),
                  ),
                  if (i < recent.length - 1) const Divider(height: 1),
                ],
              ],
            ),
          ),
      ],
    );
  }
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle({required this.title, required this.subtitle});

  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Text(
          title,
          style: const TextStyle(
            fontSize: 17,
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

class _HeroMetric extends StatelessWidget {
  const _HeroMetric({
    required this.value,
    required this.label,
    this.valueColor = AppColors.textPrimary,
    this.mono = true,
  });

  final String value;
  final String label;
  final Color valueColor;
  final bool mono;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: mono
                ? AppTheme.mono(
                    fontSize: 20,
                    fontWeight: FontWeight.w700,
                    color: valueColor,
                  )
                : TextStyle(
                    fontSize: 19,
                    fontWeight: FontWeight.w700,
                    color: valueColor,
                  ),
          ),
          const SizedBox(height: 4),
          Text(
            label,
            style: const TextStyle(
              fontSize: 11.5,
              color: AppColors.textSecondary,
            ),
          ),
        ],
      ),
    );
  }
}

class _HeroDivider extends StatelessWidget {
  const _HeroDivider();

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 1,
      height: 30,
      margin: const EdgeInsets.symmetric(horizontal: 12),
      color: AppColors.borderSubtle,
    );
  }
}

class _HeroFooter extends StatelessWidget {
  const _HeroFooter({required this.latest});

  final VerificationResult? latest;

  @override
  Widget build(BuildContext context) {
    if (latest == null) {
      return Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        decoration: BoxDecoration(
          color: AppColors.surfaceElevated.withValues(alpha: 0.7),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: AppColors.borderSubtle),
        ),
        child: const Row(
          children: <Widget>[
            Icon(
              Icons.info_outline_rounded,
              size: 17,
              color: AppColors.textMuted,
            ),
            SizedBox(width: 10),
            Expanded(
              child: Text(
                'Chưa có phiên xác thực eKYC nào.',
                style: TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
              ),
            ),
          ],
        ),
      );
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: AppColors.surfaceElevated.withValues(alpha: 0.7),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.borderSubtle),
      ),
      child: Row(
        children: <Widget>[
          Icon(
            latest!.isPass
                ? Icons.check_circle_rounded
                : Icons.gpp_bad_rounded,
            size: 17,
            color: latest!.isPass
                ? AppColors.statusSuccess
                : AppColors.statusDanger,
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              latest!.isPass
                  ? 'Hợp lệ · rPPG ${latest!.rppgPercent.toStringAsFixed(0)}%'
                  : 'Phát hiện giả mạo',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 12.5,
                color: AppColors.textPrimary,
              ),
            ),
          ),
          const SizedBox(width: 8),
          Text(
            formatRelativeTime(latest!.createdAt),
            style: const TextStyle(
              fontSize: 11.5,
              color: AppColors.textMuted,
            ),
          ),
        ],
      ),
    );
  }
}

class _QuickActionCard extends StatelessWidget {
  const _QuickActionCard({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.description,
    required this.accent,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final String description;
  final Color accent;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return SurfaceCard(
      onTap: onTap,
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(
              color: accent.withValues(alpha: 0.14),
              borderRadius: BorderRadius.circular(13),
              border: Border.all(color: accent.withValues(alpha: 0.3)),
            ),
            child: Icon(icon, color: accent, size: 22),
          ),
          const SizedBox(height: 16),
          Text(
            title,
            style: const TextStyle(
              fontSize: 15.5,
              fontWeight: FontWeight.w700,
              color: AppColors.textPrimary,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            subtitle,
            style: TextStyle(
              fontSize: 11.5,
              fontWeight: FontWeight.w700,
              letterSpacing: 0.4,
              color: accent,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            description,
            style: const TextStyle(
              fontSize: 12.5,
              height: 1.45,
              color: AppColors.textSecondary,
            ),
          ),
          const SizedBox(height: 14),
          Row(
            children: <Widget>[
              Text(
                'Mở',
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                  color: accent,
                ),
              ),
              const SizedBox(width: 4),
              Icon(Icons.arrow_forward_rounded, size: 15, color: accent),
            ],
          ),
        ],
      ),
    );
  }
}

class _ConnectionPill extends StatelessWidget {
  const _ConnectionPill({
    required this.mock,
    required this.connected,
    required this.checking,
    required this.onTap,
  });

  final bool mock;
  final bool connected;
  final bool checking;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    late final Color color;
    late final String label;

    if (mock) {
      color = AppColors.primaryAccent;
      label = 'Mô phỏng';
    } else if (checking) {
      color = AppColors.statusWarning;
      label = 'Đang kiểm tra';
    } else if (connected) {
      color = AppColors.statusSuccess;
      label = 'Trực tuyến';
    } else {
      color = AppColors.statusDanger;
      label = 'Ngoại tuyến';
    }

    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(999),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.1),
          borderRadius: BorderRadius.circular(999),
          border: Border.all(color: color.withValues(alpha: 0.35)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Container(
              width: 8,
              height: 8,
              decoration: BoxDecoration(
                color: color,
                shape: BoxShape.circle,
              ),
            ),
            const SizedBox(width: 7),
            Text(
              label,
              style: TextStyle(
                fontSize: 11.5,
                fontWeight: FontWeight.w600,
                color: color,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _BackendConfigSheet extends StatefulWidget {
  const _BackendConfigSheet();

  @override
  State<_BackendConfigSheet> createState() => _BackendConfigSheetState();
}

class _BackendConfigSheetState extends State<_BackendConfigSheet> {
  late final TextEditingController _controller =
      TextEditingController(text: ApiService.instance.baseUrl);
  late bool _mockMode = ApiService.instance.mockMode;
  String? _error;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _save() {
    final String value = _controller.text.trim();
    if (!_mockMode) {
      final Uri? uri = Uri.tryParse(value);
      if (uri == null ||
          !uri.hasScheme ||
          (uri.scheme != 'http' && uri.scheme != 'https') ||
          uri.host.isEmpty) {
        setState(() => _error = 'URL không hợp lệ. Ví dụ: http://192.168.1.20:8000');
        return;
      }
    }

    ApiService.instance.configure(baseUrl: value, mockMode: _mockMode);
    Navigator.of(context).pop();
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        const SnackBar(content: Text('Đã cập nhật cấu hình kết nối.')),
      );
  }

  @override
  Widget build(BuildContext context) {
    final EdgeInsets viewInsets = MediaQuery.of(context).viewInsets;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 20, 20, 20 + viewInsets.bottom),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Center(
            child: Container(
              width: 40,
              height: 4,
              decoration: BoxDecoration(
                color: AppColors.borderSubtle,
                borderRadius: BorderRadius.circular(999),
              ),
            ),
          ),
          const SizedBox(height: 20),
          const Text(
            'Cấu hình máy chủ FastAPI',
            style: TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.w700,
              color: AppColors.textPrimary,
            ),
          ),
          const SizedBox(height: 6),
          const Text(
            'Máy ảo Android dùng 10.0.2.2. Điện thoại thật hãy nhập IP LAN của '
            'máy chủ, ví dụ http://192.168.1.20:8000.',
            style: TextStyle(
              fontSize: 13.5,
              height: 1.5,
              color: AppColors.textSecondary,
            ),
          ),
          const SizedBox(height: 18),
          TextField(
            controller: _controller,
            enabled: !_mockMode,
            keyboardType: TextInputType.url,
            autocorrect: false,
            decoration: InputDecoration(
              labelText: 'Base URL',
              hintText: ApiEndpoints.defaultBaseUrl,
              errorText: _error,
              prefixIcon: const Icon(Icons.dns_rounded, size: 20),
            ),
          ),
          const SizedBox(height: 8),
          SwitchListTile.adaptive(
            contentPadding: EdgeInsets.zero,
            value: _mockMode,
            activeThumbColor: AppColors.primaryAccent,
            onChanged: (bool value) => setState(() {
              _mockMode = value;
              _error = null;
            }),
            title: const Text(
              'Chế độ mô phỏng',
              style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600),
            ),
            subtitle: const Text(
              'Trả về dữ liệu mẫu khi chưa có backend.',
              style: TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
            ),
          ),
          const SizedBox(height: 16),
          FilledButton.icon(
            onPressed: _save,
            icon: const Icon(Icons.save_rounded, size: 18),
            label: const Text('Lưu cấu hình'),
          ),
        ],
      ),
    );
  }
}