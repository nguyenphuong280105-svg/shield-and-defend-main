/// Centralized thresholds, MediaPipe & Three.js 3D point cloud settings
/// for the "Xác thực trực tiếp" browser module.
abstract final class LiveFaceConfig {
  /// Browser ESM bundles & MediaPipe Face Landmarker model.
  static const String tasksVisionEsmUrl =
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';
  static const String wasmRootUrl =
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
  static const String faceLandmarkerModelUrl =
      'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
  static const String threeJsEsmUrl =
      'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

  /// 3D Point Cloud appearance (color, density, brightness).
  static const String pointColorHex = '#3FE0A8';
  static const double pointSizePx = 1.75; // 1–2 CSS px dots
  static const double pointBaseOpacity = 0.62;
  static const double pointMinDepthBrightness = 0.28;
  static const double pointFeatureBrightnessBoost = 1.65;
  static const int maxPointCount = 5200; // 4,000–6,000 dense cloud
  static const int minPointCount = 1800; // auto-reduced on low-FPS devices
  static const double videoDimOpacity = 0.80; // darken video by ~80%

  /// Landmark smoothing (velocity-adaptive EMA) & adaptive FPS target.
  static const double smoothingMinAlpha = 0.36;
  static const double smoothingMaxAlpha = 0.86;
  static const double adaptiveTargetFps = 26.0;

  /// Face count requirement: must have exactly 1 face in frame.
  static const int requiredFaceCount = 1;
  static const int maxDetectedFaces = 2;

  /// Brightness thresholds (0–255 mean luma inside the face ROI).
  static const double minBrightness = 55.0;
  static const double maxBrightness = 220.0;

  /// Sharpness threshold (Laplacian variance on normalized 128x128 face ROI).
  static const double minSharpness = 32.0;

  /// Distance thresholds (face width relative to visible viewport width).
  static const double minFaceWidthRatio = 0.22;
  static const double maxFaceWidthRatio = 0.68;

  /// Position thresholds (allowed center offset from viewport center & edge margin).
  static const double maxCenterOffsetX = 0.18;
  static const double maxCenterOffsetY = 0.18;
  static const double edgeMargin = 0.02;

  /// Head pose thresholds (tilt / turn proxies).
  static const double maxRollDegrees = 15.0;
  static const double maxYawProxy = 0.22;
  static const double maxPitchProxy = 0.24;

  /// Quality sampling interval in milliseconds to keep 30+ FPS smooth.
  static const int qualitySampleIntervalMs = 150;

  static Map<String, Object> toMap() => <String, Object>{
        'tasksVisionEsmUrl': tasksVisionEsmUrl,
        'wasmRootUrl': wasmRootUrl,
        'faceLandmarkerModelUrl': faceLandmarkerModelUrl,
        'threeJsEsmUrl': threeJsEsmUrl,
        'pointColorHex': pointColorHex,
        'pointSizePx': pointSizePx,
        'pointBaseOpacity': pointBaseOpacity,
        'pointMinDepthBrightness': pointMinDepthBrightness,
        'pointFeatureBrightnessBoost': pointFeatureBrightnessBoost,
        'maxPointCount': maxPointCount,
        'minPointCount': minPointCount,
        'videoDimOpacity': videoDimOpacity,
        'smoothingMinAlpha': smoothingMinAlpha,
        'smoothingMaxAlpha': smoothingMaxAlpha,
        'adaptiveTargetFps': adaptiveTargetFps,
        'requiredFaceCount': requiredFaceCount,
        'maxDetectedFaces': maxDetectedFaces,
        'minBrightness': minBrightness,
        'maxBrightness': maxBrightness,
        'minSharpness': minSharpness,
        'minFaceWidthRatio': minFaceWidthRatio,
        'maxFaceWidthRatio': maxFaceWidthRatio,
        'maxCenterOffsetX': maxCenterOffsetX,
        'maxCenterOffsetY': maxCenterOffsetY,
        'edgeMargin': edgeMargin,
        'maxRollDegrees': maxRollDegrees,
        'maxYawProxy': maxYawProxy,
        'maxPitchProxy': maxPitchProxy,
        'qualitySampleIntervalMs': qualitySampleIntervalMs,
      };
}
