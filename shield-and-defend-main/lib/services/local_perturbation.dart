import 'dart:math';
import 'dart:typed_data';

import 'package:image/image.dart' as img;

/// Applies an FGSM-like, visually imperceptible perturbation locally so the
/// mock flow still produces a genuinely different (and saveable) image.
Uint8List applyLocalPerturbation(Map<String, Object> args) {
  final Uint8List source = args['bytes']! as Uint8List;
  final double epsilon = (args['epsilon']! as num).toDouble();

  final img.Image? decoded = img.decodeImage(source);
  if (decoded == null) {
    return source;
  }

  final img.Image image = decoded.width > 1920
      ? img.copyResize(decoded, width: 1920, interpolation: img.Interpolation.average)
      : decoded;

  final double amplitude = (epsilon * 255 * 0.09).clamp(1.0, 6.0);
  final Random random = Random(0xF6A5 ^ source.length);

  for (final img.Pixel pixel in image) {
    final double noise = (random.nextDouble() * 2 - 1) * amplitude;
    pixel
      ..r = (pixel.r + noise).clamp(0, 255)
      ..g = (pixel.g + noise).clamp(0, 255)
      ..b = (pixel.b + noise).clamp(0, 255);
  }

  return img.encodePng(image, level: 3);
}