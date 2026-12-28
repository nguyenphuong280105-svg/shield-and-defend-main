import 'dart:io';

import 'package:flutter/material.dart';
import 'package:gal/gal.dart';
import 'package:image_picker/image_picker.dart';
import 'package:permission_handler/permission_handler.dart';

import '../core/theme/app_colors.dart';
import '../core/theme/app_theme.dart';
import '../core/utils/formatters.dart';
import '../models/shield_result.dart';
import '../services/api_service.dart';
import '../services/audit_store.dart';
import '../widgets/before_after_slider.dart';
import '../widgets/dashed_border.dart';
import '../widgets/hash_id_card.dart';
import '../widgets/status_badge.dart';
import '../widgets/surface_card.dart';

class ShieldScreen extends StatefulWidget {
  const ShieldScreen({super.key});

  @override
  State<ShieldScreen> createState() => _ShieldScreenState();
}

class _ShieldScreenState extends State<ShieldScreen> {
  final ImagePicker _picker = ImagePicker();
  final ScrollController _scrollController = ScrollController();

  XFile? _image;
  double _epsilon = 0.03;
  bool _processing = false;
  bool _usedMock = false;
  ShieldResult? _result;

  Future<void> _pickImage(ImageSource source) async {
    if (source == ImageSource.camera) {
      final PermissionStatus status = await Permission.camera.request();
      if (!status.isGranted) {
        if (!mounted) {
          return;
        }
        _showMessage('Cần quyền camera để chụp ảnh chân dung.');
        return;
      }
    }

    try {
      final XFile? picked = await _picker.pickImage(
        source: source,
        maxWidth: 2048,
        imageQuality: 92,
      );
      if (picked == null || !mounted) {
        return;
      }
      setState(() {
        _image = picked;
        _result = null;
      });
    } catch (error) {
      if (!mounted) {
        return;
      }
      _showMessage('Không thể chọn ảnh: $error');
    }
  }

  Future<void> _protect() async {
    final XFile? image = _image;
    if (image == null || _processing) {
      return;
    }

    setState(() {
      _processing = true;
      _result = null;
    });

    try {
      final ShieldResult result = await ApiService.instance.protectImage(
        image: File(image.path),
        epsilon: _epsilon,
      );
      if (!mounted) {
        return;
      }
      AuditStore.instance.addShield(result);
      setState(() {
        _result = result;
        _usedMock = ApiService.instance.lastRequestUsedMock;
        _processing = false;
      });
      _revealResult();
    } catch (error) {
      if (!mounted) {
        return;
      }
      setState(() => _processing = false);
      _showMessage('Xử lý Shield thất bại: $error');
    }
  }

  Future<void> _saveImage() async {
    final String? path = _result?.localProtectedPath;
    if (path == null || !File(path).existsSync()) {
      _showMessage('Không tìm thấy tệp ảnh đã bảo vệ để lưu.');
      return;
    }

    try {
      await Gal.putImage(path, album: 'Defend & Shield');
      if (!mounted) {
        return;
      }
      _showMessage('Đã lưu ảnh an toàn vào thư viện.');
    } catch (error) {
      if (!mounted) {
        return;
      }
      _showMessage('Không thể lưu ảnh: $error');
    }
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  void dispose() {
    _scrollController.dispose();
    super.dispose();
  }

  void _revealResult() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !_scrollController.hasClients) {
        return;
      }
      final bool reduceMotion = MediaQuery.disableAnimationsOf(context);
      _scrollController.animateTo(
        _scrollController.position.maxScrollExtent,
        duration: reduceMotion
            ? Duration.zero
            : const Duration(milliseconds: 350),
        curve: Curves.easeOutCubic,
      );
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: ListView(
          controller: _scrollController,
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 32),
          children: <Widget>[
            const _ShieldHeader(),
            const SizedBox(height: 20),
            _StepCard(
              number: 1,
              title: 'Chọn ảnh chân dung',
              subtitle: 'Ảnh gốc không rời khỏi thiết bị khi dùng chế độ mô phỏng.',
              child: _buildImagePicker(),
            ),
            const SizedBox(height: 14),
            _StepCard(
              number: 2,
              title: 'Mức nhiễu đối nghịch (ε)',
              subtitle: 'Cân bằng giữa độ vô hình và khả năng chống AI.',
              child: _buildEpsilonControl(),
            ),
            const SizedBox(height: 14),
            _StepCard(
              number: 3,
              title: 'Kích hoạt & so sánh',
              subtitle: 'FGSM tạo nhiễu tối ưu để đánh lừa mô hình nhận diện ảnh.',
              child: _buildProcessing(),
            ),
            if (_result != null) ...<Widget>[
              const SizedBox(height: 14),
              _buildResult(_result!),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildImagePicker() {
    final XFile? image = _image;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        DashedBorder(
          color: image == null
              ? AppColors.borderSubtle
              : AppColors.primaryAccent.withValues(alpha: 0.4),
          child: InkWell(
            onTap: () => _pickImage(ImageSource.gallery),
            borderRadius: BorderRadius.circular(14),
            child: SizedBox(
              width: double.infinity,
              child: image == null
                  ? Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 18,
                        vertical: 26,
                      ),
                      child: Column(
                        children: <Widget>[
                          Container(
                            width: 54,
                            height: 54,
                            decoration: BoxDecoration(
                              color: AppColors.primaryAccent
                                  .withValues(alpha: 0.12),
                              shape: BoxShape.circle,
                            ),
                            child: const Icon(
                              Icons.add_photo_alternate_rounded,
                              color: AppColors.primaryAccent,
                              size: 26,
                            ),
                          ),
                          const SizedBox(height: 12),
                          const Text(
                            'Chạm để chọn ảnh từ thư viện',
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w600,
                              color: AppColors.textPrimary,
                            ),
                          ),
                          const SizedBox(height: 4),
                          const Text(
                            'Hỗ trợ JPG · PNG · HEIC',
                            style: TextStyle(
                              fontSize: 12.5,
                              color: AppColors.textMuted,
                            ),
                          ),
                          const SizedBox(height: 16),
                          Row(
                            children: <Widget>[
                              Expanded(
                                child: OutlinedButton.icon(
                                  onPressed: () =>
                                      _pickImage(ImageSource.gallery),
                                  icon: const Icon(
                                    Icons.photo_library_rounded,
                                    size: 17,
                                  ),
                                  label: const Text('Thư viện'),
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: OutlinedButton.icon(
                                  onPressed: () =>
                                      _pickImage(ImageSource.camera),
                                  icon: const Icon(
                                    Icons.photo_camera_rounded,
                                    size: 17,
                                  ),
                                  label: const Text('Chụp ảnh'),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    )
                  : ClipRRect(
                      borderRadius: BorderRadius.circular(14),
                      child: Stack(
                        children: <Widget>[
                          Image.file(
                            File(image.path),
                            width: double.infinity,
                            height: 230,
                            fit: BoxFit.cover,
                          ),
                          Positioned(
                            left: 10,
                            top: 10,
                            child: StatusBadge(
                              label: 'ẢNH GỐC',
                              tone: StatusTone.info,
                              icon: Icons.image_rounded,
                            ),
                          ),
                          Positioned(
                            right: 10,
                            bottom: 10,
                            child: Material(
                              color: AppColors.surfaceCard
                                  .withValues(alpha: 0.9),
                              borderRadius: BorderRadius.circular(999),
                              child: InkWell(
                                onTap: () =>
                                    _pickImage(ImageSource.gallery),
                                borderRadius: BorderRadius.circular(999),
                                child: const Padding(
                                  padding: EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 8,
                                  ),
                                  child: Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: <Widget>[
                                      Icon(
                                        Icons.swap_horiz_rounded,
                                        size: 16,
                                        color: AppColors.primaryAccent,
                                      ),
                                      SizedBox(width: 6),
                                      Text(
                                        'Đổi ảnh',
                                        style: TextStyle(
                                          fontSize: 12.5,
                                          fontWeight: FontWeight.w600,
                                          color: AppColors.textPrimary,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildEpsilonControl() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Row(
          children: <Widget>[
            Text(
              'ε = ${_epsilon.toStringAsFixed(2)}',
              style: AppTheme.mono(
                fontSize: 18,
                fontWeight: FontWeight.w700,
                color: AppColors.primaryAccent,
              ),
            ),
            const SizedBox(width: 10),
            if ((_epsilon - 0.03).abs() < 0.001)
              const StatusBadge(
                label: 'Khuyến nghị',
                tone: StatusTone.success,
              )
            else
              StatusBadge(
                label: _epsilon <= 0.02
                    ? 'Thấp'
                    : (_epsilon >= 0.045 ? 'Cao' : 'Trung bình'),
                tone: _epsilon <= 0.02
                    ? StatusTone.info
                    : (_epsilon >= 0.045
                        ? StatusTone.warning
                        : StatusTone.success),
              ),
            const Spacer(),
            Text(
              _epsilon <= 0.02
                  ? 'Ẩn tốt'
                  : (_epsilon >= 0.045 ? 'Chống AI mạnh' : 'Cân bằng'),
              style: const TextStyle(
                fontSize: 12.5,
                color: AppColors.textSecondary,
              ),
            ),
          ],
        ),
        const SizedBox(height: 4),
        Slider(
          value: _epsilon,
          min: 0.01,
          max: 0.05,
          divisions: 4,
          label: _epsilon.toStringAsFixed(2),
          onChanged: (double value) => setState(() => _epsilon = value),
        ),
        Row(
          children: <Widget>[
            Expanded(
              child: _EpsilonPreset(
                label: 'Thấp',
                value: 0.01,
                selected: (_epsilon - 0.01).abs() < 0.001,
                onTap: () => setState(() => _epsilon = 0.01),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: _EpsilonPreset(
                label: 'Trung bình',
                value: 0.03,
                selected: (_epsilon - 0.03).abs() < 0.001,
                onTap: () => setState(() => _epsilon = 0.03),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: _EpsilonPreset(
                label: 'Cao',
                value: 0.05,
                selected: (_epsilon - 0.05).abs() < 0.001,
                onTap: () => setState(() => _epsilon = 0.05),
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: AppColors.surfaceSunken,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: AppColors.borderSubtle),
          ),
          child: const Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Icon(
                Icons.lightbulb_outline_rounded,
                size: 18,
                color: AppColors.statusWarning,
              ),
              SizedBox(width: 9),
              Expanded(
                child: Text(
                  'ε càng cao thì ảnh càng khó bị AI nhận diện nhưng có thể '
                  'xuất hiện nhiễu nhẹ. Mức 0.03 là lựa chọn tối ưu cho hầu hết '
                  'ảnh chân dung.',
                  style: TextStyle(
                    fontSize: 12.5,
                    height: 1.45,
                    color: AppColors.textSecondary,
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildProcessing() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        FilledButton(
          onPressed: _image == null || _processing ? null : _protect,
          child: _processing
              ? const Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: <Widget>[
                    SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(
                        strokeWidth: 2.2,
                        color: AppColors.inkOnAccent,
                      ),
                    ),
                    SizedBox(width: 12),
                    Text('Đang tối ưu nhiễu FGSM...'),
                  ],
                )
              : const Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: <Widget>[
                    Icon(Icons.bolt_rounded, size: 20),
                    SizedBox(width: 8),
                    Text('Kích hoạt Shield'),
                  ],
                ),
        ),
        if (_image == null) ...<Widget>[
          const SizedBox(height: 8),
          const Text(
            'Vui lòng chọn ảnh trước khi kích hoạt Shield.',
            style: TextStyle(
              fontSize: 12.5,
              color: AppColors.statusWarning,
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildResult(ShieldResult result) {
    final String? originalPath = result.localOriginalPath;
    final String? protectedPath = result.previewPath;

    return SurfaceCard(
      padding: const EdgeInsets.all(16),
      borderColor: AppColors.primaryAccent.withValues(alpha: 0.2),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              const Expanded(
                child: Text(
                  'Kết quả so sánh',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: AppColors.textPrimary,
                  ),
                ),
              ),
              StatusBadge(
                label:
                    'Chống nhận diện ${result.evasionPercent.toStringAsFixed(0)}%',
                tone: result.evasionPercent >= 90
                    ? StatusTone.success
                    : StatusTone.warning,
                icon: Icons.visibility_off_rounded,
              ),
            ],
          ),
          const SizedBox(height: 12),
          Container(
            decoration: BoxDecoration(
              color: AppColors.stageBackground,
              borderRadius: BorderRadius.circular(14),
            ),
            padding: const EdgeInsets.all(4),
            child: AspectRatio(
              aspectRatio: 4 / 5,
              child: originalPath != null && protectedPath != null
                  ? BeforeAfterSlider(
                      before: _ImageLayer(path: originalPath),
                      after: _ImageLayer(
                        path: protectedPath,
                        overlayLabel:
                            'FGSM ε=${result.epsilon.toStringAsFixed(2)}',
                      ),
                    )
                  : const Center(
                      child: Text(
                        'Ảnh đã được bảo vệ trên máy chủ.',
                        style: TextStyle(color: AppColors.stageTextSecondary),
                      ),
                    ),
            ),
          ),
          const SizedBox(height: 8),
          const Text(
            'Kéo thanh trượt để so sánh ảnh gốc và ảnh đã chèn nhiễu.',
            style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
          ),
          const SizedBox(height: 16),
          Row(
            children: <Widget>[
              _ResultStat(
                label: 'Chống AI',
                value: formatPercent(result.evasionScore),
                color: AppColors.statusSuccess,
              ),
              const SizedBox(width: 10),
              _ResultStat(
                label: 'PSNR',
                value: '${result.psnr.toStringAsFixed(1)} dB',
                color: AppColors.primaryAccent,
              ),
              const SizedBox(width: 10),
              _ResultStat(
                label: 'Epsilon',
                value: result.epsilon.toStringAsFixed(2),
                color: AppColors.secondaryAccent,
              ),
            ],
          ),
          const SizedBox(height: 12),
          HashIdCard(hashId: result.hashId),
          if (_usedMock) ...<Widget>[
            const SizedBox(height: 10),
            const Row(
              children: <Widget>[
                Icon(
                  Icons.science_outlined,
                  size: 16,
                  color: AppColors.statusWarning,
                ),
                SizedBox(width: 6),
                Expanded(
                  child: Text(
                    'Kết quả mô phỏng trên thiết bị (chưa gọi máy chủ).',
                    style: TextStyle(
                      fontSize: 12,
                      color: AppColors.statusWarning,
                    ),
                  ),
                ),
              ],
            ),
          ],
          const SizedBox(height: 14),
          FilledButton.icon(
            onPressed: _saveImage,
            style: FilledButton.styleFrom(
              backgroundColor: AppColors.statusSuccess,
              foregroundColor: AppColors.inkOnAccent,
            ),
            icon: const Icon(Icons.download_rounded, size: 19),
            label: const Text('Lưu ảnh an toàn về máy'),
          ),
        ],
      ),
    );
  }
}

class _ShieldHeader extends StatelessWidget {
  const _ShieldHeader();

  @override
  Widget build(BuildContext context) {
    return Row(
      children: <Widget>[
        Container(
          width: 44,
          height: 44,
          decoration: BoxDecoration(
            color: AppColors.primaryAccent.withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(13),
            border: Border.all(
              color: AppColors.primaryAccent.withValues(alpha: 0.3),
            ),
          ),
          child: const Icon(
            Icons.auto_awesome_rounded,
            color: AppColors.primaryAccent,
            size: 22,
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Text(
                'Shield · Bảo vệ ảnh',
                style: Theme.of(context).textTheme.titleLarge,
              ),
              const SizedBox(height: 2),
              const Text(
                'Bảo vệ ảnh bằng nhiễu đối nghịch FGSM',
                style: TextStyle(
                  fontSize: 12.5,
                  color: AppColors.textSecondary,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _StepCard extends StatelessWidget {
  const _StepCard({
    required this.number,
    required this.title,
    required this.subtitle,
    required this.child,
  });

  final int number;
  final String title;
  final String subtitle;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return SurfaceCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Container(
                width: 28,
                height: 28,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: AppColors.primaryAccent.withValues(alpha: 0.12),
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: AppColors.primaryAccent.withValues(alpha: 0.35),
                  ),
                ),
                child: Text(
                  '$number',
                  style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: AppColors.primaryAccent,
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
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
                      style: const TextStyle(
                        fontSize: 12.5,
                        height: 1.4,
                        color: AppColors.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          child,
        ],
      ),
    );
  }
}

class _EpsilonPreset extends StatelessWidget {
  const _EpsilonPreset({
    required this.label,
    required this.value,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final double value;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 10),
        decoration: BoxDecoration(
          color: selected
              ? AppColors.primaryAccent.withValues(alpha: 0.14)
              : AppColors.surfaceSunken,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: selected
                ? AppColors.primaryAccent.withValues(alpha: 0.55)
                : AppColors.borderSubtle,
          ),
        ),
        child: Column(
          children: <Widget>[
            Text(
              label,
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: selected
                    ? AppColors.primaryAccent
                    : AppColors.textSecondary,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              value.toStringAsFixed(2),
              style: AppTheme.mono(
                fontSize: 12.5,
                color: selected
                    ? AppColors.textPrimary
                    : AppColors.textMuted,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ResultStat extends StatelessWidget {
  const _ResultStat({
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
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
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

class _ImageLayer extends StatelessWidget {
  const _ImageLayer({required this.path, this.overlayLabel});

  final String path;
  final String? overlayLabel;

  @override
  Widget build(BuildContext context) {
    return Stack(
      fit: StackFit.expand,
      children: <Widget>[
        Image.file(File(path), fit: BoxFit.cover),
        if (overlayLabel != null)
          Positioned(
            right: 10,
            bottom: 10,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
              decoration: BoxDecoration(
                color: AppColors.stageBackground.withValues(alpha: 0.88),
                borderRadius: BorderRadius.circular(999),
                border: Border.all(
                  color: AppColors.stageAccent.withValues(alpha: 0.5),
                ),
              ),
              child: Text(
                overlayLabel!,
                style: AppTheme.mono(
                  fontSize: 11,
                  color: AppColors.stageAccent,
                ),
              ),
            ),
          ),
      ],
    );
  }
}