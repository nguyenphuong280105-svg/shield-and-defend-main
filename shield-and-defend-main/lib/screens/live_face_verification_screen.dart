import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../core/constants/live_face_config.dart';
import '../core/theme/app_colors.dart';
import '../core/theme/app_theme.dart';
import '../services/live_face_bridge.dart';
import '../widgets/responsive_page.dart';
import '../widgets/status_badge.dart';
import '../widgets/surface_card.dart';

class LiveFaceVerificationScreen extends StatefulWidget {
  const LiveFaceVerificationScreen({super.key, required this.isActive});

  final bool isActive;

  @override
  State<LiveFaceVerificationScreen> createState() =>
      _LiveFaceVerificationScreenState();
}

class _LiveFaceVerificationScreenState extends State<LiveFaceVerificationScreen>
    with WidgetsBindingObserver {
  late final LiveFaceController _controller;

  LiveFaceStatus _status = const LiveFaceStatus();
  LiveFaceError? _error;

  bool _consented = false;
  bool _starting = false;
  Uint8List? _capturedBytes;
  bool _capturedQualityOk = false;
  bool _confirmed = false;

  bool get _canConfirm =>
      _status.allPassed && _capturedQualityOk && _capturedBytes != null;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _controller = LiveFaceController(
      onStatus: (LiveFaceStatus status) {
        if (!mounted) {
          return;
        }
        setState(() {
          _status = status;
          if (status.running) {
            _starting = false;
            _error = null;
          }
        });
      },
      onError: (LiveFaceError error) {
        if (!mounted) {
          return;
        }
        setState(() {
          _starting = false;
          _status = const LiveFaceStatus();
          _error = error;
        });
      },
    );
  }

  @override
  void didUpdateWidget(covariant LiveFaceVerificationScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.isActive && !widget.isActive) {
      _stopCamera();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.inactive ||
        state == AppLifecycleState.paused ||
        state == AppLifecycleState.detached) {
      _stopCamera();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _controller.stop();
    _controller.dispose();
    super.dispose();
  }

  Future<void> _grantConsentAndStart() async {
    if (_starting) {
      return;
    }
    setState(() {
      _consented = true;
      _starting = true;
      _error = null;
      _confirmed = false;
      _capturedBytes = null;
      _capturedQualityOk = false;
    });

    // Wait one frame so HtmlElementView mounts and attaches its DOM stage.
    await Future<void>.delayed(const Duration(milliseconds: 60));
    if (!mounted || !widget.isActive) {
      return;
    }
    await _controller.start();
    if (mounted) {
      setState(() => _starting = false);
    }
  }

  void _stopCamera() {
    _controller.stop();
    if (!mounted) {
      return;
    }
    setState(() {
      _starting = false;
      _status = const LiveFaceStatus();
    });
  }

  Future<void> _switchCamera(String? deviceId) async {
    if (deviceId == null || deviceId.isEmpty || _starting) {
      return;
    }
    setState(() {
      _starting = true;
      _error = null;
      _capturedBytes = null;
      _capturedQualityOk = false;
      _confirmed = false;
    });
    await _controller.switchCamera(deviceId);
    if (mounted) {
      setState(() => _starting = false);
    }
  }

  void _capturePhoto() {
    if (!_status.running) {
      return;
    }
    final Uint8List? bytes = _controller.captureSnapshotBytes();
    if (bytes == null) {
      _showMessage('Chưa lấy được khung hình từ camera.');
      return;
    }
    setState(() {
      _capturedBytes = bytes;
      _capturedQualityOk = _status.allPassed;
      _confirmed = false;
    });
  }

  void _confirmPhoto() {
    if (!_canConfirm) {
      _showMessage(
        'Chụp ảnh khi các tiêu chí đạt, rồi xác nhận khi kiểm tra vẫn đạt.',
      );
      return;
    }

    setState(() => _confirmed = true);
    _showMessage(
      'Ảnh đạt tiêu chí chất lượng; đây không phải xác thực danh tính.',
    );
  }

  void _showMessage(String message) {
    if (!mounted) {
      return;
    }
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
          maxWidth: 1100,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(20, 14, 20, 32),
            children: <Widget>[
              _buildHeader(),
              const SizedBox(height: 16),
              if (_error != null) ...<Widget>[
                _buildErrorBanner(_error!),
                const SizedBox(height: 14),
              ],
              LayoutBuilder(
                builder: (BuildContext context, BoxConstraints constraints) {
                  if (constraints.maxWidth >= 860) {
                    return Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Expanded(
                          flex: 7,
                          child: Column(
                            children: <Widget>[
                              _buildCameraStage(),
                              const SizedBox(height: 12),
                              _buildCameraToolbar(),
                            ],
                          ),
                        ),
                        const SizedBox(width: 16),
                        Expanded(
                          flex: 5,
                          child: Column(
                            children: <Widget>[
                              _buildStatusCard(),
                              const SizedBox(height: 12),
                              _buildQualityCard(),
                              const SizedBox(height: 12),
                              _buildActionsCard(_canConfirm),
                              if (_capturedBytes != null) ...<Widget>[
                                const SizedBox(height: 12),
                                _buildSnapshotPreview(),
                              ],
                            ],
                          ),
                        ),
                      ],
                    );
                  }

                  return Column(
                    children: <Widget>[
                      _buildCameraStage(),
                      const SizedBox(height: 10),
                      _buildCameraToolbar(),
                      const SizedBox(height: 12),
                      _buildStatusCard(),
                      const SizedBox(height: 12),
                      _buildQualityCard(),
                      const SizedBox(height: 12),
                      _buildActionsCard(_canConfirm),
                      if (_capturedBytes != null) ...<Widget>[
                        const SizedBox(height: 12),
                        _buildSnapshotPreview(),
                      ],
                    ],
                  );
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildHeader() {
    return Wrap(
      alignment: WrapAlignment.spaceBetween,
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: 12,
      runSpacing: 8,
      children: <Widget>[
        Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: AppColors.primaryAccent.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(13),
                border: Border.all(
                  color: AppColors.primaryAccent.withValues(alpha: 0.35),
                ),
              ),
              child: const Icon(
                Icons.center_focus_strong_rounded,
                color: AppColors.primaryAccent,
                size: 22,
              ),
            ),
            const SizedBox(width: 12),
            Flexible(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Text(
                    'Xác thực trực tiếp',
                    style: Theme.of(context).textTheme.titleLarge,
                  ),
                  const SizedBox(height: 2),
                  const Text(
                    'MediaPipe + Three.js 3D Point Cloud · Chạy trên trình duyệt',
                    style: TextStyle(
                      fontSize: 11.5,
                      color: AppColors.textSecondary,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
        Wrap(
          spacing: 8,
          runSpacing: 6,
          children: <Widget>[
            StatusBadge(
              label: _status.running ? 'LIVE' : 'CHỜ CAMERA',
              tone: _status.running ? StatusTone.danger : StatusTone.neutral,
              icon: Icons.fiber_manual_record_rounded,
            ),
            StatusBadge(
              label:
                  'FPS ${_status.running ? _status.fps.toStringAsFixed(1) : '--'}',
              tone: StatusTone.info,
              icon: Icons.speed_rounded,
            ),
            if (_status.running && _status.activePointCount > 0)
              StatusBadge(
                label: '${_status.activePointCount} điểm 3D',
                tone: StatusTone.success,
                icon: Icons.blur_on_rounded,
              ),
          ],
        ),
      ],
    );
  }

  Widget _buildErrorBanner(LiveFaceError error) {
    return SurfaceCard(
      padding: const EdgeInsets.all(14),
      borderColor: AppColors.statusDanger.withValues(alpha: 0.5),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          const Icon(
            Icons.error_outline_rounded,
            color: AppColors.statusDanger,
            size: 22,
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(
                  error.type == 'permission_denied'
                      ? 'Quyền camera bị từ chối'
                      : (error.type == 'no_camera'
                            ? 'Không có camera khả dụng'
                            : (error.type == 'model_error'
                                  ? 'Lỗi tải mô hình MediaPipe'
                                  : 'Lỗi camera')),
                  style: const TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w700,
                    color: AppColors.statusDanger,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  error.message,
                  style: const TextStyle(
                    fontSize: 12,
                    height: 1.4,
                    color: AppColors.textSecondary,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 10),
          TextButton(
            onPressed: _starting ? null : _grantConsentAndStart,
            child: const Text('Thử lại'),
          ),
        ],
      ),
    );
  }

  Widget _buildCameraStage() {
    return SurfaceCard(
      padding: const EdgeInsets.all(10),
      borderColor:
          (_status.allPassed
                  ? AppColors.statusSuccess
                  : AppColors.primaryAccent)
              .withValues(alpha: 0.35),
      child: AspectRatio(
        aspectRatio: 4 / 3,
        child: ClipRRect(
          borderRadius: BorderRadius.circular(14),
          child: Stack(
            fit: StackFit.expand,
            children: <Widget>[
              _controller.buildCameraView(),
              if (!_consented || (!_status.running && !_starting))
                Container(
                  color: AppColors.backgroundPrimary.withValues(alpha: 0.9),
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.all(14),
                    child: Center(
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 400),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: <Widget>[
                            Container(
                              width: 56,
                              height: 56,
                              decoration: BoxDecoration(
                                color: AppColors.primaryAccent.withValues(
                                  alpha: 0.14,
                                ),
                                shape: BoxShape.circle,
                                border: Border.all(
                                  color: AppColors.primaryAccent.withValues(
                                    alpha: 0.4,
                                  ),
                                ),
                              ),
                              child: const Icon(
                                Icons.videocam_rounded,
                                color: AppColors.primaryAccent,
                                size: 28,
                              ),
                            ),
                            const SizedBox(height: 14),
                            const Text(
                              'Đồng ý bật camera trước khi bắt đầu',
                              textAlign: TextAlign.center,
                              style: TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.w700,
                                color: AppColors.textPrimary,
                              ),
                            ),
                            const SizedBox(height: 8),
                            const Text(
                              'Camera và mô hình MediaPipe Face Landmarker chạy hoàn '
                              'toàn trên trình duyệt của bạn. Video không được gửi '
                              'lên máy chủ và tự tắt khi bạn rời trang.',
                              textAlign: TextAlign.center,
                              style: TextStyle(
                                fontSize: 12,
                                height: 1.5,
                                color: AppColors.textSecondary,
                              ),
                            ),
                            const SizedBox(height: 18),
                            FilledButton.icon(
                              onPressed: _starting
                                  ? null
                                  : _grantConsentAndStart,
                              icon: const Icon(
                                Icons.play_arrow_rounded,
                                size: 20,
                              ),
                              label: const Text('Tôi đồng ý, bật camera'),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              if (_starting)
                Container(
                  color: AppColors.backgroundPrimary.withValues(alpha: 0.78),
                  child: const Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        CircularProgressIndicator(
                          color: AppColors.primaryAccent,
                        ),
                        SizedBox(height: 14),
                        Text(
                          'Đang tải mô hình MediaPipe & mở camera...',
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
              if (_status.running) ...<Widget>[
                Positioned(
                  left: 12,
                  top: 12,
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 5,
                    ),
                    decoration: BoxDecoration(
                      color: AppColors.backgroundPrimary.withValues(alpha: 0.8),
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(
                        color: AppColors.statusDanger.withValues(alpha: 0.5),
                      ),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        const Icon(
                          Icons.fiber_manual_record_rounded,
                          size: 10,
                          color: AppColors.statusDanger,
                        ),
                        const SizedBox(width: 6),
                        Text(
                          'LIVE',
                          style: AppTheme.mono(
                            fontSize: 10.5,
                            fontWeight: FontWeight.w700,
                            color: AppColors.textPrimary,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                Positioned(
                  right: 12,
                  top: 12,
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 5,
                    ),
                    decoration: BoxDecoration(
                      color: AppColors.backgroundPrimary.withValues(alpha: 0.8),
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(color: AppColors.borderSubtle),
                    ),
                    child: Text(
                      'FPS ${_status.fps.toStringAsFixed(1)}',
                      style: AppTheme.mono(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w700,
                        color: AppColors.primaryAccent,
                      ),
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildCameraToolbar() {
    final List<LiveFaceCameraInfo> cameras = _status.cameras;
    final String? currentId =
        cameras.any(
          (LiveFaceCameraInfo c) => c.deviceId == _status.selectedDeviceId,
        )
        ? _status.selectedDeviceId
        : (cameras.isNotEmpty ? cameras.first.deviceId : null);

    return SurfaceCard(
      padding: const EdgeInsets.all(14),
      child: Wrap(
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 12,
        runSpacing: 10,
        children: <Widget>[
          SizedBox(
            width: 280,
            child: DropdownButtonFormField<String>(
              key: ValueKey<String?>(currentId),
              initialValue: currentId,
              isExpanded: true,
              decoration: const InputDecoration(
                labelText: 'Chọn camera',
                prefixIcon: Icon(Icons.videocam_outlined, size: 19),
                contentPadding: EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 10,
                ),
              ),
              hint: const Text(
                kIsWeb ? 'Bật camera để liệt kê thiết bị' : 'Camera mặc định',
                overflow: TextOverflow.ellipsis,
              ),
              items: cameras
                  .map(
                    (LiveFaceCameraInfo cam) => DropdownMenuItem<String>(
                      value: cam.deviceId,
                      child: Text(
                        cam.label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 12.5),
                      ),
                    ),
                  )
                  .toList(growable: false),
              onChanged: _status.running && !_starting ? _switchCamera : null,
            ),
          ),
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 10,
            runSpacing: 6,
            children: <Widget>[
              OutlinedButton.icon(
                onPressed: _status.running
                    ? () => _controller
                        .setShowOriginalVideo(!_status.showOriginalVideo)
                    : null,
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(0, 38),
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                ),
                icon: Icon(
                  _status.showOriginalVideo
                      ? Icons.brightness_6_rounded
                      : Icons.visibility_outlined,
                  size: 16,
                ),
                label: Text(
                  _status.showOriginalVideo
                      ? 'Làm tối nền 80%'
                      : 'Xem video gốc',
                  style: const TextStyle(fontSize: 12),
                ),
              ),
              Row(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  const Text(
                    'Lật gương',
                    style: TextStyle(
                      fontSize: 12,
                      color: AppColors.textSecondary,
                    ),
                  ),
                  const SizedBox(width: 4),
                  Switch.adaptive(
                    value: _status.mirrored,
                    activeThumbColor: AppColors.primaryAccent,
                    onChanged: _status.running
                        ? (bool value) => _controller.setMirrored(value)
                        : null,
                  ),
                ],
              ),
              if (_status.running)
                TextButton.icon(
                  onPressed: _stopCamera,
                  icon: const Icon(Icons.videocam_off_outlined, size: 17),
                  label: const Text('Tắt camera'),
                ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildStatusCard() {
    final bool ok = _status.allPassed;
    return SurfaceCard(
      padding: const EdgeInsets.all(16),
      borderColor: (ok ? AppColors.statusSuccess : AppColors.borderSubtle)
          .withValues(alpha: ok ? 0.45 : 1),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              const Expanded(
                child: Text(
                  'Trạng thái khung hình',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: AppColors.textPrimary,
                  ),
                ),
              ),
              StatusBadge(
                label: !_status.running
                    ? 'CHƯA BẬT'
                    : (ok ? 'ĐẠT CHẤT LƯỢNG' : 'ĐANG CĂN CHỈNH'),
                tone: !_status.running
                    ? StatusTone.neutral
                    : (ok ? StatusTone.success : StatusTone.warning),
                compact: true,
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            !_status.running
                ? 'Bấm "Tôi đồng ý, bật camera" để khởi chạy MediaPipe Face Landmarker.'
                : (ok
                      ? 'Tất cả điều kiện chất lượng khung hình đều đạt. Bạn có thể chụp và xác nhận ảnh.'
                      : 'Giữ khuôn mặt ở giữa khung, đủ sáng và nhìn thẳng để các tiêu chí chuyển xanh.'),
            style: const TextStyle(
              fontSize: 12,
              height: 1.45,
              color: AppColors.textSecondary,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildQualityCard() {
    return SurfaceCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          const Text(
            'Kiểm tra chất lượng (thời gian thực)',
            style: TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w700,
              color: AppColors.textPrimary,
            ),
          ),
          const SizedBox(height: 12),
          _QualityRow(
            label: 'Đúng 1 khuôn mặt',
            ok: _status.faceCountOk,
            detail: _status.running
                ? '${_status.faceCountHint} (${_status.faceCount})'
                : 'Chờ camera',
          ),
          _QualityRow(
            label: 'Độ sáng đạt',
            ok: _status.brightnessOk,
            detail: _status.running
                ? '${_status.brightnessHint} (${_status.brightness.toStringAsFixed(0)} / '
                      '${LiveFaceConfig.minBrightness.toInt()}–${LiveFaceConfig.maxBrightness.toInt()})'
                : 'Chờ camera',
          ),
          _QualityRow(
            label: 'Độ nét đạt',
            ok: _status.sharpnessOk,
            detail: _status.running
                ? '${_status.sharpnessHint} (${_status.sharpness.toStringAsFixed(0)} ≥ '
                      '${LiveFaceConfig.minSharpness.toInt()})'
                : 'Chờ camera',
          ),
          _QualityRow(
            label: 'Vị trí & khoảng cách',
            ok: _status.positionOk,
            detail: _status.running ? _status.positionHint : 'Chờ camera',
          ),
          const SizedBox(height: 6),
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: AppColors.backgroundPrimary.withValues(alpha: 0.6),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: AppColors.borderSubtle),
            ),
            child: const Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Icon(
                  Icons.info_outline_rounded,
                  size: 15,
                  color: AppColors.primaryAccent,
                ),
                SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Không suy đoán che khuất từ số điểm landmark vì mô hình vẫn '
                    'ước lượng điểm khi mặt bị che. Không gửi video lên server; '
                    'lưới mặt chỉ hỗ trợ chất lượng ảnh, không chống giả mạo.',
                    style: TextStyle(
                      fontSize: 10.5,
                      height: 1.4,
                      color: AppColors.textMuted,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildActionsCard(bool canConfirm) {
    return SurfaceCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _status.running ? _capturePhoto : null,
                  icon: const Icon(Icons.camera_alt_outlined, size: 18),
                  label: const Text('Chụp ảnh'),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: FilledButton.icon(
                  onPressed: canConfirm ? _confirmPhoto : null,
                  style: FilledButton.styleFrom(
                    backgroundColor: AppColors.statusSuccess,
                    foregroundColor: AppColors.inkOnAccent,
                  ),
                  icon: const Icon(
                    Icons.check_circle_outline_rounded,
                    size: 18,
                  ),
                  label: const Text('Xác nhận ảnh'),
                ),
              ),
            ],
          ),
          if (!canConfirm) ...<Widget>[
            const SizedBox(height: 8),
            const Text(
              'Chụp ảnh trước; xác nhận chỉ mở khi ảnh đã chụp và 4 mục kiểm tra vẫn đạt.',
              style: TextStyle(fontSize: 11, color: AppColors.textMuted),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildSnapshotPreview() {
    return SurfaceCard(
      padding: const EdgeInsets.all(14),
      borderColor:
          (_confirmed ? AppColors.statusSuccess : AppColors.primaryAccent)
              .withValues(alpha: 0.4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Expanded(
                child: Text(
                  _confirmed
                      ? 'Ảnh được xác nhận về chất lượng'
                      : 'Ảnh vừa chụp',
                  style: const TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w700,
                    color: AppColors.textPrimary,
                  ),
                ),
              ),
              StatusBadge(
                label: _confirmed
                    ? 'ĐẠT CHẤT LƯỢNG'
                    : (_capturedQualityOk ? 'ĐỦ ĐIỀU KIỆN' : 'CHƯA ĐẠT'),
                tone: _capturedQualityOk
                    ? StatusTone.success
                    : StatusTone.warning,
                compact: true,
              ),
            ],
          ),
          const SizedBox(height: 10),
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: AspectRatio(
              aspectRatio: 4 / 3,
              child: Image.memory(_capturedBytes!, fit: BoxFit.cover),
            ),
          ),
          if (_confirmed) ...<Widget>[
            const SizedBox(height: 10),
            const Text(
              'Chỉ xác nhận chất lượng khung hình; không kiểm tra danh tính, '
              'liveness hoặc chống giả mạo.',
              style: TextStyle(fontSize: 11, color: AppColors.statusWarning),
            ),
          ],
        ],
      ),
    );
  }
}

class _QualityRow extends StatelessWidget {
  const _QualityRow({
    required this.label,
    required this.ok,
    required this.detail,
  });

  final String label;
  final bool ok;
  final String detail;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Padding(
            padding: const EdgeInsets.only(top: 1),
            child: Icon(
              ok
                  ? Icons.check_circle_rounded
                  : Icons.radio_button_unchecked_rounded,
              size: 16,
              color: ok ? AppColors.statusSuccess : AppColors.textMuted,
            ),
          ),
          const SizedBox(width: 9),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(
                  label,
                  style: const TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w600,
                    color: AppColors.textPrimary,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  detail,
                  style: TextStyle(
                    fontSize: 11,
                    color: ok
                        ? AppColors.statusSuccess
                        : AppColors.textSecondary,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
