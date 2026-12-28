import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/utils/challenge_code.dart';
import '../models/audit_log_item.dart';
import '../models/shield_result.dart';
import '../models/verification_result.dart';

/// App-wide audit trail, persisted to local storage so the "Hash-chain"
/// history survives app restarts. Seeded with demo entries on first run so
/// the history is never empty during UI presentations.
class AuditStore extends ChangeNotifier {
  AuditStore._() {
    _seed();
  }

  static final AuditStore instance = AuditStore._();

  /// Creates an isolated store for tests (does not touch [instance]).
  @visibleForTesting
  factory AuditStore.forTesting() = AuditStore._;

  static const String _storageKey = 'audit_log_v1';
  static const int _maxItems = 100;

  final List<AuditLogItem> _items = <AuditLogItem>[];

  bool _loaded = false;
  bool get isLoaded => _loaded;

  /// Restores persisted history. If nothing was ever stored, the seeded demo
  /// entries are written so subsequent launches stay consistent.
  Future<void> load() async {
    if (_loaded) {
      return;
    }
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      final String? raw = prefs.getString(_storageKey);
      if (raw != null) {
        final Object? decoded = jsonDecode(raw);
        if (decoded is List) {
          final List<AuditLogItem> restored = decoded
              .whereType<Map<dynamic, dynamic>>()
              .map(
                (Map<dynamic, dynamic> entry) =>
                    AuditLogItem.fromJson(entry.cast<String, dynamic>()),
              )
              .toList(growable: false);
          _items
            ..clear()
            ..addAll(restored);
        }
      } else {
        await _persist();
      }
    } catch (error) {
      debugPrint('AuditStore load failed: $error');
    } finally {
      _loaded = true;
      notifyListeners();
    }
  }

  List<AuditLogItem> get items => List<AuditLogItem>.unmodifiable(_items);

  List<AuditLogItem> get recentItems => _items.take(3).toList(growable: false);

  List<AuditLogItem> byType(AuditLogType? type) {
    if (type == null) {
      return items;
    }
    return _items
        .where((AuditLogItem item) => item.type == type)
        .toList(growable: false);
  }

  VerificationResult? get latestVerification {
    for (final AuditLogItem item in _items) {
      if (item.verification != null) {
        return item.verification;
      }
    }
    return null;
  }

  ShieldResult? get latestShield {
    for (final AuditLogItem item in _items) {
      if (item.shield != null) {
        return item.shield;
      }
    }
    return null;
  }

  int get protectedCount => _items
      .where((AuditLogItem item) => item.type == AuditLogType.shield)
      .length;

  int get verifiedCount => _items
      .where((AuditLogItem item) => item.type == AuditLogType.ekyc)
      .length;

  void addVerification(VerificationResult result) {
    _items.insert(0, AuditLogItem.fromVerification(result));
    _trim();
    unawaited(_persist());
    notifyListeners();
  }

  void addShield(ShieldResult result) {
    _items.insert(0, AuditLogItem.fromShield(result));
    _trim();
    unawaited(_persist());
    notifyListeners();
  }

  void clear() {
    _items.clear();
    unawaited(_persist());
    notifyListeners();
  }

  void _trim() {
    if (_items.length > _maxItems) {
      _items.removeRange(_maxItems, _items.length);
    }
  }

  Future<void> _persist() async {
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      final String raw = jsonEncode(
        _items
            .map((AuditLogItem item) => item.toJson())
            .toList(growable: false),
      );
      await prefs.setString(_storageKey, raw);
    } catch (error) {
      debugPrint('AuditStore persist failed: $error');
    }
  }

  void _seed() {
    final DateTime now = DateTime.now();

    final VerificationResult recentPass = VerificationResult(
      verdict: VerificationVerdict.pass,
      rppgScore: 0.913,
      avSyncScore: 0.947,
      isVirtualCam: false,
      hashId: randomHex(),
      reason: 'Sinh trắc học vi mạch và đồng bộ A/V hợp lệ.',
      challengeCode: '8492',
      createdAt: now.subtract(const Duration(hours: 2, minutes: 14)),
    );

    final ShieldResult recentShield = ShieldResult(
      protectedImageUrl: '',
      evasionScore: 0.942,
      psnr: 39.1,
      hashId: randomHex(),
      epsilon: 0.03,
      createdAt: now.subtract(const Duration(hours: 6, minutes: 40)),
    );

    final VerificationResult pastFake = VerificationResult(
      verdict: VerificationVerdict.fake,
      rppgScore: 0.41,
      avSyncScore: 0.47,
      isVirtualCam: true,
      hashId: randomHex(),
      reason: 'Phát hiện nguồn camera ảo.',
      challengeCode: '3057',
      createdAt: now.subtract(const Duration(days: 1, hours: 3)),
    );

    final ShieldResult pastShield = ShieldResult(
      protectedImageUrl: '',
      evasionScore: 0.918,
      psnr: 40.4,
      hashId: randomHex(),
      epsilon: 0.05,
      createdAt: now.subtract(const Duration(days: 2, hours: 5)),
    );

    _items.addAll(<AuditLogItem>[
      AuditLogItem.fromVerification(recentPass),
      AuditLogItem.fromShield(recentShield),
      AuditLogItem.fromVerification(pastFake),
      AuditLogItem.fromShield(pastShield),
    ]);
  }
}