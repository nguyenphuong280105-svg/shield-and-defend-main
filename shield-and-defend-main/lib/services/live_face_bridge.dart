import 'package:flutter/foundation.dart';

export 'live_face_bridge_stub.dart'
    if (dart.library.js_interop) 'live_face_bridge_web.dart';

class LiveFaceCameraInfo {
  const LiveFaceCameraInfo({required this.deviceId, required this.label});

  final String deviceId;
  final String label;

  factory LiveFaceCameraInfo.fromJson(Map<String, dynamic> json) {
    return LiveFaceCameraInfo(
      deviceId: (json['deviceId'] ?? '').toString(),
      label: (json['label'] ?? 'Camera').toString(),
    );
  }
}

class LiveFaceStatus {
  const LiveFaceStatus({
    this.running = false,
    this.fps = 0,
    this.activePointCount = 0,
    this.faceCount = 0,
    this.faceCountOk = false,
    this.faceCountHint = 'Chờ bật camera',
    this.brightness = 0,
    this.brightnessOk = false,
    this.brightnessHint = 'Chờ bật camera',
    this.sharpness = 0,
    this.sharpnessOk = false,
    this.sharpnessHint = 'Chờ bật camera',
    this.positionOk = false,
    this.positionHint = 'Chờ bật camera',
    this.allPassed = false,
    this.mirrored = true,
    this.showOriginalVideo = false,
    this.cameras = const <LiveFaceCameraInfo>[],
    this.selectedDeviceId = '',
  });

  final bool running;
  final double fps;
  final int activePointCount;
  final int faceCount;
  final bool faceCountOk;
  final String faceCountHint;
  final double brightness;
  final bool brightnessOk;
  final String brightnessHint;
  final double sharpness;
  final bool sharpnessOk;
  final String sharpnessHint;
  final bool positionOk;
  final String positionHint;
  final bool allPassed;
  final bool mirrored;
  final bool showOriginalVideo;
  final List<LiveFaceCameraInfo> cameras;
  final String selectedDeviceId;

  factory LiveFaceStatus.fromJson(Map<String, dynamic> json) {
    final List<dynamic> rawCameras =
        (json['cameras'] as List<dynamic>?) ?? const <dynamic>[];
    return LiveFaceStatus(
      running: json['running'] == true,
      fps: (json['fps'] as num?)?.toDouble() ?? 0,
      activePointCount: (json['activePointCount'] as num?)?.toInt() ?? 0,
      faceCount: (json['faceCount'] as num?)?.toInt() ?? 0,
      faceCountOk: json['faceCountOk'] == true,
      faceCountHint: (json['faceCountHint'] ?? '').toString(),
      brightness: (json['brightness'] as num?)?.toDouble() ?? 0,
      brightnessOk: json['brightnessOk'] == true,
      brightnessHint: (json['brightnessHint'] ?? '').toString(),
      sharpness: (json['sharpness'] as num?)?.toDouble() ?? 0,
      sharpnessOk: json['sharpnessOk'] == true,
      sharpnessHint: (json['sharpnessHint'] ?? '').toString(),
      positionOk: json['positionOk'] == true,
      positionHint: (json['positionHint'] ?? '').toString(),
      allPassed: json['allPassed'] == true,
      mirrored: json['mirrored'] != false,
      showOriginalVideo: json['showOriginalVideo'] == true,
      cameras: rawCameras
          .whereType<Map<dynamic, dynamic>>()
          .map(
            (Map<dynamic, dynamic> e) =>
                LiveFaceCameraInfo.fromJson(e.cast<String, dynamic>()),
          )
          .toList(growable: false),
      selectedDeviceId: (json['selectedDeviceId'] ?? '').toString(),
    );
  }
}

class LiveFaceError {
  const LiveFaceError({required this.type, required this.message});

  final String type;
  final String message;

  factory LiveFaceError.fromJson(Map<String, dynamic> json) {
    return LiveFaceError(
      type: (json['type'] ?? 'camera_error').toString(),
      message: (json['message'] ?? 'Không thể khởi động camera.').toString(),
    );
  }
}

typedef LiveFaceStatusCallback = void Function(LiveFaceStatus status);
typedef LiveFaceErrorCallback = void Function(LiveFaceError error);

@immutable
class LiveFaceViewKeys {
  const LiveFaceViewKeys._();
  static const String viewTypePrefix = 'defend-live-face-stage';
}
