import 'dart:async';
import 'dart:io';

import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import 'package:permission_handler/permission_handler.dart';

import '../core/theme/app_colors.dart';
import '../core/theme/app_theme.dart';
import '../core/utils/challenge_code.dart';
import '../core/utils/formatters.dart';
import '../models/verification_result.dart';
import '../services/api_service.dart';
import '../services/audit_store.dart';
import '../services/camera_service.dart';
import '../widgets/ekyc_scanner_overlay.dart';
import '../widgets/status_badge.dart';
import '../widgets/surface_card.dart';
import 'verification_result_screen.dart';

enum _FlowState { idle, initializing, recording, analyzing }

class DefendEkycScreen extends StatefulWidget {
  const DefendEkycScreen({super.key, required this.isActive});

  final bool isActive;

  @override
  State<DefendEkycScreen> createState() => _DefendEkycScreenState();
}

class _DefendEkycScreenState extends State<DefendEkycScreen>
    with WidgetsBindingObserver {
  final CameraService _camera = CameraService();

  _FlowState _flow = _FlowState.idle;
  ScannerPhase _phase = ScannerPhase.idle;
  String _challenge = ChallengeCode.generate();
  String _status = 'Camera sẽ khởi động khi bạn bắt đầu.';
  double _progress = 0;
  int _secondsLeft = 5;
  bool _cameraReady = false;
  bool _simulated = false;
  int _session = 0;

  bool get _busy => _flow != _FlowState.idle;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didUpdateWidget(covariant DefendEkycScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.isActive && !widget.isActive) {
      _cancelActiveSession();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.inactive ||
        state == AppLifecycleState.paused ||
        state == AppLifecycleState.detached) {
      _cancelActiveSession();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _session++;
    _camera.dispose();
    super.dispose();
  }

  Future<void> _cancelActiveSession() async {
    _session++;
    if (_camera.isRecording) {
      await _camera.stopRecording();
    }
    await _camera.dispose();
    if (!mounted) {
      return;
    }
    setState(() {
      _flow = _FlowState.idle;
      _phase = ScannerPhase.idle;
      _status = 'Camera sẽ khởi động khi bạn bắt đầu.';
      _progress = 0;
      _secondsLeft = 5;
      _cameraReady = false;
      _simulated = false;
    });
  }

  Future<void> _handlePrimaryAction() async {
    if (_busy) {
      return;
    }
    if (_camera.isReady) {
      await _runCountdown(simulated: false);
      return;
    }
    await _prepareAndStart();
  }

  Future<void> _prepareAndStart() async {
    setState(() {
      _flow = _FlowState.initializing;
      _phase = ScannerPhase.scanning;
      _status = 'Đang khởi động camera và kiểm tra quyền...';
      _progress = 0;
    });

    final CameraController? controller = await _camera.initialize();
    if (!mounted) {
      return;
    }

    if (controller == null) {
      if (_camera.permissionDenied) {
        setState(() {
          _flow = _FlowState.idle;
          _phase = ScannerPhase.warning;
          _status = 'Cần quyền camera để thực hiện xác thực eKYC.';
        });
        await _showPermissionDialog(
          permanentlyDenied: _camera.permissionPermanentlyDenied,
        );
        return;
      }

      setState(() {
        _simulated = true;
        _cameraReady = false;
      });
      _showMessage(
        'Không thể truy cập camera. Chuyển sang chế độ mô phỏng để tiếp tục.',
      );
      await _runCountdown(simulated: true);
      return;
    }

    setState(() {
      _cameraReady = true;
      _simulated = false;
      _phase = ScannerPhase.ready;
      _status = 'Camera sẵn sàng. Bắt đầu ghi 5 giây.';
      _flow = _FlowState.idle;
    });

    await _runCountdown(simulated: false);
  }

  Future<void> _runCountdown({required bool simulated}) async {
    final int token = ++_session;
    if (!mounted) {
      return;
    }

    setState(() {
      _flow = _FlowState.recording;
      _phase = ScannerPhase.scanning;
      _progress = 0;
      _secondsLeft = 5;
      _simulated = simulated;
      _status = simulated
          ? 'Đang mô phỏng ghi video + âm thanh trong 5 giây...'
          : 'Đang quay video và ghi âm micro...';
    });

    if (!simulated) {
      await _camera.startRecording();
      if (!mounted || token != _session) {
        return;
      }
      if (!_camera.isRecording) {
        setState(() {
          _simulated = true;
          _status = 'Không ghi được video. Đang mô phỏng phiên eKYC...';
        });
      }
    }

    final DateTime started = DateTime.now();
    while (mounted && token == _session) {
      await Future<void>.delayed(const Duration(milliseconds: 100));
      if (!mounted || token != _session) {
        return;
      }
      final int elapsed = DateTime.now().difference(started).inMilliseconds;
      setState(() {
        _progress = (elapsed / 5000).clamp(0.0, 1.0);
        _secondsLeft = ((5000 - elapsed) / 1000).ceil().clamp(0, 5);
      });
      if (elapsed >= 5000) {
        break;
      }
    }

    if (!mounted || token != _session) {
      return;
    }

    XFile? video;
    if (!simulated) {
      video = await _camera.stopRecording();
      if (video == null && mounted) {
        _showMessage(
          'Không thể hoàn tất video. Dùng dữ liệu mô phỏng để phân tích.',
        );
      }
    }

    if (!mounted || token != _session) {
      return;
    }

    setState(() {
      _flow = _FlowState.analyzing;
      _phase = ScannerPhase.scanning;
      _progress = 1;
      _status = 'Đang phân tích rPPG, A/V Sync và nguồn camera...';
    });

    try {
      final VerificationResult result = await ApiService.instance.verifyVideo(
        video: video == null ? null : File(video.path),
        challengeCode: _challenge,
        deviceInfo: ApiService.instance.deviceInfo,
      );
      if (!mounted || token != _session) {
        return;
      }
      AuditStore.instance.addVerification(result);
      setState(() {
        _flow = _FlowState.idle;
        _phase = ScannerPhase.ready;
        _progress = 1;
        _status = result.isPass
            ? 'Xác thực hoàn tất. Kết quả hợp lệ.'
            : 'Xác thực hoàn tất. Phát hiện dấu hiệu giả mạo.';
      });
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (BuildContext context) =>
              VerificationResultScreen(verification: result),
        ),
      );
    } catch (error) {
      if (!mounted) {
        return;
      }
      setState(() {
        _flow = _FlowState.idle;
        _phase = ScannerPhase.warning;
        _status = 'Phân tích thất bại. Vui lòng thử lại.';
      });
      _showMessage('Phân tích eKYC thất bại: $error');
    }
  }

  Future<void> _showPermissionDialog({required bool permanentlyDenied}) async {
    await showDialog<void>(
      context: context,
      builder: (BuildContext context) => AlertDialog(
        title: const Text('Cần quyền camera & micro'),
        content: Text(
          permanentlyDenied
              ? 'Quyền camera đã bị từ chối vĩnh viễn. Vui lòng mở Cài đặt '
                  'ứng dụng và bật quyền Camera, Microphone để xác thực eKYC.'
              : 'Ứng dụng cần Camera và Microphone để quay video liveness và '
                  'đồng bộ khẩu hình – âm thanh. Vui lòng cấp quyền để tiếp tục.',
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('Để sau'),
          ),
          FilledButton(
            onPressed: () {
              Navigator.of(context).pop();
              if (permanentlyDenied) {
                openAppSettings();
              } else {
                _prepareAndStart();
              }
            },
            child: Text(permanentlyDenied ? 'Mở cài đặt' : 'Thử lại'),
          ),
        ],
      ),
    );
  }

  void _regenerateChallenge() {
    if (_busy) {
      return;
    }
    setState(() => _challenge = ChallengeCode.generate());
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
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 32),
          children: <Widget>[
            Row(
              children: <Widget>[
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    color: AppColors.secondaryAccent.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(13),
                    border: Border.all(
                      color: AppColors.secondaryAccent.withValues(alpha: 0.3),
                    ),
                  ),
                  child: const Icon(
                    Icons.face_retouching_natural_rounded,
                    color: AppColors.secondaryAccent,
                    size: 22,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(
                        'Xác thực danh tính',
                        style: Theme.of(context).textTheme.titleLarge,
                      ),
                      const SizedBox(height: 2),
                      const Text(
                        'eKYC · Kiểm tra người thật',
                        style: TextStyle(
                          fontSize: 12.5,
                          color: AppColors.textSecondary,
                        ),
                      ),
                    ],
                  ),
                ),
                const StatusBadge(
                  label: 'Trực tiếp',
                  tone: StatusTone.danger,
                  icon: Icons.fiber_manual_record_rounded,
                ),
              ],
            ),
            const SizedBox(height: 16),
            _buildChallengeBanner(),
            const SizedBox(height: 14),
            _buildViewfinder(),
            const SizedBox(height: 10),
            _buildTelemetry(),
            const SizedBox(height: 14),
            _buildControls(),
            const SizedBox(height: 14),
            _buildGuidance(),
          ],
        ),
      ),
    );
  }

  Widget _buildChallengeBanner() {
    return SurfaceCard(
      padding: const EdgeInsets.all(16),
      borderColor: AppColors.borderSubtle,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Container(
            width: 38,
            height: 38,
            decoration: BoxDecoration(
              color: AppColors.secondaryAccent.withValues(alpha: 0.15),
              borderRadius: BorderRadius.circular(11),
            ),
            child: const Icon(
              Icons.record_voice_over_rounded,
              color: AppColors.secondaryAccent,
              size: 20,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                const Text(
                  'Vui lòng nhìn thẳng và đọc to dãy số:',
                  style: TextStyle(
                    fontSize: 13.5,
                    color: AppColors.textSecondary,
                  ),
                ),
                const SizedBox(height: 4),
                AnimatedSwitcher(
                  duration: const Duration(milliseconds: 250),
                  child: Text(
                    formatSpacedCode(_challenge),
                    key: ValueKey<String>(_challenge),
                    style: AppTheme.mono(
                      fontSize: 30,
                      fontWeight: FontWeight.w700,
                      color: AppColors.textPrimary,
                      letterSpacing: 6,
                    ),
                  ),
                ),
                const SizedBox(height: 2),
                const Text(
                  'Hệ thống đối chiếu khẩu hình với sóng âm trong 4–5 giây.',
                  style: TextStyle(
                    fontSize: 12,
                    color: AppColors.textMuted,
                  ),
                ),
              ],
            ),
          ),
          IconButton(
            onPressed: _busy ? null : _regenerateChallenge,
            tooltip: 'Tạo mã mới',
            icon: Icon(
              Icons.refresh_rounded,
              size: 20,
              color: _busy
                  ? AppColors.textMuted
                  : AppColors.secondaryAccent,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildViewfinder() {
    return AspectRatio(
      aspectRatio: 1,
      child: EkycScannerOverlay(
        phase: _phase,
        progress: _progress,
        child: ClipOval(
          child: Stack(
            fit: StackFit.expand,
            children: <Widget>[
              _buildPreview(),
              if (_flow == _FlowState.recording)
                Positioned(
                  top: 18,
                  left: 0,
                  right: 0,
                  child: Center(
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 6,
                      ),
                      decoration: BoxDecoration(
                        color: AppColors.stageDanger.withValues(alpha: 0.92),
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: <Widget>[
                          const Icon(
                            Icons.fiber_manual_record_rounded,
                            size: 13,
                            color: Colors.white,
                          ),
                          const SizedBox(width: 6),
                          Text(
                            'REC ${_secondsLeft}s',
                            style: AppTheme.mono(
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                              color: Colors.white,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildPreview() {
    final CameraController? controller = _camera.controller;
    if (_cameraReady && controller != null && controller.value.isInitialized) {
      final Size? previewSize = controller.value.previewSize;
      final Widget preview = CameraPreview(controller);
      if (previewSize == null) {
        return preview;
      }
      return FittedBox(
        fit: BoxFit.cover,
        clipBehavior: Clip.hardEdge,
        child: SizedBox(
          width: previewSize.height,
          height: previewSize.width,
          child: preview,
        ),
      );
    }

    return Container(
      decoration: const BoxDecoration(
        gradient: RadialGradient(
          center: Alignment(0, -0.2),
          radius: 0.9,
          colors: <Color>[Color(0xFF1D2529), AppColors.stageBackground],
        ),
      ),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: <Widget>[
          Container(
            width: 78,
            height: 78,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: AppColors.stageSurface.withValues(alpha: 0.8),
              border: Border.all(
                color: AppColors.stageAccent.withValues(alpha: 0.4),
              ),
            ),
            child: Icon(
              _simulated
                  ? Icons.science_rounded
                  : Icons.face_rounded,
              color: AppColors.stageAccent,
              size: 36,
            ),
          ),
          const SizedBox(height: 14),
          Text(
            _simulated ? 'Chế độ mô phỏng camera' : 'Camera chưa hoạt động',
            style: const TextStyle(
              fontSize: 13.5,
              fontWeight: FontWeight.w600,
              color: AppColors.stageTextSecondary,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            _phase.label,
            style: TextStyle(
              fontSize: 12.5,
              color: _phase.color,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildTelemetry() {
    final bool hardware = _cameraReady && !_simulated;
    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: <Widget>[
        _TelemetryPill(
          icon: Icons.monitor_heart_outlined,
          label: _flow == _FlowState.recording
              ? 'rPPG: Đang đo...'
              : 'rPPG: Chờ tín hiệu',
          color: _flow == _FlowState.recording
              ? AppColors.primaryAccent
              : AppColors.textSecondary,
        ),
        _TelemetryPill(
          icon: Icons.mic_none_rounded,
          label: _flow == _FlowState.recording
              ? 'Đồng bộ A/V: Đang ghi'
              : 'Đồng bộ A/V: Chờ',
          color: _flow == _FlowState.recording
              ? AppColors.primaryAccent
              : AppColors.textSecondary,
        ),
        _TelemetryPill(
          icon: hardware
              ? Icons.videocam_rounded
              : Icons.videocam_off_outlined,
          label: hardware
              ? 'Camera: Phần cứng gốc'
              : (_simulated
                  ? 'Camera: Mô phỏng'
                  : 'Camera: Chưa kết nối'),
          color: hardware
              ? AppColors.statusSuccess
              : (_simulated
                  ? AppColors.statusWarning
                  : AppColors.textSecondary),
        ),
      ],
    );
  }

  Widget _buildControls() {
    final bool recording = _flow == _FlowState.recording;
    final bool analyzing = _flow == _FlowState.analyzing;
    final bool initializing = _flow == _FlowState.initializing;

    late final String label;
    if (initializing) {
      label = 'Đang khởi động camera...';
    } else if (recording) {
      label = 'Đang ghi · còn ${_secondsLeft}s';
    } else if (analyzing) {
      label = 'Đang phân tích đa lớp...';
    } else if (_cameraReady) {
      label = 'Ghi phiên eKYC mới';
    } else {
      label = 'Bắt đầu xác thực';
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          decoration: BoxDecoration(
            color: AppColors.surfaceCard,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(
              color: _phase.lightColor.withValues(alpha: 0.3),
            ),
          ),
          child: Row(
            children: <Widget>[
              Container(
                width: 9,
                height: 9,
                decoration: BoxDecoration(
                  color: _phase.lightColor,
                  shape: BoxShape.circle,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  _status,
                  style: const TextStyle(
                    fontSize: 13,
                    height: 1.4,
                    color: AppColors.textPrimary,
                  ),
                ),
              ),
              if (recording || analyzing)
                Text(
                  recording ? '${_secondsLeft}s' : '···',
                  style: AppTheme.mono(
                    fontSize: 14,
                    color: _phase.lightColor,
                    fontWeight: FontWeight.w700,
                  ),
                ),
            ],
          ),
        ),
        if (recording || analyzing) ...<Widget>[
          const SizedBox(height: 8),
          ClipRRect(
            borderRadius: BorderRadius.circular(999),
            child: LinearProgressIndicator(
              value: _progress,
              minHeight: 4,
              backgroundColor: AppColors.borderSubtle,
              valueColor: AlwaysStoppedAnimation<Color>(_phase.lightColor),
            ),
          ),
        ],
        const SizedBox(height: 14),
        FilledButton(
          onPressed: _busy ? null : _handlePrimaryAction,
          child: _busy
              ? Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: <Widget>[
                    const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(
                        strokeWidth: 2.2,
                        color: AppColors.inkOnAccent,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Text(label),
                  ],
                )
              : Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: <Widget>[
                    const Icon(Icons.verified_user_rounded, size: 20),
                    const SizedBox(width: 8),
                    Text(label),
                  ],
                ),
        ),
      ],
    );
  }

  Widget _buildGuidance() {
    return SurfaceCard(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          const Row(
            children: <Widget>[
              Icon(
                Icons.tips_and_updates_outlined,
                size: 16,
                color: AppColors.statusWarning,
              ),
              SizedBox(width: 8),
              Text(
                'Điều kiện xác thực tốt nhất',
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                  color: AppColors.textPrimary,
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          const Text(
            '• Giữ khuôn mặt trong khung oval, nhìn thẳng vào camera.\n'
            '• Đảm bảo ánh sáng đều, tránh ngược sáng và không đeo khẩu trang.\n'
            '• Đọc to dãy số, không che miệng để đồng bộ khẩu hình chính xác.',
            style: TextStyle(
              fontSize: 13,
              height: 1.65,
              color: AppColors.textSecondary,
            ),
          ),
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 9),
            decoration: BoxDecoration(
              color: AppColors.surfaceSunken,
              borderRadius: BorderRadius.circular(10),
            ),
            child: const Row(
              children: <Widget>[
                Icon(
                  Icons.lock_outline_rounded,
                  size: 16,
                  color: AppColors.primaryAccent,
                ),
                SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Video & âm thanh chỉ dùng để đối chiếu, không lưu vĩnh viễn.',
                    style: TextStyle(
                      fontSize: 12,
                      color: AppColors.textSecondary,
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
}

class _TelemetryPill extends StatelessWidget {
  const _TelemetryPill({
    required this.icon,
    required this.label,
    required this.color,
  });

  final IconData icon;
  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: AppColors.surfaceCard,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: AppColors.borderSubtle),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(icon, size: 15, color: color),
          const SizedBox(width: 6),
          Text(
            label,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: color,
            ),
          ),
        ],
      ),
    );
  }
}