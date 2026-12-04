import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import '../constants/api_constants.dart';
import '../storage/storage_service.dart';

class ApiClient {
  static final Dio _dio = _createDio();
  static Future<String?>? _refreshFuture;

  static Future<String?> _performSingleRefresh() {
    if (_refreshFuture != null) return _refreshFuture!;
    _refreshFuture = () async {
      final refresh = await StorageService.getRefreshToken();
      if (refresh == null || refresh.isEmpty) return null;
      try {
        final refreshRes = await Dio().post(
          '${ApiConstants.baseUrl}/auth/refresh',
          data: {'refreshToken': refresh},
        );
        final payload = refreshRes.data is Map ? (refreshRes.data['data'] ?? refreshRes.data) : null;
        final newToken = payload is Map ? payload['token']?.toString() : null;
        final newRefresh = payload is Map ? payload['refreshToken']?.toString() : null;
        if (newToken != null && newToken.isNotEmpty) {
          await StorageService.saveToken(newToken);
          if (newRefresh != null && newRefresh.isNotEmpty) {
            await StorageService.saveRefreshToken(newRefresh);
          }
          return newToken;
        }
        return null;
      } on DioException catch (refreshErr) {
        final code = refreshErr.response?.statusCode;
        if (code == 401 || code == 403) {
          await StorageService.clearSession();
        }
        return null;
      } catch (_) {
        return null;
      } finally {
        _refreshFuture = null;
      }
    }();
    return _refreshFuture!;
  }

  static Dio _createDio() {
    final dio = Dio(
      BaseOptions(
        connectTimeout: const Duration(seconds: 15),
        receiveTimeout: const Duration(seconds: 15),
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
      ),
    );

    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final isAuthEndpoint = options.path.endsWith('/auth/login') || options.path.endsWith('/auth/refresh');
          if (!isAuthEndpoint) {
            try {
              final token = await StorageService.getToken();
              if (token != null && token.isNotEmpty) {
                options.headers['Authorization'] = 'Bearer $token';
              }
            } catch (_) {}
          }
          handler.next(options);
        },
        onError: (error, handler) async {
          final req = error.requestOptions;
          if (kDebugMode &&
              (error.type == DioExceptionType.connectionError ||
                  error.type == DioExceptionType.connectionTimeout) &&
              req.extra['server_failover_retried'] != true) {
            final previousBase = ApiConstants.baseUrl;
            final nextBase = await ApiConstants.ensureDebugBaseUrl(force: true);
            if (nextBase != previousBase && req.path.startsWith(previousBase)) {
              req.extra['server_failover_retried'] = true;
              req.path = req.path.replaceFirst(previousBase, nextBase);
              try {
                final retried = await dio.fetch(req);
                return handler.resolve(retried);
              } catch (_) {}
            }
          }
          final isRefreshPath = req.path.endsWith('/auth/refresh') || req.path.endsWith('/auth/login');
          if (error.response?.statusCode == 401 && !isRefreshPath && req.extra['retried'] != true) {
            final newToken = await _performSingleRefresh();
            if (newToken != null && newToken.isNotEmpty) {
              req.extra['retried'] = true;
              req.headers['Authorization'] = 'Bearer $newToken';
              final cloned = await dio.fetch(req);
              return handler.resolve(cloned);
            }
          }
          handler.next(error);
        },
      ),
    );

    return dio;
  }

  static dynamic _unwrapResponse(Response response) {
    final jsonBody = response.data;
    if (jsonBody is Map<String, dynamic> && jsonBody.containsKey('data')) {
      return jsonBody['data'] ?? jsonBody;
    }
    return jsonBody;
  }

  static String _formatNetworkError(dynamic e) {
    if (e is DioException) {
      final data = e.response?.data;
      if (data is Map && data['message'] != null) {
        return data['message'].toString();
      }
      if (e.type == DioExceptionType.connectionTimeout || e.type == DioExceptionType.receiveTimeout) {
        return 'Connection timed out. Unable to reach backend at ${ApiConstants.baseUrl}.';
      }
      if (e.type == DioExceptionType.connectionError) {
        return 'Server unreachable at ${ApiConstants.baseUrl}.';
      }
      if (e.type == DioExceptionType.badResponse) {
        final code = e.response?.statusCode;
        if (code == 401) return 'Invalid email or password.';
        if (code == 429) return 'Too many requests. Please wait a moment and try again.';
        if (code == 530 || code == 502 || code == 503 || code == 504) {
          return 'Server is currently unreachable (HTTP $code). Please check that the backend is running.';
        }
        return 'Request failed${code != null ? ' (HTTP $code)' : ''}. Please try again.';
      }
      return e.message ?? 'Network error';
    }
    return e.toString().replaceAll('Exception: ', '');
  }

  static Future<dynamic> get(String endpoint, {Map<String, String>? headers}) async {
    try {
      final response = await _dio.get(
        '${ApiConstants.baseUrl}$endpoint',
        options: headers != null ? Options(headers: headers) : null,
      );
      return _unwrapResponse(response);
    } catch (e) {
      throw Exception(_formatNetworkError(e));
    }
  }

  static Future<dynamic> post(String endpoint, {Map<String, dynamic>? body, Map<String, String>? headers}) async {
    try {
      final response = await _dio.post(
        '${ApiConstants.baseUrl}$endpoint',
        data: body,
        options: headers != null ? Options(headers: headers) : null,
      );
      return _unwrapResponse(response);
    } catch (e) {
      throw Exception(_formatNetworkError(e));
    }
  }

  static Future<dynamic> put(String endpoint, {Map<String, dynamic>? body, Map<String, String>? headers}) async {
    try {
      final response = await _dio.put(
        '${ApiConstants.baseUrl}$endpoint',
        data: body,
        options: headers != null ? Options(headers: headers) : null,
      );
      return _unwrapResponse(response);
    } catch (e) {
      throw Exception(_formatNetworkError(e));
    }
  }

  static Future<dynamic> patch(String endpoint, {Map<String, dynamic>? body, Map<String, String>? headers}) async {
    try {
      final response = await _dio.patch(
        '${ApiConstants.baseUrl}$endpoint',
        data: body,
        options: headers != null ? Options(headers: headers) : null,
      );
      return _unwrapResponse(response);
    } catch (e) {
      throw Exception(_formatNetworkError(e));
    }
  }

  static Future<dynamic> delete(String endpoint, {Map<String, String>? headers}) async {
    try {
      final response = await _dio.delete(
        '${ApiConstants.baseUrl}$endpoint',
        options: headers != null ? Options(headers: headers) : null,
      );
      return _unwrapResponse(response);
    } catch (e) {
      throw Exception(_formatNetworkError(e));
    }
  }
}
