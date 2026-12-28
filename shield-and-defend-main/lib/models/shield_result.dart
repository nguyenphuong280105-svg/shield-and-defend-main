class ShieldResult {
  const ShieldResult({
    required this.protectedImageUrl,
    required this.evasionScore,
    required this.psnr,
    required this.hashId,
    required this.epsilon,
    required this.createdAt,
    this.localOriginalPath,
    this.localProtectedPath,
  });

  /// URL returned by the FastAPI backend (``protected_image_url``).
  final String protectedImageUrl;

  /// 0.0 – 1.0 adversarial evasion score (higher is stronger).
  final double evasionScore;

  /// Peak signal-to-noise ratio in dB.
  final double psnr;

  /// Hash-chain audit identifier.
  final String hashId;

  /// FGSM perturbation strength used for this image.
  final double epsilon;

  final DateTime createdAt;

  final String? localOriginalPath;
  final String? localProtectedPath;

  double get evasionPercent => evasionScore.clamp(0.0, 1.0) * 100;

  String? get previewPath => localProtectedPath ?? localOriginalPath;

  factory ShieldResult.fromJson(
    Map<String, dynamic> json, {
    required double epsilon,
    String? localOriginalPath,
    String? localProtectedPath,
  }) {
    return ShieldResult(
      protectedImageUrl: (json['protected_image_url'] ?? '').toString(),
      evasionScore: _asDouble(json['evasion_score']),
      psnr: _asDouble(json['psnr']),
      hashId: (json['hash_id'] ?? '').toString(),
      epsilon: _asDouble(json['epsilon'], fallback: epsilon),
      createdAt: _asDate(json['created_at']),
      localOriginalPath:
          (json['local_original_path'] as String?) ?? localOriginalPath,
      localProtectedPath:
          (json['local_protected_path'] as String?) ?? localProtectedPath,
    );
  }

  Map<String, dynamic> toJson() {
    return <String, dynamic>{
      'protected_image_url': protectedImageUrl,
      'evasion_score': evasionScore,
      'psnr': psnr,
      'hash_id': hashId,
      'epsilon': epsilon,
      'created_at': createdAt.toIso8601String(),
      'local_original_path': localOriginalPath,
      'local_protected_path': localProtectedPath,
    };
  }

  ShieldResult copyWith({
    String? protectedImageUrl,
    double? evasionScore,
    double? psnr,
    String? hashId,
    double? epsilon,
    DateTime? createdAt,
    String? localOriginalPath,
    String? localProtectedPath,
  }) {
    return ShieldResult(
      protectedImageUrl: protectedImageUrl ?? this.protectedImageUrl,
      evasionScore: evasionScore ?? this.evasionScore,
      psnr: psnr ?? this.psnr,
      hashId: hashId ?? this.hashId,
      epsilon: epsilon ?? this.epsilon,
      createdAt: createdAt ?? this.createdAt,
      localOriginalPath: localOriginalPath ?? this.localOriginalPath,
      localProtectedPath: localProtectedPath ?? this.localProtectedPath,
    );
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