class ImageCheckResult {
  const ImageCheckResult({
    required this.fileName,
    required this.riskScore,
    required this.verdict,
    required this.hashId,
    required this.createdAt,
    this.isDemo = true,
  });

  final String fileName;
  final double riskScore;
  final String verdict;
  final String hashId;
  final DateTime createdAt;
  final bool isDemo;

  Map<String, dynamic> toJson() => <String, dynamic>{
    'file_name': fileName,
    'risk_score': riskScore,
    'verdict': verdict,
    'hash_id': hashId,
    'created_at': createdAt.toIso8601String(),
    'is_demo': isDemo,
  };

  factory ImageCheckResult.fromJson(Map<String, dynamic> json) {
    return ImageCheckResult(
      fileName: (json['file_name'] ?? '').toString(),
      riskScore: (json['risk_score'] as num?)?.toDouble() ?? 0,
      verdict: (json['verdict'] ?? 'Chưa xác định').toString(),
      hashId: (json['hash_id'] ?? '').toString(),
      createdAt:
          DateTime.tryParse((json['created_at'] ?? '').toString()) ??
          DateTime.now(),
      isDemo: json['is_demo'] == true,
    );
  }
}
