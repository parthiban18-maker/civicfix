import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { resolveMediaUrl } from '../config/api';

export default function SuperAdminDashboard() {
  const { user, token, API_BASE } = useAuth();

  const [activeTab, setActiveTab] = useState('overview'); // 'overview', 'overdue', 'complaints', 'departments', 'workers', 'feedback', 'audit'
  const [metrics, setMetrics] = useState({});
  const [deptStats, setDeptStats] = useState([]);
  const [categoryStats, setCategoryStats] = useState([]);
  const [overdueList, setOverdueList] = useState([]);
  const [allComplaints, setAllComplaints] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [workers, setWorkers] = useState([]);
  const [staffDirectory, setStaffDirectory] = useState([]);
  const [feedback, setFeedback] = useState([]);
  const [feedbackOverview, setFeedbackOverview] = useState(null);
  const [feedbackRecords, setFeedbackRecords] = useState([]);
  const [feedbackAnalytics, setFeedbackAnalytics] = useState(null);
  const [loadingFeedback, setLoadingFeedback] = useState(false);
  const [feedbackSubView, setFeedbackSubView] = useState('records'); // 'records' | 'analytics'

  // Citizen Feedback Filters
  const [fbSearch, setFbSearch] = useState('');
  const [fbDept, setFbDept] = useState('All');
  const [fbRating, setFbRating] = useState('All');
  const [fbSentiment, setFbSentiment] = useState('All');
  const [fbStartDate, setFbStartDate] = useState('');
  const [fbEndDate, setFbEndDate] = useState('');

  // Worker Performance Drilldown Modal State
  const [selectedWorkerPerf, setSelectedWorkerPerf] = useState(null);
  const [showWorkerPerfModal, setShowWorkerPerfModal] = useState(false);
  const [loadingWorkerPerf, setLoadingWorkerPerf] = useState(false);

  const [auditLogs, setAuditLogs] = useState([]);
  const [unmappedComplaints, setUnmappedComplaints] = useState([]);
  const [categoriesList, setCategoriesList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [toastNotification, setToastNotification] = useState({ message: '', type: '' });

  const showToast = (message, type = 'success') => {
    setToastNotification({ message, type });
    setTimeout(() => {
      setToastNotification({ message: '', type: '' });
    }, 4000);
  };

  // Filters for unified cross-department complaints directory
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [workerFilter, setWorkerFilter] = useState('All');
  const [overdueFilter, setOverdueFilter] = useState('All'); // 'All' | 'overdue' | 'on_schedule'
  const [sortOrder, setSortOrder] = useState('fcfs');
  const [searchQuery, setSearchQuery] = useState('');

  // Complaint Details & Administrative Re-route modal state
  const [selectedComplaintDetails, setSelectedComplaintDetails] = useState(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [reRouteDeptId, setReRouteDeptId] = useState('');
  const [reRouting, setReRouting] = useState(false);
  const [reRouteSuccess, setReRouteSuccess] = useState('');

  const resetFilters = () => {
    setDepartmentFilter('All');
    setCategoryFilter('All');
    setStatusFilter('All');
    setPriorityFilter('All');
    setWorkerFilter('All');
    setOverdueFilter('All');
    setSearchQuery('');
    setSortOrder('fcfs');
  };

  // Modals
  const [showDeptModal, setShowDeptModal] = useState(false);
  const [deptFormData, setDeptFormData] = useState({ name: '', code: '', description: '', head_name: '' });
  const [showUserModal, setShowUserModal] = useState(false);
  const [userFormData, setUserFormData] = useState({ name: '', email: '', phone: '', password: '', role: 'WORKER', department_id: '', skills: '' });
  
  // Unmapped complaint routing & category creation modals
  const [showRouteModal, setShowRouteModal] = useState(false);
  const [selectedUnmapped, setSelectedUnmapped] = useState(null);
  const [routeDeptId, setRouteDeptId] = useState('');
  const [createMappingRule, setCreateMappingRule] = useState(true);

  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [categoryFormData, setCategoryFormData] = useState({ name: '', code: '', department_id: '', priority_default: 'Medium', description: '' });

  const [modalLoading, setModalLoading] = useState(false);

  const loadOverview = async () => {
    try {
      setLoading(true);
      const res = await fetch(`${API_BASE}/superadmin/overview`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setMetrics(data.metrics || {});
        setDeptStats(data.departments || []);
        setCategoryStats(data.categories || []);
      }
    } catch (err) {
      console.error('Failed to load overview metrics:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadOverdue = async () => {
    try {
      const res = await fetch(`${API_BASE}/superadmin/overdue-monitoring`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) setOverdueList(await res.json());
    } catch (err) {
      console.error(err);
    }
  };

  const loadComplaints = async () => {
    try {
      const params = new URLSearchParams();
      if (departmentFilter !== 'All') params.append('department_id', departmentFilter);
      if (categoryFilter !== 'All') params.append('category', categoryFilter);
      if (statusFilter !== 'All') params.append('status', statusFilter);
      if (priorityFilter !== 'All') params.append('priority', priorityFilter);
      if (workerFilter !== 'All') params.append('worker_id', workerFilter);
      if (overdueFilter === 'overdue') params.append('overdue_status', 'overdue');
      else if (overdueFilter === 'on_schedule') params.append('overdue_status', 'on_schedule');
      if (searchQuery.trim()) params.append('search', searchQuery.trim());
      if (sortOrder) params.append('sort', sortOrder);

      const res = await fetch(`${API_BASE}/superadmin/complaints?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) setAllComplaints(await res.json());
    } catch (err) {
      console.error(err);
    }
  };

  const openComplaintDetails = async (id) => {
    try {
      setLoadingDetails(true);
      setReRouteSuccess('');
      const res = await fetch(`${API_BASE}/complaints/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setSelectedComplaintDetails(data);
        setReRouteDeptId(data.department_id ? data.department_id.toString() : '');
      }
    } catch (err) {
      console.error('Error opening complaint details:', err);
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleReRouteFromDetails = async (e) => {
    e.preventDefault();
    if (!selectedComplaintDetails || !reRouteDeptId) return;
    setReRouting(true);
    setReRouteSuccess('');
    try {
      const res = await fetch(`${API_BASE}/superadmin/complaints/${selectedComplaintDetails.id}/route`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ department_id: parseInt(reRouteDeptId, 10), create_mapping: false })
      });
      const data = await res.json();
      if (res.ok) {
        setReRouteSuccess(data.message || 'Department successfully updated');
        openComplaintDetails(selectedComplaintDetails.id);
        loadComplaints();
        loadOverview();
      } else {
        alert(data.error);
      }
    } catch (err) {
      alert('Failed to re-route complaint');
    } finally {
      setReRouting(false);
    }
  };

  const loadDepartments = async () => {
    try {
      const res = await fetch(`${API_BASE}/departments`);
      if (res.ok) setDepartments(await res.json());
    } catch (err) {
      console.error(err);
    }
  };

  const loadWorkers = async () => {
    try {
      const [workersRes, staffRes] = await Promise.all([
        fetch(`${API_BASE}/superadmin/workers`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_BASE}/superadmin/staff`, { headers: { Authorization: `Bearer ${token}` } })
      ]);
      if (workersRes.ok) setWorkers(await workersRes.json());
      if (staffRes.ok) setStaffDirectory(await staffRes.json());
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleUserStatus = async (targetUser) => {
    const nextStatus = targetUser.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      const res = await fetch(`${API_BASE}/superadmin/users/${targetUser.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: nextStatus })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showToast(data.message || `${targetUser.name} updated to ${nextStatus}`, 'success');
        loadWorkers();
        loadOverview();
      } else {
        showToast(data.error || 'Failed to update staff status', 'error');
      }
    } catch {
      showToast('Network error updating account status', 'error');
    }
  };

  const loadFeedbackOverview = async () => {
    try {
      const res = await fetch(`${API_BASE}/superadmin/feedback/overview`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setFeedbackOverview(data);
      }
    } catch (err) {
      console.error('Failed to load feedback overview:', err);
    }
  };

  const loadFeedbackRecords = async () => {
    try {
      setLoadingFeedback(true);
      const params = new URLSearchParams();
      if (fbSearch.trim()) params.append('search', fbSearch.trim());
      if (fbDept !== 'All') params.append('department_id', fbDept);
      if (fbRating !== 'All') params.append('rating', fbRating);
      if (fbSentiment !== 'All') params.append('sentiment', fbSentiment);
      if (fbStartDate) params.append('start_date', fbStartDate);
      if (fbEndDate) params.append('end_date', fbEndDate);

      const res = await fetch(`${API_BASE}/superadmin/feedback?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setFeedbackRecords(data);
        setFeedback(data);
      }
    } catch (err) {
      console.error('Failed to load feedback records:', err);
    } finally {
      setLoadingFeedback(false);
    }
  };

  const loadFeedbackAnalytics = async () => {
    try {
      const res = await fetch(`${API_BASE}/superadmin/feedback/analytics`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setFeedbackAnalytics(data);
      }
    } catch (err) {
      console.error('Failed to load feedback analytics:', err);
    }
  };

  const openWorkerPerformance = async (workerId) => {
    try {
      setLoadingWorkerPerf(true);
      setShowWorkerPerfModal(true);
      const res = await fetch(`${API_BASE}/superadmin/feedback/worker/${workerId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setSelectedWorkerPerf(await res.json());
      } else {
        const err = await res.json();
        showToast(err.error || 'Failed to fetch worker performance', 'error');
        setShowWorkerPerfModal(false);
      }
    } catch (err) {
      console.error('Failed to fetch worker performance:', err);
      showToast('Error connecting to server', 'error');
      setShowWorkerPerfModal(false);
    } finally {
      setLoadingWorkerPerf(false);
    }
  };

  const resetFeedbackFilters = () => {
    setFbSearch('');
    setFbDept('All');
    setFbRating('All');
    setFbSentiment('All');
    setFbStartDate('');
    setFbEndDate('');
  };

  const loadFeedback = async () => {
    await Promise.all([
      loadFeedbackOverview(),
      loadFeedbackRecords(),
      loadFeedbackAnalytics()
    ]);
  };

  const loadAuditLogs = async () => {
    try {
      const res = await fetch(`${API_BASE}/superadmin/audit-logs`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) setAuditLogs(await res.json());
    } catch (err) {
      console.error(err);
    }
  };

  const loadUnmapped = async () => {
    try {
      const res = await fetch(`${API_BASE}/superadmin/unmapped-complaints`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) setUnmappedComplaints(await res.json());
    } catch (err) {
      console.error(err);
    }
  };

  const loadCategories = async () => {
    try {
      const res = await fetch(`${API_BASE}/categories`);
      if (res.ok) setCategoriesList(await res.json());
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadOverview();
    loadOverdue();
    loadComplaints();
    loadDepartments();
    loadWorkers();
    loadFeedback();
    loadAuditLogs();
    loadUnmapped();
    loadCategories();
  }, [activeTab, departmentFilter, categoryFilter, statusFilter, priorityFilter, workerFilter, overdueFilter, sortOrder, fbSearch, fbDept, fbRating, fbSentiment, fbStartDate, fbEndDate]);

  // Create Department
  const handleCreateDept = async (e) => {
    e.preventDefault();
    setModalLoading(true);
    try {
      const res = await fetch(`${API_BASE}/superadmin/departments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(deptFormData)
      });
      if (res.ok) {
        setShowDeptModal(false);
        setDeptFormData({ name: '', code: '', description: '', head_name: '' });
        loadDepartments();
        loadOverview();
      } else {
        const err = await res.json();
        alert(err.error);
      }
    } catch (err) {
      alert('Error creating department');
    } finally {
      setModalLoading(false);
    }
  };

  // Create Worker / Staff Account
  const handleCreateUser = async (e) => {
    e.preventDefault();
    const pw = userFormData.password || '';
    if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) {
      alert('Password must be at least 8 characters and include at least one letter and one number.');
      return;
    }
    setModalLoading(true);
    try {
      const res = await fetch(`${API_BASE}/superadmin/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(userFormData)
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setShowUserModal(false);
        setUserFormData({ name: '', email: '', phone: '', password: '', role: 'WORKER', department_id: '', skills: '' });
        showToast(data.message || 'Staff account created successfully', 'success');
        loadWorkers();
        loadOverview();
      } else {
        alert(data.error || 'Failed to create staff account');
      }
    } catch (err) {
      alert('Error creating staff account');
    } finally {
      setModalLoading(false);
    }
  };

  // Route Unmapped Complaint
  const handleRouteComplaint = async (e) => {
    e.preventDefault();
    if (!selectedUnmapped || !routeDeptId) return;
    setModalLoading(true);
    try {
      const res = await fetch(`${API_BASE}/superadmin/complaints/${selectedUnmapped.id}/route`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ department_id: routeDeptId, create_mapping: createMappingRule })
      });
      if (res.ok) {
        setShowRouteModal(false);
        setSelectedUnmapped(null);
        loadUnmapped();
        loadCategories();
        loadComplaints();
        loadOverview();
      } else {
        const err = await res.json();
        alert(err.error);
      }
    } catch (err) {
      alert('Error routing complaint');
    } finally {
      setModalLoading(false);
    }
  };

  // Create Category Rule
  const handleCreateCategory = async (e) => {
    e.preventDefault();
    setModalLoading(true);
    try {
      const res = await fetch(`${API_BASE}/superadmin/categories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(categoryFormData)
      });
      if (res.ok) {
        setShowCategoryModal(false);
        setCategoryFormData({ name: '', code: '', department_id: '', priority_default: 'Medium', description: '' });
        loadCategories();
      } else {
        const err = await res.json();
        alert(err.error);
      }
    } catch (err) {
      alert('Error creating category');
    } finally {
      setModalLoading(false);
    }
  };

  // Refresh Dashboard
  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        loadOverview(),
        loadOverdue(),
        loadComplaints(),
        loadDepartments(),
        loadWorkers(),
        loadFeedback(),
        loadAuditLogs(),
        loadUnmapped(),
        loadCategories()
      ]);
      showToast('Dashboard metrics and department records refreshed successfully.', 'success');
    } catch (err) {
      showToast('Failed to refresh data: ' + (err.message || 'Unknown network error'), 'error');
    } finally {
      setIsRefreshing(false);
    }
  };

  // Export CSV Report (Authorized Backend Query & Clean Formatting)
  const handleExportCSV = async () => {
    setIsExporting(true);
    try {
      const res = await fetch(`${API_BASE}/superadmin/complaints?sort=newest`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Failed to fetch complaint data for export');
      const data = await res.json();
      if (!data || data.length === 0) {
        showToast('No complaint records available to export.', 'info');
        setIsExporting(false);
        return;
      }

      const headers = [
        'Complaint ID',
        'Department',
        'Category',
        'Title',
        'Location',
        'Priority',
        'Status',
        'Citizen Name',
        'Assigned Worker',
        'Submission Date (IST)',
        'Deadline (IST)',
        'SLA Status'
      ];

      const escapeCSV = (val) => {
        if (val === null || val === undefined) return '""';
        let raw = String(val);
        if (/^[\s]*[=+\-@\t\r]/.test(raw) || /^[=+\-@\t\r]/.test(raw)) {
          raw = `'${raw}`;
        }
        const str = raw.replace(/"/g, '""');
        return `"${str}"`;
      };

      const rows = data.map(c => [
        escapeCSV(c.complaint_code),
        escapeCSV(c.department_name || 'Unassigned'),
        escapeCSV(c.category),
        escapeCSV(c.title),
        escapeCSV(c.location),
        escapeCSV(c.priority),
        escapeCSV(c.status),
        escapeCSV(c.citizen_name || 'Anonymous'),
        escapeCSV(c.worker_name || 'Unassigned'),
        escapeCSV(c.formatted_submitted || ''),
        escapeCSV(c.formatted_deadline || 'No Deadline'),
        escapeCSV(c.is_overdue === 1 ? 'OVERDUE' : 'ON SCHEDULE')
      ]);

      const csvBody = '\uFEFF' + [headers.join(','), ...rows.map(e => e.join(','))].join('\r\n');
      const blob = new Blob([csvBody], { type: 'text/csv;charset=utf-8;' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `CivicFix_SuperAdmin_Report_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      showToast(`Exported ${data.length} complaint record(s) to CSV successfully.`, 'success');
    } catch (err) {
      showToast('Export failed: ' + (err.message || 'Unknown error'), 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const totalComplaints = metrics.total_complaints ?? 0;
  const pendingComplaints = metrics.pending_complaints ?? ((metrics.submitted ?? 0) + (metrics.under_review ?? 0));
  const activeComplaints = metrics.active_complaints ?? ((metrics.assigned ?? 0) + (metrics.in_progress ?? 0) + (metrics.awaiting_verification ?? 0));
  const solvedComplaints = metrics.solved_complaints ?? (metrics.resolved ?? 0);
  const overdueComplaints = metrics.overdue ?? 0;
  const resolutionRate = metrics.resolution_rate ?? (totalComplaints > 0 ? Math.round((solvedComplaints / totalComplaints) * 100) : 0);

  return (
    <div className="min-h-screen bg-[#F4F8FD] flex flex-col">
      
      {/* Top Banner Header / Super Admin Command Bar */}
      <div className="bg-[#102B4E] text-white sticky top-20 z-30 shadow-md border-b border-purple-500/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 sm:py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-violetaccent text-white flex items-center justify-center font-bold shadow-sm flex-shrink-0">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-bold leading-tight tracking-tight">Super Admin Command Center</h1>
                <span className="text-[11px] font-bold bg-violetaccent/30 text-purple-200 px-2.5 py-0.5 rounded-full border border-violetaccent/40 whitespace-nowrap">
                  Municipal Governance & SLA Oversight
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-300 mt-1">
                <span>Commissioner: <strong className="text-white font-semibold">{user?.name || 'Authorized Official'}</strong></span>
                <span className="text-slate-400">•</span>
                <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                  City-Wide Monitoring Active
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
            <button
              id="export-csv-btn"
              onClick={handleExportCSV}
              disabled={isExporting}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors border border-white/10 disabled:opacity-50 disabled:cursor-not-allowed shadow-2xs"
              aria-label="Export complaint report as CSV"
            >
              {isExporting ? (
                <>
                  <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
                  </svg>
                  <span>Exporting...</span>
                </>
              ) : (
                <>
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  <span>Export CSV Report</span>
                </>
              )}
            </button>
            <button
              id="refresh-dashboard-btn"
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="px-3.5 py-2 rounded-xl bg-violetaccent hover:bg-purple-600 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
              aria-label="Refresh dashboard metrics"
            >
              <svg className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              <span>{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Floating Toast Notification */}
      {toastNotification.message && (
        <div 
          role="status"
          aria-live="polite"
          className={`fixed top-24 right-6 z-50 max-w-md p-4 rounded-2xl text-xs font-semibold flex items-center justify-between border shadow-xl animate-fade-in backdrop-blur-md transition-all ${
            toastNotification.type === 'error'
              ? 'bg-red-50/95 text-red-800 border-red-200 shadow-red-500/10'
              : toastNotification.type === 'info'
              ? 'bg-blue-50/95 text-blue-800 border-blue-200 shadow-blue-500/10'
              : 'bg-emerald-50/95 text-emerald-800 border-emerald-200 shadow-emerald-500/10'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <span className="text-base">{toastNotification.type === 'error' ? '❌' : toastNotification.type === 'info' ? 'ℹ️' : '✓'}</span>
            <span>{toastNotification.message}</span>
          </div>
          <button
            onClick={() => setToastNotification({ message: '', type: '' })}
            className="text-slate-500 hover:text-slate-800 font-bold ml-4 p-1 rounded-lg hover:bg-black/5"
            aria-label="Dismiss notification"
          >
            ✕
          </button>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full flex-grow">
        
        {/* Navigation Tabs Bar */}
        <div className="flex flex-wrap gap-2 mb-8 bg-white p-2 rounded-2xl border border-slate-200 shadow-xs">
          {[
            { id: 'overview', label: '📊 System Overview' },
            { id: 'unmapped', label: `🚨 Unmapped Queue (${unmappedComplaints.length})`, highlight: unmappedComplaints.length > 0 },
            { id: 'categories', label: `🗂️ Category Routing (${categoriesList.length})` },
            { id: 'overdue', label: `⚠️ Overdue Monitor (${overdueList.length})`, highlight: overdueList.length > 0 },
            { id: 'complaints', label: '📋 All Complaints' },
            { id: 'departments', label: '🏛️ Departments' },
            { id: 'workers', label: '👷 Workforce' },
            { id: 'feedback', label: '⭐ Citizen Feedback' },
            { id: 'audit', label: '🛡️ Audit Logs' }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all ${
                activeTab === tab.id
                  ? 'bg-[#102B4E] text-white shadow-sm'
                  : tab.highlight
                  ? 'bg-red-50 text-red-700 hover:bg-red-100 font-extrabold border border-red-200 animate-pulse'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* ======================================================== */}
        {/* TAB 1: SYSTEM OVERVIEW METRICS                           */}
        {/* ======================================================== */}
        {activeTab === 'overview' && (
          <div className="space-y-8 animate-fade-in">
            
            {/* 6 Overall Dashboard Summary Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
              
              {/* 1. Total Complaints */}
              <div 
                tabIndex={0}
                role="button"
                aria-label={`Total Complaints: ${totalComplaints}. Click to view all complaints.`}
                onClick={() => { setActiveTab('complaints'); resetFilters(); }}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab('complaints'); resetFilters(); } }}
                className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs cursor-pointer hover:border-[#102B4E] hover:shadow-sm transition-all group focus:outline-none focus:ring-2 focus:ring-[#102B4E] flex flex-col justify-between"
              >
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 group-hover:text-[#102B4E] transition-colors">Total Complaints</div>
                  <div className="text-2xl font-extrabold text-[#102B4E] mt-1.5">{totalComplaints}</div>
                </div>
                <div className="text-[10px] text-slate-500 mt-2 font-medium">City-wide logged</div>
              </div>

              {/* 2. Pending Complaints */}
              <div 
                tabIndex={0}
                role="button"
                aria-label={`Pending Complaints: ${pendingComplaints}. Click to filter pending complaints.`}
                onClick={() => { setActiveTab('complaints'); resetFilters(); setStatusFilter('Submitted'); }}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab('complaints'); resetFilters(); setStatusFilter('Submitted'); } }}
                className="bg-amber-50/40 p-4 rounded-2xl border border-amber-200/90 shadow-2xs cursor-pointer hover:border-amber-400 hover:bg-amber-50 hover:shadow-sm transition-all group focus:outline-none focus:ring-2 focus:ring-amber-500 flex flex-col justify-between"
              >
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Pending Complaints</div>
                  <div className="text-2xl font-extrabold text-amber-600 mt-1.5">{pendingComplaints}</div>
                </div>
                <div className="text-[10px] text-amber-700 mt-2 font-medium">Submitted & under review</div>
              </div>

              {/* 3. Active / In Progress */}
              <div 
                tabIndex={0}
                role="button"
                aria-label={`Active and In Progress Complaints: ${activeComplaints}. Click to filter active complaints.`}
                onClick={() => { setActiveTab('complaints'); resetFilters(); setStatusFilter('In Progress'); }}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab('complaints'); resetFilters(); setStatusFilter('In Progress'); } }}
                className="bg-blue-50/40 p-4 rounded-2xl border border-blue-200/90 shadow-2xs cursor-pointer hover:border-civicblue hover:bg-blue-50 hover:shadow-sm transition-all group focus:outline-none focus:ring-2 focus:ring-civicblue flex flex-col justify-between"
              >
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-blue-800">Active / In Progress</div>
                  <div className="text-2xl font-extrabold text-civicblue mt-1.5">{activeComplaints}</div>
                </div>
                <div className="text-[10px] text-blue-700 mt-2 font-medium">Field crew deployed</div>
              </div>

              {/* 4. Solved Complaints */}
              <div 
                tabIndex={0}
                role="button"
                aria-label={`Solved Complaints: ${solvedComplaints}. Click to filter solved complaints.`}
                onClick={() => { setActiveTab('complaints'); resetFilters(); setStatusFilter('Resolved'); }}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab('complaints'); resetFilters(); setStatusFilter('Resolved'); } }}
                className="bg-emerald-50/40 p-4 rounded-2xl border border-emerald-200/90 shadow-2xs cursor-pointer hover:border-tealaccent hover:bg-emerald-50 hover:shadow-sm transition-all group focus:outline-none focus:ring-2 focus:ring-tealaccent flex flex-col justify-between"
              >
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">Solved Complaints</div>
                  <div className="text-2xl font-extrabold text-tealaccent mt-1.5">{solvedComplaints}</div>
                </div>
                <div className="text-[10px] text-emerald-700 mt-2 font-medium">Verified & completed</div>
              </div>

              {/* 5. Overdue SLA Complaints */}
              <div 
                tabIndex={0}
                role="button"
                aria-label={`Overdue SLA Complaints: ${overdueComplaints}. Click to view overdue complaints.`}
                onClick={() => { setActiveTab('complaints'); resetFilters(); setOverdueFilter('overdue'); }}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab('complaints'); resetFilters(); setOverdueFilter('overdue'); } }}
                className={`p-4 rounded-2xl border shadow-2xs cursor-pointer transition-all group focus:outline-none focus:ring-2 focus:ring-red-500 flex flex-col justify-between ${
                  overdueComplaints > 0 
                    ? 'bg-red-50/70 border-red-300 hover:bg-red-100 hover:shadow-sm' 
                    : 'bg-white border-slate-200/90 hover:border-red-300 hover:shadow-sm'
                }`}
              >
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-red-700">Overdue SLA</div>
                  <div className="text-2xl font-extrabold text-red-600 mt-1.5">{overdueComplaints}</div>
                </div>
                <div className={`text-[10px] mt-2 font-medium ${overdueComplaints > 0 ? 'text-red-700 font-semibold' : 'text-slate-500'}`}>
                  {overdueComplaints > 0 ? 'Exceeded deadline' : 'Zero overdue'}
                </div>
              </div>

              {/* 6. Resolution Rate */}
              <div 
                tabIndex={0}
                role="button"
                aria-label={`Resolution Rate: ${resolutionRate} percent. Click to view all complaints.`}
                onClick={() => { setActiveTab('complaints'); resetFilters(); }}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab('complaints'); resetFilters(); } }}
                className="bg-purple-50/40 p-4 rounded-2xl border border-purple-200/90 shadow-2xs cursor-pointer hover:border-violetaccent hover:bg-purple-50 hover:shadow-sm transition-all group focus:outline-none focus:ring-2 focus:ring-violetaccent flex flex-col justify-between"
              >
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-purple-800">Resolution Rate</div>
                  <div className="text-2xl font-extrabold text-violetaccent mt-1.5">{resolutionRate}%</div>
                </div>
                <div className="text-[10px] text-purple-700 mt-2 font-medium">{solvedComplaints} of {totalComplaints} closed</div>
              </div>

            </div>

            {/* Department Breakdown Section */}
            <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-7 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
                <div>
                  <h2 className="text-base font-bold text-deepnavy uppercase tracking-wider">
                    Sector & Department Distribution
                  </h2>
                  <p className="text-xs text-mutedtext mt-0.5">
                    Click any department card to filter complaints and monitor SLA compliance.
                  </p>
                </div>
                <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-3 py-1 rounded-full self-start sm:self-auto">
                  {deptStats.length} Municipal Departments
                </span>
              </div>

              {deptStats.length === 0 ? (
                <div className="py-12 text-center text-mutedtext text-sm">
                  Loading department statistics...
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {deptStats.map((d, index) => {
                    const isLastOddCard = index === deptStats.length - 1 && deptStats.length % 3 === 1;
                    return (
                      <div 
                        key={d.id} 
                        tabIndex={0}
                        role="button"
                        aria-label={`View ${d.name} complaints, ${d.total_issues} ${d.total_issues === 1 ? 'issue' : 'issues'}`}
                        onClick={() => { setActiveTab('complaints'); resetFilters(); setDepartmentFilter(d.id.toString()); }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setActiveTab('complaints');
                            resetFilters();
                            setDepartmentFilter(d.id.toString());
                          }
                        }}
                        className={`p-5 rounded-2xl bg-[#F8FAFC] hover:bg-white border border-slate-200/90 hover:border-civicblue hover:shadow-md cursor-pointer transition-all duration-200 group focus:outline-none focus:ring-2 focus:ring-civicblue focus:ring-offset-2 flex flex-col justify-between h-full min-h-[175px] ${
                          isLastOddCard ? 'lg:col-start-2' : ''
                        }`}
                      >
                        <div>
                          {/* Card Header: Department Name & Issue-Count Badge */}
                          <div className="flex items-start justify-between gap-3 min-h-[44px]">
                            <h3 className="font-bold text-sm text-deepnavy group-hover:text-civicblue transition-colors line-clamp-2 leading-snug flex-1">
                              {d.name}
                            </h3>
                            <span className="whitespace-nowrap flex-shrink-0 min-w-[76px] h-7 px-2.5 rounded-lg border border-blue-200/90 bg-white font-mono text-xs font-bold text-civicblue shadow-2xs inline-flex items-center justify-center leading-none select-none">
                              {d.total_issues} {d.total_issues === 1 ? 'Issue' : 'Issues'}
                            </span>
                          </div>

                          {/* Divider */}
                          <div className="my-3.5 border-t border-slate-200/80"></div>

                          {/* Status Breakdown Grid (Pending, Active, Solved) */}
                          <div className="grid grid-cols-3 gap-2 text-center text-xs">
                            <div className="p-1.5 rounded-lg bg-amber-50/60 border border-amber-100">
                              <span className="text-[10px] font-semibold text-amber-800 block">Pending</span>
                              <span className="font-extrabold text-sm text-amber-600">{d.pending}</span>
                            </div>
                            <div className="p-1.5 rounded-lg bg-blue-50/60 border border-blue-100">
                              <span className="text-[10px] font-semibold text-blue-800 block">Active</span>
                              <span className="font-extrabold text-sm text-civicblue">{d.active}</span>
                            </div>
                            <div className="p-1.5 rounded-lg bg-emerald-50/60 border border-emerald-100">
                              <span className="text-[10px] font-semibold text-emerald-800 block">Solved</span>
                              <span className="font-extrabold text-sm text-tealaccent">{d.resolved}</span>
                            </div>
                          </div>
                        </div>

                        {/* SLA Status Footer */}
                        {d.overdue > 0 ? (
                          <div className="mt-3.5 text-xs font-bold text-red-700 bg-red-50 py-1.5 px-3 rounded-xl text-center border border-red-200 flex items-center justify-center gap-1.5 shadow-2xs">
                            <span>⚠️</span>
                            <span>{d.overdue} SLA Overdue {d.overdue === 1 ? 'Issue' : 'Issues'}</span>
                          </div>
                        ) : d.approaching_sla > 0 ? (
                          <div className="mt-3.5 text-xs font-bold text-amber-700 bg-amber-50 py-1.5 px-3 rounded-xl text-center border border-amber-200 flex items-center justify-center gap-1.5 shadow-2xs">
                            <span>⏱️</span>
                            <span>{d.approaching_sla} Approaching SLA Deadline</span>
                          </div>
                        ) : (
                          <div className="mt-3.5 text-[11px] font-medium text-slate-500 bg-slate-100/70 py-1.5 px-3 rounded-xl text-center border border-slate-200/50 flex items-center justify-center gap-1">
                            <span>✓</span>
                            <span>On SLA Schedule</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Category Distribution */}
            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs">
              <h2 className="text-base font-bold text-deepnavy uppercase tracking-wider mb-4">
                Issue Distribution by Civic Category
              </h2>
              {categoryStats.length === 0 ? (
                <p className="text-xs text-mutedtext">No category statistics available yet.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  {categoryStats.map((cat, i) => (
                    <div key={i} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-xs font-bold text-deepnavy truncate">{cat.category}</div>
                      <div className="text-xl font-extrabold text-civicblue mt-1">{cat.count}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 2: OVERDUE MONITORING SCREEN                         */}
        {/* ======================================================== */}
        {activeTab === 'overdue' && (
          <div className="bg-white rounded-3xl border border-red-200 p-6 shadow-sm animate-fade-in">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-4 border-b border-slate-100">
              <div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-red-600 animate-ping"></span>
                  <h2 className="text-lg font-bold text-red-700">Live SLA Overdue Monitor</h2>
                </div>
                <p className="text-xs text-mutedtext mt-0.5">
                  Complaints whose confirmed resolution deadline has passed server current time without verified completion.
                </p>
              </div>

              <div className="text-xs font-bold text-red-700 bg-red-50 px-3 py-1.5 rounded-xl border border-red-200">
                {overdueList.length} Delayed Complaint(s)
              </div>
            </div>

            {overdueList.length === 0 ? (
              <div className="p-16 text-center">
                <div className="text-3xl mb-2">🎉</div>
                <h3 className="font-bold text-deepnavy text-base">Zero Overdue Complaints</h3>
                <p className="text-xs text-mutedtext mt-1">
                  All municipal departments are currently operating within their confirmed resolution deadlines.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto mt-4">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-red-50/50 text-[11px] font-bold uppercase tracking-wider text-red-900">
                      <th className="py-3 px-3">Complaint ID</th>
                      <th className="py-3 px-3">Category</th>
                      <th className="py-3 px-4">Title & Location</th>
                      <th className="py-3 px-3">Department</th>
                      <th className="py-3 px-3">Assigned Crew</th>
                      <th className="py-3 px-3">Confirmed Deadline</th>
                      <th className="py-3 px-3 text-red-600 font-extrabold">Overdue Duration</th>
                      <th className="py-3 px-3 text-right">Escalation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {overdueList.map((ov) => (
                      <tr key={ov.id} className="hover:bg-red-50/30">
                        <td className="py-3 px-3 font-mono font-bold text-red-700 text-xs">
                          {ov.complaint_code}
                        </td>
                        <td className="py-3 px-3 text-xs font-semibold">{ov.category}</td>
                        <td className="py-3 px-4 text-xs">
                          <div className="font-bold text-deepnavy">{ov.title}</div>
                          <div className="text-[11px] text-mutedtext">{ov.location}</div>
                        </td>
                        <td className="py-3 px-3 text-xs font-medium text-deepnavy">{ov.department_name}</td>
                        <td className="py-3 px-3 text-xs">{ov.worker_name || 'Unassigned'}</td>
                        <td className="py-3 px-3 text-xs whitespace-nowrap">{ov.formatted_deadline}</td>
                        <td className="py-3 px-3 text-xs font-extrabold text-red-600 whitespace-nowrap">
                          ⚠️ {ov.overdue_display}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <button
                            onClick={() => alert(`Escalation directive sent to Department Head for complaint ${ov.complaint_code}. Priority elevated.`)}
                            className="px-3 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-xs"
                          >
                            Escalate
                          </button>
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
        {/* TAB 3: UNIFIED ALL-DEPARTMENTS COMPLAINTS DIRECTORY      */}
        {/* ======================================================== */}
        {activeTab === 'complaints' && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs animate-fade-in space-y-5">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-4 border-b border-slate-100">
              <div>
                <h2 className="font-bold text-lg text-deepnavy tracking-tight flex items-center gap-2">
                  <span>🏛️ Unified Cross-Department Complaints Directory</span>
                  <span className="text-xs font-mono font-bold bg-violet-100 text-violetaccent px-2.5 py-0.5 rounded-full">
                    {allComplaints.length} Records
                  </span>
                </h2>
                <p className="text-xs text-mutedtext mt-0.5">
                  Consolidated municipal complaint registry across all 10 departments. Filter by sector, status, or crew assignment.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={resetFilters}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  Clear Filters
                </button>
                <button
                  onClick={loadComplaints}
                  className="px-3 py-1.5 rounded-xl bg-violetaccent hover:bg-purple-700 text-white text-xs font-bold transition-all shadow-xs"
                >
                  Apply & Refresh
                </button>
              </div>
            </div>

            {/* Comprehensive Filter Controls */}
            <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
                {/* Search Bar */}
                <div className="lg:col-span-4">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                    Search Complaints
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') loadComplaints(); }}
                      placeholder="Search ID (CF-1001), title, location, citizen..."
                      className="w-full pl-3 pr-8 py-2 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-violetaccent bg-white"
                    />
                    <button
                      onClick={loadComplaints}
                      className="absolute right-2.5 top-2.5 text-slate-400 hover:text-violetaccent text-xs cursor-pointer"
                    >
                      🔍
                    </button>
                  </div>
                </div>

                {/* Department Filter */}
                <div className="lg:col-span-3">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                    Department
                  </label>
                  <select
                    value={departmentFilter}
                    onChange={(e) => setDepartmentFilter(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold text-deepnavy focus:ring-2 focus:ring-violetaccent"
                  >
                    <option value="All">All Municipal Departments</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.code})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Category Filter */}
                <div className="lg:col-span-3">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                    Category
                  </label>
                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white text-deepnavy focus:ring-2 focus:ring-violetaccent"
                  >
                    <option value="All">All Categories</option>
                    {categoriesList.map((c) => (
                      <option key={c.id || c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Status Filter */}
                <div className="lg:col-span-2">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                    Status
                  </label>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold text-deepnavy focus:ring-2 focus:ring-violetaccent"
                  >
                    <option value="All">All Statuses</option>
                    <option value="Submitted">Submitted</option>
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
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 pt-2 border-t border-slate-200/60">
                {/* Priority Filter */}
                <div className="lg:col-span-3">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                    Priority Level
                  </label>
                  <select
                    value={priorityFilter}
                    onChange={(e) => setPriorityFilter(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white text-deepnavy focus:ring-2 focus:ring-violetaccent"
                  >
                    <option value="All">All Priorities</option>
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>

                {/* Assigned Worker Filter */}
                <div className="lg:col-span-3">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                    Assigned Technician / Worker
                  </label>
                  <select
                    value={workerFilter}
                    onChange={(e) => setWorkerFilter(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white text-deepnavy focus:ring-2 focus:ring-violetaccent"
                  >
                    <option value="All">All Workforce</option>
                    <option value="unassigned">⚠️ Unassigned Only</option>
                    {workers.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.department_name || 'Staff'})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Overdue / SLA Status Filter */}
                <div className="lg:col-span-3">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                    SLA & Timeline Status
                  </label>
                  <select
                    value={overdueFilter}
                    onChange={(e) => setOverdueFilter(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-medium text-deepnavy focus:ring-2 focus:ring-violetaccent"
                  >
                    <option value="All">All Timelines</option>
                    <option value="overdue">⚠️ SLA Overdue Only</option>
                    <option value="on_schedule">On Schedule / Completed</option>
                  </select>
                </div>

                {/* Sort Order */}
                <div className="lg:col-span-3">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                    Sort Order
                  </label>
                  <select
                    value={sortOrder}
                    onChange={(e) => setSortOrder(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-bold text-civicblue focus:ring-2 focus:ring-violetaccent"
                  >
                    <option value="fcfs">FCFS (Oldest First)</option>
                    <option value="newest">Newest First</option>
                    <option value="priority">Highest Priority First</option>
                    <option value="deadline">Nearest Resolution Deadline</option>
                    <option value="longest_overdue">Longest Overdue First</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Unified Complaints Table */}
            {allComplaints.length === 0 ? (
              <div className="p-16 text-center text-mutedtext bg-slate-50/50 rounded-2xl border border-dashed border-slate-300">
                <div className="text-4xl mb-2">📋</div>
                <h3 className="font-bold text-deepnavy text-base">
                  {(metrics.total_complaints ?? 0) === 0
                    ? 'No complaints yet. Submit your first complaint to get started.'
                    : 'No complaints match current filters'}
                </h3>
                <p className="text-xs text-mutedtext mt-1 max-w-md mx-auto">
                  {(metrics.total_complaints ?? 0) === 0
                    ? 'Incoming issues submitted by citizens will appear here across all municipal departments.'
                    : 'Try adjusting the department, category, or status filters above, or click "Reset All Filters" to view all complaints.'}
                </p>
                <button
                  onClick={resetFilters}
                  className="mt-4 px-4 py-2 rounded-xl bg-violetaccent text-white text-xs font-bold"
                >
                  Reset All Filters
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-mutedtext">
                      <th className="py-3.5 px-3">ID</th>
                      <th className="py-3.5 px-4 min-w-[220px] max-w-[320px]">Title & Location</th>
                      <th className="py-3.5 px-3">Category</th>
                      <th className="py-3.5 px-3">Department</th>
                      <th className="py-3.5 px-3">Priority</th>
                      <th className="py-3.5 px-3 min-w-[120px] whitespace-nowrap">Status</th>
                      <th className="py-3.5 px-3">Assigned Worker</th>
                      <th className="py-3.5 px-3">Submitted (IST)</th>
                      <th className="py-3.5 px-3">Deadline (IST)</th>
                      <th className="py-3.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {allComplaints.map((c) => (
                      <tr key={c.id} className="hover:bg-blue-50/40 transition-colors">
                        <td className="py-3.5 px-3 align-top">
                          <button
                            onClick={() => openComplaintDetails(c.id)}
                            className="font-mono font-bold text-civicblue hover:underline text-xs flex items-center gap-1"
                          >
                            <span>{c.complaint_code}</span>
                          </button>
                        </td>
                        <td className="py-3.5 px-4 min-w-[220px] max-w-[320px] align-top">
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
                        <td className="py-3.5 px-3 text-xs font-medium text-slate-700 align-top">
                          {c.category}
                        </td>
                        <td className="py-3.5 px-3 align-top">
                          <span className="inline-block text-[11px] font-bold text-deepnavy bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                            {c.department_name || 'Unassigned'}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 align-top">
                          <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            c.priority === 'Critical' ? 'bg-red-100 text-red-800 border border-red-200' :
                            c.priority === 'High' ? 'bg-orange-100 text-orange-800' :
                            c.priority === 'Medium' ? 'bg-amber-100 text-amber-800' :
                            'bg-slate-100 text-slate-700'
                          }`}>
                            {c.priority || 'Medium'}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 min-w-[120px] whitespace-nowrap align-top">
                          <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full whitespace-nowrap ${
                            c.status === 'Resolved' ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' :
                            c.status === 'In Progress' ? 'bg-amber-100 text-amber-800 border border-amber-200 animate-pulse' :
                            c.status === 'Blocked' ? 'bg-red-100 text-red-800 border border-red-300 font-bold' :
                            c.status === 'Cancelled' ? 'bg-slate-100 text-slate-700 border border-slate-300' :
                            c.status === 'Awaiting Verification' ? 'bg-purple-100 text-purple-800 border border-purple-200' :
                            c.status === 'Assigned' ? 'bg-indigo-100 text-indigo-800' :
                            c.status === 'Under Review' ? 'bg-blue-100 text-blue-800' :
                            'bg-slate-100 text-slate-700'
                          }`}>
                            {c.status === 'Blocked' ? '⛔ Blocked' : c.status === 'Cancelled' ? '🚫 Cancelled' : c.status}
                          </span>
                          {c.status === 'Blocked' && c.blocked_reason && (
                            <span className="block text-[10px] text-red-600 font-medium mt-0.5 max-w-[130px] truncate" title={c.blocked_reason}>
                              {c.blocked_reason}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-xs align-top">
                          {c.worker_name ? (
                            <span className="font-medium text-slate-800">{c.worker_name}</span>
                          ) : (
                            <span className="text-[11px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                              Unassigned
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-xs text-slate-600 whitespace-nowrap align-top">
                          {c.formatted_submitted}
                        </td>
                        <td className="py-3.5 px-3 text-xs whitespace-nowrap align-top">
                          {c.formatted_deadline ? (
                            <div>
                              <div className={c.is_overdue ? 'text-red-600 font-bold' : 'text-slate-700 font-medium'}>
                                {c.formatted_deadline}
                              </div>
                              {c.is_overdue === 1 && (
                                <span className="inline-block text-[9px] font-extrabold uppercase tracking-wider text-red-700 bg-red-100 px-1.5 py-0.2 rounded mt-0.5">
                                  ⚠️ Overdue
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400 italic">Not set</span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-right align-top">
                          <button
                            onClick={() => openComplaintDetails(c.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-civicblue font-bold text-xs transition-colors"
                          >
                            View Details
                          </button>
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
        {/* TAB 4: DEPARTMENTS MANAGEMENT                            */}
        {/* ======================================================== */}
        {activeTab === 'departments' && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs animate-fade-in space-y-4">
            <div className="flex justify-between items-center pb-3 border-b border-slate-100">
              <h2 className="font-bold text-base text-deepnavy uppercase tracking-wider">
                Active Municipal Departments ({departments.length})
              </h2>
              <button
                onClick={() => setShowDeptModal(true)}
                className="px-3.5 py-2 rounded-xl bg-violetaccent hover:bg-purple-700 text-white font-bold text-xs"
              >
                + Add Department
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {departments.map((d) => (
                <div key={d.id} className="p-5 rounded-2xl bg-[#F4F8FD] border border-slate-200 flex flex-col justify-between">
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <span className="font-mono text-xs font-bold text-violetaccent bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                        {d.code}
                      </span>
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                        ACTIVE
                      </span>
                    </div>
                    <h3 className="font-bold text-base text-deepnavy mt-2">{d.name}</h3>
                    <p className="text-xs text-mutedtext mt-1">{d.description}</p>
                    {d.head_name && (
                      <div className="text-xs text-slate-700 mt-2 font-medium">
                        Head: {d.head_name}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-200/60 flex justify-between text-xs text-slate-600">
                    <span>{d.worker_count || 0} Registered Workers</span>
                    <span className="font-bold text-civicblue">{d.total_complaints || 0} Complaints</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 5: WORKFORCE MANAGEMENT                              */}
        {/* ======================================================== */}
        {activeTab === 'workers' && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs animate-fade-in space-y-4">
            <div className="flex justify-between items-center pb-3 border-b border-slate-100">
              <h2 className="font-bold text-base text-deepnavy uppercase tracking-wider">
                Registered Municipal Staff & Field Technicians ({workers.length})
              </h2>
              <button
                onClick={() => setShowUserModal(true)}
                className="px-3.5 py-2 rounded-xl bg-violetaccent hover:bg-purple-700 text-white font-bold text-xs"
              >
                + Register New Staff Member
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-mutedtext">
                    <th className="py-3 px-3">Technician Name</th>
                    <th className="py-3 px-3">Email & Phone</th>
                    <th className="py-3 px-3">Department</th>
                    <th className="py-3 px-3">Skills</th>
                    <th className="py-3 px-3">Active Jobs</th>
                    <th className="py-3 px-3">Verified Completed</th>
                    <th className="py-3 px-3">Rating</th>
                    <th className="py-3 px-3 text-right">Performance Profile</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {workers.map((w) => (
                    <tr key={w.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-3 font-bold text-deepnavy text-xs">
                        <button
                          onClick={() => openWorkerPerformance(w.id)}
                          className="hover:text-civicblue text-left hover:underline font-bold"
                          title="Inspect worker rating profile"
                        >
                          {w.name}
                        </button>
                      </td>
                      <td className="py-3 px-3 text-xs text-mutedtext">
                        <div>{w.email}</div>
                        <div>{w.phone || 'N/A'}</div>
                      </td>
                      <td className="py-3 px-3 text-xs font-semibold text-deepnavy">{w.department_name}</td>
                      <td className="py-3 px-3 text-xs text-slate-600">{w.skills || 'General Repairs'}</td>
                      <td className="py-3 px-3 text-xs font-bold text-amber-600">{w.active_jobs}</td>
                      <td className="py-3 px-3 text-xs font-bold text-tealaccent">{w.completed_jobs}</td>
                      <td className="py-3 px-3 text-xs font-bold text-amber-500">
                        {w.avg_rating ? `★ ${w.avg_rating}` : 'No reviews'}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          onClick={() => openWorkerPerformance(w.id)}
                          className="px-2.5 py-1 rounded-lg bg-violetaccent/10 hover:bg-violetaccent text-violetaccent hover:text-white font-bold text-[11px] transition-colors"
                          title="Open citizen feedback breakdown"
                        >
                          ⭐ View Reviews
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {staffDirectory.length > 0 && (
              <div className="pt-6 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm text-deepnavy uppercase tracking-wider">
                    Municipal Staff &amp; Administrator Accounts ({staffDirectory.length})
                  </h3>
                  <span className="text-[11px] text-mutedtext">
                    Activation changes immediately enforce JWT session revocation
                  </span>
                </div>
                <div className="overflow-x-auto rounded-2xl border border-slate-200">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-mutedtext">
                        <th className="py-2.5 px-3">Role</th>
                        <th className="py-2.5 px-3">Name</th>
                        <th className="py-2.5 px-3">Email</th>
                        <th className="py-2.5 px-3">Department</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3 text-right">Governance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {staffDirectory.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              s.role === 'UNIFIED_ADMIN' ? 'bg-sky-100 text-civicblue' :
                              s.role === 'DEPT_ADMIN' ? 'bg-blue-100 text-blue-800' :
                              'bg-amber-100 text-amber-800'
                            }`}>
                              {s.role}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-bold text-deepnavy">
                            {s.name} {s.worker_code && <span className="text-[10px] font-mono text-mutedtext">({s.worker_code})</span>}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">{s.email}</td>
                          <td className="py-2.5 px-3 text-slate-700">{s.department_name || 'Citywide'}</td>
                          <td className="py-2.5 px-3">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              s.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'
                            }`}>
                              {s.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleToggleUserStatus(s)}
                              className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-colors cursor-pointer ${
                                s.status === 'ACTIVE'
                                  ? 'bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200'
                                  : 'bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200'
                              }`}
                            >
                              {s.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 6: CITIZEN FEEDBACK & WORKER RATINGS                 */}
        {/* ======================================================== */}
        {activeTab === 'feedback' && (
          <div className="space-y-6 animate-fade-in">
            
            {/* Header & View Switcher */}
            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <span className="text-xl">⭐</span>
                  <h2 className="font-bold text-lg text-deepnavy uppercase tracking-wider">
                    Citizen Feedback & Worker Ratings
                  </h2>
                  <span className="text-xs bg-purple-100 text-violetaccent px-2.5 py-0.5 rounded-full font-bold">
                    Official Municipal Reviews
                  </span>
                </div>
                <p className="text-xs text-mutedtext mt-1">
                  Verified post-resolution evaluations submitted by citizens for assigned municipal technicians and field crews.
                </p>
              </div>

              {/* View Switcher: Records Table vs Analytics Reports */}
              <div className="flex items-center gap-1.5 bg-slate-100 p-1.5 rounded-2xl border border-slate-200/80 self-start md:self-auto">
                <button
                  id="tab-feedback-records-btn"
                  onClick={() => setFeedbackSubView('records')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                    feedbackSubView === 'records'
                      ? 'bg-white text-deepnavy shadow-xs border border-slate-200'
                      : 'text-slate-600 hover:text-deepnavy'
                  }`}
                >
                  <span>📋 Feedback Records</span>
                  <span className="text-[10px] bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded-full">
                    {feedbackRecords.length}
                  </span>
                </button>
                <button
                  id="tab-feedback-analytics-btn"
                  onClick={() => setFeedbackSubView('analytics')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                    feedbackSubView === 'analytics'
                      ? 'bg-white text-deepnavy shadow-xs border border-slate-200'
                      : 'text-slate-600 hover:text-deepnavy'
                  }`}
                >
                  <span>📊 Analytics & Rankings</span>
                </button>
              </div>
            </div>

            {/* SECTION A: FEEDBACK OVERVIEW KPI CARDS */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
              {/* 1. Total Submissions */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-col justify-between">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total Submissions</div>
                <div className="text-2xl font-extrabold text-deepnavy mt-1">
                  {feedbackOverview?.total_feedback ?? 0}
                </div>
                <div className="text-[10px] text-slate-500 mt-1 font-medium">Citizen rating forms</div>
              </div>

              {/* 2. Total Reviews */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-col justify-between">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total Reviews</div>
                <div className="text-2xl font-extrabold text-civicblue mt-1">
                  {feedbackOverview?.total_reviews ?? 0}
                </div>
                <div className="text-[10px] text-slate-500 mt-1 font-medium">Worker evaluations</div>
              </div>

              {/* 3. Average Overall Rating */}
              <div className="bg-amber-50/50 p-4 rounded-2xl border border-amber-200 shadow-2xs flex flex-col justify-between">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Average Worker Rating</div>
                <div className="flex items-baseline gap-1 mt-1">
                  <span className="text-2xl font-extrabold text-amber-600">
                    ★ {feedbackOverview?.avg_rating !== undefined ? Number(feedbackOverview.avg_rating).toFixed(1) : '0.0'}
                  </span>
                  <span className="text-xs text-amber-700 font-semibold">/ 5.0</span>
                </div>
                <div className="text-[10px] text-amber-700 mt-1 font-medium">City-wide composite</div>
              </div>

              {/* 4. Positive Reviews */}
              <div className="bg-emerald-50/50 p-4 rounded-2xl border border-emerald-200 shadow-2xs flex flex-col justify-between">
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">Positive Reviews</div>
                <div className="text-2xl font-extrabold text-tealaccent mt-1">
                  {feedbackOverview?.positive_reviews ?? 0}
                </div>
                <div className="text-[10px] text-emerald-700 mt-1 font-medium">4 & 5-star ratings (👍)</div>
              </div>

              {/* 5. Negative Reviews */}
              <div className="bg-rose-50/50 p-4 rounded-2xl border border-rose-200 shadow-2xs flex flex-col justify-between">
                <div className="text-[10px] font-bold uppercase tracking-wider text-rose-800">Negative Reviews</div>
                <div className="text-2xl font-extrabold text-rose-600 mt-1">
                  {feedbackOverview?.negative_reviews ?? 0}
                </div>
                <div className="text-[10px] text-rose-700 mt-1 font-medium">1 & 2-star ratings (⚠️)</div>
              </div>

              {/* 6. Workers Reviewed */}
              <div className="bg-purple-50/50 p-4 rounded-2xl border border-purple-200 shadow-2xs flex flex-col justify-between">
                <div className="text-[10px] font-bold uppercase tracking-wider text-purple-800">Workers Reviewed</div>
                <div className="text-2xl font-extrabold text-violetaccent mt-1">
                  {feedbackOverview?.workers_reviewed ?? 0}
                </div>
                <div className="text-[10px] text-purple-700 mt-1 font-medium">
                  {feedbackOverview?.satisfaction_rate ?? 100}% Satisfaction
                </div>
              </div>
            </div>

            {/* Category Average Scores Bar */}
            {feedbackOverview && (
              <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <span className="font-bold text-deepnavy text-[11px] uppercase tracking-wider">
                    Category Averages:
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-semibold text-[11px]">
                      <span>🤝 Worker Behaviour:</span>
                      <strong className="text-amber-600">★ {feedbackOverview.avg_behaviour ? Number(feedbackOverview.avg_behaviour).toFixed(1) : '-'}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-semibold text-[11px]">
                      <span>⚡ Response Time:</span>
                      <strong className="text-amber-600">★ {feedbackOverview.avg_response_time ? Number(feedbackOverview.avg_response_time).toFixed(1) : '-'}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-semibold text-[11px]">
                      <span>🎯 Quality of Work:</span>
                      <strong className="text-amber-600">★ {feedbackOverview.avg_work_quality ? Number(feedbackOverview.avg_work_quality).toFixed(1) : '-'}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-semibold text-[11px]">
                      <span>👔 Professionalism:</span>
                      <strong className="text-amber-600">★ {feedbackOverview.avg_professionalism ? Number(feedbackOverview.avg_professionalism).toFixed(1) : '-'}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-semibold text-[11px]">
                      <span>🛠️ Problem Resolution:</span>
                      <strong className="text-amber-600">★ {feedbackOverview.avg_resolution ? Number(feedbackOverview.avg_resolution).toFixed(1) : '-'}</strong>
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* SUB-VIEW 1: FEEDBACK RECORDS TABLE & FILTERS */}
            {feedbackSubView === 'records' && (
              <div className="space-y-4">
                
                {/* SECTION D: SEARCH AND FILTERS */}
                <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    
                    {/* Search Bar */}
                    <div className="relative flex-grow max-w-md">
                      <input
                        type="text"
                        placeholder="Search by citizen, worker name, ID, or CF-code..."
                        value={fbSearch}
                        onChange={(e) => setFbSearch(e.target.value)}
                        className="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#102B4E] bg-slate-50/50"
                      />
                      <span className="absolute left-3 top-2.5 text-slate-400 text-xs">🔍</span>
                    </div>

                    {/* Filter Dropdowns */}
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Department Filter */}
                      <select
                        value={fbDept}
                        onChange={(e) => setFbDept(e.target.value)}
                        className="px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#102B4E]"
                      >
                        <option value="All">All Departments</option>
                        {departments.map(d => (
                          <option key={d.id} value={d.id}>{d.name}</option>
                        ))}
                      </select>

                      {/* Star Rating Filter */}
                      <select
                        value={fbRating}
                        onChange={(e) => setFbRating(e.target.value)}
                        className="px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#102B4E]"
                      >
                        <option value="All">All Ratings</option>
                        <option value="5">5 Stars (Excellent)</option>
                        <option value="4">4 Stars (Good)</option>
                        <option value="3">3 Stars (Average)</option>
                        <option value="2">2 Stars (Poor)</option>
                        <option value="1">1 Star (Very Poor)</option>
                      </select>

                      {/* Sentiment Filter */}
                      <select
                        value={fbSentiment}
                        onChange={(e) => setFbSentiment(e.target.value)}
                        className="px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#102B4E]"
                      >
                        <option value="All">All Sentiments</option>
                        <option value="Positive">👍 Positive (4-5★)</option>
                        <option value="Neutral">😐 Neutral (3★)</option>
                        <option value="Negative">⚠️ Negative (1-2★)</option>
                      </select>

                      {/* Date Range */}
                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        <input
                          type="date"
                          value={fbStartDate}
                          onChange={(e) => setFbStartDate(e.target.value)}
                          className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-mono"
                          title="Start date"
                        />
                        <span>to</span>
                        <input
                          type="date"
                          value={fbEndDate}
                          onChange={(e) => setFbEndDate(e.target.value)}
                          className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-mono"
                          title="End date"
                        />
                      </div>

                      {/* Reset Filters */}
                      {(fbSearch || fbDept !== 'All' || fbRating !== 'All' || fbSentiment !== 'All' || fbStartDate || fbEndDate) && (
                        <button
                          onClick={resetFeedbackFilters}
                          className="px-3 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 transition-colors"
                        >
                          ✕ Clear
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* SECTION B: FEEDBACK RECORDS TABLE */}
                <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
                  <div className="flex justify-between items-center pb-3 border-b border-slate-100">
                    <div>
                      <h3 className="font-bold text-base text-deepnavy uppercase tracking-wider">
                        Feedback Records Database ({feedbackRecords.length})
                      </h3>
                      <p className="text-xs text-mutedtext mt-0.5">
                        Permanent audit records linked to verified complaint resolutions.
                      </p>
                    </div>
                    <button
                      onClick={loadFeedbackRecords}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-deepnavy text-xs font-semibold flex items-center gap-1"
                    >
                      <span>↻ Refresh</span>
                    </button>
                  </div>

                  {loadingFeedback ? (
                    <div className="p-16 text-center text-slate-400">
                      <svg className="w-8 h-8 mx-auto animate-spin text-civicblue mb-2" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
                      </svg>
                      <p className="text-xs font-semibold">Retrieving verified citizen reviews...</p>
                    </div>
                  ) : feedbackRecords.length === 0 ? (
                    <div className="p-16 text-center text-mutedtext">
                      <div className="text-4xl mb-2">⭐</div>
                      <h4 className="font-bold text-deepnavy text-base">No Feedback Records Found</h4>
                      <p className="text-xs text-mutedtext mt-1 max-w-md mx-auto">
                        No feedback records match the applied filters. Clear filters or wait for citizens to rate completed repairs.
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-mutedtext">
                            <th className="py-3 px-2.5">ID</th>
                            <th className="py-3 px-3">Complaint</th>
                            <th className="py-3 px-3">Citizen</th>
                            <th className="py-3 px-3">Worker Evaluated</th>
                            <th className="py-3 px-3">Department</th>
                            <th className="py-3 px-3">Rating & Sentiment</th>
                            <th className="py-3 px-3">Categories</th>
                            <th className="py-3 px-4">Citizen Comments</th>
                            <th className="py-3 px-3">Resolution Date</th>
                            <th className="py-3 px-3">Submission Date</th>
                            <th className="py-3 px-2.5 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {feedbackRecords.map((f) => (
                            <tr key={f.id} className="hover:bg-slate-50/70 transition-colors">
                              {/* 1. Feedback ID */}
                              <td className="py-3 px-2.5 font-mono text-[11px] font-bold text-slate-500 whitespace-nowrap">
                                #WF-{f.id}
                              </td>

                              {/* 2. Complaint ID */}
                              <td className="py-3 px-3 whitespace-nowrap">
                                <button
                                  onClick={() => openComplaintDetails(f.complaint_id)}
                                  className="font-mono text-xs font-bold text-civicblue hover:underline"
                                  title="View complaint details"
                                >
                                  {f.complaint_code}
                                </button>
                                <div className="text-[10px] text-slate-500 max-w-[140px] truncate" title={f.complaint_title}>
                                  {f.complaint_title}
                                </div>
                              </td>

                              {/* 3. Citizen */}
                              <td className="py-3 px-3 whitespace-nowrap">
                                <div className="font-bold text-deepnavy">{f.citizen_name || 'Anonymous'}</div>
                                <div className="text-[10px] text-mutedtext">ID: #{f.citizen_id}</div>
                              </td>

                              {/* 4. Worker */}
                              <td className="py-3 px-3 whitespace-nowrap">
                                <button
                                  onClick={() => openWorkerPerformance(f.worker_id)}
                                  className="font-bold text-deepnavy hover:text-civicblue text-left block hover:underline"
                                  title="Inspect worker performance"
                                >
                                  {f.worker_name}
                                </button>
                                <div className="text-[10px] text-mutedtext">ID: #{f.worker_id}</div>
                              </td>

                              {/* 5. Department */}
                              <td className="py-3 px-3 whitespace-nowrap">
                                <span className="inline-block px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 text-[11px] font-semibold">
                                  {f.department_name}
                                </span>
                              </td>

                              {/* 6. Star Rating & Sentiment */}
                              <td className="py-3 px-3 whitespace-nowrap">
                                <div className="flex items-center gap-1">
                                  <span className="text-amber-500 font-extrabold text-sm">
                                    {'★'.repeat(f.overall_rating)}{'☆'.repeat(Math.max(0, 5 - f.overall_rating))}
                                  </span>
                                  <span className="text-xs font-bold text-slate-700">({f.overall_rating})</span>
                                </div>
                                <span className={`inline-block text-[10px] font-bold px-1.5 py-0.2 rounded mt-0.5 ${
                                  f.sentiment === 'Positive' ? 'bg-emerald-100 text-tealaccent' :
                                  f.sentiment === 'Negative' ? 'bg-rose-100 text-rose-700' :
                                  'bg-amber-100 text-amber-800'
                                }`}>
                                  {f.sentiment || (f.overall_rating >= 4 ? 'Positive' : f.overall_rating <= 2 ? 'Negative' : 'Neutral')}
                                </span>
                              </td>

                              {/* 7. Categories */}
                              <td className="py-3 px-3 text-[10px] space-y-0.5 whitespace-nowrap">
                                <div>Behaviour: <strong className="text-deepnavy">{f.behaviour_rating || f.overall_rating}★</strong></div>
                                <div>Response: <strong className="text-deepnavy">{f.response_time_rating || f.overall_rating}★</strong></div>
                                <div>Quality: <strong className="text-deepnavy">{f.work_quality_rating || f.overall_rating}★</strong></div>
                                <div>Professional: <strong className="text-deepnavy">{f.professionalism_rating || f.overall_rating}★</strong></div>
                                <div>Resolution: <strong className="text-deepnavy">{f.resolution_rating || f.overall_rating}★</strong></div>
                              </td>

                              {/* 8. Comments */}
                              <td className="py-3 px-4 max-w-xs">
                                <p className="text-slate-700 italic bg-slate-50 p-2 rounded-xl border border-slate-100 line-clamp-3">
                                  "{f.comments || 'Satisfied with resolution quality.'}"
                                </p>
                                {resolveMediaUrl(f.photo_url) && (
                                  <a
                                    href={resolveMediaUrl(f.photo_url)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[10px] text-civicblue font-bold mt-1 hover:underline"
                                  >
                                    <span>📷 Attached Evidence</span>
                                  </a>
                                )}
                              </td>

                              {/* 9. Resolution Date */}
                              <td className="py-3 px-3 text-slate-500 whitespace-nowrap text-[11px]">
                                {f.formatted_resolution_date || 'N/A'}
                              </td>

                              {/* 10. Submission Date */}
                              <td className="py-3 px-3 text-slate-500 whitespace-nowrap text-[11px]">
                                {f.formatted_submission_date || 'N/A'}
                              </td>

                              {/* 11. Action: View Worker */}
                              <td className="py-3 px-2.5 text-right whitespace-nowrap">
                                <button
                                  onClick={() => openWorkerPerformance(f.worker_id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-violetaccent/10 hover:bg-violetaccent text-violetaccent hover:text-white font-bold text-[11px] transition-colors"
                                  title="View full worker rating profile"
                                >
                                  View Worker
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SUB-VIEW 2: PERFORMANCE ANALYTICS & REPORTS */}
            {feedbackSubView === 'analytics' && (
              <div className="space-y-6">
                
                {/* 1. Department-Wise Average Ratings & Satisfaction */}
                <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
                  <div className="pb-3 border-b border-slate-100">
                    <h3 className="font-bold text-base text-deepnavy uppercase tracking-wider flex items-center gap-2">
                      <span>🏛️ Department-Wise Performance & Rating Averages</span>
                    </h3>
                    <p className="text-xs text-mutedtext mt-0.5">
                      Aggregated citizen service evaluation metrics grouped across municipal divisions.
                    </p>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-mutedtext">
                          <th className="py-3 px-3">Department</th>
                          <th className="py-3 px-3">Unique Code</th>
                          <th className="py-3 px-3">Total Citizen Reviews</th>
                          <th className="py-3 px-3">Average Star Rating</th>
                          <th className="py-3 px-3">Positive Reviews</th>
                          <th className="py-3 px-3">Negative Reviews</th>
                          <th className="py-3 px-3">Satisfaction %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {feedbackAnalytics?.department_ratings?.map((d) => {
                          const satisfaction = d.total_reviews > 0
                            ? Math.round((d.positive_reviews / d.total_reviews) * 100)
                            : 100;
                          return (
                            <tr key={d.department_id} className="hover:bg-slate-50">
                              <td className="py-3 px-3 font-bold text-deepnavy">{d.department_name}</td>
                              <td className="py-3 px-3 font-mono text-civicblue font-semibold">{d.department_code || '—'}</td>
                              <td className="py-3 px-3 font-bold text-slate-700">{d.total_reviews}</td>
                              <td className="py-3 px-3">
                                {d.total_reviews > 0 ? (
                                  <div className="flex items-center gap-1.5 font-bold text-amber-600">
                                    <span>★ {Number(d.average_rating).toFixed(1)}</span>
                                    <span className="text-[10px] text-amber-500">
                                      {'★'.repeat(Math.round(d.average_rating))}
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-slate-400 italic">No reviews yet</span>
                                )}
                              </td>
                              <td className="py-3 px-3 text-tealaccent font-bold">{d.positive_reviews || 0}</td>
                              <td className="py-3 px-3 text-rose-600 font-bold">{d.negative_reviews || 0}</td>
                              <td className="py-3 px-3">
                                <div className="flex items-center gap-2">
                                  <div className="w-16 bg-slate-100 rounded-full h-2 overflow-hidden">
                                    <div
                                      className={`h-full rounded-full ${satisfaction >= 75 ? 'bg-tealaccent' : satisfaction >= 50 ? 'bg-amber-500' : 'bg-rose-500'}`}
                                      style={{ width: `${satisfaction}%` }}
                                    ></div>
                                  </div>
                                  <span className="font-bold text-deepnavy text-[11px]">{satisfaction}%</span>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* 2. Worker Performance Rankings Leaderboard */}
                <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
                  <div className="pb-3 border-b border-slate-100 flex justify-between items-center">
                    <div>
                      <h3 className="font-bold text-base text-deepnavy uppercase tracking-wider flex items-center gap-2">
                        <span>🏆 Field Worker Performance Leaderboard</span>
                      </h3>
                      <p className="text-xs text-mutedtext mt-0.5">
                        Official municipal technician rankings computed strictly from authenticated citizen reviews.
                      </p>
                    </div>
                  </div>

                  {(!feedbackAnalytics?.worker_rankings || feedbackAnalytics.worker_rankings.length === 0) ? (
                    <p className="text-xs text-mutedtext p-8 text-center">
                      No worker rankings available yet. Once technicians are evaluated by citizens, their performance scores will rank here.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-mutedtext">
                            <th className="py-3 px-3">Rank</th>
                            <th className="py-3 px-3">Technician</th>
                            <th className="py-3 px-3">Department</th>
                            <th className="py-3 px-3">Skills / Specialization</th>
                            <th className="py-3 px-3">Total Reviews</th>
                            <th className="py-3 px-3">Average Rating</th>
                            <th className="py-3 px-3">Positive / Negative</th>
                            <th className="py-3 px-3 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {feedbackAnalytics.worker_rankings.map((w, idx) => (
                            <tr key={w.worker_id} className="hover:bg-slate-50">
                              <td className="py-3 px-3">
                                <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-extrabold ${
                                  idx === 0 ? 'bg-amber-100 text-amber-800 border border-amber-300' :
                                  idx === 1 ? 'bg-slate-200 text-slate-800' :
                                  idx === 2 ? 'bg-orange-100 text-orange-800' :
                                  'bg-slate-100 text-slate-600'
                                }`}>
                                  {idx + 1}
                                </span>
                              </td>
                              <td className="py-3 px-3">
                                <div className="font-bold text-deepnavy text-xs">{w.worker_name}</div>
                                <div className="text-[10px] text-mutedtext">ID: #{w.worker_id}</div>
                              </td>
                              <td className="py-3 px-3 font-semibold text-slate-700">{w.department_name}</td>
                              <td className="py-3 px-3 text-slate-600">{w.skills || 'General Repairs'}</td>
                              <td className="py-3 px-3 font-bold text-slate-700">{w.total_reviews}</td>
                              <td className="py-3 px-3 font-bold text-amber-600">
                                ★ {Number(w.average_rating).toFixed(1)} / 5.0
                              </td>
                              <td className="py-3 px-3">
                                <span className="text-tealaccent font-bold">{w.positive_reviews} 👍</span>
                                <span className="mx-1 text-slate-300">/</span>
                                <span className="text-rose-600 font-bold">{w.negative_reviews} ⚠️</span>
                              </td>
                              <td className="py-3 px-3 text-right">
                                <button
                                  onClick={() => openWorkerPerformance(w.worker_id)}
                                  className="px-3 py-1.5 rounded-xl bg-violetaccent hover:bg-purple-700 text-white font-bold text-[11px] shadow-xs"
                                >
                                  Inspect Profile
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* 3. Monthly Trends & Resolution Satisfaction */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Monthly Trends */}
                  <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
                    <h3 className="font-bold text-sm text-deepnavy uppercase tracking-wider pb-2 border-b border-slate-100">
                      📅 Monthly Feedback Trends
                    </h3>
                    {(!feedbackAnalytics?.monthly_stats || feedbackAnalytics.monthly_stats.length === 0) ? (
                      <p className="text-xs text-mutedtext p-6 text-center">No monthly trend data recorded yet.</p>
                    ) : (
                      <div className="space-y-3">
                        {feedbackAnalytics.monthly_stats.map((m) => (
                          <div key={m.month} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                            <div>
                              <div className="font-bold text-deepnavy text-xs font-mono">{m.month}</div>
                              <div className="text-[11px] text-mutedtext mt-0.5">
                                {m.total_reviews} citizen review(s) submitted
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="font-bold text-amber-600 text-xs">
                                ★ {Number(m.average_rating).toFixed(1)} / 5.0
                              </div>
                              <div className="text-[10px] text-slate-500 mt-0.5">
                                <span className="text-tealaccent font-bold">{m.positive_reviews} pos</span>
                                <span className="mx-1">•</span>
                                <span className="text-rose-600 font-bold">{m.negative_reviews} neg</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Complaint Resolution Satisfaction */}
                  <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
                    <h3 className="font-bold text-sm text-deepnavy uppercase tracking-wider pb-2 border-b border-slate-100">
                      🎯 Resolution Satisfaction Breakdown
                    </h3>
                    <div className="space-y-4 pt-2">
                      <div>
                        <div className="flex justify-between text-xs font-bold mb-1">
                          <span className="text-tealaccent">👍 Positive Feedback (4-5 Stars)</span>
                          <span className="text-deepnavy">
                            {feedbackAnalytics?.satisfaction?.positive_reviews ?? 0} reviews ({
                              feedbackAnalytics?.satisfaction?.total_reviews > 0
                                ? Math.round((feedbackAnalytics.satisfaction.positive_reviews / feedbackAnalytics.satisfaction.total_reviews) * 100)
                                : 0
                            }%)
                          </span>
                        </div>
                        <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden">
                          <div
                            className="bg-tealaccent h-full rounded-full transition-all"
                            style={{
                              width: `${feedbackAnalytics?.satisfaction?.total_reviews > 0
                                ? Math.round((feedbackAnalytics.satisfaction.positive_reviews / feedbackAnalytics.satisfaction.total_reviews) * 100)
                                : 0}%`
                            }}
                          ></div>
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between text-xs font-bold mb-1">
                          <span className="text-amber-600">😐 Neutral Feedback (3 Stars)</span>
                          <span className="text-deepnavy">
                            {feedbackAnalytics?.satisfaction?.neutral_reviews ?? 0} reviews ({
                              feedbackAnalytics?.satisfaction?.total_reviews > 0
                                ? Math.round((feedbackAnalytics.satisfaction.neutral_reviews / feedbackAnalytics.satisfaction.total_reviews) * 100)
                                : 0
                            }%)
                          </span>
                        </div>
                        <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden">
                          <div
                            className="bg-amber-500 h-full rounded-full transition-all"
                            style={{
                              width: `${feedbackAnalytics?.satisfaction?.total_reviews > 0
                                ? Math.round((feedbackAnalytics.satisfaction.neutral_reviews / feedbackAnalytics.satisfaction.total_reviews) * 100)
                                : 0}%`
                            }}
                          ></div>
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between text-xs font-bold mb-1">
                          <span className="text-rose-600">⚠️ Needs Improvement (1-2 Stars)</span>
                          <span className="text-deepnavy">
                            {feedbackAnalytics?.satisfaction?.negative_reviews ?? 0} reviews ({
                              feedbackAnalytics?.satisfaction?.total_reviews > 0
                                ? Math.round((feedbackAnalytics.satisfaction.negative_reviews / feedbackAnalytics.satisfaction.total_reviews) * 100)
                                : 0
                            }%)
                          </span>
                        </div>
                        <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden">
                          <div
                            className="bg-rose-500 h-full rounded-full transition-all"
                            style={{
                              width: `${feedbackAnalytics?.satisfaction?.total_reviews > 0
                                ? Math.round((feedbackAnalytics.satisfaction.negative_reviews / feedbackAnalytics.satisfaction.total_reviews) * 100)
                                : 0}%`
                            }}
                          ></div>
                        </div>
                      </div>

                      <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-center mt-4">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-mutedtext">Overall City-Wide Satisfaction</div>
                        <div className="text-3xl font-extrabold text-tealaccent mt-1">
                          {feedbackAnalytics?.satisfaction?.satisfaction_rate ?? 100}%
                        </div>
                        <div className="text-xs text-slate-500 mt-1">
                          Calculated from {feedbackAnalytics?.satisfaction?.total_reviews ?? 0} citizen evaluations
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

              </div>
            )}

          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 7: AUDIT LOGS                                        */}
        {/* ======================================================== */}
        {activeTab === 'audit' && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs animate-fade-in space-y-4">
            <h2 className="font-bold text-base text-deepnavy uppercase tracking-wider pb-3 border-b border-slate-100">
              System Audit & Administrative Activity Logs
            </h2>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-mutedtext">
                    <th className="py-2.5 px-3">Timestamp (IST)</th>
                    <th className="py-2.5 px-3">Actor & Role</th>
                    <th className="py-2.5 px-3">Action</th>
                    <th className="py-2.5 px-3">Event Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 text-slate-500 whitespace-nowrap">
                        {new Date(log.created_at).toLocaleString('en-IN')}
                      </td>
                      <td className="py-2 px-3">
                        <span className="font-bold text-deepnavy">{log.user_name}</span>{' '}
                        <span className="text-[10px] text-mutedtext">({log.user_role})</span>
                      </td>
                      <td className="py-2 px-3 font-bold text-violetaccent">{log.action}</td>
                      <td className="py-2 px-3 text-slate-700">{log.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 8: UNMAPPED COMPLAINTS EXCEPTION QUEUE               */}
        {/* ======================================================== */}
        {activeTab === 'unmapped' && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs animate-fade-in space-y-4">
            <div className="flex justify-between items-center pb-3 border-b border-slate-100">
              <div>
                <h2 className="font-bold text-base text-deepnavy uppercase tracking-wider flex items-center gap-2">
                  <span>🚨 Unmapped Complaints Exception Queue</span>
                  <span className={`text-xs px-2.5 py-0.5 rounded-full font-mono font-bold ${
                    unmappedComplaints.length > 0 ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'
                  }`}>
                    {unmappedComplaints.length} Exceptions
                  </span>
                </h2>
                <p className="text-xs text-mutedtext mt-1">
                  Complaints submitted with unconfigured categories are isolated here for administrative routing.
                </p>
              </div>
              <button
                onClick={loadUnmapped}
                className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-deepnavy text-xs font-semibold"
              >
                ↻ Refresh Queue
              </button>
            </div>

            {unmappedComplaints.length === 0 ? (
              <div className="p-16 text-center text-mutedtext">
                <div className="text-4xl mb-3">✅</div>
                <h3 className="font-bold text-deepnavy text-base">No unmapped complaints in exception queue</h3>
                <p className="text-xs text-mutedtext mt-1 max-w-md mx-auto">
                  All incoming complaints have successfully matched configured department rules and were routed to their responsible sector teams.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-mutedtext">
                      <th className="py-3 px-3">Complaint Code</th>
                      <th className="py-3 px-3">Unmapped Category</th>
                      <th className="py-3 px-4">Title & Description</th>
                      <th className="py-3 px-3">Location</th>
                      <th className="py-3 px-3">Citizen Contact</th>
                      <th className="py-3 px-3">Submitted (IST)</th>
                      <th className="py-3 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {unmappedComplaints.map((c) => (
                      <tr key={c.id} className="hover:bg-red-50/20">
                        <td className="py-3 px-3 font-mono font-bold text-civicblue text-xs">{c.complaint_code}</td>
                        <td className="py-3 px-3 text-xs">
                          <span className="bg-red-100 text-red-800 px-2 py-0.5 rounded-md font-bold">{c.category}</span>
                        </td>
                        <td className="py-3 px-4 text-xs max-w-xs">
                          <div className="font-bold text-deepnavy">{c.title}</div>
                          <div className="text-mutedtext truncate">{c.description}</div>
                        </td>
                        <td className="py-3 px-3 text-xs">📍 {c.location}</td>
                        <td className="py-3 px-3 text-xs text-mutedtext">
                          <div>{c.citizen_name}</div>
                          <div>{c.citizen_phone || c.citizen_email}</div>
                        </td>
                        <td className="py-3 px-3 text-xs whitespace-nowrap">{c.formatted_submitted}</td>
                        <td className="py-3 px-3 text-right">
                          <button
                            onClick={() => {
                              setSelectedUnmapped(c);
                              setRouteDeptId(departments[0]?.id || 1);
                              setShowRouteModal(true);
                            }}
                            className="px-3 py-1.5 rounded-xl bg-civicblue hover:bg-blue-700 text-white font-bold text-xs shadow-xs"
                          >
                            Route to Department
                          </button>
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
        {/* TAB 9: CATEGORY ROUTING CONFIGURATION                    */}
        {/* ======================================================== */}
        {activeTab === 'categories' && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs animate-fade-in space-y-4">
            <div className="flex justify-between items-center pb-3 border-b border-slate-100">
              <div>
                <h2 className="font-bold text-base text-deepnavy uppercase tracking-wider flex items-center gap-2">
                  <span>🗂️ Category-to-Department Routing Rules</span>
                  <span className="text-xs bg-blue-100 text-blue-800 px-2.5 py-0.5 rounded-full font-mono font-bold">
                    {categoriesList.length} Rules Active
                  </span>
                </h2>
                <p className="text-xs text-mutedtext mt-1">
                  Database-backed mapping rules that automatically route citizen submissions to the correct municipal department queue.
                </p>
              </div>
              <button
                onClick={() => {
                  setCategoryFormData({
                    name: '',
                    code: '',
                    department_id: departments[0]?.id || 1,
                    priority_default: 'Medium',
                    description: ''
                  });
                  setShowCategoryModal(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-violetaccent hover:bg-purple-700 text-white font-bold text-xs shadow-xs"
              >
                + Add Category Rule
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-mutedtext">
                    <th className="py-3 px-3">Category Name</th>
                    <th className="py-3 px-3">Unique Code</th>
                    <th className="py-3 px-3">Target Department</th>
                    <th className="py-3 px-3">Default Priority</th>
                    <th className="py-3 px-4">Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {categoriesList.map((cat) => (
                    <tr key={cat.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-3 font-bold text-deepnavy text-xs">{cat.name}</td>
                      <td className="py-3 px-3 font-mono text-xs text-civicblue font-semibold">{cat.code || '—'}</td>
                      <td className="py-3 px-3 text-xs">
                        <span className="inline-block px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800 font-semibold border border-blue-200/60 text-xs">
                          {cat.department_name || `Dept #${cat.department_id}`}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-xs">
                        <span className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          cat.priority_default === 'Critical' ? 'bg-red-100 text-red-800' :
                          cat.priority_default === 'High' ? 'bg-orange-100 text-orange-800' :
                          cat.priority_default === 'Medium' ? 'bg-amber-100 text-amber-800' :
                          'bg-slate-100 text-slate-800'
                        }`}>
                          {cat.priority_default}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-mutedtext max-w-sm">{cat.description || 'Standard municipal category rule.'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

      </div>

      {/* ======================================================== */}
      {/* MODAL 1: ADD DEPARTMENT                                  */}
      {/* ======================================================== */}
      {showDeptModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 p-6 animate-fade-in">
            <h3 className="text-lg font-bold text-deepnavy">Add Municipal Department</h3>
            <form onSubmit={handleCreateDept} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Urban Forestry Division"
                  value={deptFormData.name}
                  onChange={(e) => setDeptFormData({ ...deptFormData, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">Unique Code</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. FORESTRY"
                  value={deptFormData.code}
                  onChange={(e) => setDeptFormData({ ...deptFormData, code: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">Description</label>
                <textarea
                  rows="2"
                  value={deptFormData.description}
                  onChange={(e) => setDeptFormData({ ...deptFormData, description: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                ></textarea>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">Department Head</label>
                <input
                  type="text"
                  placeholder="e.g. Chief Horticulturist M. Pillai"
                  value={deptFormData.head_name}
                  onChange={(e) => setDeptFormData({ ...deptFormData, head_name: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowDeptModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={modalLoading}
                  className="px-5 py-2 rounded-xl bg-violetaccent hover:bg-purple-700 text-white text-xs font-bold"
                >
                  Create
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 2: ADD STAFF USER                                  */}
      {/* ======================================================== */}
      {showUserModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 p-6 animate-fade-in">
            <h3 className="text-lg font-bold text-deepnavy">Register Staff Account</h3>
            <form onSubmit={handleCreateUser} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Sandeep Varma"
                  value={userFormData.name}
                  onChange={(e) => setUserFormData({ ...userFormData, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">Email</label>
                <input
                  type="email"
                  required
                  placeholder="e.g. officer@municipality.gov"
                  value={userFormData.email}
                  onChange={(e) => setUserFormData({ ...userFormData, email: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">Role</label>
                  <select
                    value={userFormData.role}
                    onChange={(e) => setUserFormData({ ...userFormData, role: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="WORKER">Field Worker</option>
                    <option value="DEPT_ADMIN">Department Admin</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">Department</label>
                  <select
                    value={userFormData.department_id}
                    onChange={(e) => setUserFormData({ ...userFormData, department_id: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="">Select Dept</option>
                    {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">Password</label>
                <input
                  type="password"
                  required
                  placeholder="Min 8 characters (letter + number)"
                  value={userFormData.password}
                  onChange={(e) => setUserFormData({ ...userFormData, password: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">Skills & Specialization</label>
                <input
                  type="text"
                  placeholder="e.g. Asphalt Paver, High Voltage Technician..."
                  value={userFormData.skills}
                  onChange={(e) => setUserFormData({ ...userFormData, skills: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowUserModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={modalLoading}
                  className="px-5 py-2 rounded-xl bg-violetaccent hover:bg-purple-700 text-white text-xs font-bold"
                >
                  Register Staff
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 3: ROUTE UNMAPPED COMPLAINT                         */}
      {/* ======================================================== */}
      {showRouteModal && selectedUnmapped && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 p-6 animate-fade-in">
            <div className="flex justify-between items-center mb-4">
              <div>
                <span className="font-mono text-xs font-bold text-civicblue">{selectedUnmapped.complaint_code}</span>
                <h3 className="text-lg font-bold text-deepnavy">Route Unmapped Complaint</h3>
              </div>
              <button onClick={() => setShowRouteModal(false)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>

            <div className="p-3 bg-red-50 rounded-2xl border border-red-100 text-xs mb-4">
              <div className="font-semibold text-red-800">Unmapped Category: <span className="font-mono font-bold">{selectedUnmapped.category}</span></div>
              <div className="text-slate-600 mt-1">Issue: {selectedUnmapped.title} ({selectedUnmapped.location})</div>
            </div>

            <form onSubmit={handleRouteComplaint} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1.5">
                  Assign Responsible Municipal Department
                </label>
                <select
                  value={routeDeptId}
                  onChange={(e) => setRouteDeptId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold text-deepnavy"
                >
                  {departments.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code}) — {d.head_name || 'Admin'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createMappingRule}
                    onChange={(e) => setCreateMappingRule(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-civicblue focus:ring-civicblue"
                  />
                  <div className="text-xs">
                    <span className="font-bold text-deepnavy">Save permanent category routing rule</span>
                    <p className="text-mutedtext mt-0.5">
                      Automatically route future submissions with category "{selectedUnmapped.category}" directly to this department.
                    </p>
                  </div>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRouteModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={modalLoading}
                  className="px-5 py-2 rounded-xl bg-civicblue hover:bg-blue-700 text-white text-xs font-bold shadow-xs"
                >
                  {modalLoading ? 'Routing...' : 'Assign & Dispatch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 4: ADD CATEGORY ROUTING RULE                       */}
      {/* ======================================================== */}
      {showCategoryModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 p-6 animate-fade-in">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-deepnavy">Add Category Routing Rule</h3>
              <button onClick={() => setShowCategoryModal(false)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>

            <form onSubmit={handleCreateCategory} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">Category Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Broken Fire Hydrant"
                  value={categoryFormData.name}
                  onChange={(e) => setCategoryFormData({ ...categoryFormData, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">Rule Code</label>
                  <input
                    type="text"
                    placeholder="e.g. HYDRANT"
                    value={categoryFormData.code}
                    onChange={(e) => setCategoryFormData({ ...categoryFormData, code: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">Default Priority</label>
                  <select
                    value={categoryFormData.priority_default}
                    onChange={(e) => setCategoryFormData({ ...categoryFormData, priority_default: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">Target Department</label>
                <select
                  value={categoryFormData.department_id}
                  onChange={(e) => setCategoryFormData({ ...categoryFormData, department_id: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold text-deepnavy"
                >
                  {departments.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">Description</label>
                <textarea
                  rows="2"
                  placeholder="Operational scope of this category..."
                  value={categoryFormData.description}
                  onChange={(e) => setCategoryFormData({ ...categoryFormData, description: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                ></textarea>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCategoryModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={modalLoading}
                  className="px-5 py-2 rounded-xl bg-violetaccent hover:bg-purple-700 text-white text-xs font-bold shadow-xs"
                >
                  {modalLoading ? 'Saving...' : 'Save Category Rule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 5: UNIFIED COMPLAINT DETAILS & RE-ROUTE MODAL      */}
      {/* ======================================================== */}
      {selectedComplaintDetails && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-3xl w-full shadow-2xl border border-slate-200 overflow-hidden my-8 animate-fade-in max-h-[90vh] flex flex-col">
            
            {/* Modal Header */}
            <div className="p-6 bg-gradient-to-r from-[#102B4E] to-blue-900 text-white flex justify-between items-start flex-shrink-0">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-mono text-xs font-bold bg-white/20 px-2 py-0.5 rounded text-white">
                    {selectedComplaintDetails.complaint_code}
                  </span>
                  <span className="text-xs bg-emerald-500/30 text-emerald-200 px-2 py-0.5 rounded-full font-semibold">
                    {selectedComplaintDetails.status}
                  </span>
                  <span className="text-xs bg-blue-500/30 text-blue-200 px-2 py-0.5 rounded font-semibold">
                    {selectedComplaintDetails.department_name || 'Unassigned Sector'}
                  </span>
                </div>
                <h3 className="text-lg font-bold">{selectedComplaintDetails.title}</h3>
                <p className="text-xs text-slate-300 flex items-center gap-1.5 mt-0.5 flex-wrap">
                  <span>📍 {selectedComplaintDetails.location}</span>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                      (selectedComplaintDetails.latitude && selectedComplaintDetails.longitude)
                        ? `${selectedComplaintDetails.location || ''} ${selectedComplaintDetails.latitude},${selectedComplaintDetails.longitude}`.trim()
                        : (selectedComplaintDetails.location || '')
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ml-1 px-2.5 py-0.5 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 text-teal-200 border border-teal-400/30 text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                    title="Open location on Google Maps"
                  >
                    <span>🗺️</span>
                    <span>View on Google Maps</span>
                    <span className="text-[10px]">↗</span>
                  </a>
                  <span>• Priority: <strong>{selectedComplaintDetails.priority || 'Medium'}</strong></span>
                </p>
              </div>
              <button
                onClick={() => setSelectedComplaintDetails(null)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white text-sm"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-6 overflow-y-auto flex-grow text-xs">
              
              {reRouteSuccess && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold flex items-center gap-2">
                  <span>✓</span>
                  <span>{reRouteSuccess}</span>
                </div>
              )}

              {/* Photo & Basic Info */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-1">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-deepnavy uppercase tracking-wider text-[10px]">Incident Evidence</span>
                    {Array.isArray(selectedComplaintDetails.photo_urls) && selectedComplaintDetails.photo_urls.length > 0 && (
                      <span className="text-[10px] bg-teal-50 text-teal-700 font-bold px-1.5 py-0.5 rounded border border-teal-200">
                        {selectedComplaintDetails.photo_urls.length} photo{selectedComplaintDetails.photo_urls.length > 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                  {(() => {
                    const photos = Array.isArray(selectedComplaintDetails.photo_urls) && selectedComplaintDetails.photo_urls.length > 0
                      ? selectedComplaintDetails.photo_urls
                      : (selectedComplaintDetails.photo_url ? [selectedComplaintDetails.photo_url] : []);
                    if (photos.length === 0) {
                      return (
                        <div className="w-full h-44 rounded-2xl bg-slate-100 border border-dashed border-slate-300 flex items-center justify-center text-slate-400">
                          No Photo Attached
                        </div>
                      );
                    }
                    if (photos.length === 1) {
                      return (
                        <div className="relative group">
                          <img
                            src={resolveMediaUrl(photos[0])}
                            alt="Incident evidence photo"
                            className="w-full h-44 object-cover rounded-2xl border border-slate-200 shadow-xs"
                          />
                          <a
                            href={resolveMediaUrl(photos[0])}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="absolute bottom-2 right-2 bg-black/70 hover:bg-black/90 text-white text-[10px] font-bold px-2.5 py-1 rounded-lg transition-colors flex items-center gap-1"
                          >
                            <span>Full View ↗</span>
                          </a>
                        </div>
                      );
                    }
                    return (
                      <div className="grid grid-cols-2 gap-2">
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
                                alt={`Evidence ${idx + 1}`}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                              />
                              <span className="absolute bottom-1 left-1 bg-black/60 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
                                #{idx + 1}
                              </span>
                              <span className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity bg-white/90 text-slate-800 rounded-full p-1 text-[9px]">
                                🔍
                              </span>
                            </a>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>

                <div className="md:col-span-2 space-y-3">
                  <div>
                    <span className="font-bold text-deepnavy uppercase tracking-wider text-[10px] block mb-0.5">Description</span>
                    <p className="text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200 leading-relaxed">
                      {selectedComplaintDetails.description || 'No additional narrative provided.'}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="text-[10px] font-bold text-mutedtext block uppercase">Citizen Contact</span>
                      <span className="font-bold text-deepnavy">{selectedComplaintDetails.citizen_name || 'Anonymous'}</span>
                      <span className="block text-[11px] text-slate-500">{selectedComplaintDetails.citizen_phone || 'No phone'}</span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="text-[10px] font-bold text-mutedtext block uppercase">Assigned Field Crew</span>
                      <span className="font-bold text-deepnavy">{selectedComplaintDetails.worker_name || 'None Assigned'}</span>
                      <span className="block text-[11px] text-slate-500">{selectedComplaintDetails.worker_phone || 'Unassigned'}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Administrative Sector Re-route Control */}
              <div className="p-4 rounded-2xl bg-purple-50/70 border border-purple-200 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="font-bold text-deepnavy uppercase tracking-wider text-[11px]">
                    Super Admin Sector Re-routing
                  </span>
                  <span className="text-[10px] text-violetaccent font-semibold">Jurisdiction Override</span>
                </div>
                <form onSubmit={handleReRouteFromDetails} className="flex gap-2 items-center">
                  <select
                    value={reRouteDeptId}
                    onChange={(e) => setReRouteDeptId(e.target.value)}
                    className="flex-grow px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold text-deepnavy text-xs"
                  >
                    <option value="">Select Responsible Department</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.code})
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={reRouting || !reRouteDeptId}
                    className="px-4 py-2 rounded-xl bg-violetaccent hover:bg-purple-700 text-white font-bold text-xs shadow-xs disabled:opacity-50 whitespace-nowrap"
                  >
                    {reRouting ? 'Updating...' : 'Re-Route Sector'}
                  </button>
                </form>
              </div>

              {/* Timeline History */}
              <div>
                <h4 className="font-bold text-deepnavy uppercase tracking-wider text-[11px] mb-2">
                  Official Timeline & Activity Audit
                </h4>
                {selectedComplaintDetails.timeline && selectedComplaintDetails.timeline.length > 0 ? (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {selectedComplaintDetails.timeline.map((item, idx) => (
                      <div key={idx} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex justify-between items-start gap-3">
                        <div>
                          <div className="font-bold text-deepnavy">
                            {item.action || item.status}
                          </div>
                          <div className="text-slate-600 mt-0.5">{item.notes}</div>
                        </div>
                        <div className="text-right whitespace-nowrap text-[10px] text-slate-400">
                          <div>{item.actor_name} ({item.actor_role})</div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-slate-400 italic">No timeline entries recorded.</p>
                )}
              </div>

              {/* Citizen Review (if rated) */}
              {selectedComplaintDetails.citizen_rating && (
                <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200">
                  <span className="font-bold text-amber-900 block text-xs">
                    Citizen Service Rating: ★ {selectedComplaintDetails.citizen_rating}/5
                  </span>
                  {selectedComplaintDetails.citizen_comment && (
                    <p className="text-xs text-amber-800 mt-1 italic">
                      "{selectedComplaintDetails.citizen_comment}"
                    </p>
                  )}
                </div>
              )}

            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end flex-shrink-0">
              <button
                onClick={() => setSelectedComplaintDetails(null)}
                className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs"
              >
                Close
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 5: INDIVIDUAL WORKER PERFORMANCE DRILLDOWN         */}
      {/* ======================================================== */}
      {showWorkerPerfModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-3xl w-full max-h-[90vh] shadow-2xl border border-slate-200 overflow-hidden flex flex-col animate-fade-in">
            
            {/* Modal Header */}
            <div className="p-6 bg-[#102B4E] text-white flex justify-between items-start gap-4 flex-shrink-0">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-violetaccent/30 border border-purple-400/30 flex items-center justify-center text-xl font-bold text-purple-200 flex-shrink-0">
                  👷
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-bold">
                      {selectedWorkerPerf?.worker?.name || 'Worker Performance Profile'}
                    </h3>
                    <span className="text-[11px] font-mono bg-white/10 px-2 py-0.5 rounded-md font-bold text-purple-200">
                      ID: #{selectedWorkerPerf?.worker?.id}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300 mt-1">
                    <span>🏛️ {selectedWorkerPerf?.worker?.department_name || 'Department'}</span>
                    <span>•</span>
                    <span>🛠️ {selectedWorkerPerf?.worker?.skills || 'General Maintenance'}</span>
                    {selectedWorkerPerf?.worker?.email && (
                      <>
                        <span>•</span>
                        <span>✉️ {selectedWorkerPerf.worker.email}</span>
                      </>
                    )}
                    {selectedWorkerPerf?.worker?.phone && (
                      <>
                        <span>•</span>
                        <span>📞 {selectedWorkerPerf.worker.phone}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
              <button
                onClick={() => {
                  setShowWorkerPerfModal(false);
                  setSelectedWorkerPerf(null);
                }}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white text-sm"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-6 overflow-y-auto flex-grow text-xs">
              {loadingWorkerPerf ? (
                <div className="p-16 text-center text-slate-400">
                  <svg className="w-8 h-8 mx-auto animate-spin text-civicblue mb-2" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
                  </svg>
                  <p className="font-semibold">Loading worker performance record...</p>
                </div>
              ) : selectedWorkerPerf ? (
                <>
                  {/* 4 Summary Stat Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-mutedtext">Complaints Handled</div>
                      <div className="text-xl font-extrabold text-deepnavy mt-1">
                        {selectedWorkerPerf.total_complaints_handled ?? 0}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">Assigned tasks</div>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-blue-50/60 border border-blue-200">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-blue-800">Citizen Reviews</div>
                      <div className="text-xl font-extrabold text-civicblue mt-1">
                        {selectedWorkerPerf.total_citizen_reviews ?? 0}
                      </div>
                      <div className="text-[10px] text-blue-600 mt-0.5">Evaluations submitted</div>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-amber-50/60 border border-amber-200">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Average Rating</div>
                      <div className="text-xl font-extrabold text-amber-600 mt-1">
                        ★ {Number(selectedWorkerPerf.average_star_rating).toFixed(1)}
                      </div>
                      <div className="text-[10px] text-amber-700 mt-0.5">Out of 5.0 stars</div>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-emerald-200">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">Citizen Sentiment</div>
                      <div className="text-sm font-extrabold text-tealaccent mt-1 flex items-center gap-1.5">
                        <span>{selectedWorkerPerf.positive_feedback_count ?? 0} 👍</span>
                        <span className="text-slate-300">/</span>
                        <span className="text-rose-600 font-bold">{selectedWorkerPerf.negative_feedback_count ?? 0} ⚠️</span>
                      </div>
                      <div className="text-[10px] text-emerald-700 mt-0.5">Positive vs Negative</div>
                    </div>
                  </div>

                  {/* Category Ratings Breakdown */}
                  <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3">
                    <h4 className="font-bold text-deepnavy text-xs uppercase tracking-wider">
                      Evaluation Category Ratings (5-Point Scale)
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {[
                        { key: 'behaviour', label: '🤝 Worker Behaviour', val: selectedWorkerPerf.category_ratings?.behaviour },
                        { key: 'response_time', label: '⚡ Response Time', val: selectedWorkerPerf.category_ratings?.response_time },
                        { key: 'work_quality', label: '🎯 Quality of Work', val: selectedWorkerPerf.category_ratings?.work_quality },
                        { key: 'professionalism', label: '👔 Professionalism', val: selectedWorkerPerf.category_ratings?.professionalism },
                        { key: 'resolution', label: '🛠️ Problem Resolution', val: selectedWorkerPerf.category_ratings?.resolution },
                      ].map((cat) => {
                        const score = cat.val !== undefined && cat.val !== null ? Number(cat.val) : 0;
                        const pct = Math.min(100, Math.round((score / 5) * 100));
                        return (
                          <div key={cat.key} className="space-y-1">
                            <div className="flex justify-between text-[11px] font-semibold text-slate-700">
                              <span>{cat.label}</span>
                              <strong className="text-amber-600">★ {score.toFixed(1)} / 5.0</strong>
                            </div>
                            <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                              <div
                                className="bg-amber-500 h-full rounded-full transition-all"
                                style={{ width: `${pct}%` }}
                              ></div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Complete Citizen Review History */}
                  <div className="space-y-3">
                    <h4 className="font-bold text-deepnavy text-xs uppercase tracking-wider flex justify-between items-center">
                      <span>Complete Review History ({selectedWorkerPerf.review_history?.length || 0})</span>
                      <span className="text-[10px] text-mutedtext lowercase">chronological order</span>
                    </h4>

                    {(!selectedWorkerPerf.review_history || selectedWorkerPerf.review_history.length === 0) ? (
                      <div className="p-8 text-center text-mutedtext bg-slate-50 rounded-2xl border border-dashed border-slate-300">
                        <p className="font-semibold">No citizen reviews recorded yet for this worker.</p>
                      </div>
                    ) : (
                      <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                        {selectedWorkerPerf.review_history.map((rev) => (
                          <div key={rev.id} className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-2">
                            <div className="flex justify-between items-start gap-2">
                              <div>
                                <span className="font-mono text-xs font-bold text-civicblue">{rev.complaint_code}</span>
                                <span className="font-bold text-deepnavy ml-2">{rev.complaint_title}</span>
                              </div>
                              <div className="text-right whitespace-nowrap">
                                <span className="text-amber-500 font-extrabold text-xs">
                                  {'★'.repeat(rev.overall_rating)}{'☆'.repeat(Math.max(0, 5 - rev.overall_rating))}
                                </span>
                                <span className={`ml-1.5 text-[10px] font-bold px-1.5 py-0.2 rounded ${
                                  rev.sentiment === 'Positive' ? 'bg-emerald-100 text-tealaccent' :
                                  rev.sentiment === 'Negative' ? 'bg-rose-100 text-rose-700' :
                                  'bg-amber-100 text-amber-800'
                                }`}>
                                  {rev.sentiment || 'Positive'}
                                </span>
                              </div>
                            </div>

                            <p className="text-slate-700 italic bg-slate-50 p-2.5 rounded-xl border border-slate-100 text-xs">
                              "{rev.comments || 'Citizen gave high evaluation with no additional comments.'}"
                            </p>

                            <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100 gap-2">
                              <div>
                                <span>Citizen: <strong className="text-deepnavy">{rev.citizen_name || 'Anonymous'}</strong></span>
                                <span className="mx-1">•</span>
                                <span>Resolved: {rev.formatted_resolution_date || 'N/A'}</span>
                              </div>
                              <div>
                                <span>Reviewed: {rev.formatted_submission_date || 'N/A'}</span>
                              </div>
                            </div>

                            {resolveMediaUrl(rev.photo_url) && (
                              <div className="pt-1">
                                <a
                                  href={resolveMediaUrl(rev.photo_url)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-civicblue font-bold text-[10px] hover:underline flex items-center gap-1"
                                >
                                  <span>📷 View Attached Citizen Evidence</span>
                                </a>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : null}
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end flex-shrink-0">
              <button
                onClick={() => {
                  setShowWorkerPerfModal(false);
                  setSelectedWorkerPerf(null);
                }}
                className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs"
              >
                Close
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
