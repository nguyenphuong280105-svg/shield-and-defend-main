/// Supabase configuration injected at build/run time.
///
/// Only the **anon** key may be shipped in the app. Never put the
/// `service_role` key in Flutter code or build arguments.
///
/// ```powershell
/// flutter run `
///   --dart-define=SUPABASE_URL=https://<project-ref>.supabase.co `
///   --dart-define=SUPABASE_ANON_KEY=<anon-key>
/// ```
abstract final class SupabaseConfig {
  static const String url = String.fromEnvironment('SUPABASE_URL');
  static const String anonKey = String.fromEnvironment('SUPABASE_ANON_KEY');

  static bool get isConfigured =>
      url.trim().isNotEmpty && anonKey.trim().isNotEmpty;

  static const String shieldBucket = 'shield-images';
  static const String ekycBucket = 'ekyc-videos';
}