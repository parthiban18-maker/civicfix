import 'package:flutter_test/flutter_test.dart';
import 'package:civicfix_mobile/main.dart';

void main() {
  testWidgets('CivicFix app loads successfully', (WidgetTester tester) async {
    // Launch CivicFix.
    await tester.pumpWidget(const CivicFixApp());

    // Verify the dashboard.
    expect(find.text('CivicFix'), findsOneWidget);
    expect(find.text('Welcome back!'), findsOneWidget);
    expect(
      find.text('From Civic Concerns to Concrete Change.'),
      findsOneWidget,
    );
    expect(find.text('Your Overview'), findsOneWidget);

    // Verify the report button.
    expect(find.text('See an issue? Report it!'), findsOneWidget);

    // Verify bottom navigation.
    expect(find.text('Home'), findsOneWidget);
    expect(find.text('Report'), findsOneWidget);
    expect(find.text('Track'), findsOneWidget);
    expect(find.text('Profile'), findsOneWidget);
  });
}
