import 'dart:math';

abstract final class ChallengeCode {
  static final Random _random = Random.secure();

  static String generate() {
    final int length = 4 + _random.nextInt(3);
    final StringBuffer buffer = StringBuffer();
    for (int i = 0; i < length; i++) {
      buffer.write(_random.nextInt(10));
    }
    return buffer.toString();
  }
}

String randomHex({int bytes = 20}) {
  final Random random = Random.secure();
  final StringBuffer buffer = StringBuffer('0x');
  for (int i = 0; i < bytes; i++) {
    buffer.write(random.nextInt(256).toRadixString(16).padLeft(2, '0'));
  }
  return buffer.toString();
}