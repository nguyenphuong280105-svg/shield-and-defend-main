import 'dart:convert';

import 'package:defend_shield/models/audit_log_item.dart';
import 'package:defend_shield/models/shield_result.dart';
import 'package:defend_shield/models/verification_result.dart';
import 'package:defend_shield/services/audit_store.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _storageKey = 'audit_log_v1';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('AuditLogItem survives a JSON round-trip', () {
    final VerificationResult verification = VerificationResult(
      verdict: VerificationVerdict.fake,
      rppgScore: 0.41,
      avSyncScore: 0.47,
      isVirtualCam: true,
      hashId: '0xabc123',
      reason: 'Phát hiện camera ảo.',
      challengeCode: '1234',
      createdAt: DateTime.parse('2026-01-02T03:04:05.000'),
    );

    final AuditLogItem item = AuditLogItem.fromVerification(verification);
    final AuditLogItem restored = AuditLogItem.fromJson(item.toJson());

    expect(restored.id, item.id);
    expect(restored.type, item.type);
    expect(restored.status, item.status);
    expect(restored.timestamp, item.timestamp);
    expect(restored.hashId, item.hashId);
    expect(restored.verification!.challengeCode, '1234');
    expect(restored.verification!.createdAt, verification.createdAt);
    expect(restored.verification!.isVirtualCam, isTrue);
  });

  test('AuditStore restores persisted history on load', () async {
    final VerificationResult verification = VerificationResult(
      verdict: VerificationVerdict.pass,
      rppgScore: 0.9,
      avSyncScore: 0.95,
      isVirtualCam: false,
      hashId: '0xdeadbeef',
      reason: 'ok',
      challengeCode: '8492',
      createdAt: DateTime.parse('2026-03-04T05:06:07.000'),
    );
    final String raw = jsonEncode(
      <Map<String, dynamic>>[
        AuditLogItem.fromVerification(verification).toJson(),
      ],
    );
    SharedPreferences.setMockInitialValues(<String, Object>{_storageKey: raw});

    final AuditStore store = AuditStore.forTesting();
    await store.load();

    expect(store.isLoaded, isTrue);
    expect(store.items, hasLength(1));
    expect(store.items.first.hashId, '0xdeadbeef');
    expect(store.items.first.timestamp, verification.createdAt);
  });

  test('AuditStore persists new shield entries to storage', () async {
    SharedPreferences.setMockInitialValues(<String, Object>{});

    final AuditStore store = AuditStore.forTesting();
    store.clear();
    await Future<void>.delayed(const Duration(milliseconds: 30));

    store.addShield(
      ShieldResult(
        protectedImageUrl: 'file://protected.png',
        evasionScore: 0.9,
        psnr: 38,
        hashId: '0x999',
        epsilon: 0.03,
        createdAt: DateTime.parse('2026-02-03T10:00:00.000'),
      ),
    );
    await Future<void>.delayed(const Duration(milliseconds: 30));

    final SharedPreferences prefs = await SharedPreferences.getInstance();
    final String? persisted = prefs.getString(_storageKey);
    expect(persisted, isNotNull);
    expect(persisted, contains('0x999'));
  });
}
