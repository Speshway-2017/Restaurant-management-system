import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../models/user_model.dart';

class StorageService {
  static const _secureStorage = FlutterSecureStorage();
  static const String _keyToken = 'flavora_auth_token';
  static const String _keyRefreshToken = 'flavora_refresh_token';
  static const String _keyUser = 'flavora_auth_user';
  static String? _cachedToken;
  static String? _cachedRefreshToken;

  static Future<void> saveToken(String token) async {
    _cachedToken = token;
    await _secureStorage.write(key: _keyToken, value: token);
  }

  static Future<String?> getToken() async {
    if (_cachedToken != null && _cachedToken!.isNotEmpty) return _cachedToken;
    _cachedToken = await _secureStorage.read(key: _keyToken);
    return _cachedToken;
  }

  static Future<void> saveRefreshToken(String refreshToken) async {
    _cachedRefreshToken = refreshToken;
    await _secureStorage.write(key: _keyRefreshToken, value: refreshToken);
  }

  static Future<String?> getRefreshToken() async {
    if (_cachedRefreshToken != null && _cachedRefreshToken!.isNotEmpty) {
      return _cachedRefreshToken;
    }
    _cachedRefreshToken = await _secureStorage.read(key: _keyRefreshToken);
    return _cachedRefreshToken;
  }

  static Future<void> saveUser(UserModel user) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_keyUser, jsonEncode(user.toJson()));
  }

  static Future<UserModel?> getUser() async {
    final prefs = await SharedPreferences.getInstance();
    final userStr = prefs.getString(_keyUser);
    if (userStr != null && userStr.isNotEmpty) {
      try {
        return UserModel.fromJson(jsonDecode(userStr));
      } catch (_) {
        return null;
      }
    }
    return null;
  }

  static const String _keyRingtone = 'flavora_ringtone_tone';
  static const String _keySoundEnabled = 'flavora_sound_enabled';
  static const String _keyOnboardingCompleted = 'onboarding_completed';
  static const String _keyGuestMode = 'flavora_guest_mode';

  static Future<void> saveGuestMode(bool isGuest) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_keyGuestMode, isGuest);
  }

  static Future<bool> isGuestMode() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_keyGuestMode) ?? false;
  }

  static Future<void> clearGuestMode() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_keyGuestMode);
  }

  static Future<void> saveRingtone(String tone) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_keyRingtone, tone);
  }

  static Future<String> getRingtone() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_keyRingtone) ?? 'Kitchen Bell Classic';
  }

  static Future<void> saveSoundEnabled(bool enabled) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_keySoundEnabled, enabled);
  }

  static Future<bool> getSoundEnabled() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_keySoundEnabled) ?? true;
  }

  static Future<void> setOnboardingCompleted(bool completed) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_keyOnboardingCompleted, completed);
  }

  static Future<bool> isOnboardingCompleted() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_keyOnboardingCompleted) ?? false;
  }

  static Future<void> clearSession() async {
    _cachedToken = null;
    _cachedRefreshToken = null;
    await _secureStorage.delete(key: _keyToken);
    await _secureStorage.delete(key: _keyRefreshToken);
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_keyUser);
    await prefs.remove(_keyGuestMode);
  }
}
