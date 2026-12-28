import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:permission_handler/permission_handler.dart';

import '../core/theme/app_colors.dart';
import '../models/audit_log_item.dart';
import '../models/image_check_result.dart';
import '../services/audit_store.dart';
import '../widgets/dashed_border.dart';
import '../widgets/face_mesh_overlay.dart';
import '../widgets/responsive_page.dart';
import '../widgets/score_bar.dart';
import '../widgets/status_badge.dart';
import '../widgets/surface_card.dart';
import 'verification_result_screen.dart';

class ImageVerificationScreen extends StatefulWidget {
  const ImageVerificationScreen({super.key});

  @override
  State<ImageVerificationScreen> createState() =>
      _ImageVerificationScreenState();
}

class _ImageVerificationScreenState extends State<ImageVerificationScreen> {
  final ImagePicker _picker = ImagePicker();
  XFile? _image;
  Uint8List? _imageBytes;
  ImageCheckResult? _result;
  AuditLogItem? _savedAuditItem;
  bool _processing = false;

  Future<void> _pickImage(ImageSource source) async {
    if (!kIsWeb && source == ImageSource.camera) {
      final PermissionStatus permission = await Permission.camera.request();
      if (!permission.isGranted) {
        _showMessage('Cần quyền camera để chụp ảnh.');
        return;
      }
    }

    try {
      final XFile? image = await _picker.pickImage(
        source: source,
        maxWidth: 2048,
        imageQuality: 90,
      );
      if (image == null) {
        return;
      }
      final Uint8List bytes = await image.readAsBytes();
      if (!mounted) {
        return;
      }
      setState(() {
        _image = image;
        _imageBytes = bytes;
        _result = null;
        _savedAuditItem = null;
      });
    } catch (error) {
      if (mounted) {
        _showMessage('Không thể mở ảnh/camera: $error');
      }
    }
  }

  Future<void> _analyze() async {
    final XFile? image = _image;
    final Uint8List? bytes = _imageBytes;
    if (image == null || bytes == null || _processing) {
      return;
    }

    setState(() => _processing = true);
    await Future<void>.delayed(const Duration(milliseconds: 650));
    if (!mounted) {
      return;
    }

    final Digest digest = sha256.convert(bytes);
    final double riskScore = (18 + digest.bytes.first % 73).toDouble();
    final ImageCheckResult result = ImageCheckResult(
      fileName: image.name.isEmpty ? 'selected-image.png' : image.name,
      riskScore: riskScore,
      verdict: riskScore >= 60 ? 'Cần xem xét (Deepfake Demo)' : 'Tín hiệu rủi ro thấp',
      hashId: '0x$digest',
      createdAt: DateTime.now(),
    );
    AuditStore.instance.addImageCheck(result);
    setState(() {
      _result = result;
      _savedAuditItem = AuditStore.instance.items.first;
      _processing = false;
    });
  }

  void _openDetail() {
    final ImageCheckResult? result = _result;
    if (result == null) {
      return;
    }
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext context) => VerificationResultScreen(
          imageCheck: result,
          auditItem: _savedAuditItem,
        ),
      ),
    );
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: ResponsiveCenter(
          maxWidth: 1060,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(20, 18, 20, 32),
            children: <Widget>[
              Row(
                children: <Widget>[
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Text(
                          'Xác thực ảnh',
                          style: Theme.of(context).textTheme.headlineSmall,
                        ),
                        const SizedBox(height: 4),
                        const Text(
                          'Tải ảnh lên hoặc chụp ảnh để kiểm tra chất lượng & đánh giá rủi ro.',
                          style: TextStyle(color: AppColors.textSecondary),
                        ),
                      ],
                    ),
                  ),
                  const StatusBadge(
                    label: 'DEMO',
                    tone: StatusTone.warning,
                    icon: Icons.science_outlined,
                  ),
                ],
              ),
              const SizedBox(height: 18),
              LayoutBuilder(
                builder: (BuildContext context, BoxConstraints constraints) {
                  if (constraints.maxWidth >= 900) {
                    return Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Expanded(flex: 4, child: _buildUploadCard()),
                        const SizedBox(width: 14),
                        Expanded(flex: 4, child: _buildPreviewCard()),
                        const SizedBox(width: 14),
                        Expanded(flex: 4, child: _buildQualityAndActionCard()),
                      ],
                    );
                  }
                  return Column(
                    children: <Widget>[
                      _buildUploadCard(),
                      const SizedBox(height: 14),
                      _buildPreviewCard(),
                      const SizedBox(height: 14),
                      _buildQualityAndActionCard(),
                    ],
                  );
                },
              ),
              if (_result != null) ...<Widget>[
                const SizedBox(height: 16),
                _buildResultCard(_result!),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildUploadCard() {
    return SurfaceCard(
      padding: const EdgeInsets.all(16),
      child: DashedBorder(
        color: AppColors.borderSubtle,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 28),
          child: Column(
            children: <Widget>[
              Container(
                width: 54,
                height: 54,
                decoration: BoxDecoration(
                  color: AppColors.secondaryAccent.withValues(alpha: 0.14),
                  shape: BoxShape.circle,
                ),
                child: const Icon(
                  Icons.add_photo_alternate_outlined,
                  color: AppColors.secondaryAccent,
                  size: 26,
                ),
              ),
              const SizedBox(height: 12),
              const Text(
                'Chọn ảnh chân dung từ máy',
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 13.5,
                  fontWeight: FontWeight.w600,
                  color: AppColors.textPrimary,
                ),
              ),
              const SizedBox(height: 4),
              const Text(
                'Hỗ trợ JPG · PNG · WebP',
                style: TextStyle(fontSize: 11, color: AppColors.textMuted),
              ),
              const SizedBox(height: 16),
              FilledButton.tonalIcon(
                onPressed: _processing
                    ? null
                    : () => _pickImage(ImageSource.gallery),
                icon: const Icon(Icons.folder_open_rounded, size: 18),
                label: const Text('Chọn ảnh từ máy'),
              ),
              const SizedBox(height: 8),
              OutlinedButton.icon(
                onPressed: _processing
                    ? null
                    : () => _pickImage(ImageSource.camera),
                icon: const Icon(Icons.photo_camera_outlined, size: 18),
                label: const Text('Chụp ảnh'),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildPreviewCard() {
    final Uint8List? bytes = _imageBytes;
    return SurfaceCard(
      padding: const EdgeInsets.all(14),
      child: AspectRatio(
        aspectRatio: 4 / 5,
        child: ClipRRect(
          borderRadius: BorderRadius.circular(14),
          child: Stack(
            fit: StackFit.expand,
            children: <Widget>[
              if (bytes != null)
                Image.memory(bytes, fit: BoxFit.cover)
              else
                Container(
                  color: AppColors.backgroundPrimary,
                  child: const Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: <Widget>[
                      Icon(
                        Icons.face_retouching_natural_outlined,
                        size: 42,
                        color: AppColors.textMuted,
                      ),
                      SizedBox(height: 10),
                      Text(
                        'Chưa có ảnh được chọn',
                        style: TextStyle(
                          fontSize: 12.5,
                          color: AppColors.textSecondary,
                        ),
                      ),
                    ],
                  ),
                ),
              FaceMeshOverlay(active: bytes != null),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildQualityAndActionCard() {
    final bool hasImage = _imageBytes != null;
    return SurfaceCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          QualityChecklistCard(
            title: 'Kiểm tra ảnh',
            ready: hasImage,
            isDemo: true,
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: _processing
                ? null
                : () => _pickImage(ImageSource.gallery),
            icon: const Icon(Icons.refresh_rounded, size: 18),
            label: const Text('Chọn lại'),
          ),
          const SizedBox(height: 10),
          FilledButton.icon(
            onPressed: !hasImage || _processing ? null : _analyze,
            style: FilledButton.styleFrom(
              backgroundColor: AppColors.secondaryAccent,
              foregroundColor: AppColors.textPrimary,
            ),
            icon: _processing
                ? const SizedBox(
                    width: 17,
                    height: 17,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: AppColors.textPrimary,
                    ),
                  )
                : const Icon(Icons.verified_outlined, size: 19),
            label: Text(_processing ? 'Đang phân tích...' : 'Xác nhận ảnh'),
          ),
        ],
      ),
    );
  }

  Widget _buildResultCard(ImageCheckResult result) {
    final bool highRisk = result.riskScore >= 60;
    return SurfaceCard(
      padding: const EdgeInsets.all(18),
      borderColor: (highRisk ? AppColors.statusDanger : AppColors.statusSuccess)
          .withValues(alpha: 0.35),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Expanded(
                child: Text(
                  'Kết quả phân tích · ${result.fileName}',
                  style: const TextStyle(
                    fontSize: 14.5,
                    fontWeight: FontWeight.w700,
                    color: AppColors.textPrimary,
                  ),
                ),
              ),
              StatusBadge(
                label: highRisk ? 'CẦN XEM XÉT' : 'AN TOÀN (DEMO)',
                tone: highRisk ? StatusTone.danger : StatusTone.success,
              ),
            ],
          ),
          const SizedBox(height: 12),
          ScoreBar(
            label: 'Điểm rủi ro (Demo)',
            value: (result.riskScore / 100).clamp(0, 1),
            color: highRisk ? AppColors.statusDanger : AppColors.statusSuccess,
          ),
          const SizedBox(height: 14),
          OutlinedButton.icon(
            onPressed: _openDetail,
            icon: const Icon(Icons.analytics_outlined, size: 18),
            label: const Text('Xem chi tiết sự kiện & điểm rủi ro'),
          ),
        ],
      ),
    );
  }
}
