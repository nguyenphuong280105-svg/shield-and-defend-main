enum VerificationVerdict {
  pass,
  fake;

  static VerificationVerdict parse(String value) {
    return value.toUpperCase() == 'PASS'
        ? VerificationVerdict.pass
        : VerificationVerdict.fake;
  }

  String get label => this == VerificationVerdict.pass ? 'Hợp lệ' : 'Giả mạo';
}

class VerificationResult {
  const VerificationResult({
    required this.verdict,
    required this.rppgScore,
    required this.avSyncScore,
    required this.isVirtualCam,
    required this.hashId,
    required this.reason,
    required this.challengeCode,
    required this.createdAt,
    this.videoPath,
  });

  final VerificationVerdict verdict;

  /// 0.0 – 1.0 micro-circulation liveness score.
  final double rppgScore;

  /// 0.0 – 1.0 audio/lip-sync match score.
  final double avSyncScore;

  final bool isVirtualCam;
  final String hashId;
  final String reason;
  final String challengeCode;
  final DateTime createdAt;
  final String? videoPath;

  bool get isPass => verdict == VerificationVerdict.pass;

  double get rppgPercent => rppgScore.clamp(0.0, 1.0) * 100;

  double get avSyncPercent => avSyncScore.clamp(0.0, 1.0) * 100;

  factory VerificationResult.fromJson(
    Map<String, dynamic> json, {
    String challengeCode = '',
    String? videoPath,
  }) {
    return VerificationResult(
      verdict: VerificationVerdict.parse((json['verdict'] ?? 'FAKE').toString()),
      rppgScore: _asDouble(json['rppg_score']),
      avSyncScore: _asDouble(json['av_sync_score']),
      isVirtualCam: json['is_virtual_cam'] == true,
      hashId: (json['hash_id'] ?? '').toString(),
      reason: (json['reason'] ?? '').toString(),
      challengeCode: (json['challenge_code'] as String?) ?? challengeCode,
      createdAt: _asDate(json['created_at']),
      videoPath: (json['video_path'] as String?) ?? videoPath,
    );
  }

  Map<String, dynamic> toJson() {
    return <String, dynamic>{
      'verdict': verdict.label,
      'rppg_score': rppgScore,
      'av_sync_score': avSyncScore,
      'is_virtual_cam': isVirtualCam,
      'hash_id': hashId,
      'reason': reason,
      'challenge_code': challengeCode,
      'created_at': createdAt.toIso8601String(),
      'video_path': videoPath,
    };
  }
}

double _asDouble(Object? value, {double fallback = 0}) {
  if (value is num) {
    return value.toDouble();
  }
  return double.tryParse(value?.toString() ?? '') ?? fallback;
}

DateTime _asDate(Object? value) {
  if (value is DateTime) {
    return value;
  }
  return DateTime.tryParse(value?.toString() ?? '') ?? DateTime.now();
}