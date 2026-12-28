import 'dart:typed_data';

import 'package:flutter/widgets.dart';

export 'platform_files_stub.dart'
    if (dart.library.io) 'platform_files_io.dart'
    if (dart.library.js_interop) 'platform_files_web.dart';

/// In-memory cache of generated/selected image bytes for the current session
/// so previews and downloads work on Web without exceeding localStorage limits.
class SessionImageCache {
  SessionImageCache._();

  static final Map<String, Uint8List> _entries = <String, Uint8List>{};
  static const int _maxEntries = 24;

  static void put(String key, Uint8List bytes) {
    if (key.isEmpty) {
      return;
    }
    _entries.remove(key);
    _entries[key] = bytes;
    while (_entries.length > _maxEntries) {
      _entries.remove(_entries.keys.first);
    }
  }

  static Uint8List? get(String? key) {
    if (key == null || key.isEmpty) {
      return null;
    }
    return _entries[key];
  }
}

bool isRemoteOrMemoryUrl(String? path) {
  if (path == null || path.isEmpty) {
    return false;
  }
  return path.startsWith('http://') ||
      path.startsWith('https://') ||
      path.startsWith('blob:') ||
      path.startsWith('data:');
}

Widget brokenImagePlaceholder() {
  return const SizedBox.shrink();
}
