import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:defend_shield/main.dart';

void main() {
  testWidgets('renders the security command center', (
    WidgetTester tester,
  ) async {
    await tester.pumpWidget(const DefendShieldApp());
    await tester.pump();

    expect(find.text('Defend & Shield'), findsOneWidget);
    expect(find.text('Hành động nhanh'), findsOneWidget);

    await tester.pumpWidget(const SizedBox.shrink());
  });
}