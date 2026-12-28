/// Configurable contract with the FastAPI backend.
///
/// Override at build time:
/// `flutter run --dart-define=API_BASE_URL=http://192.168.1.20:8000`
/// `flutter run --dart-define=MOCK_API=false`
abstract final class ApiEndpoints {
  static const String defaultBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:8000',
  );

  static const bool defaultMockMode = bool.fromEnvironment(
    'MOCK_API',
    defaultValue: true,
  );

  static const String health = '/docs';
  static const String shieldProtect = '/api/shield/protect';
  static const String defendVerify = '/api/defend/verify';

  static const Duration requestTimeout = Duration(seconds: 30);
  static const Duration pingTimeout = Duration(seconds: 4);
}