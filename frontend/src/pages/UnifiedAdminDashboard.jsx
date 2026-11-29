import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { resolveMediaUrl } from '../config/api';

export default function UnifiedAdminDashboard() {
  const { user, token, logout, API_BASE } = useAuth();
  const navigate = useNavigate();

  // Navigation tab state: 'overview' | 'departments' | 'complaints' | 'workers'
  const [activeTab, setActiveTab] = useState('overview');

  // Loading & Error States
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState({ type: '', text: '' });

  // Overview Data
  const [metrics, setMetrics] = useState({
    total_complaints: 0,
    unassigned: 0,
    assigned: 0,
    in_progress: 0,
    awaiting_verification: 0,
    resolved: 0,
    overdue: 0,
    total_workers: 0,
    available_workers: 0,
    busy_workers: 0,
    off_duty_workers: 0,
    unavailable_workers: 0,
    at_capacity_workers: 0
  });
  const [departmentOverview, setDepartmentOverview] = useState([]);
  const [deptSortField, setDeptSortField] = useState('total_complaints');
  const [deptSortOrder, setDeptSortOrder] = useState('desc');

  // Complaints Table State & Filters
  const [complaints, setComplaints] = useState([]);
  const [complaintsLoading, setComplaintsLoading] = useState(false);
  const [deptFilter, setDeptFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [workerFilter, setWorkerFilter] = useState('All');
  const [overdueFilter, setOverdueFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState('newest');

  // Workers Directory State & Filters
  const [workers, setWorkers] = useState([]);
  const [workersLoading, setWorkersLoading] = useState(false);
  const [workerDeptFilter, setWorkerDeptFilter] = useState('All');
  const [workerAvailabilityFilter, setWorkerAvailabilityFilter] = useState('All');
  const [workerSearch, setWorkerSearch] = useState('');
  const [workerSort, setWorkerSort] = useState('worker_code');

  // Modals & Panels State
  const [selectedComplaint, setSelectedComplaint] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  // Assignment Modal
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [assigningComplaint, setAssigningComplaint] = useState(null);
  const [assignWorkerId, setAssignWorkerId] = useState('');
  const [assignDeadlineMinutes, setAssignDeadlineMinutes] = useState('2880'); // 48h
  const [customDeadline, setCustomDeadline] = useState('');
  const [assignInstructions, setAssignInstructions] = useState('');
  const [allowCrossDept, setAllowCrossDept] = useState(false);
  const [crossDeptReason, setCrossDeptReason] = useState('');
  const [assignTechsLoading, setAssignTechsLoading] = useState(false);
  const [assignTechsError, setAssignTechsError] = useState(null);
  const [assignTechsData, setAssignTechsData] = useState({
    registered_in_dept: 0,
    department_name: '',
    technicians: []
  });

  // Worker Profile Modal
  const [selectedWorkerProfile, setSelectedWorkerProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);

  // Edit Worker Modal
  const [editingWorker, setEditingWorker] = useState(null);
  const [editWorkerForm, setEditWorkerForm] = useState({
    name: '',
    age: '',
    skills: '',
    duty_status: 'AVAILABLE',
    max_capacity: 3,
    status: 'ACTIVE'
  });

  // Add Worker Modal (POST /api/unified-admin/workers)
  const [showAddWorkerModal, setShowAddWorkerModal] = useState(false);
  const [addWorkerError, setAddWorkerError] = useState('');
  const [addWorkerForm, setAddWorkerForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    department_id: '',
    skills: '',
    age: 30,
    duty_status: 'AVAILABLE',
    max_capacity: 3
  });

  // Re-route Modal
  const [showRouteModal, setShowRouteModal] = useState(false);
  const [routingComplaint, setRoutingComplaint] = useState(null);
  const [targetDeptId, setTargetDeptId] = useState('');
  const [routeNotes, setRouteNotes] = useState('');

  // Notifications drawer / dropdown
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState([]);

  // Reports Modal State & Live Sync
  const [showReportsModal, setShowReportsModal] = useState(false);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportsData, setReportsData] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(() => {
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
    return `${dateStr}, ${timeStr}`;
  });

  // Department Display Helper
  const getDeptDisplay = (name = '', code = '') => {
    const lower = (name + ' ' + code).toLowerCase();
    if (lower.includes('road')) return { short: 'Roads', icon: '🛣️' };
    if (lower.includes('sanitat') || lower.includes('waste') || lower.includes('garbage')) return { short: 'Garbage', icon: '🗑️' };
    if (lower.includes('light') || lower.includes('electr')) return { short: 'Streetlights', icon: '💡' };
    if (lower.includes('water')) return { short: 'Water Supply', icon: '💧' };
    if (lower.includes('drain') || lower.includes('sewer')) return { short: 'Drainage', icon: '🚰' };
    if (lower.includes('park') || lower.includes('hort')) return { short: 'Parks', icon: '🌳' };
    if (lower.includes('build')) return { short: 'Buildings', icon: '🏢' };
    if (lower.includes('health')) return { short: 'Health', icon: '🏥' };
    if (lower.includes('traffic')) return { short: 'Traffic', icon: '🚦' };
    return { short: 'Facilities', icon: '🏛️' };
  };

  // Clear filters helper
  const resetComplaintFilters = () => {
    setDeptFilter('All');
    setStatusFilter('All');
    setPriorityFilter('All');
    setCategoryFilter('All');
    setWorkerFilter('All');
    setOverdueFilter('All');
    setSearchQuery('');
    setSortOrder('newest');
  };

  const resetWorkerFilters = () => {
    setWorkerDeptFilter('All');
    setWorkerAvailabilityFilter('All');
    setWorkerSearch('');
    setWorkerSort('worker_code');
  };

  // 1. Load Overview Metrics & Department Breakdown
  const loadOverview = async () => {
    try {
      setLoading(true);
      const res = await fetch(`${API_BASE}/unified-admin/overview`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setMetrics(data.metrics || {});
        setDepartmentOverview(data.departments || []);
        const now = new Date();
        const dateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
        const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
        setLastUpdated(`${dateStr}, ${timeStr}`);
      }
    } catch (err) {
      console.error('Error loading overview:', err);
    } finally {
      setLoading(false);
    }
  };

  // Reports Summary Handler
  const loadReports = async () => {
    try {
      setReportsLoading(true);
      setShowReportsModal(true);
      const res = await fetch(`${API_BASE}/unified-admin/reports/summary`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setReportsData(await res.json());
      }
    } catch (err) {
      console.error('Error loading reports:', err);
    } finally {
      setReportsLoading(false);
    }
  };

  // Download CSV Handler
  const handleDownloadCsv = async () => {
    try {
      const res = await fetch(`${API_BASE}/unified-admin/reports/csv`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Failed to download CSV');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'civicfix_municipal_complaints_report.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Download error:', err);
      setFeedbackMsg({ type: 'error', text: 'Failed to download CSV report.' });
    }
  };

  // Mark All Notifications Read Handler
  const handleMarkAllNotificationsRead = async () => {
    try {
      const res = await fetch(`${API_BASE}/notifications/mark-all-read`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        loadNotifications();
      }
    } catch (err) {
      console.error('Error marking all notifications read:', err);
    }
  };

  // 2. Load Unified Complaints Table
  const loadComplaints = async () => {
    try {
      setComplaintsLoading(true);
      const params = new URLSearchParams();
      if (deptFilter !== 'All') params.append('department_id', deptFilter);
      if (statusFilter !== 'All') params.append('status', statusFilter);
      if (priorityFilter !== 'All') params.append('priority', priorityFilter);
      if (categoryFilter !== 'All') params.append('category', categoryFilter);
      if (workerFilter !== 'All') params.append('worker_id', workerFilter);
      if (overdueFilter === 'overdue') params.append('overdue_status', 'overdue');
      else if (overdueFilter === 'on_schedule') params.append('overdue_status', 'on_schedule');
      if (searchQuery.trim()) params.append('search', searchQuery.trim());
      if (sortOrder) params.append('sort', sortOrder);

      const res = await fetch(`${API_BASE}/unified-admin/complaints?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setComplaints(await res.json());
      }
    } catch (err) {
      console.error('Error loading complaints:', err);
    } finally {
      setComplaintsLoading(false);
    }
  };

  // 3. Load Workers Directory
  const loadWorkers = async () => {
    try {
      setWorkersLoading(true);
      const params = new URLSearchParams();
      if (workerDeptFilter !== 'All') params.append('department_id', workerDeptFilter);
      if (workerAvailabilityFilter !== 'All') params.append('availability', workerAvailabilityFilter);
      if (workerSearch.trim()) params.append('search', workerSearch.trim());
      if (workerSort) params.append('sort', workerSort);

      const res = await fetch(`${API_BASE}/unified-admin/workers?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setWorkers(await res.json());
      }
    } catch (err) {
      console.error('Error loading workers:', err);
    } finally {
      setWorkersLoading(false);
    }
  };

  // 4. Load Notifications
  const loadNotifications = async () => {
    try {
      const res = await fetch(`${API_BASE}/notifications`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setNotifications(await res.json());
      }
    } catch (err) {
      console.error('Error loading notifications:', err);
    }
  };

  // Initial & Tab-based effects
  useEffect(() => {
    loadOverview();
    loadNotifications();
    loadWorkers();
  }, []);

  useEffect(() => {
    if (activeTab === 'complaints' || activeTab === 'overview') {
      loadComplaints();
    }
  }, [activeTab, deptFilter, statusFilter, priorityFilter, categoryFilter, workerFilter, overdueFilter, sortOrder]);

  useEffect(() => {
    if (activeTab === 'workers' || activeTab === 'departments') {
      loadWorkers();
    }
  }, [activeTab, workerDeptFilter, workerAvailabilityFilter, workerSort]);

  // Load Eligible Technicians for Assignment Modal
  const fetchEligibleTechnicians = async (complaintId) => {
    if (!complaintId) return;
    try {
      setAssignTechsLoading(true);
      setAssignTechsError(null);
      const res = await fetch(`${API_BASE}/unified-admin/complaints/${complaintId}/eligible-technicians`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to fetch eligible technicians from server');
      }
      const data = await res.json();
      setAssignTechsData(data);
    } catch (err) {
      console.error('Error fetching technicians for assignment:', err);
      setAssignTechsError(err.message || 'Could not load department technicians.');
    } finally {
      setAssignTechsLoading(false);
    }
  };

  const openAssignModal = (complaint = null) => {
    const target = complaint || complaints.find(c => !c.assigned_worker_id && c.status !== 'Resolved') || complaints[0] || null;
    setAssigningComplaint(target);
    setAssignWorkerId(target && target.assigned_worker_id ? target.assigned_worker_id.toString() : '');
    setAssignDeadlineMinutes('2880');
    setCustomDeadline('');
    setAssignInstructions('');
    setAllowCrossDept(false);
    setCrossDeptReason('');
    setAssignTechsError(null);
    setShowAssignModal(true);
    if (target) {
      fetchEligibleTechnicians(target.id);
    }
  };

  // Open Complaint Details
  const openComplaintDetails = async (id) => {
    try {
      setDetailsLoading(true);
      const res = await fetch(`${API_BASE}/complaints/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setSelectedComplaint(await res.json());
      }
    } catch (err) {
      console.error('Error opening complaint details:', err);
    } finally {
      setDetailsLoading(false);
    }
  };

  // Open Worker Profile
  const openWorkerProfile = async (id) => {
    try {
      setProfileLoading(true);
      const res = await fetch(`${API_BASE}/unified-admin/workers/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setSelectedWorkerProfile(await res.json());
      }
    } catch (err) {
      console.error('Error opening worker profile:', err);
    } finally {
      setProfileLoading(false);
    }
  };

  // Quick Toggle Worker Duty Status
  const handleToggleDutyStatus = async (workerId, currentDuty) => {
    try {
      setActionLoading(true);
      const newStatus = currentDuty === 'AVAILABLE' ? 'OFF_DUTY' : 'AVAILABLE';
      const res = await fetch(`${API_BASE}/unified-admin/workers/${workerId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ duty_status: newStatus })
      });
      if (res.ok) {
        setFeedbackMsg({ type: 'success', text: `Duty status updated to ${newStatus}` });
        loadWorkers();
        loadOverview();
        if (selectedWorkerProfile && selectedWorkerProfile.worker.id === workerId) {
          openWorkerProfile(workerId);
        }
      }
    } catch (err) {
      setFeedbackMsg({ type: 'error', text: err.message });
    } finally {
      setActionLoading(false);
      setTimeout(() => setFeedbackMsg({ type: '', text: '' }), 4000);
    }
  };

  // Save Worker Profile Edits
  const handleSaveWorkerProfile = async (e) => {
    e.preventDefault();
    if (!editingWorker) return;
    try {
      setActionLoading(true);
      const res = await fetch(`${API_BASE}/unified-admin/workers/${editingWorker.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(editWorkerForm)
      });
      if (res.ok) {
        setFeedbackMsg({ type: 'success', text: `Worker ${editingWorker.worker_code} profile updated successfully` });
        setEditingWorker(null);
        loadWorkers();
        loadOverview();
      } else {
        const d = await res.json();
        setFeedbackMsg({ type: 'error', text: d.error || 'Failed to update worker' });
      }
    } catch (err) {
      setFeedbackMsg({ type: 'error', text: err.message });
    } finally {
      setActionLoading(false);
      setTimeout(() => setFeedbackMsg({ type: '', text: '' }), 4000);
    }
  };

  // Add New Technician to Department
  const handleAddWorkerSubmit = async (e) => {
    e.preventDefault();
    setAddWorkerError('');
    const pw = addWorkerForm.password || '';
    if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) {
      return setAddWorkerError('Password must be at least 8 characters and include at least one letter and one number.');
    }
    if (!addWorkerForm.department_id) {
      return setAddWorkerError('Please select a target municipal department.');
    }

    try {
      setActionLoading(true);
      const res = await fetch(`${API_BASE}/unified-admin/workers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(addWorkerForm)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return setAddWorkerError(data.error || 'Failed to add technician');
      }
      setShowAddWorkerModal(false);
      setAddWorkerForm({
        name: '',
        email: '',
        phone: '',
        password: '',
        department_id: '',
        skills: '',
        age: 30,
        duty_status: 'AVAILABLE',
        max_capacity: 3
      });
      setFeedbackMsg({ type: 'success', text: data.message || 'Technician registered successfully' });
      loadWorkers();
      loadOverview();
      setTimeout(() => setFeedbackMsg({ type: '', text: '' }), 4500);
    } catch (err) {
      setAddWorkerError(err.message || 'Network error adding technician');
    } finally {
      setActionLoading(false);
    }
  };

  // Submit Smart Assignment
  const handleAssignWorkerSubmit = async (e) => {
    e.preventDefault();
    if (!assigningComplaint || !assignWorkerId) return;

    try {
      setActionLoading(true);
      const payload = {
        complaint_id: assigningComplaint.id,
        worker_id: parseInt(assignWorkerId, 10),
        instructions: assignInstructions,
        allow_cross_department: allowCrossDept,
        cross_department_reason: crossDeptReason
      };

      if (assignDeadlineMinutes === 'custom') {
        payload.deadline = customDeadline;
      } else {
        payload.durationMinutes = parseInt(assignDeadlineMinutes, 10);
      }

      const res = await fetch(`${API_BASE}/unified-admin/assign`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (res.ok) {
        setFeedbackMsg({ type: 'success', text: data.message });
        setShowAssignModal(false);
        setAssigningComplaint(null);
        setAssignWorkerId('');
        setAssignInstructions('');
        setAllowCrossDept(false);
        setCrossDeptReason('');
        loadComplaints();
        loadOverview();
        loadWorkers();
        if (selectedComplaint && selectedComplaint.id === assigningComplaint.id) {
          openComplaintDetails(assigningComplaint.id);
        }
      } else {
        setFeedbackMsg({ type: 'error', text: data.error || 'Assignment rejected' });
      }
    } catch (err) {
      setFeedbackMsg({ type: 'error', text: err.message });
    } finally {
      setActionLoading(false);
      setTimeout(() => setFeedbackMsg({ type: '', text: '' }), 5000);
    }
  };

  // Submit Administrative Sector Re-route
  const handleRouteSubmit = async (e) => {
    e.preventDefault();
    if (!routingComplaint || !targetDeptId) return;

    try {
      setActionLoading(true);
      const res = await fetch(`${API_BASE}/superadmin/complaints/${routingComplaint.id}/route`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          department_id: parseInt(targetDeptId, 10),
          notes: routeNotes,
          create_mapping: false
        })
      });

      const data = await res.json();
      if (res.ok) {
        setFeedbackMsg({ type: 'success', text: data.message });
        setShowRouteModal(false);
        setRoutingComplaint(null);
        setTargetDeptId('');
        setRouteNotes('');
        loadComplaints();
        loadOverview();
        if (selectedComplaint && selectedComplaint.id === routingComplaint.id) {
          openComplaintDetails(routingComplaint.id);
        }
      } else {
        setFeedbackMsg({ type: 'error', text: data.error || 'Re-route failed' });
      }
    } catch (err) {
      setFeedbackMsg({ type: 'error', text: err.message });
    } finally {
      setActionLoading(false);
      setTimeout(() => setFeedbackMsg({ type: '', text: '' }), 5000);
    }
  };

  // Sorted department overview
  const sortedDepartments = [...departmentOverview].sort((a, b) => {
    let aVal = a[deptSortField];
    let bVal = b[deptSortField];
    if (typeof aVal === 'string') {
      return deptSortOrder === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
    }
    return deptSortOrder === 'asc' ? aVal - bVal : bVal - aVal;
  });

  return (
    <div className="min-h-screen bg-[#F4F8FD] text-maintext pb-16">
      
      {/* ======================================================== */}
      {/* A. TOP NAVIGATION BAR (CivicFix Branding & Command)     */}
      {/* ======================================================== */}
      {/* ======================================================== */}
      {/* A. OPERATIONS COMMAND TOOLBAR                           */}
      {/* ======================================================== */}
      <div className="bg-white border-b border-slate-200/80 sticky top-20 z-40 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            
            {/* Left: Branding & Role Identification */}
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-civicblue text-white flex items-center justify-center font-black shadow-xs flex-shrink-0">
                <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                </svg>
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-extrabold text-deepnavy leading-tight tracking-tight">
                    Unified Admin Operations Command
                  </h1>
                  <span className="text-[11px] font-semibold bg-sky-100 text-civicblue px-2.5 py-0.5 rounded-full border border-sky-200">
                    Civic System
                  </span>
                </div>
                <p className="text-xs text-mutedtext mt-0.5">
                  Administrator: <strong className="text-deepnavy">{user?.name || 'Unified Administrator'}</strong> | Real-time citywide complaint management & workforce operations.
                </p>
              </div>
            </div>

            {/* Right: Quick Search, Notifications, Refresh & Last Updated */}
            <div className="flex items-center gap-2.5 flex-wrap">
              
              {/* Global Search Input */}
              <div className="relative w-56 sm:w-72">
                <input
                  type="text"
                  placeholder="Search complaint ID, title, location..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setActiveTab('complaints');
                      loadComplaints();
                    }
                  }}
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-full border border-slate-200 bg-white shadow-2xs focus:ring-2 focus:ring-civicblue focus:border-transparent outline-none text-slate-800 placeholder-slate-400"
                />
                <span className="absolute left-2.5 top-2 text-slate-400 text-xs">🔍</span>
              </div>

              {/* Notification Popover Button */}
              <div className="relative">
                <button
                  onClick={() => setShowNotifications(!showNotifications)}
                  className="relative p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer"
                  title="Notifications & SLA alerts"
                >
                  <span className="text-sm">🔔</span>
                  {notifications.filter(n => !n.is_read).length > 0 && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center">
                      {notifications.filter(n => !n.is_read).length}
                    </span>
                  )}
                </button>

                {showNotifications && (
                  <div className="fixed inset-x-4 top-20 sm:inset-auto sm:right-0 sm:mt-2 w-auto sm:w-80 max-w-sm sm:max-w-none mx-auto sm:mx-0 bg-white rounded-2xl shadow-xl border border-slate-200 p-4 z-50 animate-fade-in">
                    <div className="flex justify-between items-center mb-3 pb-2 border-b border-slate-100">
                      <span className="font-bold text-xs text-deepnavy uppercase tracking-wider">
                        Operational Alerts ({notifications.length})
                      </span>
                      <div className="flex items-center gap-2">
                        {notifications.some(n => !n.is_read) && (
                          <button
                            onClick={handleMarkAllNotificationsRead}
                            className="text-[10px] text-civicblue hover:underline font-bold"
                          >
                            Mark all read
                          </button>
                        )}
                        <button
                          onClick={() => setShowNotifications(false)}
                          className="text-xs text-mutedtext hover:text-deepnavy font-bold"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                      {notifications.length === 0 ? (
                        <p className="text-xs text-mutedtext italic py-4 text-center">No notifications available.</p>
                      ) : (
                        notifications.slice(0, 10).map((n) => (
                          <div
                            key={n.id}
                            onClick={() => {
                              if (n.complaint_id) {
                                openComplaintDetails(n.complaint_id);
                                setShowNotifications(false);
                              }
                            }}
                            className={`p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                              n.is_read ? 'bg-slate-50 border-slate-100 opacity-70' : 'bg-blue-50/50 border-blue-200'
                            }`}
                          >
                            <div className="flex justify-between items-start">
                              <span className="font-bold text-deepnavy">{n.title}</span>
                              {!n.is_read && <span className="w-1.5 h-1.5 rounded-full bg-civicblue inline-block mt-1" />}
                            </div>
                            <div className="text-slate-600 mt-0.5 text-[11px]">{n.message}</div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Super Admin Switch link (if authorized) */}
              {user?.role === 'SUPER_ADMIN' && (
                <Link
                  to="/super-admin/dashboard"
                  className="px-3 py-1.5 rounded-xl border border-purple-200 bg-purple-50 hover:bg-purple-100 text-violetaccent text-xs font-bold transition-colors"
                >
                  ⚡ Super Admin Mode
                </Link>
              )}

              {/* Refresh Button */}
              <button
                onClick={() => {
                  loadOverview();
                  loadComplaints();
                  loadWorkers();
                  loadNotifications();
                }}
                disabled={loading || complaintsLoading || workersLoading}
                className="px-3.5 py-1.5 rounded-xl bg-civicblue hover:bg-brightblue text-white font-bold text-xs shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <span>↻</span>
                <span>Refresh Data</span>
              </button>

              {/* Last Updated Timestamp with Live Sync Dot */}
              <div className="text-[11px] text-right pl-1 hidden sm:block">
                <span className="text-slate-400 block text-[9px] uppercase tracking-wider">Last updated</span>
                <span className="text-slate-700 font-semibold text-xs flex items-center gap-1.5 justify-end">
                  {lastUpdated}
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse inline-block" title="Live Database Synchronized" />
                </span>
              </div>
            </div>

          </div>
        </div>

        {/* Global Feedback Banner */}
        {feedbackMsg.text && (
          <div className={`px-4 py-2 text-xs font-bold text-center ${
            feedbackMsg.type === 'error' ? 'bg-red-500 text-white' : 'bg-emerald-600 text-white'
          }`}>
            {feedbackMsg.text}
          </div>
        )}

        {/* B. NAVIGATION TABS BAR (Matching Second Preview Layout) */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex gap-2 border-t border-slate-100 pt-2 pb-2.5 overflow-x-auto">
          {[
            { id: 'overview', icon: '🖥️', label: 'Command Overview' },
            { id: 'departments', icon: '🏛️', label: departmentOverview.length > 0 ? `All ${departmentOverview.length} Departments` : 'All Departments', count: departmentOverview.length },
            { id: 'complaints', icon: '📋', label: 'Consolidated Complaints', count: metrics.total_complaints ?? complaints.length ?? 0 },
            { id: 'workers', icon: '👷', label: `Workforce Availability (${metrics.total_workers ?? workers.length ?? 0})`, count: metrics.total_workers ?? workers.length ?? 0 }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-1.5 text-xs font-bold rounded-full transition-all whitespace-nowrap flex items-center gap-2 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-sky-50 text-civicblue border border-sky-200 shadow-2xs font-extrabold'
                  : 'bg-transparent text-slate-600 hover:text-deepnavy hover:bg-slate-100/60'
              }`}
            >
              <span>{tab.icon}</span>
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                  activeTab === tab.id ? 'bg-civicblue text-white' : 'bg-slate-200 text-slate-700'
                }`}>
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-6">

        {/* ======================================================== */}
        {/* TAB 1: COMMAND OVERVIEW (MATCHING SECOND PREVIEW EXACTLY)*/}
        {/* ======================================================== */}
        {activeTab === 'overview' && (() => {
          const totalW = metrics.total_workers ?? workers.length ?? 0;
          const availW = metrics.available_workers ?? 0;
          const busyW = metrics.busy_workers ?? 0;
          const offDutyW = metrics.off_duty_workers ?? 0;
          const unavailW = metrics.unavailable_workers ?? 0;

          const availPct = totalW > 0 ? Math.round((availW / totalW) * 100) : 0;
          const busyPct = totalW > 0 ? Math.round((busyW / totalW) * 100) : 0;
          const offDutyPct = totalW > 0 ? Math.round((offDutyW / totalW) * 100) : 0;
          const unavailPct = totalW > 0 ? Math.max(0, 100 - (availPct + busyPct + offDutyPct)) : 0;

          const circ = 326.7; // 2 * Math.PI * 52

          return (
            <div className="space-y-6 animate-fade-in">
              
              {/* Row 1: Complaint Metrics Cards (7 Cards Row) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                
                {/* 1. TOTAL LOGGED */}
                <div
                  onClick={() => { setActiveTab('complaints'); resetComplaintFilters(); }}
                  className="bg-white p-3.5 rounded-2xl border border-slate-200/90 shadow-2xs cursor-pointer hover:border-civicblue hover:shadow-xs transition-all flex items-center gap-3"
                  title="View all complaints across all 10 departments"
                >
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center flex-shrink-0 text-base shadow-2xs">
                    📄
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total Logged</div>
                    <div className="text-xl font-black text-deepnavy leading-tight">{metrics.total_complaints ?? 0}</div>
                    <div className="text-[10px] text-civicblue font-semibold mt-0.5">+{metrics.today_logged || 0} today</div>
                  </div>
                </div>

                {/* 2. UNASSIGNED */}
                <div
                  onClick={() => { setActiveTab('complaints'); resetComplaintFilters(); setWorkerFilter('unassigned'); }}
                  className="bg-white p-3.5 rounded-2xl border border-red-100 shadow-2xs cursor-pointer hover:border-red-300 hover:shadow-xs transition-all flex items-center gap-3"
                  title="Filter unassigned complaints"
                >
                  <div className="w-10 h-10 rounded-xl bg-red-50 text-red-500 flex items-center justify-center flex-shrink-0 text-base shadow-2xs">
                    ✋
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-red-500">Unassigned</div>
                    <div className="text-xl font-black text-deepnavy leading-tight">{metrics.unassigned ?? 0}</div>
                    <div className="text-[10px] text-red-400 font-medium mt-0.5">Need assignment</div>
                  </div>
                </div>

                {/* 3. ASSIGNED */}
                <div
                  onClick={() => { setActiveTab('complaints'); resetComplaintFilters(); setStatusFilter('Assigned'); }}
                  className="bg-white p-3.5 rounded-2xl border border-purple-100 shadow-2xs cursor-pointer hover:border-purple-300 hover:shadow-xs transition-all flex items-center gap-3"
                  title="Filter assigned complaints"
                >
                  <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center flex-shrink-0 text-base shadow-2xs">
                    👥
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-purple-600">Assigned</div>
                    <div className="text-xl font-black text-deepnavy leading-tight">{metrics.assigned ?? 0}</div>
                    <div className="text-[10px] text-slate-400 font-medium mt-0.5">In progress</div>
                  </div>
                </div>

                {/* 4. IN PROGRESS */}
                <div
                  onClick={() => { setActiveTab('complaints'); resetComplaintFilters(); setStatusFilter('In Progress'); }}
                  className="bg-white p-3.5 rounded-2xl border border-amber-100 shadow-2xs cursor-pointer hover:border-amber-300 hover:shadow-xs transition-all flex items-center gap-3"
                  title="Filter active field crew operations"
                >
                  <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-500 flex items-center justify-center flex-shrink-0 text-base shadow-2xs">
                    ⏰
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-amber-600">In Progress</div>
                    <div className="text-xl font-black text-deepnavy leading-tight">{metrics.in_progress ?? 0}</div>
                    <div className="text-[10px] text-slate-400 font-medium mt-0.5">On-site repairs</div>
                  </div>
                </div>

                {/* 5. VERIFICATION */}
                <div
                  onClick={() => { setActiveTab('complaints'); resetComplaintFilters(); setStatusFilter('Awaiting Verification'); }}
                  className="bg-white p-3.5 rounded-2xl border border-violet-100 shadow-2xs cursor-pointer hover:border-violet-300 hover:shadow-xs transition-all flex items-center gap-3"
                  title="Filter complaints awaiting inspection"
                >
                  <div className="w-10 h-10 rounded-xl bg-violet-50 text-violetaccent flex items-center justify-center flex-shrink-0 text-base shadow-2xs">
                    🎯
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-violetaccent">Verification</div>
                    <div className="text-xl font-black text-deepnavy leading-tight">{metrics.awaiting_verification ?? 0}</div>
                    <div className="text-[10px] text-slate-400 font-medium mt-0.5">Awaiting check</div>
                  </div>
                </div>

                {/* 6. RESOLVED */}
                <div
                  onClick={() => { setActiveTab('complaints'); resetComplaintFilters(); setStatusFilter('Resolved'); }}
                  className="bg-white p-3.5 rounded-2xl border border-emerald-100 shadow-2xs cursor-pointer hover:border-emerald-300 hover:shadow-xs transition-all flex items-center gap-3"
                  title="Filter officially resolved complaints"
                >
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-tealaccent flex items-center justify-center flex-shrink-0 text-base shadow-2xs">
                    ✓
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-tealaccent">Resolved</div>
                    <div className="text-xl font-black text-deepnavy leading-tight">{metrics.resolved ?? 0}</div>
                    <div className="text-[10px] text-slate-400 font-medium mt-0.5">Completed this week</div>
                  </div>
                </div>

                {/* 7. SLA OVERDUE */}
                <div
                  onClick={() => { setActiveTab('complaints'); resetComplaintFilters(); setOverdueFilter('overdue'); }}
                  className="bg-white p-3.5 rounded-2xl border border-red-100 shadow-2xs cursor-pointer hover:border-red-300 hover:shadow-xs transition-all flex items-center gap-3"
                  title="Filter SLA overdue complaints"
                >
                  <div className="w-10 h-10 rounded-xl bg-red-50 text-red-500 flex items-center justify-center flex-shrink-0 text-base shadow-2xs">
                    🔔
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-red-600">SLA Overdue</div>
                    <div className="text-xl font-black text-red-600 leading-tight">{metrics.overdue ?? 0}</div>
                    <div className="text-[10px] text-red-400 font-medium mt-0.5">Needs attention</div>
                  </div>
                </div>

              </div>

              {/* Row 2: Middle Row Two-Column Grid (Workforce Overview + Department Performance) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                
                {/* Left Card: Workforce Availability & Capacity (7 cols / ~58%) */}
                <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 flex flex-col justify-between">
                  {/* Card Header */}
                  <div className="flex justify-between items-center pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm">📍</span>
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-deepnavy">
                        Municipal Workforce Availability & Capacity
                      </h3>
                      <span className="text-[10px] font-bold bg-emerald-50 text-tealaccent px-2 py-0.5 rounded-full border border-emerald-200">
                        {totalW} REGISTERED WORKERS
                      </span>
                    </div>
                    <button
                      onClick={() => { setActiveTab('workers'); resetWorkerFilters(); }}
                      className="text-civicblue hover:text-brightblue text-xs font-bold transition-colors cursor-pointer"
                    >
                      View All →
                    </button>
                  </div>

                  {/* Donut Chart & Progress Bars Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-center py-4">
                    {/* Donut Chart (5 cols) */}
                    <div className="sm:col-span-5 flex items-center justify-center">
                      <div className="relative w-36 h-36 flex items-center justify-center">
                        <svg width="144" height="144" viewBox="0 0 144 144" className="transform -rotate-90">
                          {/* Background Track */}
                          <circle cx="72" cy="72" r="52" fill="none" stroke="#E2E8F0" strokeWidth="13" />
                          {/* Available (Green) */}
                          <circle
                            cx="72"
                            cy="72"
                            r="52"
                            fill="none"
                            stroke="#08A88A"
                            strokeWidth="13"
                            strokeDasharray={`${totalW > 0 ? (availW / totalW) * circ : 0} ${circ}`}
                            strokeDashoffset="0"
                            strokeLinecap="round"
                          />
                          {/* Busy (Amber) */}
                          <circle
                            cx="72"
                            cy="72"
                            r="52"
                            fill="none"
                            stroke="#F59E0B"
                            strokeWidth="13"
                            strokeDasharray={`${totalW > 0 ? (busyW / totalW) * circ : 0} ${circ}`}
                            strokeDashoffset={`${totalW > 0 ? -((availW / totalW) * circ) : 0}`}
                            strokeLinecap="round"
                          />
                          {/* Off Duty (Slate) */}
                          <circle
                            cx="72"
                            cy="72"
                            r="52"
                            fill="none"
                            stroke="#94A3B8"
                            strokeWidth="13"
                            strokeDasharray={`${totalW > 0 ? (offDutyW / totalW) * circ : 0} ${circ}`}
                            strokeDashoffset={`${totalW > 0 ? -(((availW + busyW) / totalW) * circ) : 0}`}
                            strokeLinecap="round"
                          />
                          {/* Unavailable (Red) */}
                          {unavailW > 0 && (
                            <circle
                              cx="72"
                              cy="72"
                              r="52"
                              fill="none"
                              stroke="#EF4444"
                              strokeWidth="13"
                              strokeDasharray={`${totalW > 0 ? (unavailW / totalW) * circ : 0} ${circ}`}
                              strokeDashoffset={`${totalW > 0 ? -(((availW + busyW + offDutyW) / totalW) * circ) : 0}`}
                              strokeLinecap="round"
                            />
                          )}
                        </svg>
                        {/* Center Label */}
                        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                          <span className="text-2xl font-black text-deepnavy leading-none">
                            {totalW}
                          </span>
                          <span className="text-[10px] text-mutedtext font-medium mt-0.5">
                            Total Workers
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* 4 Progress Rows (7 cols) */}
                    <div className="sm:col-span-7 space-y-3">
                      {/* Available Crew */}
                      <div
                        onClick={() => { setActiveTab('workers'); resetWorkerFilters(); setWorkerAvailabilityFilter('Available'); }}
                        className="cursor-pointer hover:opacity-90 transition-opacity"
                        title="Filter Available Workers"
                      >
                        <div className="flex justify-between text-xs mb-1">
                          <span className="flex items-center gap-1.5 font-bold text-slate-700 text-[11px]">
                            <span className="text-tealaccent">👥</span> Available Crew
                          </span>
                          <span className="font-bold text-slate-700 text-[11px] font-mono">
                            {availW} ({availPct}%)
                          </span>
                        </div>
                        <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                          <div className="bg-tealaccent h-2 rounded-full transition-all duration-500" style={{ width: `${availPct}%` }} />
                        </div>
                      </div>

                      {/* Busy Crew */}
                      <div
                        onClick={() => { setActiveTab('workers'); resetWorkerFilters(); setWorkerAvailabilityFilter('Busy'); }}
                        className="cursor-pointer hover:opacity-90 transition-opacity"
                        title="Filter Busy Workers"
                      >
                        <div className="flex justify-between text-xs mb-1">
                          <span className="flex items-center gap-1.5 font-bold text-slate-700 text-[11px]">
                            <span className="text-amber-500">💼</span> Busy Crew
                          </span>
                          <span className="font-bold text-slate-700 text-[11px] font-mono">
                            {busyW} ({busyPct}%)
                          </span>
                        </div>
                        <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                          <div className="bg-amber-500 h-2 rounded-full transition-all duration-500" style={{ width: `${Math.max(busyPct, busyW > 0 ? 4 : 0)}%` }} />
                        </div>
                      </div>

                      {/* Off Duty */}
                      <div
                        onClick={() => { setActiveTab('workers'); resetWorkerFilters(); setWorkerAvailabilityFilter('Off Duty'); }}
                        className="cursor-pointer hover:opacity-90 transition-opacity"
                        title="Filter Off Duty Workers"
                      >
                        <div className="flex justify-between text-xs mb-1">
                          <span className="flex items-center gap-1.5 font-bold text-slate-700 text-[11px]">
                            <span className="text-slate-400">👤</span> Off Duty
                          </span>
                          <span className="font-bold text-slate-700 text-[11px] font-mono">
                            {offDutyW} ({offDutyPct}%)
                          </span>
                        </div>
                        <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                          <div className="bg-slate-400 h-2 rounded-full transition-all duration-500" style={{ width: `${offDutyPct}%` }} />
                        </div>
                      </div>

                      {/* Unavailable */}
                      <div
                        onClick={() => { setActiveTab('workers'); resetWorkerFilters(); setWorkerAvailabilityFilter('Unavailable'); }}
                        className="cursor-pointer hover:opacity-90 transition-opacity"
                        title="Filter Unavailable Workers"
                      >
                        <div className="flex justify-between text-xs mb-1">
                          <span className="flex items-center gap-1.5 font-bold text-slate-700 text-[11px]">
                            <span className="text-rose-500">🔒</span> Unavailable
                          </span>
                          <span className="font-bold text-slate-700 text-[11px] font-mono">
                            {unavailW} ({unavailPct}%)
                          </span>
                        </div>
                        <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                          <div className="bg-rose-500 h-2 rounded-full transition-all duration-500" style={{ width: `${unavailPct}%` }} />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Card: Department Performance (5 cols / ~42%) */}
                <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 flex flex-col justify-between">
                  {/* Card Header */}
                  <div className="flex justify-between items-center pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <span className="text-sm">▦</span>
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-deepnavy">
                        Department Performance ({departmentOverview.length > 0 ? `All ${departmentOverview.length} Sectors` : 'All Sectors'})
                      </h3>
                    </div>
                    <button
                      onClick={() => { setActiveTab('departments'); }}
                      className="text-civicblue hover:text-brightblue text-xs font-bold transition-colors cursor-pointer"
                    >
                      View All →
                    </button>
                  </div>

                  {/* Compact Table */}
                  <div className="overflow-x-auto mt-2">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                          <th className="py-2 px-2">Department</th>
                          <th className="py-2 px-1 text-center">Pending</th>
                          <th className="py-2 px-1 text-center">In Progress</th>
                          <th className="py-2 px-1 text-center">Resolved</th>
                          <th className="py-2 px-1 text-center">Workers</th>
                          <th className="py-2 px-2 text-right">SLA</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {departmentOverview.length === 0 ? (
                          <tr>
                            <td colSpan="6" className="py-8 text-center text-slate-400 italic font-medium">
                              No municipal departments configured.
                            </td>
                          </tr>
                        ) : (
                          departmentOverview.slice(0, 5).map((d) => {
                            const disp = getDeptDisplay(d.name, d.code);
                            return (
                              <tr
                                key={d.id}
                                onClick={() => {
                                  setActiveTab('complaints');
                                  resetComplaintFilters();
                                  setDeptFilter(d.id.toString());
                                }}
                                className="hover:bg-slate-50 cursor-pointer transition-colors"
                              >
                                <td className="py-2 px-2 font-bold text-deepnavy flex items-center gap-2">
                                  <span className="text-xs">{disp.icon}</span>
                                  <span>{disp.short}</span>
                                </td>
                                <td className="py-2 px-1 text-center font-bold text-red-500">
                                  {d.pending ?? d.unassigned_complaints ?? 0}
                                </td>
                                <td className="py-2 px-1 text-center font-bold text-amber-600">
                                  {d.in_progress ?? d.in_progress_complaints ?? 0}
                                </td>
                                <td className="py-2 px-1 text-center font-bold text-tealaccent">
                                  {d.resolved ?? d.resolved_complaints ?? 0}
                                </td>
                                <td className="py-2 px-1 text-center font-mono font-semibold text-slate-600">
                                  {d.workers ?? d.total_workers ?? 0}
                                </td>
                                <td className="py-2 px-2 text-right font-extrabold font-mono">
                                  <span className={(d.sla_rate ?? 100) >= 90 ? 'text-tealaccent' : (d.sla_rate ?? 100) >= 75 ? 'text-amber-600' : 'text-red-500'}>
                                    {d.sla_rate ?? 100}%
                                  </span>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

              </div>

              {/* Row 3: Bottom Row Two-Column Grid (Recent Complaints + Quick Actions) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                
                {/* Left: Recent Complaints (Consolidated View) - 8 cols (~65%) */}
                <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5">
                  <div className="flex justify-between items-center pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <span className="text-sm">📍</span>
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-deepnavy">
                        Recent Complaints (Consolidated View)
                      </h3>
                    </div>
                    <button
                      onClick={() => { setActiveTab('complaints'); resetComplaintFilters(); }}
                      className="text-civicblue hover:text-brightblue text-xs font-bold transition-colors cursor-pointer"
                    >
                      View All →
                    </button>
                  </div>

                  {/* Complaints Table */}
                  <div className="overflow-x-auto mt-3">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                          <th className="py-2 px-2">ID</th>
                          <th className="py-2 px-3">Title & Sector</th>
                          <th className="py-2 px-2">Priority</th>
                          <th className="py-2 px-2">Status</th>
                          <th className="py-2 px-2">SLA Status</th>
                          <th className="py-2 px-2">Assigned Crew</th>
                          <th className="py-2 px-2 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {complaints.length === 0 ? (
                          <tr>
                            <td colSpan="7" className="py-8 text-center text-slate-400 italic text-xs">
                              No complaints logged yet.
                            </td>
                          </tr>
                        ) : (
                          complaints.slice(0, 5).map((c) => (
                            <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                              <td className="py-2.5 px-2 font-mono font-bold text-civicblue">
                                {c.complaint_code}
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="font-bold text-deepnavy truncate max-w-xs">{c.title}</div>
                                <div className="text-[10px] text-mutedtext">{c.department_name}</div>
                              </td>
                              <td className="py-2.5 px-2">
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  c.priority === 'Critical' ? 'bg-purple-100 text-violetaccent' :
                                  c.priority === 'High' ? 'bg-red-100 text-red-700' :
                                  c.priority === 'Medium' ? 'bg-amber-100 text-amber-800' :
                                  'bg-blue-100 text-civicblue'
                                }`}>
                                  {c.priority}
                                </span>
                              </td>
                              <td className="py-2.5 px-2">
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  c.status === 'Resolved' ? 'bg-emerald-100 text-tealaccent' :
                                  c.status === 'In Progress' ? 'bg-amber-100 text-amber-800' :
                                  c.status === 'Blocked' ? 'bg-red-100 text-red-800 border border-red-200 font-bold' :
                                  c.status === 'Cancelled' ? 'bg-slate-100 text-slate-700' :
                                  c.status === 'Awaiting Verification' ? 'bg-violet-100 text-violetaccent' :
                                  c.status === 'Assigned' ? 'bg-indigo-100 text-indigo-700' :
                                  'bg-blue-100 text-civicblue'
                                }`}>
                                  {c.status === 'Blocked' ? '⛔ Blocked' : c.status === 'Cancelled' ? '🚫 Cancelled' : c.status}
                                </span>
                              </td>
                              <td className="py-2.5 px-2">
                                {c.is_overdue === 1 ? (
                                  <span className="text-[10px] font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded-full border border-red-200">
                                    ⚠️ Overdue
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-tealaccent font-semibold">
                                    ✓ On Schedule
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-2 text-slate-700 font-medium">
                                {c.worker_name ? c.worker_name.split(' ')[0] : <span className="text-amber-600 italic">Unassigned</span>}
                              </td>
                              <td className="py-2.5 px-2 text-right">
                                <button
                                  onClick={() => openComplaintDetails(c.id)}
                                  className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-deepnavy text-[10px] font-bold cursor-pointer mr-1"
                                >
                                  Details
                                </button>
                                <button
                                  onClick={() => openAssignModal(c)}
                                  className="px-2.5 py-1 rounded bg-sky-50 hover:bg-sky-100 text-civicblue text-[10px] font-bold border border-sky-200 cursor-pointer"
                                >
                                  {c.assigned_worker_id ? 'Reassign' : 'Assign'}
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Right: Quick Actions - 4 cols (~35%) */}
                <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 flex flex-col justify-between">
                  <div className="pb-3 border-b border-slate-100">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-deepnavy">
                      Quick Actions
                    </h3>
                  </div>

                  <div className="space-y-3 my-auto py-3">
                    {/* Action 1: Assign Complaint */}
                    <button
                      onClick={() => openAssignModal(null)}
                      className="w-full py-2.5 px-4 rounded-xl bg-sky-50 hover:bg-sky-100 text-civicblue font-bold text-xs border border-sky-200 transition-all flex items-center justify-center gap-2 cursor-pointer shadow-2xs"
                    >
                      <span className="text-sm">👤+</span>
                      <span>Assign Complaint</span>
                    </button>

                    {/* Action 2: View Reports */}
                    <button
                      onClick={loadReports}
                      className="w-full py-2.5 px-4 rounded-xl bg-sky-50 hover:bg-sky-100 text-civicblue font-bold text-xs border border-sky-200 transition-all flex items-center justify-center gap-2 cursor-pointer shadow-2xs"
                    >
                      <span className="text-sm">📊</span>
                      <span>View Reports</span>
                    </button>

                    {/* Action 3: Manage Workers */}
                    <button
                      onClick={() => { setActiveTab('workers'); resetWorkerFilters(); }}
                      className="w-full py-2.5 px-4 rounded-xl bg-sky-50 hover:bg-sky-100 text-civicblue font-bold text-xs border border-sky-200 transition-all flex items-center justify-center gap-2 cursor-pointer shadow-2xs"
                    >
                      <span className="text-sm">👥</span>
                      <span>Manage Workers</span>
                    </button>
                  </div>
                </div>

              </div>

            </div>
          );
        })()}

        {/* ======================================================== */}
        {/* TAB 2: ALL 10 DEPARTMENTS CONSOLIDATED OVERVIEW TABLE   */}
        {/* ======================================================== */}
        {activeTab === 'departments' && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs animate-fade-in space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-3 border-b border-slate-100">
              <div>
                <h2 className="font-bold text-lg text-deepnavy tracking-tight flex items-center gap-2">
                  <span>🏛️ Consolidated All-Departments Operational Overview</span>
                  <span className="text-xs font-mono font-bold bg-sky-100 text-civicblue px-2 py-0.5 rounded-full">
                    10 Municipal Engineering Sectors
                  </span>
                </h2>
                <p className="text-xs text-mutedtext mt-0.5">
                  Real-time inter-departmental complaint distribution, SLA compliance, and workforce availability matrix.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-mutedtext font-semibold">Sort by:</span>
                <select
                  value={deptSortField}
                  onChange={(e) => setDeptSortField(e.target.value)}
                  className="px-3 py-1.5 text-xs rounded-xl border border-slate-300 bg-white font-bold text-deepnavy"
                >
                  <option value="total_complaints">Total Complaints</option>
                  <option value="unassigned_complaints">Unassigned Complaints</option>
                  <option value="overdue_complaints">Overdue Complaints</option>
                  <option value="available_workers">Available Workers</option>
                  <option value="busy_workers">Busy Workers</option>
                </select>
                <button
                  onClick={() => setDeptSortOrder(deptSortOrder === 'asc' ? 'desc' : 'asc')}
                  className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-300 bg-white font-bold text-slate-700"
                  title="Toggle Ascending/Descending"
                >
                  {deptSortOrder === 'asc' ? '↑ Asc' : '↓ Desc'}
                </button>
              </div>
            </div>

            {/* Department Master Table */}
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-mutedtext">
                    <th className="py-3 px-3">Dept ID / Code</th>
                    <th className="py-3 px-4">Municipal Department</th>
                    <th className="py-3 px-2 text-center">Total</th>
                    <th className="py-3 px-2 text-center text-blue-700">New</th>
                    <th className="py-3 px-2 text-center text-amber-700">Unassigned</th>
                    <th className="py-3 px-2 text-center text-indigo-700">Active Field</th>
                    <th className="py-3 px-2 text-center text-purple-700">Verification</th>
                    <th className="py-3 px-2 text-center text-emerald-700">Resolved</th>
                    <th className="py-3 px-2 text-center text-red-600 font-bold">Overdue</th>
                    <th className="py-3 px-2 text-center">Total Staff</th>
                    <th className="py-3 px-2 text-center text-tealaccent font-bold">Available</th>
                    <th className="py-3 px-2 text-center text-amber-600">Busy</th>
                    <th className="py-3 px-2 text-center text-slate-500">Off Duty</th>
                    <th className="py-3 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {sortedDepartments.length === 0 ? (
                    <tr>
                      <td colSpan="14" className="py-8 text-center text-slate-400 italic font-medium">
                        No municipal departments found matching the criteria.
                      </td>
                    </tr>
                  ) : (
                    sortedDepartments.map((d) => (
                      <tr key={d.id} className="hover:bg-blue-50/30 transition-colors">
                        <td className="py-3 px-3 font-mono font-bold text-civicblue">
                          {d.code} (#{d.id})
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-deepnavy text-xs">{d.name}</div>
                          <div className="text-[10px] text-mutedtext truncate max-w-xs">{d.head_name || 'Chief Engineer'}</div>
                        </td>
                        <td className="py-3 px-2 text-center font-extrabold text-deepnavy">
                          {d.total_complaints}
                        </td>
                        <td className="py-3 px-2 text-center font-bold text-blue-700">
                          {d.new_complaints}
                        </td>
                        <td className="py-3 px-2 text-center font-bold">
                          {d.unassigned_complaints > 0 ? (
                            <span className="bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-full font-bold">
                              {d.unassigned_complaints}
                            </span>
                          ) : (
                            <span className="text-slate-400">0</span>
                          )}
                        </td>
                        <td className="py-3 px-2 text-center font-medium text-indigo-700">
                          {d.in_progress_complaints}
                        </td>
                        <td className="py-3 px-2 text-center font-medium text-purple-700">
                          {d.awaiting_verification_complaints}
                        </td>
                        <td className="py-3 px-2 text-center font-bold text-tealaccent">
                          {d.resolved_complaints}
                        </td>
                        <td className="py-3 px-2 text-center">
                          {d.overdue_complaints > 0 ? (
                            <span className="bg-red-100 text-red-700 px-1.5 py-0.5 rounded-full font-bold">
                              ⚠️ {d.overdue_complaints}
                            </span>
                          ) : (
                            <span className="text-slate-400">0</span>
                          )}
                        </td>
                        <td className="py-3 px-2 text-center font-mono font-bold text-slate-700">
                          {d.total_workers}
                        </td>
                        <td className="py-3 px-2 text-center">
                          <span className="font-bold text-tealaccent bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                            {d.available_workers}
                          </span>
                        </td>
                        <td className="py-3 px-2 text-center font-semibold text-amber-700">
                          {d.busy_workers}
                        </td>
                        <td className="py-3 px-2 text-center text-slate-500">
                          {d.off_duty_workers}
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => {
                                setActiveTab('complaints');
                                resetComplaintFilters();
                                setDeptFilter(d.id.toString());
                              }}
                              className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-deepnavy text-[11px] font-bold"
                            >
                              Complaints
                            </button>
                            <button
                              onClick={() => {
                                setActiveTab('workers');
                                resetWorkerFilters();
                                setWorkerDeptFilter(d.id.toString());
                              }}
                              className="px-2 py-1 rounded bg-sky-50 hover:bg-sky-100 text-civicblue text-[11px] font-bold border border-sky-200"
                            >
                              Workers
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 3: CONSOLIDATED ALL-DEPARTMENTS COMPLAINTS DIRECTORY */}
        {/* ======================================================== */}
        {activeTab === 'complaints' && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs animate-fade-in space-y-4">
            
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-3 border-b border-slate-100">
              <div>
                <h2 className="font-bold text-lg text-deepnavy tracking-tight flex items-center gap-2">
                  <span>📋 Consolidated All-Departments Complaints Directory</span>
                  <span className="text-xs font-mono font-bold bg-sky-100 text-civicblue px-2.5 py-0.5 rounded-full">
                    {complaints.length} Records
                  </span>
                </h2>
                <p className="text-xs text-mutedtext mt-0.5">
                  View, filter, assign, and route complaints across all 10 municipal engineering sectors in a single unified view.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={resetComplaintFilters}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  Clear Filters
                </button>
                <button
                  onClick={loadComplaints}
                  className="px-3.5 py-1.5 rounded-xl bg-civicblue hover:bg-blue-600 text-white text-xs font-bold transition-all shadow-xs"
                >
                  Apply & Refresh
                </button>
              </div>
            </div>

            {/* Comprehensive Multi-Filter Bar */}
            <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
                
                {/* Search */}
                <div className="lg:col-span-4">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                    Search Complaints
                  </label>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') loadComplaints(); }}
                    placeholder="Search ID (CF-1001), title, location, citizen..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-civicblue bg-white"
                  />
                </div>

                {/* Department Filter */}
                <div className="lg:col-span-3">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                    Department
                  </label>
                  <select
                    value={deptFilter}
                    onChange={(e) => setDeptFilter(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold text-deepnavy focus:ring-2 focus:ring-civicblue"
                  >
                    <option value="All">All 10 Departments</option>
                    {departmentOverview.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.code})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Status Filter */}
                <div className="lg:col-span-3">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                    Lifecycle Status
                  </label>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold text-deepnavy focus:ring-2 focus:ring-civicblue"
                  >
                    <option value="All">All Statuses</option>
                    <option value="Submitted">Submitted (New)</option>
                    <option value="Under Review">Under Review</option>
                    <option value="Assigned">Assigned</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Blocked">Blocked / On Hold</option>
                    <option value="Awaiting Verification">Awaiting Verification</option>
                    <option value="Resolved">Resolved</option>
                    <option value="Cancelled">Cancelled</option>
                    <option value="Rejected">Rejected</option>
                  </select>
                </div>

                {/* Priority */}
                <div className="lg:col-span-2">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                    Priority
                  </label>
                  <select
                    value={priorityFilter}
                    onChange={(e) => setPriorityFilter(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white text-deepnavy focus:ring-2 focus:ring-civicblue"
                  >
                    <option value="All">All Priorities</option>
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>

              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 pt-2 border-t border-slate-200/60">
                
                {/* Worker Assignment Filter */}
                <div className="lg:col-span-4">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                    Worker Assignment
                  </label>
                  <select
                    value={workerFilter}
                    onChange={(e) => setWorkerFilter(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white text-deepnavy focus:ring-2 focus:ring-civicblue"
                  >
                    <option value="All">All Workers</option>
                    <option value="unassigned">⚠️ Unassigned Only (Pending Dispatch)</option>
                    {workers.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.worker_code} - {w.name} ({w.department_code || 'Staff'})
                      </option>
                    ))}
                  </select>
                </div>

                {/* SLA Overdue Filter */}
                <div className="lg:col-span-4">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                    SLA Deadline Status
                  </label>
                  <select
                    value={overdueFilter}
                    onChange={(e) => setOverdueFilter(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-medium text-deepnavy focus:ring-2 focus:ring-civicblue"
                  >
                    <option value="All">All Deadlines</option>
                    <option value="overdue">⚠️ SLA Overdue Only</option>
                    <option value="on_schedule">On Schedule / Completed</option>
                  </select>
                </div>

                {/* Sort Order */}
                <div className="lg:col-span-4">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                    Sort Order
                  </label>
                  <select
                    value={sortOrder}
                    onChange={(e) => setSortOrder(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-bold text-civicblue focus:ring-2 focus:ring-civicblue"
                  >
                    <option value="newest">Newest First</option>
                    <option value="fcfs">FCFS (Oldest First)</option>
                    <option value="priority">Highest Priority First</option>
                    <option value="deadline">Nearest Deadline First</option>
                    <option value="longest_overdue">Longest Overdue First</option>
                  </select>
                </div>

              </div>
            </div>

            {/* Complaints Table */}
            {complaints.length === 0 ? (
              <div className="p-16 text-center text-mutedtext bg-slate-50/50 rounded-2xl border border-dashed border-slate-300">
                <div className="text-4xl mb-2">📋</div>
                <h3 className="font-bold text-deepnavy text-base">
                  {metrics.total_complaints === 0 
                    ? 'No complaints yet. Submit your first complaint to get started.' 
                    : 'No complaints match current filters'}
                </h3>
                <p className="text-xs text-mutedtext mt-1 max-w-md mx-auto">
                  {metrics.total_complaints === 0
                    ? 'Incoming issues submitted by citizens will appear here across all 10 departments for unified triage.'
                    : 'Try adjusting the department, category, or status filters, or click "Reset All Filters" to view all city complaints.'}
                </p>
                <button
                  onClick={resetComplaintFilters}
                  className="mt-4 px-4 py-2 rounded-xl bg-civicblue text-white text-xs font-bold"
                >
                  Reset All Filters
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-mutedtext">
                      <th className="py-3 px-3">Complaint ID</th>
                      <th className="py-3 px-4 min-w-[220px] max-w-[320px]">Title & Location</th>
                      <th className="py-3 px-3">Category</th>
                      <th className="py-3 px-3">Department</th>
                      <th className="py-3 px-2">Priority</th>
                      <th className="py-3 px-2 min-w-[120px] whitespace-nowrap">Status</th>
                      <th className="py-3 px-3">Assigned Worker</th>
                      <th className="py-3 px-3">Submitted (IST)</th>
                      <th className="py-3 px-3">Deadline (IST)</th>
                      <th className="py-3 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {complaints.map((c) => (
                      <tr key={c.id} className="hover:bg-blue-50/40 transition-colors">
                        
                        {/* ID */}
                        <td className="py-3 px-3 align-top">
                          <button
                            onClick={() => openComplaintDetails(c.id)}
                            className="font-mono font-bold text-civicblue hover:underline text-xs flex items-center gap-1"
                          >
                            <span>{c.complaint_code}</span>
                          </button>
                        </td>

                        {/* Title & Location */}
                        <td className="py-3 px-4 min-w-[220px] max-w-[320px] align-top">
                          <div className="font-bold text-deepnavy text-xs leading-snug">{c.title}</div>
                          <div className="text-[11px] text-mutedtext flex items-start gap-1 mt-0.5">
                            <span className="shrink-0 text-xs mt-0.5">📍</span>
                            <span className="leading-relaxed break-words">{c.location}</span>
                            <a
                              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                                (c.latitude && c.longitude)
                                  ? `${c.location || ''} ${c.latitude},${c.longitude}`.trim()
                                  : (c.location || '')
                              )}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-civicblue hover:text-blue-700 ml-1 inline-flex items-center shrink-0 mt-0.5"
                              title="Open in Google Maps"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <span className="text-[10px]">🗺️ ↗</span>
                            </a>
                          </div>
                        </td>

                        {/* Category */}
                        <td className="py-3 px-3 text-slate-700 font-medium align-top">
                          {c.category}
                        </td>

                        {/* Department Badge */}
                        <td className="py-3 px-3 align-top">
                          <span className="inline-block text-[10px] font-bold text-deepnavy bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                            {dCodeOrName(c.department_name, c.department_code)}
                          </span>
                        </td>

                        {/* Priority */}
                        <td className="py-3 px-2 align-top">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            c.priority === 'Critical' ? 'bg-red-100 text-red-800 border border-red-200' :
                            c.priority === 'High' ? 'bg-orange-100 text-orange-800' :
                            c.priority === 'Medium' ? 'bg-amber-100 text-amber-800' :
                            'bg-slate-100 text-slate-700'
                          }`}>
                            {c.priority}
                          </span>
                        </td>

                        {/* Status */}
                        <td className="py-3 px-2 min-w-[120px] whitespace-nowrap align-top">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${
                            c.status === 'Resolved' ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' :
                            c.status === 'In Progress' ? 'bg-amber-100 text-amber-800 border border-amber-200 animate-pulse' :
                            c.status === 'Blocked' ? 'bg-red-100 text-red-800 border border-red-300 font-bold' :
                            c.status === 'Cancelled' ? 'bg-slate-100 text-slate-700 border border-slate-300' :
                            c.status === 'Awaiting Verification' ? 'bg-purple-100 text-purple-800 border border-purple-200' :
                            c.status === 'Assigned' ? 'bg-indigo-100 text-indigo-800' :
                            'bg-blue-50 text-civicblue'
                          }`}>
                            {c.status === 'Blocked' ? '⛔ Blocked' : c.status === 'Cancelled' ? '🚫 Cancelled' : c.status}
                          </span>
                          {c.status === 'Blocked' && c.blocked_reason && (
                            <span className="block text-[10px] text-red-600 font-medium mt-0.5 max-w-[130px] truncate" title={c.blocked_reason}>
                              {c.blocked_reason}
                            </span>
                          )}
                        </td>

                        {/* Assigned Worker */}
                        <td className="py-3 px-3 text-xs align-top">
                          {c.worker_name ? (
                            <div>
                              <span className="font-semibold text-slate-800">{c.worker_name}</span>
                              {c.worker_code && (
                                <span className="block text-[10px] font-mono text-mutedtext">{c.worker_code}</span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                              ⚠️ Unassigned
                            </span>
                          )}
                        </td>

                        {/* Submitted */}
                        <td className="py-3 px-3 text-slate-600 whitespace-nowrap align-top">
                          {c.formatted_submitted}
                        </td>

                        {/* Deadline */}
                        <td className="py-3 px-3 whitespace-nowrap align-top">
                          {c.formatted_deadline && c.formatted_deadline !== 'Not set' ? (
                            <div>
                              <div className={c.is_overdue ? 'text-red-600 font-bold' : 'text-slate-700'}>
                                {c.formatted_deadline}
                              </div>
                              {c.is_overdue === 1 && (
                                <span className="inline-block text-[9px] font-extrabold uppercase text-red-700 bg-red-100 px-1.5 py-0.2 rounded mt-0.5">
                                  ⚠️ Overdue
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400 italic">Not set</span>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="py-3 px-3 text-right whitespace-nowrap align-top">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => openAssignModal(c)}
                              className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-civicblue font-bold text-[11px] border border-sky-200 transition-colors cursor-pointer"
                            >
                              {c.assigned_worker_id ? 'Reassign' : 'Smart Assign'}
                            </button>
                            <button
                              onClick={() => openComplaintDetails(c.id)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] transition-colors"
                            >
                              Details
                            </button>
                          </div>
                        </td>

                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 4: WORKFORCE MANAGEMENT DIRECTORY                    */}
        {/* ======================================================== */}
        {activeTab === 'workers' && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs animate-fade-in space-y-4">
            
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-3 border-b border-slate-100">
              <div>
                <h2 className="font-bold text-lg text-deepnavy tracking-tight flex items-center gap-2">
                  <span>👷 City Workforce Directory & Availability Matrix</span>
                  <span className="text-xs font-mono font-bold bg-emerald-100 text-tealaccent px-2.5 py-0.5 rounded-full">
                    {workers.length} Staff Registered
                  </span>
                </h2>
                <p className="text-xs text-mutedtext mt-0.5">
                  View staff profiles, live task workloads, duty status schedules, on-time performance, and citizen feedback.
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={() => { setAddWorkerError(''); setShowAddWorkerModal(true); }}
                  className="px-3.5 py-1.5 rounded-xl bg-tealaccent hover:bg-emerald-600 text-white text-xs font-bold transition-all shadow-xs cursor-pointer"
                >
                  + Add Technician
                </button>
                <button
                  onClick={resetWorkerFilters}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Clear Filters
                </button>
                <button
                  onClick={loadWorkers}
                  className="px-3.5 py-1.5 rounded-xl bg-civicblue hover:bg-blue-600 text-white text-xs font-bold transition-all shadow-xs"
                >
                  Refresh Staff
                </button>
              </div>
            </div>

            {/* Worker Filter Bar */}
            <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
              
              {/* Search */}
              <div className="lg:col-span-4">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                  Search Technician / Worker ID
                </label>
                <input
                  type="text"
                  value={workerSearch}
                  onChange={(e) => setWorkerSearch(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') loadWorkers(); }}
                  placeholder="Search code (WAT-W01), name, skills..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:ring-2 focus:ring-civicblue"
                />
              </div>

              {/* Department */}
              <div className="lg:col-span-3">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                  Department
                </label>
                <select
                  value={workerDeptFilter}
                  onChange={(e) => setWorkerDeptFilter(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold text-deepnavy focus:ring-2 focus:ring-civicblue"
                >
                  <option value="All">All 10 Departments</option>
                  {departmentOverview.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </div>

              {/* Availability Filter */}
              <div className="lg:col-span-3">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                  Availability State
                </label>
                <select
                  value={workerAvailabilityFilter}
                  onChange={(e) => setWorkerAvailabilityFilter(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold text-deepnavy focus:ring-2 focus:ring-civicblue"
                >
                  <option value="All">All Availabilities</option>
                  <option value="Available">Available (On Duty & Ready)</option>
                  <option value="Busy">Busy (Active Assignments)</option>
                  <option value="Off Duty">Off Duty (Rest Rotation)</option>
                  <option value="Unavailable">Unavailable (Leave / Inactive)</option>
                </select>
              </div>

              {/* Sort */}
              <div className="lg:col-span-2">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                  Sort By
                </label>
                <select
                  value={workerSort}
                  onChange={(e) => setWorkerSort(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-bold text-civicblue focus:ring-2 focus:ring-civicblue"
                >
                  <option value="worker_code">Worker ID</option>
                  <option value="name">Name</option>
                  <option value="active_tasks">Active Tasks</option>
                  <option value="completed">Completed Tasks</option>
                  <option value="age">Age</option>
                  <option value="rating">Rating</option>
                </select>
              </div>

            </div>

            {/* Workers Table (Section 5.C) */}
            {workers.length === 0 ? (
              <div className="p-16 text-center text-mutedtext bg-slate-50/50 rounded-2xl border border-dashed border-slate-300">
                <div className="text-4xl mb-2">👷</div>
                <h3 className="font-bold text-deepnavy text-base">No workers registered in this department.</h3>
                <p className="text-xs text-mutedtext mt-1 max-w-md mx-auto">
                  Registered municipal technicians will appear here for task dispatch and availability monitoring.
                </p>
                <button
                  onClick={resetWorkerFilters}
                  className="mt-4 px-4 py-2 rounded-xl bg-civicblue text-white text-xs font-bold"
                >
                  Reset Worker Filters
                </button>
              </div>
            ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-mutedtext">
                    <th className="py-3 px-3">Worker ID</th>
                    <th className="py-3 px-4">Technician Name</th>
                    <th className="py-3 px-2 text-center">Age</th>
                    <th className="py-3 px-3">Department</th>
                    <th className="py-3 px-4">Job Role / Specialization</th>
                    <th className="py-3 px-3 text-center">Availability</th>
                    <th className="py-3 px-2 text-center">Active Tasks</th>
                    <th className="py-3 px-2 text-center text-tealaccent font-bold">Completed</th>
                    <th className="py-3 px-3 text-center">Citizen Rating</th>
                    <th className="py-3 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {workers.map((w) => (
                    <tr key={w.id} className="hover:bg-slate-50 transition-colors">
                      
                      {/* Worker Code */}
                      <td className="py-3 px-3 font-mono font-bold text-civicblue">
                        {w.worker_code || `W-${w.id}`}
                      </td>

                      {/* Name & Setup Badge */}
                      <td className="py-3 px-4">
                        <div className="font-bold text-deepnavy text-xs">{w.name}</div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="text-[10px] text-mutedtext">{w.phone || w.email}</span>
                          {w.is_initial_setup === 1 && (
                            <span className="text-[9px] bg-slate-100 text-slate-500 px-1 rounded font-medium">
                              Initial Setup
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Age */}
                      <td className="py-3 px-2 text-center font-semibold text-slate-700">
                        {w.age || '—'}
                      </td>

                      {/* Department */}
                      <td className="py-3 px-3">
                        <span className="inline-block text-[10px] font-bold text-deepnavy bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                          {dCodeOrName(w.department_name, w.department_code)}
                        </span>
                      </td>

                      {/* Skills */}
                      <td className="py-3 px-4 text-slate-600 max-w-xs truncate" title={w.skills}>
                        {w.skills || 'Municipal Maintenance Operations'}
                      </td>

                      {/* Availability Badge */}
                      <td className="py-3 px-3 text-center">
                        <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full whitespace-nowrap inline-block ${
                          w.calculated_availability === 'Available' ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' :
                          w.calculated_availability === 'Busy' ? 'bg-amber-100 text-amber-800 border border-amber-200' :
                          w.calculated_availability === 'Off Duty' ? 'bg-slate-100 text-slate-600' :
                          'bg-rose-100 text-rose-800 border border-rose-200'
                        }`}>
                          {w.calculated_availability === 'Available' && '● '}
                          {w.calculated_availability}
                          {w.is_at_limit && ' (Max)'}
                        </span>
                      </td>

                      {/* Active Tasks */}
                      <td className="py-3 px-2 text-center font-bold">
                        {w.active_tasks > 0 ? (
                          <span className="font-mono text-amber-600">{w.active_tasks} / {w.max_capacity || 3}</span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>

                      {/* Completed Tasks */}
                      <td className="py-3 px-2 text-center font-mono font-bold text-tealaccent">
                        {w.completed_tasks}
                      </td>

                      {/* Rating */}
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        {w.avg_rating ? (
                          <span className="text-amber-600 font-bold">★ {w.avg_rating} <span className="text-[10px] text-mutedtext">({w.review_count})</span></span>
                        ) : (
                          <span className="text-slate-400 italic text-[10px]">No ratings yet</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => openWorkerProfile(w.id)}
                            className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-civicblue font-bold text-[11px] border border-sky-200 transition-colors"
                          >
                            Profile
                          </button>
                          <button
                            onClick={() => handleToggleDutyStatus(w.id, w.duty_status)}
                            disabled={actionLoading}
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                              w.duty_status === 'AVAILABLE'
                                ? 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-300'
                                : 'bg-emerald-50 hover:bg-emerald-100 text-tealaccent border-emerald-300'
                            }`}
                            title={w.duty_status === 'AVAILABLE' ? 'Mark Off Duty' : 'Mark Available'}
                          >
                            {w.duty_status === 'AVAILABLE' ? 'Set Off Duty' : 'Set Available'}
                          </button>
                          <button
                            onClick={() => {
                              setEditingWorker(w);
                              setEditWorkerForm({
                                name: w.name,
                                age: w.age ?? '',
                                skills: w.skills || '',
                                duty_status: w.duty_status || 'AVAILABLE',
                                max_capacity: w.max_capacity ?? 3,
                                status: w.status || 'ACTIVE'
                              });
                            }}
                            className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[10px] font-bold"
                          >
                            Edit
                          </button>
                        </div>
                      </td>

                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            )}

          </div>
        )}

      </div>

      {/* ======================================================== */}
      {/* MODAL 1: SMART COMPLAINT ASSIGNMENT (Section 7)          */}
      {/* ======================================================== */}
      {showAssignModal && assigningComplaint && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden animate-fade-in">
            <div className="p-5 bg-gradient-to-r from-sky-50 to-blue-50 border-b border-slate-200 flex justify-between items-center">
              <div>
                <span className="text-[10px] font-mono font-bold text-civicblue uppercase tracking-wider block">
                  Smart Crew Dispatch
                </span>
                <h3 className="text-base font-extrabold text-deepnavy">
                  Assign Complaint {assigningComplaint.complaint_code}
                </h3>
              </div>
              <button
                onClick={() => { setShowAssignModal(false); setAssigningComplaint(null); }}
                className="w-8 h-8 rounded-full bg-white hover:bg-slate-100 flex items-center justify-center text-slate-500 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAssignWorkerSubmit} className="p-5 space-y-4 text-xs">
              
              {/* Complaint Ticket Selector */}
              <div>
                <label className="block font-bold text-deepnavy uppercase tracking-wider text-[10px] mb-1">
                  Select Complaint Ticket
                </label>
                <select
                  value={assigningComplaint.id}
                  onChange={(e) => {
                    const selectedId = parseInt(e.target.value, 10);
                    const found = complaints.find(c => c.id === selectedId);
                    if (found) {
                      setAssigningComplaint(found);
                      setAssignWorkerId(found.assigned_worker_id ? found.assigned_worker_id.toString() : '');
                      fetchEligibleTechnicians(found.id);
                    }
                  }}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold text-deepnavy focus:ring-2 focus:ring-civicblue cursor-pointer"
                >
                  {complaints.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.complaint_code} - {c.title} [{c.department_name} • {c.status}]
                    </option>
                  ))}
                </select>
              </div>

              {/* Complaint Summary */}
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="font-bold text-deepnavy text-sm">{assigningComplaint.title}</div>
                <div className="text-slate-600">Category: <strong className="text-deepnavy">{assigningComplaint.category}</strong></div>
                <div className="text-slate-600">Responsible Sector: <strong className="text-civicblue">{assigningComplaint.department_name}</strong></div>
                <div className="text-slate-600">Location: 📍 {assigningComplaint.location}</div>
              </div>

              {/* Department Restricted Worker Selector with Real Dynamic Roster */}
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block font-bold text-deepnavy uppercase tracking-wider text-[10px]">
                    {allowCrossDept ? (
                      <span>Select Technician (City-Wide Dispatch • {assignTechsData.technicians?.length || 0} Registered)</span>
                    ) : (
                      <span>Select Department Technician ({assignTechsData.registered_in_dept ?? 0} Registered)</span>
                    )}
                  </label>
                  {assignTechsLoading && (
                    <span className="text-[10px] text-civicblue flex items-center gap-1 font-semibold animate-pulse">
                      <span className="w-2 h-2 rounded-full bg-civicblue animate-ping"></span>
                      Loading real roster...
                    </span>
                  )}
                </div>

                {assignTechsLoading ? (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 flex items-center gap-2">
                    <div className="w-4 h-4 border-2 border-civicblue border-t-transparent rounded-full animate-spin"></div>
                    <span>Loading real technicians from database...</span>
                  </div>
                ) : assignTechsError ? (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between">
                    <span>⚠️ {assignTechsError}</span>
                    <button
                      type="button"
                      onClick={() => fetchEligibleTechnicians(assigningComplaint.id)}
                      className="px-2.5 py-1 bg-red-100 hover:bg-red-200 text-red-800 font-bold rounded-lg text-[11px] transition-colors cursor-pointer"
                    >
                      ↻ Retry
                    </button>
                  </div>
                ) : (() => {
                  const availableTechs = allowCrossDept
                    ? (assignTechsData.technicians || [])
                    : (assignTechsData.technicians || []).filter(w => w.is_same_dept);

                  if (availableTechs.length === 0) {
                    return (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                        <div className="font-bold">No technicians found in {assigningComplaint.department_name}.</div>
                        <div className="text-[11px] text-amber-800">
                          Check "Authorize Cross-Department Assignment" below to dispatch an eligible technician from another municipal sector.
                        </div>
                      </div>
                    );
                  }

                  return (
                    <select
                      id="technician-select"
                      value={assignWorkerId}
                      onChange={(e) => setAssignWorkerId(e.target.value)}
                      required
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold text-deepnavy focus:ring-2 focus:ring-civicblue cursor-pointer"
                    >
                      <option value="">Choose technician...</option>
                      {availableTechs.map((w) => (
                        <option key={w.id} value={w.id} disabled={!w.is_eligible}>
                          {w.worker_code} - {w.name} ({w.calculated_availability} • {w.workload_display}) {!w.is_same_dept ? `[${w.department_code || w.department_name}]` : ''} {!w.is_eligible ? `(${w.ineligibility_reason})` : ''}
                        </option>
                      ))}
                    </select>
                  );
                })()}

                <div className="flex justify-between items-center text-[10px] text-mutedtext mt-1">
                  <span>
                    {allowCrossDept
                      ? 'Cross-department dispatch enabled: Technicians across all municipal sectors are selectable.'
                      : `Only eligible staff from ${assigningComplaint.department_name || 'this department'} appear by default.`}
                  </span>
                  {!assignTechsLoading && (
                    <button
                      type="button"
                      onClick={() => fetchEligibleTechnicians(assigningComplaint.id)}
                      className="text-civicblue hover:underline font-semibold cursor-pointer"
                      title="Refresh live workload and availability"
                    >
                      ↻ Refresh
                    </button>
                  )}
                </div>
              </div>

              {/* Cross-Department Override Checkbox */}
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                <div className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    id="crossDeptCheck"
                    checked={allowCrossDept}
                    onChange={(e) => {
                      setAllowCrossDept(e.target.checked);
                      if (!e.target.checked && assignWorkerId) {
                        const selected = (assignTechsData.technicians || []).find(t => t.id.toString() === assignWorkerId.toString());
                        if (selected && !selected.is_same_dept) {
                          setAssignWorkerId('');
                        }
                      }
                    }}
                    className="mt-0.5 rounded text-civicblue focus:ring-civicblue cursor-pointer"
                  />
                  <label htmlFor="crossDeptCheck" className="text-[11px] text-amber-900 leading-tight cursor-pointer">
                    <strong>Authorize Cross-Department Assignment</strong>
                    <span className="block text-[10px] text-amber-800 mt-0.5">
                      Permits dispatching a crew from another municipal department if current sector staff is unavailable.
                    </span>
                  </label>
                </div>

                {allowCrossDept && (
                  <div className="pt-2 border-t border-amber-200/60">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-900 mb-1">
                      Cross-Department Authorization Reason (Recorded in Audit Trail)
                    </label>
                    <input
                      type="text"
                      value={crossDeptReason}
                      onChange={(e) => setCrossDeptReason(e.target.value)}
                      placeholder="e.g. Current sector crew at capacity; urgent water restoration required."
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-amber-300 bg-white text-slate-800 placeholder-slate-400 focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                )}
              </div>

              {/* Resolution Deadline */}
              <div>
                <label className="block font-bold text-deepnavy uppercase tracking-wider text-[10px] mb-1">
                  Resolution Target Deadline
                </label>
                <select
                  value={assignDeadlineMinutes}
                  onChange={(e) => setAssignDeadlineMinutes(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold text-deepnavy focus:ring-2 focus:ring-civicblue"
                >
                  <option value="720">12 Hours (Urgent)</option>
                  <option value="1440">24 Hours (High Priority)</option>
                  <option value="2880">48 Hours (Standard SLA)</option>
                  <option value="4320">72 Hours (Extended)</option>
                  <option value="custom">Custom Date & Time</option>
                </select>

                {assignDeadlineMinutes === 'custom' && (
                  <input
                    type="datetime-local"
                    value={customDeadline}
                    onChange={(e) => setCustomDeadline(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 mt-2 bg-white"
                  />
                )}
              </div>

              {/* Instructions */}
              <div>
                <label className="block font-bold text-deepnavy uppercase tracking-wider text-[10px] mb-1">
                  Dispatch Instructions & Work Order Notes
                </label>
                <textarea
                  rows="2"
                  value={assignInstructions}
                  onChange={(e) => setAssignInstructions(e.target.value)}
                  placeholder="e.g. Conduct immediate site inspection, verify pipeline valve, upload completion photo."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:ring-2 focus:ring-civicblue"
                />
              </div>

              <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => { setShowAssignModal(false); setAssigningComplaint(null); }}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading || !assignWorkerId}
                  className="px-5 py-2 rounded-xl bg-civicblue hover:bg-blue-600 text-white font-bold text-xs shadow-xs disabled:opacity-50"
                >
                  {actionLoading ? 'Dispatching...' : 'Confirm Crew Dispatch'}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 2: WORKER PROFILE & TASK HISTORY (Section 5.A & 10)*/}
      {/* ======================================================== */}
      {selectedWorkerProfile && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden animate-fade-in max-h-[90vh] flex flex-col">
            
            {/* Header */}
            <div className="p-5 bg-gradient-to-r from-sky-50 to-blue-50 border-b border-slate-200 flex justify-between items-start flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-civicblue text-white flex items-center justify-center font-bold text-lg shadow-md">
                  👷
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-extrabold text-deepnavy">
                      {selectedWorkerProfile.worker.name}
                    </h3>
                    <span className="font-mono text-xs font-bold bg-white text-civicblue px-2 py-0.5 rounded border border-blue-100">
                      {selectedWorkerProfile.worker.worker_code}
                    </span>
                  </div>
                  <div className="text-xs text-mutedtext mt-0.5">
                    {selectedWorkerProfile.worker.department_name} • Age: {selectedWorkerProfile.worker.age ? `${selectedWorkerProfile.worker.age} yrs` : 'N/A'} • Max Load: {selectedWorkerProfile.worker.max_capacity ?? 3} tasks
                  </div>
                </div>
              </div>

              <button
                onClick={() => setSelectedWorkerProfile(null)}
                className="w-8 h-8 rounded-full bg-white hover:bg-slate-100 flex items-center justify-center text-slate-500 font-bold"
              >
                ✕
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="p-6 overflow-y-auto space-y-5 text-xs flex-grow">
              
              {/* Availability & Performance Overview Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] font-bold text-mutedtext uppercase block">Duty State</span>
                  <span className="font-bold text-tealaccent block mt-0.5">{selectedWorkerProfile.worker.calculated_availability}</span>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] font-bold text-mutedtext uppercase block">Active Jobs</span>
                  <span className="font-extrabold text-amber-600 block mt-0.5">{selectedWorkerProfile.worker.active_tasks}</span>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] font-bold text-mutedtext uppercase block">Verified Solved</span>
                  <span className="font-extrabold text-tealaccent block mt-0.5">{selectedWorkerProfile.worker.completed_tasks}</span>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] font-bold text-mutedtext uppercase block">Citizen Rating</span>
                  <span className="font-extrabold text-amber-500 block mt-0.5">{selectedWorkerProfile.worker.avg_rating_display}</span>
                </div>
              </div>

              {/* Skills */}
              <div className="p-3.5 rounded-2xl bg-blue-50/50 border border-blue-100">
                <span className="text-[10px] font-bold uppercase tracking-wider text-civicblue block mb-1">
                  Registered Engineering Specialization
                </span>
                <p className="text-slate-800 font-medium">
                  {selectedWorkerProfile.worker.skills || 'General Municipal Field Works'}
                </p>
              </div>

              {/* Active Assigned Tasks */}
              <div>
                <h4 className="font-bold text-deepnavy uppercase tracking-wider text-xs mb-2">
                  Currently Active Assignments ({selectedWorkerProfile.active_complaints.length})
                </h4>
                {selectedWorkerProfile.active_complaints.length === 0 ? (
                  <p className="text-mutedtext italic p-3 bg-slate-50 rounded-xl">No active assignments in progress. Worker is available for dispatch.</p>
                ) : (
                  <div className="space-y-2">
                    {selectedWorkerProfile.active_complaints.map(c => (
                      <div key={c.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between items-center">
                        <div>
                          <div className="font-bold text-deepnavy font-mono text-xs">{c.complaint_code} - {c.title}</div>
                          <div className="text-[11px] text-mutedtext">📍 {c.location} • Target: {c.formatted_deadline}</div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                          {c.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Verified Completed Tasks */}
              <div>
                <h4 className="font-bold text-deepnavy uppercase tracking-wider text-xs mb-2">
                  Verified Completed History ({selectedWorkerProfile.completed_complaints.length})
                </h4>
                {selectedWorkerProfile.completed_complaints.length === 0 ? (
                  <p className="text-mutedtext italic p-3 bg-slate-50 rounded-xl">No completed jobs on official record yet.</p>
                ) : (
                  <div className="space-y-2">
                    {selectedWorkerProfile.completed_complaints.map(c => (
                      <div key={c.id} className="p-3 rounded-xl bg-emerald-50/50 border border-emerald-100 flex justify-between items-center">
                        <div>
                          <div className="font-bold text-deepnavy font-mono text-xs">{c.complaint_code} - {c.title}</div>
                          <div className="text-[11px] text-slate-500">Resolved & Verified at: {c.formatted_verified}</div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-tealaccent">
                          100% Solved
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Citizen Feedback */}
              {selectedWorkerProfile.reviews.length > 0 && (
                <div>
                  <h4 className="font-bold text-deepnavy uppercase tracking-wider text-xs mb-2">
                    Citizen Service Feedback ({selectedWorkerProfile.reviews.length})
                  </h4>
                  <div className="space-y-2">
                    {selectedWorkerProfile.reviews.map(r => (
                      <div key={r.id} className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                        <div className="flex justify-between items-center mb-1">
                          <span className="font-bold text-amber-900">★ {r.rating} / 5 by {r.citizen_name}</span>
                          <span className="text-[10px] font-mono text-amber-700">{r.complaint_code}</span>
                        </div>
                        {r.comment && <p className="italic text-amber-800 text-[11px]">"{r.comment}"</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-between items-center flex-shrink-0">
              <button
                onClick={() => handleToggleDutyStatus(selectedWorkerProfile.worker.id, selectedWorkerProfile.worker.duty_status)}
                className="px-3.5 py-1.5 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs hover:bg-slate-100"
              >
                {selectedWorkerProfile.worker.duty_status === 'AVAILABLE' ? 'Switch to Off Duty' : 'Switch to Available'}
              </button>
              <button
                onClick={() => setSelectedWorkerProfile(null)}
                className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs"
              >
                Close
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 3: COMPLAINT DETAILS & RE-ROUTING (Section 4.D & 8)*/}
      {/* ======================================================== */}
      {selectedComplaint && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden animate-fade-in max-h-[90vh] flex flex-col">
            
            {/* Header */}
            <div className="p-5 bg-gradient-to-r from-sky-50 to-blue-50 border-b border-slate-200 flex justify-between items-start flex-shrink-0">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-civicblue bg-white px-2 py-0.5 rounded border border-blue-100">
                    {selectedComplaint.complaint_code}
                  </span>
                  <span className="font-bold text-xs bg-slate-100 text-deepnavy px-2 py-0.5 rounded">
                    {selectedComplaint.department_name}
                  </span>
                </div>
                <h3 className="text-base font-extrabold text-deepnavy mt-1">
                  {selectedComplaint.title}
                </h3>
              </div>
              <button
                onClick={() => setSelectedComplaint(null)}
                className="w-8 h-8 rounded-full bg-white hover:bg-slate-100 flex items-center justify-center text-slate-500 font-bold"
              >
                ✕
              </button>
            </div>

            {/* Body */}
            <div className="p-6 overflow-y-auto space-y-4 text-xs flex-grow">
              
              {/* Status and Priority Badges */}
              <div className="flex gap-2 flex-wrap items-center">
                <span className="font-bold px-2.5 py-1 rounded-full bg-blue-100 text-civicblue">
                  Status: {selectedComplaint.status}
                </span>
                <span className="font-bold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800">
                  Priority: {selectedComplaint.priority}
                </span>
                {selectedComplaint.is_overdue === 1 && (
                  <span className="font-bold px-2.5 py-1 rounded-full bg-red-100 text-red-700 animate-pulse">
                    ⚠️ SLA OVERDUE
                  </span>
                )}
              </div>

              {/* Description */}
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                <span className="text-[10px] font-bold uppercase text-mutedtext block mb-1">Citizen Description</span>
                <p className="text-slate-800 leading-relaxed">{selectedComplaint.description || 'No additional details provided.'}</p>
                <div className="mt-2 text-[11px] text-mutedtext flex items-center gap-2 flex-wrap">
                  <span>📍 Location: <strong>{selectedComplaint.location}</strong></span>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                      (selectedComplaint.latitude && selectedComplaint.longitude)
                        ? `${selectedComplaint.location || ''} ${selectedComplaint.latitude},${selectedComplaint.longitude}`.trim()
                        : (selectedComplaint.location || '')
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2 py-0.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-300 text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                    title="Open location on Google Maps"
                  >
                    <span>🗺️ View on Google Maps</span>
                    <span className="text-[10px]">↗</span>
                  </a>
                </div>
              </div>

              {/* Photo Evidence if uploaded */}
              {(() => {
                const photos = Array.isArray(selectedComplaint.photo_urls) && selectedComplaint.photo_urls.length > 0
                  ? selectedComplaint.photo_urls
                  : (selectedComplaint.photo_url ? [selectedComplaint.photo_url] : []);
                if (photos.length === 0) return null;
                return (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[10px] font-bold uppercase text-mutedtext">
                        Citizen Photo Evidence
                      </span>
                      <span className="text-[10px] bg-teal-50 text-teal-700 font-bold px-2 py-0.5 rounded border border-teal-200">
                        {photos.length} photo{photos.length > 1 ? 's' : ''} attached
                      </span>
                    </div>
                    <div className={`grid gap-2.5 ${
                      photos.length === 1 ? 'grid-cols-1 max-w-sm' :
                      photos.length === 2 ? 'grid-cols-2' :
                      photos.length === 3 ? 'grid-cols-3' :
                      photos.length === 4 ? 'grid-cols-2 sm:grid-cols-4' :
                      'grid-cols-2 sm:grid-cols-3 md:grid-cols-5'
                    }`}>
                      {photos.map((p, idx) => {
                        const resolved = resolveMediaUrl(p);
                        if (!resolved) return null;
                        return (
                          <a
                            key={idx}
                            href={resolved}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group relative rounded-xl overflow-hidden border border-slate-200 aspect-video bg-slate-100 hover:shadow-md transition-all block cursor-pointer"
                            title={`Photo #${idx + 1} - Click to view full image in new tab`}
                          >
                            <img
                              src={resolved}
                              alt={`Evidence photo ${idx + 1}`}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                            />
                            <span className="absolute bottom-1.5 left-1.5 bg-black/60 text-white text-[10px] font-bold px-2 py-0.5 rounded">
                              #{idx + 1}
                            </span>
                            <span className="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 transition-opacity bg-white/90 text-slate-800 rounded-full p-1 text-[10px] shadow-sm">
                              🔍 Full View
                            </span>
                          </a>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Citizen & Worker Contacts */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] font-bold uppercase text-mutedtext block">Citizen Contact</span>
                  <div className="font-bold text-deepnavy mt-0.5">{selectedComplaint.citizen_name || 'Registered Citizen'}</div>
                  <div className="text-slate-500 text-[11px]">{selectedComplaint.citizen_phone || selectedComplaint.citizen_email || 'No phone'}</div>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] font-bold uppercase text-mutedtext block">Assigned Crew</span>
                  <div className="font-bold text-deepnavy mt-0.5">{selectedComplaint.worker_name || '⚠️ Unassigned'}</div>
                  <div className="text-slate-500 text-[11px]">{selectedComplaint.worker_phone || 'Pending dispatch'}</div>
                </div>
              </div>

              {/* Resolution Proof & Completion Notes */}
              {resolveMediaUrl(selectedComplaint.proof_url) && (
                <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2">
                  <span className="font-bold text-emerald-800 uppercase tracking-wider text-[10px] block">
                    ✓ Field Crew Completion Evidence
                  </span>
                  <img
                    src={resolveMediaUrl(selectedComplaint.proof_url)}
                    alt="Proof of Repair"
                    className="w-full max-h-48 object-cover rounded-xl border border-emerald-200"
                  />
                  {selectedComplaint.proof_notes && (
                    <p className="text-emerald-900 text-xs italic">"{selectedComplaint.proof_notes}"</p>
                  )}
                </div>
              )}

              {/* Administrative Sector Re-route Control */}
              <div className="p-3.5 rounded-2xl bg-sky-50 border border-sky-200 flex justify-between items-center">
                <div>
                  <span className="font-bold text-deepnavy block text-xs">Wrong Department / Jurisdiction?</span>
                  <span className="text-[11px] text-mutedtext">Re-route to the correct municipal engineering sector.</span>
                </div>
                <button
                  onClick={() => {
                    setRoutingComplaint(selectedComplaint);
                    setTargetDeptId(selectedComplaint.department_id ? selectedComplaint.department_id.toString() : '');
                    setShowRouteModal(true);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-civicblue hover:bg-blue-600 text-white font-bold text-xs"
                >
                  Re-Route Sector
                </button>
              </div>

              {/* Timeline Audit History */}
              {selectedComplaint.timeline && selectedComplaint.timeline.length > 0 && (
                <div>
                  <h4 className="font-bold text-deepnavy uppercase tracking-wider text-[11px] mb-2">
                    Official Activity Timeline & Audit Trail
                  </h4>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {selectedComplaint.timeline.map((item, idx) => (
                      <div key={idx} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex justify-between items-start">
                        <div>
                          <div className="font-bold text-deepnavy text-xs">{item.action || item.status}</div>
                          <div className="text-slate-600 text-[11px] mt-0.5">{item.notes}</div>
                        </div>
                        <span className="text-[10px] text-slate-400 whitespace-nowrap">{item.actor_name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

            </div>

            {/* Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-between items-center flex-shrink-0">
              <button
                onClick={() => openAssignModal(selectedComplaint)}
                className="px-4 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-civicblue font-bold text-xs border border-sky-200 cursor-pointer"
              >
                {selectedComplaint.assigned_worker_id ? 'Reassign Crew' : 'Assign Crew'}
              </button>
              <button
                onClick={() => setSelectedComplaint(null)}
                className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs"
              >
                Close
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 4: EDIT WORKER PROFILE MODAL                      */}
      {/* ======================================================== */}
      {editingWorker && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-fade-in">
            <div className="p-5 bg-gradient-to-r from-sky-50 to-blue-50 border-b border-slate-200 flex justify-between items-center">
              <div>
                <span className="text-[10px] font-mono font-bold text-civicblue uppercase tracking-wider block">
                  Staff Management
                </span>
                <h3 className="text-base font-extrabold text-deepnavy">
                  Edit Profile: {editingWorker.worker_code}
                </h3>
              </div>
              <button
                onClick={() => setEditingWorker(null)}
                className="w-8 h-8 rounded-full bg-white hover:bg-slate-100 flex items-center justify-center text-slate-500 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveWorkerProfile} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-deepnavy uppercase tracking-wider text-[10px] mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={editWorkerForm.name}
                  onChange={(e) => setEditWorkerForm({ ...editWorkerForm, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-deepnavy uppercase tracking-wider text-[10px] mb-1">
                    Age
                  </label>
                  <input
                    type="number"
                    min="18"
                    max="65"
                    value={editWorkerForm.age}
                    onChange={(e) => setEditWorkerForm({ ...editWorkerForm, age: e.target.value === '' ? '' : parseInt(e.target.value, 10) })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                  />
                </div>

                <div>
                  <label className="block font-bold text-deepnavy uppercase tracking-wider text-[10px] mb-1">
                    Max Task Capacity
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={editWorkerForm.max_capacity}
                    onChange={(e) => setEditWorkerForm({ ...editWorkerForm, max_capacity: e.target.value === '' ? '' : parseInt(e.target.value, 10) })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-deepnavy uppercase tracking-wider text-[10px] mb-1">
                  Duty Availability Status
                </label>
                <select
                  value={editWorkerForm.duty_status}
                  onChange={(e) => setEditWorkerForm({ ...editWorkerForm, duty_status: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold text-deepnavy"
                >
                  <option value="AVAILABLE">Available (On Duty & Eligible)</option>
                  <option value="OFF_DUTY">Off Duty (Scheduled Rest)</option>
                  <option value="UNAVAILABLE">Unavailable (Leave / Maintenance)</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-deepnavy uppercase tracking-wider text-[10px] mb-1">
                  Skills & Technical Specialization
                </label>
                <textarea
                  rows="2"
                  value={editWorkerForm.skills}
                  onChange={(e) => setEditWorkerForm({ ...editWorkerForm, skills: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                />
              </div>

              <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingWorker(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-5 py-2 rounded-xl bg-civicblue hover:bg-blue-600 text-white font-bold text-xs"
                >
                  {actionLoading ? 'Saving...' : 'Save Profile'}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 5: SECTOR RE-ROUTE MODAL                           */}
      {/* ======================================================== */}
      {showRouteModal && routingComplaint && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-fade-in">
            <div className="p-5 bg-gradient-to-r from-sky-50 to-blue-50 border-b border-slate-200 flex justify-between items-center">
              <div>
                <span className="text-[10px] font-mono font-bold text-civicblue uppercase tracking-wider block">
                  Jurisdiction Override
                </span>
                <h3 className="text-base font-extrabold text-deepnavy">
                  Re-Route {routingComplaint.complaint_code}
                </h3>
              </div>
              <button
                onClick={() => { setShowRouteModal(false); setRoutingComplaint(null); }}
                className="w-8 h-8 rounded-full bg-white hover:bg-slate-100 flex items-center justify-center text-slate-500 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleRouteSubmit} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-deepnavy uppercase tracking-wider text-[10px] mb-1">
                  Target Responsible Municipal Department
                </label>
                <select
                  value={targetDeptId}
                  onChange={(e) => setTargetDeptId(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold text-deepnavy"
                >
                  <option value="">Select department...</option>
                  {departmentOverview.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-deepnavy uppercase tracking-wider text-[10px] mb-1">
                  Re-routing Reason & Administrative Directive
                </label>
                <textarea
                  rows="2"
                  required
                  value={routeNotes}
                  onChange={(e) => setRouteNotes(e.target.value)}
                  placeholder="e.g. Issue involves underground water distribution mains rather than storm drainage."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                />
              </div>

              <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => { setShowRouteModal(false); setRoutingComplaint(null); }}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading || !targetDeptId}
                  className="px-5 py-2 rounded-xl bg-civicblue hover:bg-blue-600 text-white font-bold text-xs"
                >
                  {actionLoading ? 'Updating...' : 'Confirm Re-route'}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 6: MUNICIPAL PERFORMANCE & SLA REPORTS MODAL       */}
      {/* ======================================================== */}
      {showReportsModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-3xl w-full shadow-2xl border border-slate-200 overflow-hidden animate-fade-in max-h-[90vh] flex flex-col">
            
            {/* Header */}
            <div className="p-5 bg-gradient-to-r from-sky-50 via-blue-50 to-indigo-50 border-b border-slate-200 flex justify-between items-start flex-shrink-0">
              <div>
                <span className="text-[10px] font-mono font-bold text-civicblue uppercase tracking-wider block">
                  Executive Intelligence & Compliance
                </span>
                <h3 className="text-base font-extrabold text-deepnavy">
                  Municipal Operations Performance & SLA Analytics Report
                </h3>
                <p className="text-xs text-mutedtext mt-0.5">
                  Real-time citywide complaint resolution efficiency, SLA compliance percentages, and workforce utilization.
                </p>
              </div>
              <button
                onClick={() => setShowReportsModal(false)}
                className="w-8 h-8 rounded-full bg-white hover:bg-slate-100 flex items-center justify-center text-slate-500 font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Scrollable Content */}
            <div className="p-6 overflow-y-auto space-y-5 text-xs flex-grow">
              
              {reportsLoading ? (
                <div className="py-12 text-center text-slate-500 space-y-2">
                  <div className="w-8 h-8 border-3 border-civicblue border-t-transparent rounded-full animate-spin mx-auto"></div>
                  <p className="font-bold">Aggregating municipal records from database...</p>
                </div>
              ) : reportsData ? (
                <>
                  {/* Summary Metric Counters */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-500 uppercase block">Total Logged</span>
                      <span className="text-xl font-black text-deepnavy block mt-0.5">{reportsData.total_complaints ?? 0}</span>
                      <span className="text-[10px] text-civicblue font-semibold">{reportsData.by_department?.length || 0} Municipal Sectors</span>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-100">
                      <span className="text-[10px] font-bold text-emerald-700 uppercase block">Resolved Complaints</span>
                      <span className="text-xl font-black text-tealaccent block mt-0.5">
                        {reportsData.by_status?.find(s => s.status === 'Resolved')?.count || 0}
                      </span>
                      <span className="text-[10px] text-tealaccent font-semibold">Officially Verified</span>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-100">
                      <span className="text-[10px] font-bold text-amber-700 uppercase block">In Active Progress</span>
                      <span className="text-xl font-black text-amber-600 block mt-0.5">
                        {reportsData.by_status?.find(s => s.status === 'In Progress')?.count || 0}
                      </span>
                      <span className="text-[10px] text-amber-700 font-semibold">On-site Field Works</span>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-red-50/70 border border-red-100">
                      <span className="text-[10px] font-bold text-red-700 uppercase block">Overdue Escalations</span>
                      <span className="text-xl font-black text-red-600 block mt-0.5">
                        {metrics.overdue || 0}
                      </span>
                      <span className="text-[10px] text-red-500 font-semibold">SLA Breached</span>
                    </div>
                  </div>

                  {/* Department SLA Compliance Performance Table */}
                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <h4 className="font-extrabold text-deepnavy uppercase tracking-wider text-xs">
                        Department-wise SLA Compliance & Caseload
                      </h4>
                      <span className="text-[10px] text-slate-400 font-mono">{reportsData.by_department?.length || 0} Active Departments</span>
                    </div>

                    <div className="border border-slate-200 rounded-2xl overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                          <tr>
                            <th className="py-2.5 px-3">Department</th>
                            <th className="py-2.5 px-2 text-center">Total</th>
                            <th className="py-2.5 px-2 text-center">Pending</th>
                            <th className="py-2.5 px-2 text-center">In Progress</th>
                            <th className="py-2.5 px-2 text-center">Resolved</th>
                            <th className="py-2.5 px-2 text-center">Overdue</th>
                            <th className="py-2.5 px-3 text-right">SLA Compliance</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {reportsData.by_department?.length === 0 ? (
                            <tr>
                              <td colSpan="7" className="py-8 text-center text-slate-400 italic font-medium">
                                No analytics data available for the selected period.
                              </td>
                            </tr>
                          ) : (
                            reportsData.by_department?.map((d) => {
                              const disp = getDeptDisplay(d.name, d.code);
                              return (
                                <tr key={d.id} className="hover:bg-slate-50/70">
                                  <td className="py-2 px-3 font-bold text-deepnavy flex items-center gap-2">
                                    <span>{disp.icon}</span>
                                    <span>{d.name}</span>
                                  </td>
                                  <td className="py-2 px-2 text-center font-bold text-deepnavy">{d.total}</td>
                                  <td className="py-2 px-2 text-center font-bold text-red-500">{d.pending}</td>
                                  <td className="py-2 px-2 text-center font-bold text-amber-600">{d.in_progress}</td>
                                  <td className="py-2 px-2 text-center font-bold text-tealaccent">{d.resolved}</td>
                                  <td className="py-2 px-2 text-center font-bold text-red-600">{d.overdue}</td>
                                  <td className="py-2 px-3 text-right font-extrabold font-mono">
                                    <span className={d.sla_rate >= 90 ? 'text-tealaccent' : d.sla_rate >= 75 ? 'text-amber-600' : 'text-red-500'}>
                                      {d.sla_rate}%
                                    </span>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Priority & Status Breakdown Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* By Priority */}
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
                      <h5 className="font-extrabold text-deepnavy uppercase tracking-wider text-[11px] mb-2.5">
                        Breakdown by Priority Level
                      </h5>
                      <div className="space-y-2">
                        {reportsData.by_priority?.map((p) => (
                          <div key={p.priority} className="flex justify-between items-center text-xs">
                            <span className="font-bold text-slate-700">{p.priority} Priority</span>
                            <span className="font-mono font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-deepnavy">
                              {p.count} tickets
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* By Status */}
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
                      <h5 className="font-extrabold text-deepnavy uppercase tracking-wider text-[11px] mb-2.5">
                        Breakdown by Workflow Status
                      </h5>
                      <div className="space-y-2">
                        {reportsData.by_status?.map((s) => (
                          <div key={s.status} className="flex justify-between items-center text-xs">
                            <span className="font-bold text-slate-700">{s.status}</span>
                            <span className="font-mono font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-deepnavy">
                              {s.count} tickets
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              ) : null}

            </div>

            {/* Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-between items-center flex-shrink-0">
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="px-4 py-2 rounded-xl bg-civicblue hover:bg-brightblue text-white font-bold text-xs shadow-xs transition-all flex items-center gap-2 cursor-pointer"
              >
                <span>📥</span>
                <span>Download Full CSV Report</span>
              </button>
              <button
                type="button"
                onClick={() => setShowReportsModal(false)}
                className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs cursor-pointer"
              >
                Close Report
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 7: ADD NEW MUNICIPAL TECHNICIAN                    */}
      {/* ======================================================== */}
      {showAddWorkerModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-fade-in">
            <div className="p-5 bg-gradient-to-r from-tealaccent to-emerald-600 text-white flex justify-between items-center">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-100 block">
                  Unified Workforce Provisioning
                </span>
                <h3 className="text-base font-extrabold">Register Field Technician</h3>
              </div>
              <button
                onClick={() => setShowAddWorkerModal(false)}
                className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddWorkerSubmit} className="p-5 space-y-3 text-xs">
              {addWorkerError && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 font-semibold">
                  {addWorkerError}
                </div>
              )}

              <div>
                <label className="block font-bold text-deepnavy uppercase tracking-wider text-[10px] mb-1">
                  Target Department *
                </label>
                <select
                  required
                  value={addWorkerForm.department_id}
                  onChange={(e) => setAddWorkerForm({ ...addWorkerForm, department_id: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold text-deepnavy"
                >
                  <option value="">Select department...</option>
                  {departmentOverview.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-deepnavy uppercase tracking-wider text-[10px] mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={addWorkerForm.name}
                  onChange={(e) => setAddWorkerForm({ ...addWorkerForm, name: e.target.value })}
                  placeholder="e.g. Suresh Nair"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-deepnavy uppercase tracking-wider text-[10px] mb-1">
                    Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={addWorkerForm.email}
                    onChange={(e) => setAddWorkerForm({ ...addWorkerForm, email: e.target.value })}
                    placeholder="tech@municipality.gov"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-deepnavy uppercase tracking-wider text-[10px] mb-1">
                    Phone
                  </label>
                  <input
                    type="tel"
                    value={addWorkerForm.phone}
                    onChange={(e) => setAddWorkerForm({ ...addWorkerForm, phone: e.target.value })}
                    placeholder="+91..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-deepnavy uppercase tracking-wider text-[10px] mb-1">
                  Initial Password *
                </label>
                <input
                  type="password"
                  required
                  value={addWorkerForm.password}
                  onChange={(e) => setAddWorkerForm({ ...addWorkerForm, password: e.target.value })}
                  placeholder="Min 8 chars (incl. letter & number)"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                />
              </div>

              <div>
                <label className="block font-bold text-deepnavy uppercase tracking-wider text-[10px] mb-1">
                  Skills &amp; Specialization
                </label>
                <input
                  type="text"
                  value={addWorkerForm.skills}
                  onChange={(e) => setAddWorkerForm({ ...addWorkerForm, skills: e.target.value })}
                  placeholder="e.g. Underground Mains, Electrical Repair"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-bold text-deepnavy uppercase tracking-wider text-[10px] mb-1">
                    Age
                  </label>
                  <input
                    type="number"
                    min="18"
                    max="80"
                    value={addWorkerForm.age}
                    onChange={(e) => setAddWorkerForm({ ...addWorkerForm, age: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-deepnavy uppercase tracking-wider text-[10px] mb-1">
                    Capacity
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    value={addWorkerForm.max_capacity}
                    onChange={(e) => setAddWorkerForm({ ...addWorkerForm, max_capacity: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-deepnavy uppercase tracking-wider text-[10px] mb-1">
                    Duty Status
                  </label>
                  <select
                    value={addWorkerForm.duty_status}
                    onChange={(e) => setAddWorkerForm({ ...addWorkerForm, duty_status: e.target.value })}
                    className="w-full px-2 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="AVAILABLE">Available</option>
                    <option value="OFF_DUTY">Off Duty</option>
                    <option value="UNAVAILABLE">Unavailable</option>
                  </select>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddWorkerModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-5 py-2 rounded-xl bg-tealaccent hover:bg-emerald-600 text-white font-bold text-xs"
                >
                  {actionLoading ? 'Registering...' : 'Register Technician'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}

// Utility to display concise department label
function dCodeOrName(name, code) {
  if (code) return `${code}`;
  return name || 'Unassigned';
}
