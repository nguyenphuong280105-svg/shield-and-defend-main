import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../core/theme/app_colors.dart';
import '../core/theme/app_theme.dart';
import '../services/auth_service.dart';
import '../widgets/status_badge.dart';
import '../widgets/surface_card.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final GlobalKey<FormState> _formKey = GlobalKey<FormState>();
  final TextEditingController _emailController =
      TextEditingController(text: 'admin@defendshield.vn');
  final TextEditingController _passwordController =
      TextEditingController(text: 'demo1234');

  bool _rememberMe = false;
  bool _obscurePassword = true;
  bool _submitting = false;

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_submitting) {
      return;
    }
    if (!(_formKey.currentState?.validate() ?? false)) {
      return;
    }

    setState(() => _submitting = true);
    await AuthService.instance.login(
      identifier: _emailController.text,
      password: _passwordController.text,
      rememberMe: _rememberMe,
    );
    if (mounted) {
      setState(() => _submitting = false);
    }
  }

  Future<void> _submitSso(String providerName) async {
    if (_submitting) {
      return;
    }
    setState(() => _submitting = true);
    await AuthService.instance.loginWithSso(
      providerName: providerName,
      rememberMe: _rememberMe,
    );
    if (mounted) {
      setState(() => _submitting = false);
    }
  }

  Future<void> _showForgotPassword() async {
    await showDialog<void>(
      context: context,
      builder: (BuildContext context) => AlertDialog(
        title: const Text('Khôi phục mật khẩu (Demo)'),
        content: const Text(
          'Đây là môi trường xác thực Demo. Bạn có thể đăng nhập bằng tài '
          'khoản mặc định:\n\n'
          '• Email: admin@defendshield.vn\n'
          '• Mật khẩu: demo1234\n\n'
          'Hoặc dùng bất kỳ email/mật khẩu hợp lệ (tối thiểu 4 ký tự) hoặc nút '
          'SSO bên dưới.',
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () {
              _emailController.text = 'admin@defendshield.vn';
              _passwordController.text = 'demo1234';
              Navigator.of(context).pop();
            },
            child: const Text('Điền tài khoản Demo'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('Đóng'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Container(
        decoration: const BoxDecoration(
          gradient: RadialGradient(
            center: Alignment(-0.75, -0.35),
            radius: 1.3,
            colors: <Color>[
              Color(0xFF0E233A),
              AppColors.backgroundPrimary,
            ],
          ),
        ),
        child: SafeArea(
          child: LayoutBuilder(
            builder: (BuildContext context, BoxConstraints constraints) {
              final bool isWide = constraints.maxWidth >= 900;
              if (isWide) {
                return Row(
                  children: <Widget>[
                    const Expanded(
                      flex: 5,
                      child: _CyberIdentityShowcase(),
                    ),
                    Expanded(
                      flex: 5,
                      child: Center(
                        child: SingleChildScrollView(
                          padding: const EdgeInsets.all(32),
                          child: _buildLoginCard(),
                        ),
                      ),
                    ),
                  ],
                );
              }

              return Center(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 20,
                    vertical: 24,
                  ),
                  child: _buildLoginCard(),
                ),
              );
            },
          ),
        ),
      ),
    );
  }

  Widget _buildLoginCard() {
    return ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 430),
      child: SurfaceCard(
        padding: const EdgeInsets.fromLTRB(26, 28, 26, 24),
        borderColor: AppColors.primaryAccent.withValues(alpha: 0.25),
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: <Color>[Color(0xFF101C30), AppColors.surfaceCard],
        ),
        child: Form(
          key: _formKey,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Wrap(
                alignment: WrapAlignment.center,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 10,
                runSpacing: 8,
                children: <Widget>[
                  Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(
                      gradient: AppColors.accentGradient,
                      borderRadius: BorderRadius.circular(12),
                      boxShadow: <BoxShadow>[
                        BoxShadow(
                          color:
                              AppColors.primaryAccent.withValues(alpha: 0.35),
                          blurRadius: 16,
                        ),
                      ],
                    ),
                    child: const Icon(
                      Icons.shield_rounded,
                      color: AppColors.inkOnAccent,
                      size: 22,
                    ),
                  ),
                  const Text(
                    'DEFEND & SHIELD',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 0.8,
                      color: AppColors.textPrimary,
                    ),
                  ),
                  const StatusBadge(
                    label: 'DEMO',
                    tone: StatusTone.info,
                    compact: true,
                  ),
                ],
              ),
              const SizedBox(height: 6),
              const Text(
                'Real-time Identity & Image Defense Platform',
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 11.5,
                  color: AppColors.textSecondary,
                ),
              ),
              const SizedBox(height: 22),
              const Text(
                'Đăng nhập để tiếp tục',
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 19,
                  fontWeight: FontWeight.w700,
                  color: AppColors.textPrimary,
                ),
              ),
              const SizedBox(height: 18),
              TextFormField(
                controller: _emailController,
                enabled: !_submitting,
                keyboardType: TextInputType.emailAddress,
                textInputAction: TextInputAction.next,
                decoration: const InputDecoration(
                  labelText: 'Email hoặc tên đăng nhập',
                  hintText: 'admin@defendshield.vn',
                  prefixIcon: Icon(Icons.person_outline_rounded, size: 20),
                ),
                validator: (String? value) {
                  if (value == null || value.trim().isEmpty) {
                    return 'Vui lòng nhập email hoặc tên đăng nhập.';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 14),
              TextFormField(
                controller: _passwordController,
                enabled: !_submitting,
                obscureText: _obscurePassword,
                textInputAction: TextInputAction.done,
                onFieldSubmitted: (_) => _submit(),
                decoration: InputDecoration(
                  labelText: 'Mật khẩu',
                  hintText: '••••••••',
                  prefixIcon: const Icon(Icons.lock_outline_rounded, size: 20),
                  suffixIcon: IconButton(
                    onPressed: () =>
                        setState(() => _obscurePassword = !_obscurePassword),
                    tooltip:
                        _obscurePassword ? 'Hiện mật khẩu' : 'Ẩn mật khẩu',
                    icon: Icon(
                      _obscurePassword
                          ? Icons.visibility_outlined
                          : Icons.visibility_off_outlined,
                      size: 20,
                      color: AppColors.textSecondary,
                    ),
                  ),
                ),
                validator: (String? value) {
                  if (value == null || value.trim().length < 4) {
                    return 'Mật khẩu cần tối thiểu 4 ký tự.';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 10),
              Row(
                children: <Widget>[
                  Expanded(
                    child: InkWell(
                      onTap: _submitting
                          ? null
                          : () => setState(() => _rememberMe = !_rememberMe),
                      borderRadius: BorderRadius.circular(8),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: <Widget>[
                          SizedBox(
                            height: 28,
                            width: 28,
                            child: Checkbox(
                              value: _rememberMe,
                              activeColor: AppColors.primaryAccent,
                              checkColor: AppColors.inkOnAccent,
                              side: const BorderSide(color: AppColors.textMuted),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(5),
                              ),
                              onChanged: _submitting
                                  ? null
                                  : (bool? value) => setState(
                                        () => _rememberMe = value ?? false,
                                      ),
                            ),
                          ),
                          const SizedBox(width: 6),
                          const Flexible(
                            child: Text(
                              'Ghi nhớ đăng nhập',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 12.5,
                                color: AppColors.textSecondary,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  TextButton(
                    onPressed: _submitting ? null : _showForgotPassword,
                    style: TextButton.styleFrom(
                      padding: const EdgeInsets.symmetric(horizontal: 6),
                      minimumSize: const Size(0, 36),
                    ),
                    child: const Text(
                      'Quên mật khẩu?',
                      style: TextStyle(fontSize: 12.5),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              FilledButton(
                onPressed: _submitting ? null : _submit,
                style: FilledButton.styleFrom(
                  backgroundColor: AppColors.secondaryAccent,
                  foregroundColor: AppColors.textPrimary,
                ),
                child: _submitting
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(
                          strokeWidth: 2.2,
                          color: AppColors.textPrimary,
                        ),
                      )
                    : const Text('Đăng nhập'),
              ),
              const SizedBox(height: 18),
              LayoutBuilder(
                builder: (BuildContext context, BoxConstraints constraints) {
                  if (constraints.maxWidth < 330) {
                    return const Text(
                      'Hoặc đăng nhập bằng (Demo)',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 11.5,
                        color: AppColors.textMuted,
                      ),
                    );
                  }
                  return const Row(
                    children: <Widget>[
                      Expanded(child: Divider(height: 1)),
                      Padding(
                        padding: EdgeInsets.symmetric(horizontal: 12),
                        child: Text(
                          'Hoặc đăng nhập bằng (Demo)',
                          style: TextStyle(
                            fontSize: 11.5,
                            color: AppColors.textMuted,
                          ),
                        ),
                      ),
                      Expanded(child: Divider(height: 1)),
                    ],
                  );
                },
              ),
              const SizedBox(height: 14),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: <Widget>[
                  _SsoButton(
                    tooltip: 'Đăng nhập Sinh trắc học (Demo)',
                    icon: Icons.face_retouching_natural_rounded,
                    onTap: _submitting
                        ? null
                        : () => _submitSso('Sinh trắc học'),
                  ),
                  const SizedBox(width: 12),
                  _SsoButton(
                    tooltip: 'Đăng nhập Google (Demo)',
                    label: 'G',
                    onTap: _submitting ? null : () => _submitSso('Google'),
                  ),
                  const SizedBox(width: 12),
                  _SsoButton(
                    tooltip: 'Đăng nhập Microsoft (Demo)',
                    icon: Icons.grid_view_rounded,
                    onTap: _submitting ? null : () => _submitSso('Microsoft'),
                  ),
                ],
              ),
              const SizedBox(height: 18),
              Text(
                '© 2026 Defend & Shield · Phiên bản Demo bảo vệ danh tính số',
                textAlign: TextAlign.center,
                style: AppTheme.mono(
                  fontSize: 10,
                  color: AppColors.textMuted,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SsoButton extends StatelessWidget {
  const _SsoButton({
    required this.tooltip,
    required this.onTap,
    this.icon,
    this.label,
  });

  final String tooltip;
  final VoidCallback? onTap;
  final IconData? icon;
  final String? label;

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tooltip,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Container(
          width: 48,
          height: 44,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: AppColors.surfaceElevated,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: AppColors.borderSubtle),
          ),
          child: icon != null
              ? Icon(icon, size: 20, color: AppColors.textPrimary)
              : Text(
                  label ?? '',
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w800,
                    color: AppColors.textPrimary,
                  ),
                ),
        ),
      ),
    );
  }
}

class _CyberIdentityShowcase extends StatelessWidget {
  const _CyberIdentityShowcase();

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(48, 32, 24, 32),
      child: Stack(
        alignment: Alignment.centerLeft,
        children: <Widget>[
          Positioned.fill(
            child: IgnorePointer(
              child: CustomPaint(painter: _FaceMeshBgPainter()),
            ),
          ),
          ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 460),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                const StatusBadge(
                  label: 'NCKH · AI IDENTITY DEFENSE (DEMO)',
                  tone: StatusTone.info,
                  icon: Icons.verified_user_rounded,
                ),
                const SizedBox(height: 18),
                Text(
                  'Bảo vệ danh tính số\ntrước Deepfake & AI',
                  style: Theme.of(context).textTheme.headlineMedium?.copyWith(
                        fontSize: 32,
                        height: 1.2,
                      ),
                ),
                const SizedBox(height: 14),
                const Text(
                  'Hệ thống phòng thủ đa lớp kết hợp nhiễu đối nghịch FGSM cho '
                  'ảnh chân dung và xác thực thực thể sống rPPG + đồng bộ khẩu '
                  'hình theo thời gian thực.',
                  style: TextStyle(
                    fontSize: 14,
                    height: 1.6,
                    color: AppColors.textSecondary,
                  ),
                ),
                const SizedBox(height: 24),
                const Wrap(
                  spacing: 10,
                  runSpacing: 10,
                  children: <Widget>[
                    _FeatureTag(
                      icon: Icons.auto_awesome_rounded,
                      label: 'FGSM Shield',
                    ),
                    _FeatureTag(
                      icon: Icons.monitor_heart_rounded,
                      label: 'rPPG Liveness',
                    ),
                    _FeatureTag(
                      icon: Icons.link_rounded,
                      label: 'Hash-chain Audit',
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _FeatureTag extends StatelessWidget {
  const _FeatureTag({required this.icon, required this.label});

  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: AppColors.surfaceCard.withValues(alpha: 0.8),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.borderSubtle),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(icon, size: 15, color: AppColors.primaryAccent),
          const SizedBox(width: 7),
          Text(
            label,
            style: const TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: AppColors.textPrimary,
            ),
          ),
        ],
      ),
    );
  }
}

class _FaceMeshBgPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final Offset center = Offset(size.width * 0.45, size.height * 0.5);
    final double radiusX = math.min(size.width, size.height) * 0.28;
    final double radiusY = radiusX * 1.28;

    final Paint ringPaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.2
      ..color = AppColors.primaryAccent.withValues(alpha: 0.14);

    for (int i = 1; i <= 4; i++) {
      canvas.drawOval(
        Rect.fromCenter(
          center: center,
          width: radiusX * (1 + i * 0.32),
          height: radiusY * (1 + i * 0.24),
        ),
        ringPaint,
      );
    }

    final Paint meshLine = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 0.9
      ..color = AppColors.secondaryAccent.withValues(alpha: 0.18);

    final Paint meshNode = Paint()
      ..style = PaintingStyle.fill
      ..color = AppColors.primaryAccent.withValues(alpha: 0.34);

    final List<Offset> points = <Offset>[];
    for (int row = -3; row <= 3; row++) {
      for (int col = -2; col <= 2; col++) {
        final double nx = col / 2.2;
        final double ny = row / 3.2;
        if (nx * nx + ny * ny <= 1.08) {
          final Offset pt = Offset(
            center.dx + nx * radiusX * 0.92,
            center.dy + ny * radiusY * 0.92,
          );
          points.add(pt);
        }
      }
    }

    for (int i = 0; i < points.length; i++) {
      for (int j = i + 1; j < points.length; j++) {
        final double dist = (points[i] - points[j]).distance;
        if (dist < radiusX * 0.52) {
          canvas.drawLine(points[i], points[j], meshLine);
        }
      }
      canvas.drawCircle(points[i], 2.2, meshNode);
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
