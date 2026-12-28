import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/widgets.dart';
import 'package:gal/gal.dart';
import 'package:path/path.dart' as p;

import 'platform_files.dart';

String getPlatformDeviceInfo() =>
    '${Platform.operatingSystem} ${Platform.operatingSystemVersion}';

Future<String?> persistTempProtectedImage(
  Uint8List bytes,
  String fileName,
) async {
  final Directory directory = Directory.systemTemp;
  final File output = File(p.join(directory.path, fileName));
  await output.writeAsBytes(bytes, flush: true);
  return output.path;
}

Future<String> saveProtectedImage({
  required Uint8List? bytes,
  required String? localPath,
  required String fileName,
}) async {
  if (localPath != null && File(localPath).existsSync()) {
    await Gal.putImage(localPath, album: 'Defend & Shield');
    return 'Đã lưu ảnh an toàn vào thư viện.';
  }
  if (bytes != null) {
    await Gal.putImageBytes(bytes, album: 'Defend & Shield', name: fileName);
    return 'Đã lưu ảnh an toàn vào thư viện.';
  }
  throw StateError('Không tìm thấy tệp ảnh đã bảo vệ để lưu.');
}

bool hasRenderableImage({String? path, Uint8List? bytes}) {
  if (bytes != null) {
    return true;
  }
  if (path == null || path.isEmpty) {
    return false;
  }
  if (isRemoteOrMemoryUrl(path)) {
    return true;
  }
  return File(path).existsSync();
}

Widget buildPlatformImage({
  String? path,
  Uint8List? bytes,
  BoxFit fit = BoxFit.cover,
  double? width,
  double? height,
}) {
  if (bytes != null) {
    return Image.memory(bytes, fit: fit, width: width, height: height);
  }
  if (path != null && path.isNotEmpty) {
    if (isRemoteOrMemoryUrl(path)) {
      return Image.network(
        path,
        fit: fit,
        width: width,
        height: height,
        errorBuilder: (_, _, _) => brokenImagePlaceholder(),
      );
    }
    final File file = File(path);
    if (file.existsSync()) {
      return Image.file(file, fit: fit, width: width, height: height);
    }
  }
  return brokenImagePlaceholder();
}

ImageProvider? buildPlatformImageProvider({
  String? path,
  Uint8List? bytes,
}) {
  if (bytes != null) {
    return MemoryImage(bytes);
  }
  if (path == null || path.isEmpty) {
    return null;
  }
  if (isRemoteOrMemoryUrl(path)) {
    return NetworkImage(path);
  }
  final File file = File(path);
  if (file.existsSync()) {
    return FileImage(file);
  }
  return null;
}
