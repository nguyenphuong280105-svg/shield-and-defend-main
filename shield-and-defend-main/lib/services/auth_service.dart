import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Lightweight authentication state for the Demo login flow.
/// Persists only when the user enables "Ghi nhớ đăng nhập".
class AuthService extends ChangeNotifier {
  AuthService._();

  static final AuthService instance = AuthService._();

  static const String _prefsRememberKey = 'auth_remember_v1';
  static const String _prefsEmailKey = 'auth_email_v1';
  static const String _prefsNameKey = 'auth_name_v1';
  static const String _prefsProviderKey = 'auth_provider_v1';

  bool _isAuthenticated = false;
  bool _rememberMe = false;
  String _email = 'admin@defendshield.vn';
  String _displayName = 'Admin';
  String _role = 'Quản trị viên';
  String _provider = 'Mật khẩu';

  bool get isAuthenticated => _isAuthenticated;
  bool get rememberMe => _rememberMe;
  String get email => _email;
  String get displayName => _displayName;
  String get role => _role;
  String get provider => _provider;

  Future<void> load() async {
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      final bool remember = prefs.getBool(_prefsRememberKey) ?? false;
      if (remember) {
        _rememberMe = true;
        _isAuthenticated = true;
        _email = prefs.getString(_prefsEmailKey) ?? _email;
        _displayName = prefs.getString(_prefsNameKey) ?? _displayName;
        _provider = prefs.getString(_prefsProviderKey) ?? _provider;
      }
    } catch (error) {
      debugPrint('AuthService load failed: $error');
    }
  }

  Future<void> login({
    required String identifier,
    required String password,
    required bool rememberMe,
  }) async {
    await Future<void>.delayed(const Duration(milliseconds: 450));

    final String trimmed = identifier.trim();
    _email = trimmed.isEmpty ? 'admin@defendshield.vn' : trimmed;
    _displayName = _deriveDisplayName(_email);
    _role = 'Quản trị viên';
    _provider = 'Mật khẩu (Demo)';
    _rememberMe = rememberMe;
    _isAuthenticated = true;

    await _syncPersistence();
    notifyListeners();
  }

  Future<void> loginWithSso({
    required String providerName,
    required bool rememberMe,
  }) async {
    await Future<void>.delayed(const Duration(milliseconds: 400));

    _email = 'admin@defendshield.vn';
    _displayName = 'Admin';
    _role = 'Quản trị viên';
    _provider = '$providerName (Demo)';
    _rememberMe = rememberMe;
    _isAuthenticated = true;

    await _syncPersistence();
    notifyListeners();
  }

  Future<void> logout() async {
    _isAuthenticated = false;
    _rememberMe = false;
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      await prefs.remove(_prefsRememberKey);
      await prefs.remove(_prefsEmailKey);
      await prefs.remove(_prefsNameKey);
      await prefs.remove(_prefsProviderKey);
    } catch (error) {
      debugPrint('AuthService logout failed: $error');
    }
    notifyListeners();
  }

  Future<void> _syncPersistence() async {
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      if (_rememberMe) {
        await prefs.setBool(_prefsRememberKey, true);
        await prefs.setString(_prefsEmailKey, _email);
        await prefs.setString(_prefsNameKey, _displayName);
        await prefs.setString(_prefsProviderKey, _provider);
      } else {
        await prefs.remove(_prefsRememberKey);
        await prefs.remove(_prefsEmailKey);
        await prefs.remove(_prefsNameKey);
        await prefs.remove(_prefsProviderKey);
      }
    } catch (error) {
      debugPrint('AuthService persist failed: $error');
    }
  }

  String _deriveDisplayName(String value) {
    final String local = value.contains('@') ? value.split('@').first : value;
    if (local.isEmpty) {
      return 'Admin';
    }
    return local[0].toUpperCase() + local.substring(1);
  }
}
