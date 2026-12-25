import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/env.dart';

/// One Dio instance for the NestJS API.
///
/// When the API publishes its OpenAPI spec under /v1, the generated dart-dio client replaces the
/// hand-written calls and reuses this instance. Device token, access token and store id headers are
/// added by an interceptor once auth v2 (device registration and refresh tokens) exists.
final dioProvider = Provider<Dio>((ref) {
  final dio = Dio(
    BaseOptions(
      baseUrl: Env.apiBaseUrl,
      connectTimeout: const Duration(seconds: 10),
      receiveTimeout: const Duration(seconds: 20),
      headers: {'Accept': 'application/json'},
    ),
  );
  return dio;
});
