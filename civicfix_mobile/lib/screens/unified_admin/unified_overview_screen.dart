import 'package:flutter/material.dart';

import '../../services/api_service.dart';

class UnifiedOverviewScreen extends StatefulWidget {
  const UnifiedOverviewScreen({super.key});

  @override
  State<UnifiedOverviewScreen> createState() => _UnifiedOverviewScreenState();
}

class _UnifiedOverviewScreenState extends State<UnifiedOverviewScreen> {
  Map<String, dynamic>? overview;
  bool isLoading = true;
  String? errorMessage;

  @override
  void initState() {
    super.initState();
    loadOverview();
  }

  Future<void> loadOverview() async {
    setState(() {
      isLoading = true;
      errorMessage = null;
    });

    try {
      final result = await ApiService.getUnifiedOverview();

      if (!mounted) return;

      setState(() {
        overview = result;
        isLoading = false;
      });
    } catch (e) {
      if (!mounted) return;

      setState(() {
        errorMessage = e.toString();
        isLoading = false;
      });
    }
  }

  Widget buildMetricCard(
    String title,
    dynamic value,
    IconData icon,
    Color color,
  ) {
    return Card(
      elevation: 2,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, color: color, size: 28),
            const SizedBox(height: 12),
            Text(
              value?.toString() ?? '0',
              style: const TextStyle(fontSize: 25, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 5),
            Text(
              title,
              style: const TextStyle(fontSize: 13, color: Colors.black54),
            ),
          ],
        ),
      ),
    );
  }

  Widget buildDepartmentCard(dynamic department) {
    final name = department['name']?.toString() ?? 'Department';
    final total = department['total_complaints'] ?? 0;
    final resolved = department['resolved_complaints'] ?? 0;
    final pending = department['unassigned_complaints'] ?? 0;
    final overdue = department['overdue_complaints'] ?? 0;

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              name,
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 12),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                departmentStat('Total', total),
                departmentStat('Resolved', resolved),
                departmentStat('Unassigned', pending),
                departmentStat('Overdue', overdue),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget departmentStat(String title, dynamic value) {
    return Column(
      children: [
        Text(
          value.toString(),
          style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 4),
        Text(
          title,
          style: const TextStyle(fontSize: 11, color: Colors.black54),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final metrics = overview?['metrics'] ?? {};
    final departments = overview?['departments'] as List? ?? [];

    return Scaffold(
      appBar: AppBar(
        title: const Text('CivicFix Admin'),
        backgroundColor: const Color(0xFF12345A),
        foregroundColor: Colors.white,
        actions: [
          IconButton(
            onPressed: loadOverview,
            icon: const Icon(Icons.refresh),
            tooltip: 'Refresh dashboard',
          ),
        ],
      ),
      body: isLoading
          ? const Center(child: CircularProgressIndicator())
          : errorMessage != null
          ? Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(
                      Icons.error_outline,
                      color: Colors.red,
                      size: 45,
                    ),
                    const SizedBox(height: 12),
                    const Text(
                      'Unable to load dashboard',
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(errorMessage!, textAlign: TextAlign.center),
                    const SizedBox(height: 16),
                    ElevatedButton(
                      onPressed: loadOverview,
                      child: const Text('Try Again'),
                    ),
                  ],
                ),
              ),
            )
          : RefreshIndicator(
              onRefresh: loadOverview,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  const Text(
                    'Overview',
                    style: TextStyle(fontSize: 23, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 5),
                  const Text(
                    'Municipal operations dashboard',
                    style: TextStyle(color: Colors.black54),
                  ),
                  const SizedBox(height: 20),

                  // Complaint metrics
                  const Text(
                    'Complaint Statistics',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 10),

                  GridView.count(
                    crossAxisCount: 2,
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    childAspectRatio: 1.35,
                    children: [
                      buildMetricCard(
                        'Total Complaints',
                        metrics['total_complaints'],
                        Icons.report,
                        Colors.blue,
                      ),
                      buildMetricCard(
                        'Unassigned',
                        metrics['unassigned'],
                        Icons.assignment_late,
                        Colors.orange,
                      ),
                      buildMetricCard(
                        'In Progress',
                        metrics['in_progress'],
                        Icons.engineering,
                        Colors.purple,
                      ),
                      buildMetricCard(
                        'Resolved',
                        metrics['resolved'],
                        Icons.check_circle,
                        Colors.green,
                      ),
                      buildMetricCard(
                        'Overdue',
                        metrics['overdue'],
                        Icons.warning,
                        Colors.red,
                      ),
                      buildMetricCard(
                        'Awaiting Verification',
                        metrics['awaiting_verification'],
                        Icons.verified_user,
                        Colors.teal,
                      ),
                    ],
                  ),

                  const SizedBox(height: 24),

                  // Workforce metrics
                  const Text(
                    'Workforce Statistics',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 10),

                  GridView.count(
                    crossAxisCount: 2,
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    childAspectRatio: 1.35,
                    children: [
                      buildMetricCard(
                        'Total Workers',
                        metrics['total_workers'],
                        Icons.people,
                        Colors.blue,
                      ),
                      buildMetricCard(
                        'Available',
                        metrics['available_workers'],
                        Icons.person,
                        Colors.green,
                      ),
                      buildMetricCard(
                        'Busy',
                        metrics['busy_workers'],
                        Icons.work,
                        Colors.orange,
                      ),
                      buildMetricCard(
                        'Off Duty',
                        metrics['off_duty_workers'],
                        Icons.event_busy,
                        Colors.grey,
                      ),
                    ],
                  ),

                  const SizedBox(height: 24),

                  // Department information
                  const Text(
                    'Department Performance',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 10),

                  if (departments.isEmpty)
                    const Card(
                      child: Padding(
                        padding: EdgeInsets.all(20),
                        child: Text('No department information available.'),
                      ),
                    )
                  else
                    ...departments.map(buildDepartmentCard),
                ],
              ),
            ),
    );
  }
}
