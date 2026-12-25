/// Build-time settings, passed with --dart-define. Example:
///   flutter run -d chrome --dart-define=API_BASE_URL=http://localhost:8080
abstract final class Env {
  static const apiBaseUrl = String.fromEnvironment('API_BASE_URL', defaultValue: 'http://localhost:8080');
}
