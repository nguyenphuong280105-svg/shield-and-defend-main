import 'package:camera/camera.dart';
import 'package:flutter/foundation.dart';
import 'package:permission_handler/permission_handler.dart';

/// Owns the front-facing [CameraController] plus the permission flow.
class CameraService {
  CameraController? _controller;

  bool _permissionDenied = false;
  bool _permissionPermanentlyDenied = false;
  String? _error;

  CameraController? get controller => _controller;
  bool get isReady => _controller?.value.isInitialized ?? false;
  bool get isRecording => _controller?.value.isRecordingVideo ?? false;
  bool get permissionDenied => _permissionDenied;
  bool get permissionPermanentlyDenied => _permissionPermanentlyDenied;
  String? get error => _error;

  Future<CameraController?> initialize() async {
    if (isReady) {
      return _controller;
    }

    _error = null;
    _permissionDenied = false;
    _permissionPermanentlyDenied = false;

    try {
      final Map<Permission, PermissionStatus> statuses =
          await <Permission>[Permission.camera, Permission.microphone].request();

      final PermissionStatus cameraStatus =
          statuses[Permission.camera] ?? PermissionStatus.denied;
      if (!cameraStatus.isGranted) {
        _permissionDenied = true;
        _permissionPermanentlyDenied = cameraStatus.isPermanentlyDenied;
        _error = 'Quyền truy cập camera bị từ chối.';
        return null;
      }

      final bool audioGranted =
          statuses[Permission.microphone]?.isGranted ?? false;

      final List<CameraDescription> cameras = await availableCameras();
      if (cameras.isEmpty) {
        _error = 'Không tìm thấy camera trên thiết bị.';
        return null;
      }

      final CameraDescription selected = cameras.firstWhere(
        (CameraDescription camera) =>
            camera.lensDirection == CameraLensDirection.front,
        orElse: () => cameras.first,
      );

      final CameraController controller = CameraController(
        selected,
        ResolutionPreset.medium,
        enableAudio: audioGranted,
        imageFormatGroup: ImageFormatGroup.jpeg,
      );

      await controller.initialize();
      _controller = controller;
      return controller;
    } on CameraException catch (exception) {
      _error = exception.description ?? exception.code;
      return null;
    } catch (exception) {
      _error = exception.toString();
      return null;
    }
  }

  Future<void> startRecording() async {
    final CameraController? controller = _controller;
    if (controller == null || !controller.value.isInitialized) {
      _error = 'Camera chưa sẵn sàng.';
      return;
    }
    if (controller.value.isRecordingVideo) {
      return;
    }
    try {
      await controller.startVideoRecording();
    } on CameraException catch (exception) {
      _error = exception.description ?? exception.code;
    }
  }

  Future<XFile?> stopRecording() async {
    final CameraController? controller = _controller;
    if (controller == null || !controller.value.isRecordingVideo) {
      return null;
    }
    try {
      return await controller.stopVideoRecording();
    } on CameraException catch (exception) {
      _error = exception.description ?? exception.code;
      return null;
    }
  }

  Future<void> dispose() async {
    final CameraController? controller = _controller;
    _controller = null;
    if (controller != null) {
      try {
        await controller.dispose();
      } catch (exception) {
        debugPrint('Camera dispose failed: $exception');
      }
    }
  }
}