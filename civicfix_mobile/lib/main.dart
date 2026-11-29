import 'package:flutter/material.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';

import 'firebase_options.dart';
import 'screens/login_screen.dart';
import 'screens/unified_admin/unified_overview_screen.dart';

// Handles notifications received while the app is in the background.
@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  await Firebase.initializeApp(options: DefaultFirebaseOptions.currentPlatform);

  debugPrint('Background notification: ${message.messageId}');
}

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Initialize Firebase.
  await Firebase.initializeApp(options: DefaultFirebaseOptions.currentPlatform);

  // Register background notification handler.
  FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);

  // Request notification permission.
  await FirebaseMessaging.instance.requestPermission(
    alert: true,
    badge: true,
    sound: true,
  );

  // Get this device's Firebase Cloud Messaging token.
  try {
    final token = await FirebaseMessaging.instance.getToken();
    debugPrint('CivicFix FCM Token: $token');
  } catch (e) {
    debugPrint('FCM token error: $e');
  }

  // Receive notifications while the app is open.
  FirebaseMessaging.onMessage.listen((RemoteMessage message) {
    debugPrint('Notification title: ${message.notification?.title}');
    debugPrint('Notification body: ${message.notification?.body}');
  });

  // Handle notification taps when the app was in the background.
  FirebaseMessaging.onMessageOpenedApp.listen((RemoteMessage message) {
    debugPrint('Notification opened: ${message.messageId}');
  });

  // Handle notification taps that launch the app from a terminated state.
  final initialMessage = await FirebaseMessaging.instance.getInitialMessage();

  if (initialMessage != null) {
    debugPrint('App opened from notification: ${initialMessage.messageId}');
  }

  runApp(const CivicFixApp());
}

// Complaint model
class Complaint {
  final String id;
  final String category;
  final String description;
  final String location;
  String status;

  Complaint({
    required this.id,
    required this.category,
    required this.description,
    required this.location,
    this.status = 'Pending',
  });
}

// Main application
class CivicFixApp extends StatelessWidget {
  const CivicFixApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: 'CivicFix',
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF1769AA)),
        scaffoldBackgroundColor: const Color(0xFFF5F7FA),
      ),

      // Login screen is the starting screen.
      home: const LoginScreen(),

      // Navigate according to the logged-in user's role.
      routes: {
        '/dashboard': (context) {
          final user =
              ModalRoute.of(context)!.settings.arguments
                  as Map<String, dynamic>;

          final role = user['role']?.toString().toUpperCase();

          if (role == 'CITIZEN') {
            return const CivicHome();
          }

          if (role == 'UNIFIED_ADMIN' || role == 'SUPER_ADMIN') {
            return const UnifiedOverviewScreen();
          }

          return RolePlaceholderScreen(role: role ?? 'UNKNOWN');
        },
      },
    );
  }
}

// Temporary screen for roles whose dashboards are not built yet.
class RolePlaceholderScreen extends StatelessWidget {
  final String role;

  const RolePlaceholderScreen({super.key, required this.role});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('CivicFix'),
        backgroundColor: const Color(0xFF12345A),
        foregroundColor: Colors.white,
        actions: [
          IconButton(
            onPressed: () {
              Navigator.pushReplacement(
                context,
                MaterialPageRoute(builder: (_) => const LoginScreen()),
              );
            },
            icon: const Icon(Icons.logout),
            tooltip: 'Logout',
          ),
        ],
      ),
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(
                Icons.dashboard_outlined,
                size: 65,
                color: Color(0xFF1769AA),
              ),
              const SizedBox(height: 16),
              Text(
                '$role Dashboard',
                style: const TextStyle(
                  fontSize: 22,
                  fontWeight: FontWeight.bold,
                ),
              ),
              const SizedBox(height: 10),
              const Text(
                'This dashboard will be available soon.',
                textAlign: TextAlign.center,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

// ======================================================
// CITIZEN COMPLAINT MODEL AND EXISTING CITIZEN UI
// ======================================================

class CivicHome extends StatefulWidget {
  const CivicHome({super.key});

  @override
  State<CivicHome> createState() => _CivicHomeState();
}

class _CivicHomeState extends State<CivicHome> {
  int selectedIndex = 0;

  final List<Complaint> complaints = [];

  final descriptionController = TextEditingController();
  final locationController = TextEditingController();

  String selectedCategory = 'Road Damage';

  final categories = [
    'Road Damage',
    'Water Leakage',
    'Garbage',
    'Street Light',
    'Drainage',
    'Other',
  ];

  @override
  void dispose() {
    descriptionController.dispose();
    locationController.dispose();
    super.dispose();
  }

  void submitComplaint() {
    if (descriptionController.text.trim().isEmpty ||
        locationController.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please fill in all the fields.')),
      );
      return;
    }

    setState(() {
      complaints.insert(
        0,
        Complaint(
          id: 'CF${DateTime.now().millisecondsSinceEpoch}',
          category: selectedCategory,
          description: descriptionController.text.trim(),
          location: locationController.text.trim(),
        ),
      );

      descriptionController.clear();
      locationController.clear();
      selectedCategory = 'Road Damage';
      selectedIndex = 2;
    });

    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('Your complaint was submitted successfully!'),
        backgroundColor: Colors.green,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final pages = [
      buildDashboard(),
      buildReportScreen(),
      buildTrackingScreen(),
      buildProfileScreen(),
    ];

    return Scaffold(
      appBar: AppBar(
        backgroundColor: Colors.white,
        title: const Row(
          children: [
            Icon(Icons.location_city, color: Color(0xFF1769AA)),
            SizedBox(width: 8),
            Text(
              'CivicFix',
              style: TextStyle(
                color: Color(0xFF1769AA),
                fontWeight: FontWeight.bold,
              ),
            ),
          ],
        ),
        actions: [
          IconButton(
            onPressed: () {
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('No new notifications.')),
              );
            },
            icon: const Icon(Icons.notifications_outlined),
          ),
        ],
      ),
      body: IndexedStack(index: selectedIndex, children: pages),
      bottomNavigationBar: NavigationBar(
        selectedIndex: selectedIndex,
        onDestinationSelected: (index) {
          setState(() {
            selectedIndex = index;
          });
        },
        destinations: const [
          NavigationDestination(icon: Icon(Icons.home_outlined), label: 'Home'),
          NavigationDestination(
            icon: Icon(Icons.add_circle_outline),
            label: 'Report',
          ),
          NavigationDestination(
            icon: Icon(Icons.track_changes),
            label: 'Track',
          ),
          NavigationDestination(
            icon: Icon(Icons.person_outline),
            label: 'Profile',
          ),
        ],
      ),
    );
  }

  // CITIZEN HOME DASHBOARD
  Widget buildDashboard() {
    final resolved = complaints.where((c) => c.status == 'Resolved').length;

    final pending = complaints.where((c) => c.status == 'Pending').length;

    final progress = complaints.where((c) => c.status == 'In Progress').length;

    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const Text(
          'Welcome back!',
          style: TextStyle(fontSize: 25, fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 6),
        const Text(
          'From Civic Concerns to Concrete Change.',
          style: TextStyle(color: Colors.grey),
        ),
        const SizedBox(height: 24),
        Container(
          padding: const EdgeInsets.all(22),
          decoration: BoxDecoration(
            color: const Color(0xFF1769AA),
            borderRadius: BorderRadius.circular(18),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Icon(
                Icons.campaign_outlined,
                color: Colors.white,
                size: 35,
              ),
              const SizedBox(height: 15),
              const Text(
                'See an issue? Report it!',
                style: TextStyle(
                  color: Colors.white,
                  fontSize: 21,
                  fontWeight: FontWeight.bold,
                ),
              ),
              const SizedBox(height: 8),
              const Text(
                'Report local problems and help improve your community.',
                style: TextStyle(color: Colors.white70),
              ),
              const SizedBox(height: 18),
              ElevatedButton.icon(
                onPressed: () {
                  setState(() => selectedIndex = 1);
                },
                icon: const Icon(Icons.add),
                label: const Text('Report an Issue'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.white,
                  foregroundColor: const Color(0xFF1769AA),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 25),
        const Text(
          'Your Overview',
          style: TextStyle(fontSize: 19, fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 14),
        Row(
          children: [
            statCard('Total Reports', complaints.length, Icons.description),
            const SizedBox(width: 12),
            statCard('Resolved', resolved, Icons.check_circle),
          ],
        ),
        const SizedBox(height: 12),
        Row(
          children: [
            statCard('In Progress', progress, Icons.autorenew),
            const SizedBox(width: 12),
            statCard('Pending', pending, Icons.pending_actions),
          ],
        ),
        const SizedBox(height: 25),
        const Text(
          'Quick Services',
          style: TextStyle(fontSize: 19, fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 12),
        serviceTile(
          Icons.track_changes,
          'Track Complaints',
          'Check your complaint status',
          () => setState(() => selectedIndex = 2),
        ),
        serviceTile(
          Icons.add_circle_outline,
          'Report an Issue',
          'Submit a new civic complaint',
          () => setState(() => selectedIndex = 1),
        ),
        serviceTile(
          Icons.history,
          'Report History',
          'View your submitted complaints',
          () => setState(() => selectedIndex = 2),
        ),
      ],
    );
  }

  // CITIZEN REPORT SCREEN
  Widget buildReportScreen() {
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const Text(
          'Report an Issue',
          style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 8),
        const Text(
          'Provide details about the civic problem.',
          style: TextStyle(color: Colors.grey),
        ),
        const SizedBox(height: 25),
        const Text(
          'Issue Category',
          style: TextStyle(fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 8),
        DropdownButtonFormField<String>(
          initialValue: selectedCategory,
          decoration: const InputDecoration(
            filled: true,
            fillColor: Colors.white,
            border: OutlineInputBorder(),
          ),
          items: categories.map((category) {
            return DropdownMenuItem(value: category, child: Text(category));
          }).toList(),
          onChanged: (value) {
            if (value != null) {
              setState(() => selectedCategory = value);
            }
          },
        ),
        const SizedBox(height: 20),
        const Text('Location', style: TextStyle(fontWeight: FontWeight.bold)),
        const SizedBox(height: 8),
        TextField(
          controller: locationController,
          decoration: const InputDecoration(
            hintText: 'Enter issue location',
            prefixIcon: Icon(Icons.location_on_outlined),
            filled: true,
            fillColor: Colors.white,
            border: OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 20),
        const Text(
          'Description',
          style: TextStyle(fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 8),
        TextField(
          controller: descriptionController,
          maxLines: 5,
          decoration: const InputDecoration(
            hintText: 'Describe the issue...',
            filled: true,
            fillColor: Colors.white,
            border: OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 25),
        SizedBox(
          height: 52,
          child: ElevatedButton.icon(
            onPressed: submitComplaint,
            icon: const Icon(Icons.send),
            label: const Text('Submit Complaint'),
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF1769AA),
              foregroundColor: Colors.white,
            ),
          ),
        ),
      ],
    );
  }

  // CITIZEN TRACKING SCREEN
  Widget buildTrackingScreen() {
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const Text(
          'My Complaints',
          style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 8),
        const Text(
          'Track your submitted civic complaints.',
          style: TextStyle(color: Colors.grey),
        ),
        const SizedBox(height: 20),
        if (complaints.isEmpty)
          const Padding(
            padding: EdgeInsets.only(top: 70),
            child: Column(
              children: [
                Icon(Icons.inbox_outlined, size: 65, color: Colors.grey),
                SizedBox(height: 15),
                Text(
                  'No complaints submitted yet.',
                  style: TextStyle(color: Colors.grey),
                ),
              ],
            ),
          ),
        ...complaints.map((complaint) {
          return Card(
            color: Colors.white,
            margin: const EdgeInsets.only(bottom: 12),
            child: Padding(
              padding: const EdgeInsets.all(15),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    complaint.category,
                    style: const TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text('ID: ${complaint.id}'),
                  Text('Location: ${complaint.location}'),
                  const SizedBox(height: 8),
                  Text(complaint.description),
                  const SizedBox(height: 12),
                  Chip(
                    label: Text(complaint.status),
                    backgroundColor: complaint.status == 'Resolved'
                        ? Colors.green.shade100
                        : Colors.orange.shade100,
                  ),
                ],
              ),
            ),
          );
        }),
      ],
    );
  }

  // CITIZEN PROFILE SCREEN
  Widget buildProfileScreen() {
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const SizedBox(height: 25),
        const CircleAvatar(
          radius: 48,
          backgroundColor: Color(0xFFDCEBFA),
          child: Icon(Icons.person, size: 55, color: Color(0xFF1769AA)),
        ),
        const SizedBox(height: 18),
        const Center(
          child: Text(
            'CivicFix Citizen',
            style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold),
          ),
        ),
        const Center(
          child: Text('Community Member', style: TextStyle(color: Colors.grey)),
        ),
        const SizedBox(height: 30),
        serviceTile(
          Icons.description_outlined,
          'My Reports',
          '${complaints.length} submitted complaints',
          () => setState(() => selectedIndex = 2),
        ),
        serviceTile(
          Icons.info_outline,
          'About CivicFix',
          'From Civic Concerns to Concrete Change',
          () {
            showAboutDialog(
              context: context,
              applicationName: 'CivicFix',
              applicationVersion: '1.0.0',
            );
          },
        ),
        serviceTile(Icons.help_outline, 'Help & Support', 'Get assistance', () {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Support feature coming soon.')),
          );
        }),
      ],
    );
  }

  // CITIZEN STATISTICS CARD
  Widget statCard(String title, int count, IconData icon) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(14),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, color: const Color(0xFF1769AA)),
            const SizedBox(height: 12),
            Text(
              '$count',
              style: const TextStyle(fontSize: 23, fontWeight: FontWeight.bold),
            ),
            Text(
              title,
              style: const TextStyle(color: Colors.grey, fontSize: 12),
            ),
          ],
        ),
      ),
    );
  }

  // CITIZEN SERVICE TILE
  Widget serviceTile(
    IconData icon,
    String title,
    String subtitle,
    VoidCallback onTap,
  ) {
    return Card(
      color: Colors.white,
      elevation: 0,
      margin: const EdgeInsets.only(bottom: 10),
      child: ListTile(
        leading: Icon(icon, color: const Color(0xFF1769AA)),
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
        subtitle: Text(subtitle),
        trailing: const Icon(Icons.arrow_forward_ios, size: 15),
        onTap: onTap,
      ),
    );
  }
}
