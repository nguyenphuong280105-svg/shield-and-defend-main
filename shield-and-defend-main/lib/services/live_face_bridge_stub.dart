import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../core/theme/app_colors.dart';
import 'live_face_bridge.dart';

/// Non-Web stub so widget tests on Dart VM and mobile builds compile cleanly.
class LiveFaceController {
  LiveFaceController({
    required this.onStatus,
    required this.onError,
  });

  final LiveFaceStatusCallback onStatus;
  final LiveFaceErrorCallback onError;

  bool get isWebSupported => false;

  Widget buildCameraView({Key? key}) {
    return Container(
      key: key,
      color: AppColors.backgroundPrimary,
      alignment: Alignment.center,
      padding: const EdgeInsets.all(20),
      child: const Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(
            Icons.videocam_outlined,
            size: 40,
            color: AppColors.primaryAccent,
          ),
          SizedBox(height: 12),
          Text(
            'MediaPipe Face Landmarker chạy trực tiếp trên trình duyệt Web.',
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: AppColors.textSecondary,
            ),
          ),
        ],
      ),
    );
  }

  Future<bool> start({String? deviceId}) async {
    onError(
      const LiveFaceError(
        type: 'unsupported',
        message: 'Chức năng MediaPipe trình duyệt chỉ khả dụng khi chạy Web.',
      ),
    );
    return false;
  }

  Future<bool> switchCamera(String deviceId) async => false;

  void setMirrored(bool mirrored) {}

  void setShowOriginalVideo(bool showOriginal) {}

  Uint8List? captureSnapshotBytes() => null;

  void stop() {}

  void dispose() {}
}
