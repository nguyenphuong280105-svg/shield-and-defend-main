String truncateHash(String hash, {int leading = 8, int trailing = 4}) {
  if (hash.length <= leading + trailing + 3) {
    return hash;
  }
  return '${hash.substring(0, leading)}…${hash.substring(hash.length - trailing)}';
}

String formatPercent(double ratio, {int decimals = 1}) {
  final double value = (ratio * 100).clamp(0, 100);
  return '${value.toStringAsFixed(decimals)}%';
}

String formatRelativeTime(DateTime time) {
  final Duration diff = DateTime.now().difference(time);
  if (diff.inSeconds < 60) {
    return 'Vừa xong';
  }
  if (diff.inMinutes < 60) {
    return '${diff.inMinutes} phút trước';
  }
  if (diff.inHours < 24) {
    return '${diff.inHours} giờ trước';
  }
  if (diff.inDays < 7) {
    return '${diff.inDays} ngày trước';
  }
  return formatDateTime(time);
}

String formatDateTime(DateTime time) {
  String two(int value) => value.toString().padLeft(2, '0');
  return '${two(time.day)}/${two(time.month)}/${time.year} '
      '${two(time.hour)}:${two(time.minute)}';
}

String formatShortTime(DateTime time) {
  String two(int value) => value.toString().padLeft(2, '0');
  return '${two(time.hour)}:${two(time.minute)}';
}

String formatSpacedCode(String code) {
  return code.split('').join(' ');
}