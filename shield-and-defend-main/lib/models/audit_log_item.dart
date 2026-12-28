import 'shield_result.dart';
import 'verification_result.dart';

enum AuditLogType {
  ekyc,
  shield;

  String get label =>
      this == AuditLogType.ekyc ? 'Xác thực danh tính' : 'Bảo vệ ảnh (Shield)';
}

enum AuditStatus {
  pass,
  fake,
  protected,
  failed;

  String get label {
    switch (this) {
      case AuditStatus.pass:
        return 'Hợp lệ';
      case AuditStatus.fake:
        return 'Giả mạo';
      case AuditStatus.protected:
        return 'Đã bảo vệ';
      case AuditStatus.failed:
        return 'Thất bại';
    }
  }
}

class AuditLogItem {
  const AuditLogItem({
    required this.id,
    required this.type,
    required this.status,
    required this.timestamp,
    required this.hashId,
    required this.title,
    required this.subtitle,
    this.verification,
    this.shield,
    this.thumbnailPath,
  });

  final String id;
  final AuditLogType type;
  final AuditStatus status;
  final DateTime timestamp;
  final String hashId;
  final String title;
  final String subtitle;
  final VerificationResult? verification;
  final ShieldResult? shield;
  final String? thumbnailPath;

  factory AuditLogItem.fromVerification(VerificationResult result) {
    return AuditLogItem(
      id: result.hashId,
      type: AuditLogType.ekyc,
      status: result.isPass ? AuditStatus.pass : AuditStatus.fake,
      timestamp: result.createdAt,
      hashId: result.hashId,
      title: result.isPass ? 'Xác thực eKYC thành công' : 'Phát hiện dấu hiệu giả mạo',
      subtitle: result.isPass
          ? 'rPPG ${result.rppgPercent.toStringAsFixed(1)}% · Đồng bộ A/V '
              '${result.avSyncPercent.toStringAsFixed(1)}%'
          : result.reason.isEmpty
              ? 'Kết quả phân tích đa lớp không đạt'
              : result.reason,
      verification: result,
    );
  }

  factory AuditLogItem.fromShield(ShieldResult result) {
    return AuditLogItem(
      id: result.hashId,
      type: AuditLogType.shield,
      status: AuditStatus.protected,
      timestamp: result.createdAt,
      hashId: result.hashId,
      title: 'Ảnh đã được Shield bảo vệ',
      subtitle: 'FGSM ε=${result.epsilon.toStringAsFixed(2)} · '
          'Chống nhận diện ${result.evasionPercent.toStringAsFixed(1)}%',
      shield: result,
      thumbnailPath: result.previewPath,
    );
  }

  factory AuditLogItem.fromJson(Map<String, dynamic> json) {
    final Map<String, dynamic>? verificationJson =
        (json['verification'] as Map<dynamic, dynamic>?)
            ?.cast<String, dynamic>();
    final Map<String, dynamic>? shieldJson =
        (json['shield'] as Map<dynamic, dynamic>?)?.cast<String, dynamic>();

    return AuditLogItem(
      id: (json['id'] ?? '').toString(),
      type: typeFromName((json['type'] ?? '').toString()),
      status: statusFromName((json['status'] ?? '').toString()),
      timestamp:
          DateTime.tryParse((json['timestamp'] ?? '').toString()) ??
              DateTime.now(),
      hashId: (json['hash_id'] ?? '').toString(),
      title: (json['title'] ?? '').toString(),
      subtitle: (json['subtitle'] ?? '').toString(),
      thumbnailPath: json['thumbnail_path'] as String?,
      verification: verificationJson == null
          ? null
          : VerificationResult.fromJson(verificationJson),
      shield: shieldJson == null
          ? null
          : ShieldResult.fromJson(shieldJson, epsilon: 0),
    );
  }

  Map<String, dynamic> toJson() {
    return <String, dynamic>{
      'id': id,
      'type': type.name,
      'status': status.name,
      'timestamp': timestamp.toIso8601String(),
      'hash_id': hashId,
      'title': title,
      'subtitle': subtitle,
      'thumbnail_path': thumbnailPath,
      'verification': verification?.toJson(),
      'shield': shield?.toJson(),
    };
  }
}

AuditLogType typeFromName(String name) {
  return AuditLogType.values.firstWhere(
    (AuditLogType value) => value.name == name,
    orElse: () => AuditLogType.ekyc,
  );
}

AuditStatus statusFromName(String name) {
  return AuditStatus.values.firstWhere(
    (AuditStatus value) => value.name == name,
    orElse: () => AuditStatus.failed,
  );
}