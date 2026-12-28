import 'dart:convert';
import 'dart:js_interop';
import 'dart:typed_data';
import 'dart:ui_web' as ui_web;

import 'package:flutter/widgets.dart';
import 'package:web/web.dart' as web;

import '../core/constants/live_face_config.dart';
import 'live_face_bridge.dart';

@JS('DefendLiveFace')
extension type _DefendLiveFaceJs._(JSObject _) implements JSObject {
  external void attachStage(
    web.HTMLElement stageEl,
    String configJson,
    JSFunction onStatus,
    JSFunction onError,
  );

  external JSPromise<JSBoolean> start(String deviceId);
  external JSPromise<JSBoolean> switchCamera(String deviceId);
  external void setMirrored(bool mirrored);
  external void setShowOriginalVideo(bool showOriginal);
  external String captureSnapshot();
  external void stop();
  external void disposeStage();
}

@JS('DefendLiveFace')
external _DefendLiveFaceJs? get _defendLiveFace;

class LiveFaceController {
  LiveFaceController({required this.onStatus, required this.onError})
    : _viewType = '${LiveFaceViewKeys.viewTypePrefix}-${_nextId++}';

  static int _nextId = 1;

  final LiveFaceStatusCallback onStatus;
  final LiveFaceErrorCallback onError;
  final String _viewType;

  bool _registered = false;
  bool _attached = false;
  bool _disposed = false;

  bool get isWebSupported => true;

  void _ensureRegistered() {
    if (_registered) {
      return;
    }
    _registered = true;
    ui_web.platformViewRegistry.registerViewFactory(_viewType, (int viewId) {
      final web.HTMLDivElement container =
          web.document.createElement('div') as web.HTMLDivElement
            ..id = '$_viewType-$viewId';
      container.style
        ..width = '100%'
        ..height = '100%'
        ..position = 'relative'
        ..overflow = 'hidden'
        ..backgroundColor = '#0A0F1C';

      final _DefendLiveFaceJs? engine = _defendLiveFace;
      if (engine != null) {
        engine.attachStage(
          container,
          jsonEncode(LiveFaceConfig.toMap()),
          ((JSString raw) {
            if (_disposed) {
              return;
            }
            try {
              final Map<String, dynamic> json =
                  jsonDecode(raw.toDart) as Map<String, dynamic>;
              onStatus(LiveFaceStatus.fromJson(json));
            } catch (error) {
              onError(
                LiveFaceError(
                  type: 'camera_error',
                  message: 'Không thể đọc trạng thái camera: $error',
                ),
              );
            }
          }).toJS,
          ((JSString raw) {
            if (_disposed) {
              return;
            }
            try {
              final Map<String, dynamic> json =
                  jsonDecode(raw.toDart) as Map<String, dynamic>;
              onError(LiveFaceError.fromJson(json));
            } catch (error) {
              onError(
                LiveFaceError(
                  type: 'camera_error',
                  message: 'Không thể đọc lỗi từ camera: $error',
                ),
              );
            }
          }).toJS,
        );
        _attached = true;
      } else {
        Future<void>.microtask(() {
          if (_disposed) {
            return;
          }
          onError(
            const LiveFaceError(
              type: 'model_error',
              message:
                  'Không tìm thấy script MediaPipe live_face_landmarker.js trên trình duyệt.',
            ),
          );
        });
      }

      return container;
    });
  }

  Widget buildCameraView({Key? key}) {
    _ensureRegistered();
    return HtmlElementView(key: key, viewType: _viewType);
  }

  Future<bool> start({String? deviceId}) async {
    final _DefendLiveFaceJs? engine = _defendLiveFace;
    if (engine == null || !_attached) {
      onError(
        const LiveFaceError(
          type: 'model_error',
          message:
              'Trình xử lý MediaPipe chưa sẵn sàng. Vui lòng tải lại trang.',
        ),
      );
      return false;
    }
    try {
      final JSBoolean ok = await engine.start(deviceId ?? '').toDart;
      return ok.toDart;
    } catch (error) {
      onError(
        LiveFaceError(
          type: 'camera_error',
          message: 'Không thể khởi động camera hoặc MediaPipe: $error',
        ),
      );
      return false;
    }
  }

  Future<bool> switchCamera(String deviceId) async {
    final _DefendLiveFaceJs? engine = _defendLiveFace;
    if (engine == null || !_attached) {
      return false;
    }
    try {
      final JSBoolean ok = await engine.switchCamera(deviceId).toDart;
      return ok.toDart;
    } catch (error) {
      onError(
        LiveFaceError(
          type: 'camera_error',
          message: 'Không thể chuyển camera: $error',
        ),
      );
      return false;
    }
  }

  void setMirrored(bool mirrored) {
    _defendLiveFace?.setMirrored(mirrored);
  }

  void setShowOriginalVideo(bool showOriginal) {
    _defendLiveFace?.setShowOriginalVideo(showOriginal);
  }

  Uint8List? captureSnapshotBytes() {
    final _DefendLiveFaceJs? engine = _defendLiveFace;
    if (engine == null || !_attached) {
      return null;
    }
    final String dataUrl = engine.captureSnapshot();
    if (dataUrl.isEmpty || !dataUrl.contains(',')) {
      return null;
    }
    try {
      return base64Decode(dataUrl.split(',').last);
    } catch (_) {
      return null;
    }
  }

  void stop() {
    _defendLiveFace?.stop();
  }

  void dispose() {
    _disposed = true;
    _defendLiveFace?.disposeStage();
  }
}
