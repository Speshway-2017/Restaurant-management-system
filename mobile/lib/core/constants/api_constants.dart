import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

class ApiConstants {
  // ─────────────────────────────────────────────────────────────────────────
  // Backend Base URL — single source of truth across Web and Mobile.
  // ─────────────────────────────────────────────────────────────────────────
  static const bool isProduction = true;
  static const String productionBaseUrl = 'https://restaurant.speshway.site/api';

  static String _overrideBaseUrl =
      const String.fromEnvironment('API_BASE_URL', defaultValue: '');
  static String _resolvedDebugBaseUrl = '';

  static String get baseUrl {
    if (_overrideBaseUrl.isNotEmpty) return _overrideBaseUrl;
    if (isProduction) return productionBaseUrl;
    if (kIsWeb) {
      final host = Uri.base.host.isNotEmpty ? Uri.base.host : 'localhost';
      if (host == 'localhost' || host == '127.0.0.1' || host.startsWith('192.168.') || host.startsWith('10.')) {
        return 'http://$host:5000/api';
      }
    }
    if (kDebugMode && _resolvedDebugBaseUrl.isNotEmpty) {
      return _resolvedDebugBaseUrl;
    }
    return productionBaseUrl;
  }

  /// In debug mode (when isProduction is false), automatically pick the first reachable backend:
  /// local USB (`127.0.0.1:5000`), emulator (`10.0.2.2:5000`), or live HTTPS server.
  /// Always falls back to `https://restaurant.speshway.site/api` if local is unreachable.
  static Future<String> ensureDebugBaseUrl({bool force = false}) async {
    if (isProduction || !kDebugMode || _overrideBaseUrl.isNotEmpty || kIsWeb) {
      return baseUrl;
    }
    if (!force && _resolvedDebugBaseUrl.isNotEmpty) {
      return _resolvedDebugBaseUrl;
    }
    final probeDio = Dio(
      BaseOptions(
        connectTimeout: const Duration(milliseconds: 1500),
        receiveTimeout: const Duration(milliseconds: 1500),
      ),
    );
    for (final candidate in const [
      'http://127.0.0.1:5000/api',
      'http://10.0.2.2:5000/api',
      'http://192.168.88.6:5000/api',
      'https://restaurant.speshway.site/api',
    ]) {
      try {
        final res = await probeDio.get('$candidate/health');
        if (res.statusCode == 200) {
          _resolvedDebugBaseUrl = candidate;
          debugPrint('[ApiConstants] Using debug baseUrl: $candidate');
          return candidate;
        }
      } on DioException catch (e) {
        if (e.response?.statusCode == 404) {
          try {
            final settingsRes = await probeDio.get('$candidate/settings');
            if (settingsRes.statusCode == 200) {
              _resolvedDebugBaseUrl = candidate;
              debugPrint('[ApiConstants] Using debug baseUrl: $candidate');
              return candidate;
            }
          } catch (_) {}
        }
      } catch (_) {}
    }
    _resolvedDebugBaseUrl = 'https://restaurant.speshway.site/api';
    return _resolvedDebugBaseUrl;
  }

  static set baseUrl(String val) {
    _overrideBaseUrl = val;
  }

  // Socket.IO Server Root URL (without /api)
  static String get socketUrl {
    final base = baseUrl;
    return base.replaceAll(RegExp(r'/api/?$'), '');
  }

  // Auth Endpoints
  static const String login = '/auth/login';
  static const String getMe = '/auth/me';
  static const String forgotPassword = '/auth/forgot-password';
  static const String resetPassword = '/auth/reset-password';

  // Tables Endpoints
  static const String getTables = '/tables';
  static String updateTableStatus(String tableId) => '/tables/$tableId';
  static String assignTableWaiter(String tableNum) =>
      '/tables/assign-waiter/$tableNum';
  static const String vacateTable = '/receptionist/tables/vacate';

  // Orders Endpoints
  static const String getOrders = '/orders';
  static String waiterAcceptOrder(String orderId) =>
      '/orders/$orderId/waiter-accept';
  static String waiterUpdateStatus(String orderId) =>
      '/orders/$orderId/waiter-status';
  static String updateOrderStatus(String orderId) =>
      '/orders/$orderId/status';
  static String confirmPayment(String orderId) =>
      '/orders/$orderId/confirm-payment';
  static String requestCancelItem(String orderId) =>
      '/orders/$orderId/cancel-request';
  static const String getAssistanceRequests = '/orders/assistance';
  static String updateAssistanceStatus(String id) =>
      '/orders/assistance/$id/status';

  // Settings & Health Endpoint
  static const String health = '/health';
  static const String getSettings = '/settings';
  static const String healthCheck = '/settings';

  // Staff Attendance Endpoints
  static const String staffCheckIn = '/staff-attendance/in';
  static const String staffCheckOut = '/staff-attendance/out';
  static const String staffMyStatus = '/staff-attendance/my-status';
  static const String staffAttendanceCurrent = '/staff-attendance/current';
  static const String staffAttendanceHistory = '/staff-attendance/history';

  // Account Deletion Endpoints
  static const String accountDeletionRequest = '/account-deletion/request';
  static const String accountDeletionMyStatus = '/account-deletion/my-status';
}