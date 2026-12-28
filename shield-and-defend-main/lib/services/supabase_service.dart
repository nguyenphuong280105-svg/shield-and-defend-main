import 'package:flutter/foundation.dart';
import 'package:supabase/supabase.dart';

import '../core/constants/supabase_config.dart';

/// Optional Supabase backend (Auth + Postgres + Storage) using the pure-Dart
/// `supabase` client, so no extra native Android/iOS plugins are required.
///
/// The app stays fully functional in offline/mock mode when Supabase is not
/// configured. Call [initialize] once during startup; every other method is a
/// no-op that returns `null`/`false` until a client is ready.
class SupabaseService {
  SupabaseService._();

  static final SupabaseService instance = SupabaseService._();

  SupabaseClient? _client;
  String? _lastError;

  bool get isConfigured => SupabaseConfig.isConfigured;

  bool get isReady => _client != null;

  String? get lastError => _lastError;

  SupabaseClient? get client => _client;

  User? get currentUser => _client?.auth.currentUser;

  String? get userId => currentUser?.id;

  Future<void> initialize() async {
    if (_client != null || !isConfigured) {
      return;
    }
    try {
      _client = SupabaseClient(
        SupabaseConfig.url,
        SupabaseConfig.anonKey,
      );
      debugPrint('Supabase client ready: ${SupabaseConfig.url}');
    } catch (error) {
      _lastError = error.toString();
      debugPrint('Supabase initialization failed: $error');
    }
  }

  /// Signs in anonymously when enabled in the Supabase Auth settings.
  /// Returns the current session's user id, or `null` if unavailable.
  Future<String?> ensureSession() async {
    final SupabaseClient? supabase = _client;
    if (supabase == null) {
      return null;
    }
    try {
      if (supabase.auth.currentSession == null) {
        final AuthResponse response = await supabase.auth.signInAnonymously();
        return response.user?.id;
      }
      return supabase.auth.currentUser?.id;
    } catch (error) {
      _lastError = error.toString();
      debugPrint('Supabase anonymous sign-in failed: $error');
      return null;
    }
  }

  Future<void> signOut() async {
    await _client?.auth.signOut();
  }

  /// Uploads a protected image to the private `shield-images` bucket under
  /// the owner's folder (`<uid>/<file>`) so Storage RLS can enforce access.
  Future<String?> uploadShieldImage({
    required Uint8List bytes,
    required String fileName,
  }) async {
    return _upload(
      bucket: SupabaseConfig.shieldBucket,
      bytes: bytes,
      fileName: fileName,
      contentType: 'image/png',
    );
  }

  /// Uploads an eKYC verification video to the private `ekyc-videos` bucket.
  Future<String?> uploadEkycVideo({
    required Uint8List bytes,
    required String fileName,
  }) async {
    return _upload(
      bucket: SupabaseConfig.ekycBucket,
      bytes: bytes,
      fileName: fileName,
      contentType: 'video/mp4',
    );
  }

  Future<String?> _upload({
    required String bucket,
    required Uint8List bytes,
    required String fileName,
    required String contentType,
  }) async {
    final SupabaseClient? supabase = _client;
    final String? uid = userId;
    if (supabase == null || uid == null) {
      return null;
    }
    try {
      final String path = '$uid/$fileName';
      await supabase.storage.from(bucket).uploadBinary(
            path,
            bytes,
            fileOptions: FileOptions(contentType: contentType, upsert: false),
          );
      return path;
    } catch (error) {
      _lastError = error.toString();
      debugPrint('Supabase upload to $bucket failed: $error');
      return null;
    }
  }

  /// Creates a short-lived signed URL for a private object.
  Future<String?> signedUrl({
    required String bucket,
    required String path,
    Duration expiresIn = const Duration(minutes: 10),
  }) async {
    try {
      return await _client
          ?.storage
          .from(bucket)
          .createSignedUrl(path, expiresIn.inSeconds);
    } catch (error) {
      _lastError = error.toString();
      debugPrint('Supabase signed URL failed: $error');
      return null;
    }
  }

  /// Appends a tamper-evident audit entry through the SQL function
  /// `append_audit_log` (see `supabase/migrations`).
  Future<bool> appendAuditLog({
    required String kind,
    required String status,
    required String hashId,
    Map<String, dynamic> payload = const <String, dynamic>{},
  }) async {
    final SupabaseClient? supabase = _client;
    if (supabase == null || userId == null) {
      return false;
    }
    try {
      await supabase.rpc<dynamic>(
        'append_audit_log',
        params: <String, dynamic>{
          'p_kind': kind,
          'p_status': status,
          'p_hash_id': hashId,
          'p_payload': payload,
        },
      );
      return true;
    } catch (error) {
      _lastError = error.toString();
      debugPrint('Supabase audit insert failed: $error');
      return false;
    }
  }
}