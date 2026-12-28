import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';

String getPlatformDeviceInfo() => 'Unknown (${defaultTargetPlatform.name})';

Future<String?> persistTempProtectedImage(
  Uint8List bytes,
  String fileName,
) async =>
    null;

Future<String> saveProtectedImage({
  required Uint8List? bytes,
  required String? localPath,
  required String fileName,
}) {
  throw UnsupportedError('Saving images is not supported on this platform.');
}

bool hasRenderableImage({String? path, Uint8List? bytes}) => bytes != null;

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
  return const SizedBox.shrink();
}

ImageProvider? buildPlatformImageProvider({
  String? path,
  Uint8List? bytes,
}) {
  if (bytes != null) {
    return MemoryImage(bytes);
  }
  return null;
}
