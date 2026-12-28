import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:path/path.dart' as p;
import 'package:shared_preferences/shared_preferences.dart';

import '../core/constants/api_endpoints.dart';
import '../core/utils/challenge_code.dart';
import '../models/shield_result.dart';
import '../models/verification_result.dart';
import 'local_perturbation.dart';

/// Thin HTTP client for the Defend & Shield FastAPI backend, with automatic
/// mock fallbacks so every screen can be demonstrated without a server.
class ApiService {
  ApiService._();

  static final ApiService instance = ApiService._();

  static const String _prefsBaseUrlKey = 'api_base_url_v1';
  static const String _prefsMockModeKey = 'api_mock_mode_v1';

  final http.Client _client = http.Client();
  final Random _random = Random();

  String _baseUrl = ApiEndpoints.defaultBaseUrl;
  bool _mockMode = ApiEndpoints.defaultMockMode;

  bool _isConnected = false;
  bool _lastRequestUsedMock = false;
  String? _lastError;

  String get baseUrl => _baseUrl;
  bool get mockMode => _mockMode;
  bool get isConnected => _isConnected;
  bool get lastRequestUsedMock => _lastRequestUsedMock;
  String? get lastError => _lastError;

  String get deviceInfo =>
      '${Platform.operatingSystem} ${Platform.operatingSystemVersion}';

  /// Restores base URL and mock-mode overrides the user saved previously.
  Future<void> loadPersistedConfig() async {
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      final String? url = prefs.getString(_prefsBaseUrlKey);
      final bool? mock = prefs.getBool(_prefsMockModeKey);
      if (url != null && url.trim().isNotEmpty) {
        _baseUrl = url.trim().replaceAll(RegExp(r'/+$'), '');
      }
      if (mock != null) {
        _mockMode = mock;
      }
    } catch (error) {
      debugPrint('ApiService config load failed: $error');
    }
  }

  void configure({String? baseUrl, bool? mockMode}) {
    if (baseUrl != null && baseUrl.trim().isNotEmpty) {
      _baseUrl = baseUrl.trim().replaceAll(RegExp(r'/+$'), '');
    }
    if (mockMode != null) {
      _mockMode = mockMode;
    }
    unawaited(_persistConfig());
  }

  Future<void> _persistConfig() async {
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      await prefs.setString(_prefsBaseUrlKey, _baseUrl);
      await prefs.setBool(_prefsMockModeKey, _mockMode);
    } catch (error) {
      debugPrint('ApiService config persist failed: $error');
    }
  }

  Uri _uri(String path) => Uri.parse('$_baseUrl$path');

  /// Pings the FastAPI docs route. In mock mode this always returns false so
  /// the UI can display the dedicated "simulation" state.
  Future<bool> checkConnection() async {
    if (_mockMode) {
      _isConnected = false;
      return false;
    }
    try {
      final http.Response response = await _client
          .get(_uri(ApiEndpoints.health))
          .timeout(ApiEndpoints.pingTimeout);
      _isConnected = response.statusCode >= 200 && response.statusCode < 500;
    } catch (_) {
      _isConnected = false;
    }
    return _isConnected;
  }

  Future<ShieldResult> protectImage({
    required File image,
    required double epsilon,
  }) async {
    _lastRequestUsedMock = false;
    _lastError = null;

    if (!_mockMode) {
      try {
        final http.MultipartRequest request =
            http.MultipartRequest('POST', _uri(ApiEndpoints.shieldProtect))
              ..fields['epsilon'] = epsilon.toStringAsFixed(2)
              ..files.add(
                await http.MultipartFile.fromPath('image', image.path),
              );

        final http.StreamedResponse streamed =
            await request.send().timeout(ApiEndpoints.requestTimeout);
        final http.Response response =
            await http.Response.fromStream(streamed);

        if (response.statusCode >= 200 && response.statusCode < 300) {
          final Map<String, dynamic> json =
              jsonDecode(response.body) as Map<String, dynamic>;
          return ShieldResult.fromJson(
            json,
            epsilon: epsilon,
            localOriginalPath: image.path,
          );
        }
        throw HttpException('HTTP ${response.statusCode}');
      } catch (error) {
        _lastError = error.toString();
        _lastRequestUsedMock = true;
      }
    } else {
      _lastRequestUsedMock = true;
    }

    return _mockShield(image: image, epsilon: epsilon);
  }

  Future<VerificationResult> verifyVideo({
    required File? video,
    required String challengeCode,
    required String deviceInfo,
  }) async {
    _lastRequestUsedMock = false;
    _lastError = null;

    if (!_mockMode && video != null) {
      try {
        final http.MultipartRequest request =
            http.MultipartRequest('POST', _uri(ApiEndpoints.defendVerify))
              ..fields['challenge_code'] = challengeCode
              ..fields['device_info'] = deviceInfo
              ..files.add(
                await http.MultipartFile.fromPath('video', video.path),
              );

        final http.StreamedResponse streamed =
            await request.send().timeout(ApiEndpoints.requestTimeout);
        final http.Response response =
            await http.Response.fromStream(streamed);

        if (response.statusCode >= 200 && response.statusCode < 300) {
          final Map<String, dynamic> json =
              jsonDecode(response.body) as Map<String, dynamic>;
          return VerificationResult.fromJson(
            json,
            challengeCode: challengeCode,
            videoPath: video.path,
          );
        }
        throw HttpException('HTTP ${response.statusCode}');
      } catch (error) {
        _lastError = error.toString();
        _lastRequestUsedMock = true;
      }
    } else {
      _lastRequestUsedMock = true;
    }

    return _mockVerification(
      challengeCode: challengeCode,
      videoPath: video?.path,
    );
  }

  Future<ShieldResult> _mockShield({
    required File image,
    required double epsilon,
  }) async {
    await Future<void>.delayed(const Duration(milliseconds: 1400));

    Uint8List processed;
    try {
      final Uint8List source = await image.readAsBytes();
      processed = await compute(applyLocalPerturbation, <String, Object>{
        'bytes': source,
        'epsilon': epsilon,
      });
    } catch (_) {
      processed = await image.readAsBytes();
    }

    final Directory directory = Directory.systemTemp;
    final File output = File(
      p.join(
        directory.path,
        'shield_${DateTime.now().microsecondsSinceEpoch}.png',
      ),
    );
    await output.writeAsBytes(processed, flush: true);

    final String digest = sha256.convert(processed).toString();
    final double jitter = (_random.nextDouble() - 0.5) * 0.02;

    return ShieldResult(
      protectedImageUrl: output.path,
      evasionScore: (0.55 + epsilon * 13 + jitter).clamp(0.0, 0.99),
      psnr: (43.0 - epsilon * 120).clamp(28.0, 45.0),
      hashId: '0x$digest',
      epsilon: epsilon,
      createdAt: DateTime.now(),
      localOriginalPath: image.path,
      localProtectedPath: output.path,
    );
  }

  Future<VerificationResult> _mockVerification({
    required String challengeCode,
    String? videoPath,
  }) async {
    await Future<void>.delayed(const Duration(milliseconds: 1600));

    final bool fake = _random.nextDouble() < 0.12;
    final DateTime now = DateTime.now();
    final String digest = sha256
        .convert(utf8.encode('$challengeCode|${now.toIso8601String()}'))
        .toString();

    if (fake) {
      final bool virtualCam = _random.nextBool();
      return VerificationResult(
        verdict: VerificationVerdict.fake,
        rppgScore: 0.32 + _random.nextDouble() * 0.28,
        avSyncScore: 0.38 + _random.nextDouble() * 0.25,
        isVirtualCam: virtualCam,
        hashId: '0x$digest',
        reason: virtualCam
            ? 'Phát hiện nguồn camera ảo.'
            : 'Tín hiệu rPPG và đồng bộ khẩu hình không khớp.',
        challengeCode: challengeCode,
        createdAt: now,
        videoPath: videoPath,
      );
    }

    return VerificationResult(
      verdict: VerificationVerdict.pass,
      rppgScore: 0.88 + _random.nextDouble() * 0.09,
      avSyncScore: 0.90 + _random.nextDouble() * 0.08,
      isVirtualCam: false,
      hashId: '0x$digest',
      reason: 'Sinh trắc học vi mạch và đồng bộ A/V hợp lệ.',
      challengeCode: challengeCode,
      createdAt: now,
      videoPath: videoPath,
    );
  }

  String newAuditHash() => randomHex();

  void dispose() {
    _client.close();
  }
}