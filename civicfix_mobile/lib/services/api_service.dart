import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../config/api_config.dart';

class ApiService {
  static const FlutterSecureStorage storage = FlutterSecureStorage();

  // Common API request function
  static Future<dynamic> _request(
    String method,
    String path, {
    Map<String, String>? query,
    Map<String, dynamic>? body,
  }) async {
    final token = await storage.read(key: 'civicfix_token');

    final uri = Uri.parse('${ApiConfig.baseUrl}$path')
        .replace(queryParameters: query);

    final headers = <String, String>{
      'Content-Type': 'application/json',
      if (token != null) 'Authorization': 'Bearer $token',
    };

    late http.Response response;

    if (method == 'GET') {
      response = await http
          .get(uri, headers: headers)
          .timeout(const Duration(seconds: 15));
    } else if (method == 'POST') {
      response = await http
          .post(uri, headers: headers, body: jsonEncode(body ?? {}))
          .timeout(const Duration(seconds: 15));
    } else if (method == 'PATCH') {
      response = await http
          .patch(uri, headers: headers, body: jsonEncode(body ?? {}))
          .timeout(const Duration(seconds: 15));
    } else {
      throw Exception('Unsupported request method');
    }

    dynamic data;

    try {
      data = jsonDecode(response.body);
    } catch (_) {
      data = response.body;
    }

    if (response.statusCode == 401) {
      await logout();
      throw Exception('Session expired. Please log in again.');
    }

    if (response.statusCode < 200 || response.statusCode >= 300) {
      if (data is Map) {
        throw Exception(data['error'] ?? data['message'] ?? 'Request failed');
      }
      throw Exception('Request failed: ${response.statusCode}');
    }

    return data;
  }

  // Get departments
  static Future<List<dynamic>> getDepartments() async {
    final data = await _request('GET', '/departments');
    return List<dynamic>.from(data);
  }

  // Login
  static Future<Map<String, dynamic>> login({
    required String email,
    required String password,
    required String expectedRole,
  }) async {
    final response = await http
        .post(
          Uri.parse('${ApiConfig.baseUrl}/auth/login'),
          headers: {'Content-Type': 'application/json'},
          body: jsonEncode({
            'email': email,
            'password': password,
            'expectedRole': expectedRole,
          }),
        )
        .timeout(const Duration(seconds: 15));

    final data = jsonDecode(response.body);

    if (response.statusCode == 200) {
      await storage.write(key: 'civicfix_token', value: data['token']);

      return Map<String, dynamic>.from(data['user']);
    }

    throw Exception(data['error'] ?? 'Login failed');
  }

  // Get currently logged-in user
  static Future<Map<String, dynamic>> getCurrentUser() async {
    final data = await _request('GET', '/auth/me');
    return Map<String, dynamic>.from(data);
  }

  // Logout
  static Future<void> logout() async {
    await storage.delete(key: 'civicfix_token');
  }

  // UNIFIED ADMIN: Overview
  static Future<Map<String, dynamic>> getUnifiedOverview() async {
    final data = await _request('GET', '/unified-admin/overview');

    return Map<String, dynamic>.from(data);
  }

  // UNIFIED ADMIN: Reports summary
  static Future<Map<String, dynamic>> getUnifiedReports() async {
    final data = await _request('GET', '/unified-admin/reports/summary');

    return Map<String, dynamic>.from(data);
  }

  // UNIFIED ADMIN: Complaints directory with filters
  static Future<List<dynamic>> getUnifiedComplaints({
    String? departmentId,
    String? category,
    String? status,
    String? priority,
    String? workerId,
    String? overdueStatus,
    String? sort,
    String? search,
  }) async {
    final query = <String, String>{};

    if (departmentId != null && departmentId.isNotEmpty) {
      query['department_id'] = departmentId;
    }

    if (category != null && category.isNotEmpty) {
      query['category'] = category;
    }

    if (status != null && status.isNotEmpty) {
      query['status'] = status;
    }

    if (priority != null && priority.isNotEmpty) {
      query['priority'] = priority;
    }

    if (workerId != null && workerId.isNotEmpty) {
      query['worker_id'] = workerId;
    }

    if (overdueStatus != null && overdueStatus.isNotEmpty) {
      query['overdue_status'] = overdueStatus;
    }

    if (sort != null && sort.isNotEmpty) {
      query['sort'] = sort;
    }

    if (search != null && search.isNotEmpty) {
      query['search'] = search;
    }

    final data = await _request(
      'GET',
      '/unified-admin/complaints',
      query: query.isEmpty ? null : query,
    );

    return List<dynamic>.from(data);
  }

  // UNIFIED ADMIN: Workers directory
  static Future<List<dynamic>> getUnifiedWorkers({
    String? departmentId,
    String? availability,
    String? search,
    String? sort,
  }) async {
    final query = <String, String>{};

    if (departmentId != null && departmentId.isNotEmpty) {
      query['department_id'] = departmentId;
    }

    if (availability != null && availability.isNotEmpty) {
      query['availability'] = availability;
    }

    if (search != null && search.isNotEmpty) {
      query['search'] = search;
    }

    if (sort != null && sort.isNotEmpty) {
      query['sort'] = sort;
    }

    final data = await _request(
      'GET',
      '/unified-admin/workers',
      query: query.isEmpty ? null : query,
    );

    return List<dynamic>.from(data);
  }

  // UNIFIED ADMIN: Worker profile
  static Future<Map<String, dynamic>> getUnifiedWorkerProfile(
    int workerId,
  ) async {
    final data = await _request('GET', '/unified-admin/workers/$workerId');

    return Map<String, dynamic>.from(data);
  }

  // UNIFIED ADMIN: Create worker
  static Future<Map<String, dynamic>> createUnifiedWorker({
    required String name,
    required String email,
    required int departmentId,
    String? phone,
    String? password,
    String? skills,
    int? age,
    String? dutyStatus,
    int? maxCapacity,
  }) async {
    final body = <String, dynamic>{
      'name': name,
      'email': email,
      'department_id': departmentId,
      if (phone != null && phone.isNotEmpty) 'phone': phone,
      if (password != null && password.isNotEmpty) 'password': password,
      if (skills != null && skills.isNotEmpty) 'skills': skills,
      if (age != null) 'age': age,
      if (dutyStatus != null) 'duty_status': dutyStatus,
      if (maxCapacity != null) 'max_capacity': maxCapacity,
    };

    final data = await _request('POST', '/unified-admin/workers', body: body);

    return Map<String, dynamic>.from(data);
  }

  // UNIFIED ADMIN: Update worker
  static Future<Map<String, dynamic>> updateUnifiedWorker({
    required int workerId,
    String? name,
    int? age,
    String? skills,
    String? dutyStatus,
    int? maxCapacity,
    String? status,
  }) async {
    final body = <String, dynamic>{
      if (name != null) 'name': name,
      if (age != null) 'age': age,
      if (skills != null) 'skills': skills,
      if (dutyStatus != null) 'duty_status': dutyStatus,
      if (maxCapacity != null) 'max_capacity': maxCapacity,
      if (status != null) 'status': status,
    };

    final data = await _request(
      'PATCH',
      '/unified-admin/workers/$workerId',
      body: body,
    );

    return Map<String, dynamic>.from(data);
  }

  // UNIFIED ADMIN: Get eligible technicians for a complaint
  static Future<Map<String, dynamic>> getEligibleTechnicians(
    int complaintId,
  ) async {
    final data = await _request(
      'GET',
      '/unified-admin/complaints/$complaintId/eligible-technicians',
    );

    return Map<String, dynamic>.from(data);
  }

  // UNIFIED ADMIN: Assign complaint to worker
  static Future<Map<String, dynamic>> assignComplaint({
    required int complaintId,
    required int workerId,
    String? deadline,
    int? durationMinutes,
    String? instructions,
    bool allowCrossDepartment = false,
    String? crossDepartmentReason,
  }) async {
    final body = <String, dynamic>{
      'complaint_id': complaintId,
      'worker_id': workerId,
      if (deadline != null) 'deadline': deadline,
      if (durationMinutes != null) 'durationMinutes': durationMinutes,
      if (instructions != null) 'instructions': instructions,
      'allow_cross_department': allowCrossDepartment,
      if (crossDepartmentReason != null)
        'cross_department_reason': crossDepartmentReason,
    };

    final data = await _request('POST', '/unified-admin/assign', body: body);

    return Map<String, dynamic>.from(data);
  }

  // Get complaint details
  static Future<Map<String, dynamic>> getComplaintDetails(
    int complaintId,
  ) async {
    final data = await _request('GET', '/complaints/$complaintId');

    return Map<String, dynamic>.from(data);
  }

  // Get notifications
  static Future<List<dynamic>> getNotifications() async {
    final data = await _request('GET', '/notifications');

    return List<dynamic>.from(data);
  }

  // Mark one notification as read
  static Future<void> markNotificationRead(int notificationId) async {
    await _request('PATCH', '/notifications/$notificationId/read');
  }

  // Mark all notifications as read
  static Future<void> markAllNotificationsRead() async {
    await _request('PATCH', '/notifications/mark-all-read');
  }
}
