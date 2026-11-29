import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { resolveMediaUrl } from '../config/api';
import NotificationBell from '../components/NotificationBell';

export default function DeptAdminDashboard() {
  const { user, token, API_BASE } = useAuth();
  const navigate = useNavigate();

  const [complaints, setComplaints] = useState([]);
  const [workers, setWorkers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [categoriesList, setCategoriesList] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters & Sorting (FCFS is default)
  const [sort, setSort] = useState('fcfs');
  const [categoryFilter, setCategoryFilter] = useState('All Categories');
  const [statusFilter, setStatusFilter] = useState('All Statuses');
  const [priorityFilter, setPriorityFilter] = useState('All Priorities');
  const [searchQuery, setSearchQuery] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);

  // Active Modals
  const [activeModal, setActiveModal] = useState(null); // 'validate', 'deadline', 'assign', 'verify', 'reject', 'details'
  const [selectedComplaint, setSelectedComplaint] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Form states for modals
  const [validateData, setValidateData] = useState({ category: '', department_id: '', priority: 'Medium', risk_level: 'Normal', notes: '' });
  const [deadlineData, setDeadlineData] = useState({ durationMinutes: 1440, customDate: '', reason: '' });
  const [assignData, setAssignData] = useState({ worker_id: '', instructions: '', deadline_minutes: '' });
  const [verifyData, setVerifyData] = useState({ decision: 'APPROVE', notes: '' });
  const [rejectReason, setRejectReason] = useState('');

  // Complaint Details Modal & Add Department Worker Modal
  const [complaintDetails, setComplaintDetails] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [showAddWorkerModal, setShowAddWorkerModal] = useState(false);
  const [newWorkerData, setNewWorkerData] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    skills: '',
    age: 30,
    max_capacity: 3
  });
  const [workerModalError, setWorkerModalError] = useState('');
  const [deptBanner, setDeptBanner] = useState({ type: '', text: '' });

  const loadData = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (sort) params.append('sort', sort);
      if (categoryFilter !== 'All Categories') params.append('category', categoryFilter);
      if (statusFilter !== 'All Statuses') params.append('status', statusFilter);
      if (priorityFilter !== 'All Priorities') params.append('priority', priorityFilter);
      if (searchQuery.trim()) params.append('search', searchQuery.trim());
      if (overdueOnly) params.append('overdue_only', 'true');

      const [compRes, workRes, deptRes, catRes] = await Promise.all([
        fetch(`${API_BASE}/admin/complaints?${params.toString()}`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_BASE}/admin/workers`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_BASE}/departments`),
        fetch(`${API_BASE}/categories`)
      ]);

      if (compRes.ok) setComplaints(await compRes.json());
      if (workRes.ok) setWorkers(await workRes.json());
      if (deptRes.ok) setDepartments(await deptRes.json());
      if (catRes && catRes.ok) setCategoriesList(await catRes.json());
    } catch (err) {
      console.error('Failed to load department admin data:', err);
    } finally {
      setLoading(false);
    }
  };

  const [activeTab, setActiveTab] = useState('complaints'); // 'complaints' | 'feedback'
  const [deptFeedback, setDeptFeedback] = useState([]);
  const [loadingFeedback, setLoadingFeedback] = useState(false);

  const loadDeptFeedback = async () => {
    try {
      setLoadingFeedback(true);
      const res = await fetch(`${API_BASE}/dept-admin/worker-feedback`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setDeptFeedback(await res.json());
      }
    } catch (err) {
      console.error('Failed to load department worker feedback:', err);
    } finally {
      setLoadingFeedback(false);
    }
  };

  useEffect(() => {
    loadData();
    loadDeptFeedback();
  }, [sort, categoryFilter, statusFilter, priorityFilter, overdueOnly, activeTab]);

  // View Detailed Complaint & Timeline Modal
  const openComplaintDetails = async (complaintId) => {
    try {
      setDetailsLoading(true);
      setActiveModal('details');
      const res = await fetch(`${API_BASE}/complaints/${complaintId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setComplaintDetails(await res.json());
      } else {
        const err = await res.json().catch(() => ({}));
        setActiveModal(null);
        alert(err.error || 'Failed to load complaint details');
      }
    } catch {
      setActiveModal(null);
      alert('Failed to connect to server');
    } finally {
      setDetailsLoading(false);
    }
  };

  // Provision Worker strictly within own Department
  const handleCreateDeptWorker = async (e) => {
    e.preventDefault();
    setWorkerModalError('');
    const pw = newWorkerData.password || '';
    if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) {
      return setWorkerModalError('Password must be at least 8 characters with at least one letter and one number.');
    }
    setActionLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/workers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          ...newWorkerData,
          department_id: user?.department_id
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return setWorkerModalError(data.error || 'Failed to add worker');
      }
      setShowAddWorkerModal(false);
      setNewWorkerData({ name: '', email: '', phone: '', password: '', skills: '', age: 30, max_capacity: 3 });
      setDeptBanner({ type: 'success', text: data.message || 'Department worker created successfully' });
      setTimeout(() => setDeptBanner({ type: '', text: '' }), 4500);
      loadData();
    } catch {
      setWorkerModalError('Network error while creating department worker');
    } finally {
      setActionLoading(false);
    }
  };

  // Handle Validation
  const handleValidate = async (e) => {
    e.preventDefault();
    setActionLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/complaints/${selectedComplaint.id}/validate`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(validateData)
      });
      if (res.ok) {
        setActiveModal(null);
        loadData();
      } else {
        const err = await res.json();
        alert(err.error);
      }
    } catch (err) {
      alert('Error updating complaint');
    } finally {
      setActionLoading(false);
    }
  };

  // Handle Deadline Setting / Extension
  const handleSetDeadline = async (e) => {
    e.preventDefault();
    setActionLoading(true);
    try {
      const payload = {
        reason: deadlineData.reason
      };
      if (deadlineData.durationMinutes) {
        payload.durationMinutes = deadlineData.durationMinutes;
      } else if (deadlineData.customDate) {
        payload.deadline = new Date(deadlineData.customDate).toISOString();
      }

      const res = await fetch(`${API_BASE}/admin/complaints/${selectedComplaint.id}/deadline`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        setActiveModal(null);
        loadData();
      } else {
        const err = await res.json();
        alert(err.error);
      }
    } catch (err) {
      alert('Error configuring deadline');
    } finally {
      setActionLoading(false);
    }
  };

  // Handle Worker Assignment / Reassignment
  const handleAssign = async (e) => {
    e.preventDefault();
    if (!assignData.worker_id) return alert('Select an eligible field worker');
    setActionLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          complaint_id: selectedComplaint.id,
          worker_id: assignData.worker_id,
          instructions: assignData.instructions,
          deadline_minutes: assignData.deadline_minutes || null
        })
      });
      if (res.ok) {
        setActiveModal(null);
        loadData();
      } else {
        const err = await res.json();
        alert(err.error);
      }
    } catch (err) {
      alert('Error assigning worker');
    } finally {
      setActionLoading(false);
    }
  };

  // Handle Evidence Verification
  const handleVerify = async (e) => {
    e.preventDefault();
    setActionLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/complaints/${selectedComplaint.id}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(verifyData)
      });
      if (res.ok) {
        setActiveModal(null);
        loadData();
      } else {
        const err = await res.json();
        alert(err.error);
      }
    } catch (err) {
      alert('Error verifying complaint');
    } finally {
      setActionLoading(false);
    }
  };

  // Handle Rejection
  const handleReject = async (e) => {
    e.preventDefault();
    if (!rejectReason.trim()) return alert('Please enter an official rejection reason');
    setActionLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/complaints/${selectedComplaint.id}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ reason: rejectReason })
      });
      if (res.ok) {
        setActiveModal(null);
        setRejectReason('');
        loadData();
      } else {
        const err = await res.json();
        alert(err.error);
      }
    } catch (err) {
      alert('Error rejecting complaint');
    } finally {
      setActionLoading(false);
    }
  };

  // Department Metrics
  const total = complaints.length;
  const unassigned = complaints.filter(c => !c.assigned_worker_id && !['Resolved', 'Rejected', 'Cancelled', 'Blocked'].includes(c.status)).length;
  const inProgress = complaints.filter(c => ['Assigned', 'In Progress'].includes(c.status)).length;
  const blocked = complaints.filter(c => c.status === 'Blocked').length;
  const awaitingVerification = complaints.filter(c => c.status === 'Awaiting Verification').length;
  const resolved = complaints.filter(c => c.status === 'Resolved').length;
  const overdue = complaints.filter(c => c.is_overdue === 1).length;
  const highRisk = complaints.filter(c => ['High', 'Severe'].includes(c.risk_level) && !['Resolved', 'Cancelled', 'Blocked'].includes(c.status)).length;

  return (
    <div className="min-h-screen bg-[#F4F8FD] flex flex-col">
      
      {/* Top Banner Header */}
      <div className="bg-[#102B4E] text-white border-b border-slate-700 sticky top-20 z-30 shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-civicblue text-white flex items-center justify-center font-bold shadow-sm">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold leading-tight">
                  {user?.department_name || 'Department Admin'} Command
                </h1>
                <span className="text-[11px] font-mono font-bold bg-blue-500/30 text-blue-200 px-2.5 py-0.5 rounded-full border border-blue-400/30">
                  {user?.department_code || 'DEPT'}
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Officer: <strong className="text-white">{user?.name}</strong> | Sector Jurisdiction: <strong>{user?.department_name || 'Assigned Department'}</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <NotificationBell
              tone="dark"
              refreshTrigger={complaints.length}
              onNotificationClick={openComplaintDetails}
            />
            <button
              onClick={loadData}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <span>↻ Refresh Queue</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full flex-grow">
        
        {deptBanner.text && (
          <div className={`mb-5 p-3.5 rounded-2xl text-xs font-semibold flex items-center justify-between border ${
            deptBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}>
            <span>{deptBanner.text}</span>
            <button onClick={() => setDeptBanner({ type: '', text: '' })} className="font-bold px-2">✕</button>
          </div>
        )}

        {/* Navigation Tab Bar */}
        <div className="flex flex-wrap gap-2 mb-6 bg-white p-2 rounded-2xl border border-slate-200 shadow-xs">
          <button
            onClick={() => setActiveTab('complaints')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'complaints'
                ? 'bg-[#102B4E] text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            📋 Sector Complaint Queue ({complaints.length})
          </button>
          <button
            onClick={() => setActiveTab('workers')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeTab === 'workers'
                ? 'bg-[#102B4E] text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span>👷 Department Crew ({workers.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('feedback')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeTab === 'feedback'
                ? 'bg-[#102B4E] text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span>⭐ Technician Feedback & Ratings</span>
            <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-full font-bold">
              {deptFeedback.length}
            </span>
          </button>
        </div>

        {activeTab === 'complaints' && (
          <>
            {/* Metric Cards Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 mb-8">
              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                <div className="text-[11px] font-bold uppercase tracking-wider text-mutedtext">Total Issues</div>
                <div className="text-2xl font-extrabold text-deepnavy mt-1">{total}</div>
              </div>

          <div className="bg-white p-4 rounded-2xl border border-blue-100 shadow-xs">
            <div className="text-[11px] font-bold uppercase tracking-wider text-civicblue">Unassigned</div>
            <div className="text-2xl font-extrabold text-civicblue mt-1">{unassigned}</div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-indigo-100 shadow-xs">
            <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">In Field</div>
            <div className="text-2xl font-extrabold text-indigo-700 mt-1">{inProgress}</div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-red-100 shadow-xs">
            <div className="text-[11px] font-bold uppercase tracking-wider text-red-700">⛔ Blocked</div>
            <div className="text-2xl font-extrabold text-red-700 mt-1">{blocked}</div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-purple-100 shadow-xs">
            <div className="text-[11px] font-bold uppercase tracking-wider text-violetaccent">Verification</div>
            <div className="text-2xl font-extrabold text-violetaccent mt-1">{awaitingVerification}</div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-emerald-100 shadow-xs">
            <div className="text-[11px] font-bold uppercase tracking-wider text-tealaccent">Verified Solved</div>
            <div className="text-2xl font-extrabold text-tealaccent mt-1">{resolved}</div>
          </div>

          <div className={`p-4 rounded-2xl border shadow-xs ${overdue > 0 ? 'bg-red-50/80 border-red-200' : 'bg-white border-slate-200'}`}>
            <div className="text-[11px] font-bold uppercase tracking-wider text-red-600">SLA Overdue</div>
            <div className="text-2xl font-extrabold text-red-600 mt-1">{overdue}</div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-orange-100 shadow-xs">
            <div className="text-[11px] font-bold uppercase tracking-wider text-orange-600">High Risk</div>
            <div className="text-2xl font-extrabold text-orange-600 mt-1">{highRisk}</div>
          </div>
        </div>

        {/* Filter Toolbar (FCFS is Default) */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs mb-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
            
            <div className="lg:col-span-3">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                Search Issues
              </label>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') loadData(); }}
                placeholder="ID (CF-1001), keyword, location, citizen..."
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:ring-2 focus:ring-civicblue"
              />
            </div>

            <div className="lg:col-span-2">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                Category
              </label>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white"
              >
                <option value="All Categories">All Categories</option>
                {categoriesList
                  .filter(c => !user?.department_id || c.department_id === user.department_id)
                  .map(c => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                Status
              </label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white"
              >
                <option value="All Statuses">All Statuses</option>
                <option value="Submitted">Submitted (New)</option>
                <option value="Under Review">Under Review</option>
                <option value="Assigned">Assigned</option>
                <option value="In Progress">In Progress</option>
                <option value="Blocked">Blocked / On Hold</option>
                <option value="Awaiting Verification">Awaiting Verification</option>
                <option value="Resolved">Resolved</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>

            <div className="lg:col-span-2">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                Priority
              </label>
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white"
              >
                <option value="All Priorities">All Priorities</option>
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>

            <div className="lg:col-span-2">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                Sort (Queue)
              </label>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white font-medium text-civicblue"
              >
                <option value="fcfs">FCFS (Oldest First)</option>
                <option value="newest">Newest First</option>
                <option value="priority">Highest Priority</option>
                <option value="deadline">Nearest Deadline</option>
                <option value="longest_overdue">Longest Overdue</option>
              </select>
            </div>

            <div className="lg:col-span-1 pt-4 flex flex-col justify-end">
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs font-bold text-red-600">
                <input
                  type="checkbox"
                  checked={overdueOnly}
                  onChange={(e) => setOverdueOnly(e.target.checked)}
                  className="rounded border-slate-300 text-red-600 focus:ring-red-500"
                />
                <span>Overdue</span>
              </label>
            </div>

          </div>

          {(statusFilter !== 'All Statuses' || categoryFilter !== 'All Categories' || priorityFilter !== 'All Priorities' || searchQuery.trim() || overdueOnly) && (
            <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
              <span className="text-mutedtext">Active filters are narrowing results</span>
              <button
                onClick={() => {
                  setStatusFilter('All Statuses');
                  setCategoryFilter('All Categories');
                  setPriorityFilter('All Priorities');
                  setSearchQuery('');
                  setOverdueOnly(false);
                }}
                className="text-civicblue font-semibold hover:underline"
              >
                ✕ Reset All Filters
              </button>
            </div>
          )}
        </div>

        {/* Complaints Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          
          <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
            <h2 className="font-bold text-sm text-deepnavy uppercase tracking-wider">
              {user?.department_name || 'Department'} Queue ({complaints.length})
            </h2>
            <div className="text-xs text-mutedtext">
              Sorted by: <span className="font-bold text-deepnavy">{sort.toUpperCase()}</span>
            </div>
          </div>

          {loading ? (
            <div className="p-12 text-center text-mutedtext">
              <div className="w-8 h-8 border-4 border-civicblue border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
              <span>Querying {user?.department_name || 'department'} database...</span>
            </div>
          ) : complaints.length === 0 ? (
            <div className="p-12 text-center text-mutedtext">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-civicblue mx-auto flex items-center justify-center mb-3">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <p className="font-bold text-deepnavy text-base">
                {(statusFilter !== 'All Statuses' || categoryFilter !== 'All Categories' || searchQuery.trim() || overdueOnly)
                  ? `No complaints matching current filters in ${user?.department_name || 'this department'}.`
                  : 'No complaints yet. Submit your first complaint to get started.'}
              </p>
              <p className="text-xs mt-1 text-slate-500 max-w-md mx-auto">
                {(statusFilter !== 'All Statuses' || categoryFilter !== 'All Categories' || searchQuery.trim() || overdueOnly)
                  ? 'Try resetting the filters above to display all complaints in this department queue.'
                  : `All incoming complaints categorized under ${user?.department_name || 'this department'} will automatically be routed here upon citizen submission.`}
              </p>
              {(statusFilter !== 'All Statuses' || categoryFilter !== 'All Categories' || searchQuery.trim() || overdueOnly) && (
                <button
                  onClick={() => {
                    setStatusFilter('All Statuses');
                    setCategoryFilter('All Categories');
                    setPriorityFilter('All Priorities');
                    setSearchQuery('');
                    setOverdueOnly(false);
                  }}
                  className="mt-4 px-4 py-2 rounded-xl bg-civicblue text-white text-xs font-bold shadow-sm hover:bg-blue-700 transition-colors"
                >
                  Clear All Filters
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-mutedtext">
                    <th className="py-3 px-3">ID</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-4 min-w-[220px] max-w-[320px]">Title & Location</th>
                    <th className="py-3 px-3">Submitted (IST)</th>
                    <th className="py-3 px-3">Priority / Risk</th>
                    <th className="py-3 px-3 min-w-[120px] whitespace-nowrap">Status</th>
                    <th className="py-3 px-3">Assigned Worker</th>
                    <th className="py-3 px-3">Resolution Deadline</th>
                    <th className="py-3 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {complaints.map((c) => (
                    <tr key={c.id} className="hover:bg-blue-50/30 transition-colors">
                      <td className="py-3 px-3 font-mono font-bold text-civicblue text-xs align-top">
                        {c.complaint_code}
                      </td>
                      <td className="py-3 px-3 text-xs font-semibold text-deepnavy align-top">
                        {c.category}
                      </td>
                      <td className="py-3 px-4 min-w-[220px] max-w-[320px] align-top">
                        <div className="font-bold text-deepnavy text-xs leading-snug">{c.title}</div>
                        <div className="text-[11px] text-mutedtext mt-0.5">
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((c.latitude && c.longitude) ? `${c.location || ''} ${c.latitude},${c.longitude}`.trim() : (c.location || ''))}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="hover:text-tealaccent hover:underline text-slate-600 flex items-start gap-1 cursor-pointer"
                            title="Open exact pin in Google Maps"
                          >
                            <span className="shrink-0 text-xs mt-0.5">📍</span>
                            <span className="leading-relaxed break-words">{c.location}</span>
                            <span className="text-[9px] opacity-70 shrink-0 mt-0.5">↗</span>
                          </a>
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">Citizen: {c.citizen_name || 'Verified Citizen'}</div>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap align-top">
                        {c.formatted_submitted || c.created_at}
                      </td>
                      <td className="py-3 px-3 align-top">
                        <span className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          c.priority === 'Critical' ? 'bg-red-100 text-red-800' :
                          c.priority === 'High' ? 'bg-orange-100 text-orange-800' :
                          c.priority === 'Medium' ? 'bg-amber-100 text-amber-800' :
                          'bg-slate-100 text-slate-800'
                        }`}>
                          {c.priority}
                        </span>
                        {c.risk_level === 'High' && (
                          <span className="block text-[10px] text-red-600 font-bold mt-0.5">⚠️ High Risk</span>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap min-w-[120px] align-top">
                        <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          c.status === 'Resolved' ? 'bg-emerald-100 text-emerald-800' :
                          c.status === 'In Progress' ? 'bg-amber-100 text-amber-800' :
                          c.status === 'Blocked' ? 'bg-red-100 text-red-800 border border-red-300' :
                          c.status === 'Cancelled' ? 'bg-slate-100 text-slate-700 border border-slate-300' :
                          c.status === 'Awaiting Verification' ? 'bg-purple-100 text-purple-800' :
                          c.status === 'Assigned' ? 'bg-blue-100 text-blue-800' :
                          'bg-slate-100 text-slate-800'
                        }`}>
                          {c.status === 'Blocked' ? '⛔ Blocked' : c.status === 'Cancelled' ? '🚫 Cancelled' : c.status}
                        </span>
                        {c.status === 'Blocked' && c.blocked_reason && (
                          <span className="block text-[10px] text-red-600 font-semibold mt-0.5 truncate max-w-[140px]" title={c.blocked_reason}>
                            {c.blocked_reason}
                          </span>
                        )}
                        {c.is_overdue === 1 && (
                          <span className="block text-[10px] font-bold text-red-600 mt-0.5">
                            Overdue ({c.overdue_minutes}m)
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs align-top">
                        {c.worker_name ? (
                          <div>
                            <span className="font-semibold text-deepnavy">{c.worker_name}</span>
                            {!['Resolved', 'Rejected', 'Cancelled'].includes(c.status) && (
                              <button
                                onClick={() => { setSelectedComplaint(c); setAssignData({ worker_id: c.assigned_worker_id || '', instructions: '', deadline_minutes: '' }); setActiveModal('assign'); }}
                                className="text-[10px] text-civicblue block hover:underline"
                              >
                                Reassign
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-amber-600 font-bold text-xs">Unassigned</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs whitespace-nowrap align-top">
                        <div>{c.formatted_deadline || 'Not set'}</div>
                        {!['Resolved', 'Rejected', 'Cancelled'].includes(c.status) && (
                          <button
                            onClick={() => { setSelectedComplaint(c); setActiveModal('deadline'); }}
                            className="text-[10px] text-civicblue hover:underline"
                          >
                            Set / Extend
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right space-x-1 whitespace-nowrap align-top">
                        <button
                          onClick={() => openComplaintDetails(c.id)}
                          className="px-2 py-1 rounded bg-blue-50 hover:bg-blue-100 text-civicblue text-xs font-semibold"
                        >
                          Details
                        </button>

                        {/* Action buttons based on status */}
                        {c.status === 'Awaiting Verification' && (
                          <button
                            onClick={() => { setSelectedComplaint(c); setVerifyData({ decision: 'APPROVE', notes: '' }); setActiveModal('verify'); }}
                            className="px-2.5 py-1 rounded bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs"
                          >
                            Verify Work
                          </button>
                        )}

                        {!c.assigned_worker_id && !['Resolved', 'Rejected', 'Cancelled'].includes(c.status) && (
                          <button
                            onClick={() => { setSelectedComplaint(c); setAssignData({ worker_id: '', instructions: '', deadline_minutes: '' }); setActiveModal('assign'); }}
                            className="px-2.5 py-1 rounded bg-civicblue hover:bg-brightblue text-white font-bold text-xs"
                          >
                            Assign Crew
                          </button>
                        )}

                        {!['Resolved', 'Rejected', 'Cancelled'].includes(c.status) && (
                          <button
                            onClick={() => {
                              setSelectedComplaint(c);
                              setValidateData({ category: c.category, department_id: c.department_id || user?.department_id || 1, priority: c.priority || 'Medium', risk_level: c.risk_level || 'Normal', notes: '' });
                              setActiveModal('validate');
                            }}
                            className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-deepnavy text-xs font-semibold"
                          >
                            Review
                          </button>
                        )}

                        {['Submitted', 'Under Review'].includes(c.status) && (
                          <button
                            onClick={() => { setSelectedComplaint(c); setActiveModal('reject'); }}
                            className="px-2 py-1 rounded bg-red-50 hover:bg-red-100 text-red-600 text-xs font-semibold"
                          >
                            Reject
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

        </div>
        </>
      )}

      {activeTab === 'workers' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs animate-fade-in space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="font-bold text-lg text-deepnavy">
                👷 {user?.department_name || 'Department'} Field Crew ({workers.length})
              </h2>
              <p className="text-xs text-mutedtext mt-0.5">
                Technicians assigned strictly to your municipal sector jurisdiction.
              </p>
            </div>
            <button
              onClick={() => { setWorkerModalError(''); setShowAddWorkerModal(true); }}
              className="px-4 py-2.5 rounded-xl bg-civicblue hover:bg-brightblue text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
            >
              + Add Department Worker
            </button>
          </div>

          {workers.length === 0 ? (
            <div className="p-12 text-center text-mutedtext text-xs bg-slate-50 rounded-2xl border border-dashed border-slate-300">
              No technicians registered in this department yet. Use "+ Add Department Worker" to provision a crew member.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-mutedtext">
                    <th className="py-3 px-4">Technician</th>
                    <th className="py-3 px-4">Contact</th>
                    <th className="py-3 px-4">Specialization</th>
                    <th className="py-3 px-3 text-center">Active Jobs</th>
                    <th className="py-3 px-3 text-center">Resolved</th>
                    <th className="py-3 px-3 text-center">Rating</th>
                    <th className="py-3 px-3 text-center">Account</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {workers.map((w) => (
                    <tr key={w.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-bold text-deepnavy">{w.name}</td>
                      <td className="py-3 px-4 text-slate-600">
                        <div>{w.email}</div>
                        <div className="text-[11px] text-mutedtext">{w.phone || 'N/A'}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">{w.skills || 'Field Operations'}</td>
                      <td className="py-3 px-3 text-center font-bold text-amber-600">{w.active_jobs}</td>
                      <td className="py-3 px-3 text-center font-bold text-tealaccent">{w.completed_jobs}</td>
                      <td className="py-3 px-3 text-center font-bold text-amber-500">
                        {w.avg_rating ? `★ ${w.avg_rating}` : '—'}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          w.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                        }`}>
                          {w.status || 'ACTIVE'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'feedback' && (
        <div className="space-y-6 animate-fade-in">
          {/* Feedback Overview Header & KPIs */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <h2 className="font-bold text-base text-deepnavy uppercase tracking-wider flex items-center gap-2">
                  <span>⭐ Department Technician Citizen Reviews</span>
                  <span className="text-xs bg-blue-100 text-blue-800 px-2.5 py-0.5 rounded-full font-bold">
                    {user?.department_name || 'My Department'}
                  </span>
                </h2>
                <p className="text-xs text-mutedtext mt-0.5">
                  Real-time citizen evaluations for technicians deployed on resolved sector complaints.
                </p>
              </div>
              <button
                onClick={loadDeptFeedback}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-deepnavy text-xs font-semibold flex items-center gap-1 self-start sm:self-auto"
              >
                <span>↻ Refresh Reviews</span>
              </button>
            </div>

            {/* 4 Summary Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                <div className="text-[10px] font-bold uppercase tracking-wider text-mutedtext">Total Reviews</div>
                <div className="text-2xl font-extrabold text-deepnavy mt-1">{deptFeedback.length}</div>
              </div>

              <div className="p-3.5 rounded-2xl bg-amber-50/60 border border-amber-200">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Average Technician Rating</div>
                <div className="text-2xl font-extrabold text-amber-600 mt-1">
                  ★ {deptFeedback.length > 0
                    ? (deptFeedback.reduce((acc, f) => acc + f.overall_rating, 0) / deptFeedback.length).toFixed(1)
                    : '0.0'}
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-emerald-200">
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">Positive Feedback</div>
                <div className="text-2xl font-extrabold text-tealaccent mt-1">
                  {deptFeedback.filter(f => f.overall_rating >= 4).length}
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-rose-50/60 border border-rose-200">
                <div className="text-[10px] font-bold uppercase tracking-wider text-rose-800">Needs Improvement</div>
                <div className="text-2xl font-extrabold text-rose-600 mt-1">
                  {deptFeedback.filter(f => f.overall_rating <= 2).length}
                </div>
              </div>
            </div>
          </div>

          {/* Department Reviews Table */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
            <h3 className="font-bold text-sm text-deepnavy uppercase tracking-wider pb-2 border-b border-slate-100">
              Technician Evaluation Records ({deptFeedback.length})
            </h3>

            {loadingFeedback ? (
              <div className="p-12 text-center text-slate-400">
                <p className="text-xs font-semibold">Loading department technician feedback...</p>
              </div>
            ) : deptFeedback.length === 0 ? (
              <div className="p-12 text-center text-mutedtext">
                <div className="text-3xl mb-2">⭐</div>
                <p className="font-semibold text-deepnavy text-sm">No citizen reviews logged yet for this department.</p>
                <p className="text-xs text-mutedtext mt-1">Reviews will appear here once citizens rate completed sector repairs.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-mutedtext">
                      <th className="py-3 px-3">Complaint</th>
                      <th className="py-3 px-3">Technician Evaluated</th>
                      <th className="py-3 px-3">Citizen</th>
                      <th className="py-3 px-3">Overall Rating</th>
                      <th className="py-3 px-3">Category Breakdown</th>
                      <th className="py-3 px-4">Citizen Comments</th>
                      <th className="py-3 px-3">Resolution Date</th>
                      <th className="py-3 px-3">Reviewed At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {deptFeedback.map((f) => (
                      <tr key={f.id} className="hover:bg-slate-50">
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="font-mono text-xs font-bold text-civicblue">{f.complaint_code}</span>
                          <div className="text-[10px] text-slate-500 truncate max-w-[140px]">{f.complaint_title}</div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-bold text-deepnavy">{f.worker_name}</div>
                          <div className="text-[10px] text-mutedtext">{f.worker_skills || 'Technician'}</div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-medium text-slate-700">{f.citizen_name || 'Anonymous'}</div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="text-amber-500 font-extrabold">
                            {'★'.repeat(f.overall_rating)}{'☆'.repeat(Math.max(0, 5 - f.overall_rating))} ({f.overall_rating})
                          </div>
                          <span className={`inline-block text-[10px] font-bold px-1.5 py-0.2 rounded mt-0.5 ${
                            f.sentiment === 'Positive' ? 'bg-emerald-100 text-tealaccent' :
                            f.sentiment === 'Negative' ? 'bg-rose-100 text-rose-700' :
                            'bg-amber-100 text-amber-800'
                          }`}>
                            {f.sentiment || (f.overall_rating >= 4 ? 'Positive' : 'Review')}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-[10px] space-y-0.5 whitespace-nowrap">
                          <div>Behaviour: <strong>{f.behaviour_rating || f.overall_rating}★</strong></div>
                          <div>Response: <strong>{f.response_time_rating || f.overall_rating}★</strong></div>
                          <div>Quality: <strong>{f.work_quality_rating || f.overall_rating}★</strong></div>
                          <div>Professionalism: <strong>{f.professionalism_rating || f.overall_rating}★</strong></div>
                          <div>Resolution: <strong>{f.resolution_rating || f.overall_rating}★</strong></div>
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          <p className="text-slate-700 italic bg-slate-50 p-2 rounded-xl border border-slate-100">
                            "{f.comments || 'Satisfied with resolution quality.'}"
                          </p>
                          {resolveMediaUrl(f.photo_url) && (
                            <a href={resolveMediaUrl(f.photo_url)} target="_blank" rel="noopener noreferrer" className="text-[10px] text-civicblue font-bold hover:underline block mt-1">
                              📷 Attached Photo
                            </a>
                          )}
                        </td>
                        <td className="py-3 px-3 text-slate-500 whitespace-nowrap text-[11px]">{f.formatted_resolution_date || 'N/A'}</td>
                        <td className="py-3 px-3 text-slate-500 whitespace-nowrap text-[11px]">{f.formatted_date || 'N/A'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      </div>

      {/* ======================================================== */}
      {/* MODAL 1: VALIDATE / CORRECT PARAMETERS                   */}
      {/* ======================================================== */}
      {activeModal === 'validate' && selectedComplaint && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden animate-fade-in">
            <div className="p-5 bg-civicblue text-white flex justify-between items-center">
              <div>
                <span className="text-xs font-mono font-bold text-blue-200">{selectedComplaint.complaint_code}</span>
                <h3 className="text-lg font-bold">Validate Complaint Parameters</h3>
              </div>
              <button onClick={() => setActiveModal(null)} className="text-white text-sm">✕</button>
            </div>

            <form onSubmit={handleValidate} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">
                  Confirm Category
                </label>
                <select
                  value={validateData.category}
                  onChange={(e) => setValidateData({ ...validateData, category: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                >
                  <option value="Potholes and Road Damage">Potholes and Road Damage</option>
                  <option value="Garbage and Sanitation">Garbage and Sanitation</option>
                  <option value="Street Lighting">Street Lighting</option>
                  <option value="Water Leakage">Water Leakage</option>
                  <option value="Drainage and Sewerage">Drainage and Sewerage</option>
                  <option value="Parks & Public Spaces">Parks & Public Spaces</option>
                  <option value="Public Buildings & Facilities">Public Buildings & Facilities</option>
                  <option value="Environment & Pollution">Environment & Pollution</option>
                  <option value="Flood Control & Water Resources">Flood Control & Water Resources</option>
                  <option value="Public Transport Infrastructure">Public Transport Infrastructure</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">
                    Priority
                  </label>
                  <select
                    value={validateData.priority}
                    onChange={(e) => setValidateData({ ...validateData, priority: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Critical">Critical</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">
                    Risk Assessment
                  </label>
                  <select
                    value={validateData.risk_level}
                    onChange={(e) => setValidateData({ ...validateData, risk_level: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                  >
                    <option value="Low">Low</option>
                    <option value="Normal">Normal</option>
                    <option value="High">High (Public Hazard)</option>
                    <option value="Severe">Severe (Emergency)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">
                  Validation Notes
                </label>
                <textarea
                  rows="2"
                  value={validateData.notes}
                  onChange={(e) => setValidateData({ ...validateData, notes: e.target.value })}
                  placeholder="Review observations, site hazards, or verification notes..."
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                ></textarea>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-5 py-2 rounded-xl bg-civicblue hover:bg-brightblue text-white text-xs font-bold shadow-md"
                >
                  {actionLoading ? 'Saving...' : 'Confirm Validation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 2: CONFIGURE RESOLUTION DEADLINE                   */}
      {/* ======================================================== */}
      {activeModal === 'deadline' && selectedComplaint && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-fade-in">
            <div className="p-5 bg-gradient-to-r from-civicblue to-blue-700 text-white flex justify-between items-center">
              <div>
                <span className="text-xs font-mono font-bold text-blue-200">{selectedComplaint.complaint_code}</span>
                <h3 className="text-lg font-bold">Configure Resolution Deadline</h3>
              </div>
              <button onClick={() => setActiveModal(null)} className="text-white text-sm">✕</button>
            </div>

            <form onSubmit={handleSetDeadline} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">
                  Standard Service-Level Agreement (SLA)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: '24 Hours', min: 1440 },
                    { label: '48 Hours', min: 2880 },
                    { label: '7 Days', min: 10080 }
                  ].map((preset) => (
                    <button
                      key={preset.min}
                      type="button"
                      onClick={() => setDeadlineData({ durationMinutes: preset.min, customDate: '', reason: `Standard ${preset.label} SLA confirmed` })}
                      className={`py-2 text-xs font-bold rounded-xl border transition-all ${
                        deadlineData.durationMinutes === preset.min
                          ? 'bg-civicblue text-white border-civicblue'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-blue-50'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">
                  Reason for Deadline / Extension Justification
                </label>
                <input
                  type="text"
                  required
                  value={deadlineData.reason}
                  onChange={(e) => setDeadlineData({ ...deadlineData, reason: e.target.value })}
                  placeholder="e.g. Standard asphalt cure window / Material arrival"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-5 py-2 rounded-xl bg-civicblue hover:bg-brightblue text-white text-xs font-bold shadow-md"
                >
                  {actionLoading ? 'Saving...' : 'Confirm Deadline (IST)'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 3: WORKER ASSIGNMENT / REASSIGNMENT                */}
      {/* ======================================================== */}
      {activeModal === 'assign' && selectedComplaint && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden animate-fade-in">
            <div className="p-5 bg-gradient-to-r from-civicblue to-brightblue text-white flex justify-between items-center">
              <div>
                <span className="text-xs font-mono font-bold text-blue-200">{selectedComplaint.complaint_code}</span>
                <h3 className="text-lg font-bold">Assign Field Technician</h3>
              </div>
              <button onClick={() => setActiveModal(null)} className="text-white text-sm">✕</button>
            </div>

            <form onSubmit={handleAssign} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">
                  Select Eligible Field Technician
                </label>
                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {workers.map((w) => (
                    <label
                      key={w.id}
                      className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                        assignData.worker_id == w.id 
                          ? 'bg-blue-50 border-civicblue shadow-xs' 
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="radio"
                          name="worker"
                          value={w.id}
                          checked={assignData.worker_id == w.id}
                          onChange={(e) => setAssignData({ ...assignData, worker_id: e.target.value })}
                          className="text-civicblue focus:ring-civicblue"
                        />
                        <div>
                          <span className="font-bold text-xs text-deepnavy block">{w.name}</span>
                          <span className="text-[11px] text-mutedtext">Skills: {w.skills || 'General Repair'}</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                          {w.active_jobs} active jobs
                        </span>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">
                  Dispatch Instructions & Priority Directives
                </label>
                <textarea
                  rows="2"
                  value={assignData.instructions}
                  onChange={(e) => setAssignData({ ...assignData, instructions: e.target.value })}
                  placeholder="e.g. Inspect road crater, deploy cold mix asphalt, place safety cones..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                ></textarea>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-5 py-2 rounded-xl bg-civicblue hover:bg-brightblue text-white text-xs font-bold shadow-md"
                >
                  {actionLoading ? 'Assigning...' : 'Dispatch Worker'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 4: VERIFY COMPLETION EVIDENCE                      */}
      {/* ======================================================== */}
      {activeModal === 'verify' && selectedComplaint && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden animate-fade-in max-h-[90vh] flex flex-col">
            <div className="p-5 bg-gradient-to-r from-purple-700 to-indigo-800 text-white flex justify-between items-center">
              <div>
                <span className="text-xs font-mono font-bold text-purple-200">{selectedComplaint.complaint_code}</span>
                <h3 className="text-lg font-bold">Inspect & Verify Work Completion</h3>
              </div>
              <button onClick={() => setActiveModal(null)} className="text-white text-sm">✕</button>
            </div>

            <form onSubmit={handleVerify} className="p-6 space-y-4 overflow-y-auto flex-grow">
              
              {/* Photo Proof Display */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">
                  Worker Submitted Resolution Proof
                </label>
                {resolveMediaUrl(selectedComplaint.proof_url) ? (
                  <div className="rounded-2xl overflow-hidden border border-emerald-300 h-52 bg-slate-900 shadow-md">
                    <img 
                      src={resolveMediaUrl(selectedComplaint.proof_url)} 
                      alt="Resolution Proof" 
                      className="w-full h-full object-cover" 
                    />
                  </div>
                ) : (
                  <div className="p-6 bg-red-50 text-red-700 rounded-xl text-xs border border-red-200 text-center">
                    No photo proof uploaded by worker. Verification cannot be approved without evidence.
                  </div>
                )}
                {selectedComplaint.proof_notes && (
                  <p className="text-xs text-slate-700 mt-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                    <strong>Technician Notes:</strong> {selectedComplaint.proof_notes}
                  </p>
                )}
              </div>

              {/* Decision */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">
                  Administrative Decision
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className={`p-3 rounded-xl border cursor-pointer flex items-center gap-2 font-bold text-xs ${
                    verifyData.decision === 'APPROVE' ? 'bg-emerald-50 border-emerald-500 text-emerald-800' : 'bg-slate-50 border-slate-200'
                  }`}>
                    <input
                      type="radio"
                      name="decision"
                      value="APPROVE"
                      checked={verifyData.decision === 'APPROVE'}
                      onChange={() => setVerifyData({ ...verifyData, decision: 'APPROVE' })}
                      className="text-tealaccent"
                    />
                    <span>✓ Approve & Mark Resolved</span>
                  </label>

                  <label className={`p-3 rounded-xl border cursor-pointer flex items-center gap-2 font-bold text-xs ${
                    verifyData.decision === 'RETURN_FOR_WORK' ? 'bg-red-50 border-red-500 text-red-800' : 'bg-slate-50 border-slate-200'
                  }`}>
                    <input
                      type="radio"
                      name="decision"
                      value="RETURN_FOR_WORK"
                      checked={verifyData.decision === 'RETURN_FOR_WORK'}
                      onChange={() => setVerifyData({ ...verifyData, decision: 'RETURN_FOR_WORK' })}
                      className="text-red-600"
                    />
                    <span>↺ Return for Rework</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">
                  Verification Notes / Citizen Feedback Message
                </label>
                <textarea
                  rows="2"
                  value={verifyData.notes}
                  onChange={(e) => setVerifyData({ ...verifyData, notes: e.target.value })}
                  placeholder="Record inspection quality, materials used, or reasons if requesting rework..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                ></textarea>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-5 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold shadow-md"
                >
                  {actionLoading ? 'Saving...' : 'Submit Verification Signoff'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 5: REJECT OUT-OF-SCOPE / DUPLICATE COMPLAINT       */}
      {/* ======================================================== */}
      {activeModal === 'reject' && selectedComplaint && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-fade-in">
            <div className="p-5 bg-red-600 text-white flex justify-between items-center">
              <div>
                <span className="text-xs font-mono font-bold text-red-200">{selectedComplaint.complaint_code}</span>
                <h3 className="text-lg font-bold">Reject Complaint</h3>
              </div>
              <button onClick={() => setActiveModal(null)} className="text-white text-sm">✕</button>
            </div>

            <form onSubmit={handleReject} className="p-6 space-y-4">
              <p className="text-xs text-slate-600">
                Provide an official justification. The submitting citizen will be notified with this recorded reason.
              </p>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">
                  Rejection Reason *
                </label>
                <textarea
                  rows="3"
                  required
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="e.g. Duplicate issue already covered under CF-1002 / Private property outside municipal jurisdiction..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                ></textarea>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-md"
                >
                  {actionLoading ? 'Recording...' : 'Confirm Rejection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 6: COMPLAINT DETAILS & AUDIT TIMELINE              */}
      {/* ======================================================== */}
      {activeModal === 'details' && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden my-8 animate-fade-in max-h-[90vh] flex flex-col">
            <div className="p-5 bg-[#102B4E] text-white flex justify-between items-center">
              <div>
                <span className="text-xs font-mono font-bold text-sky-300">
                  {complaintDetails?.complaint_code || 'Loading...'}
                </span>
                <h3 className="text-lg font-bold">{complaintDetails?.title || 'Complaint Details'}</h3>
              </div>
              <button onClick={() => { setActiveModal(null); setComplaintDetails(null); }} className="text-white text-sm">✕</button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 flex-grow text-xs">
              {detailsLoading || !complaintDetails ? (
                <div className="p-10 text-center text-mutedtext">Loading incident dossier...</div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                    <div><span className="text-mutedtext block">Status</span><strong>{complaintDetails.status}</strong></div>
                    <div><span className="text-mutedtext block">Priority</span><strong>{complaintDetails.priority}</strong></div>
                    <div><span className="text-mutedtext block">Citizen</span><strong>{complaintDetails.citizen_name || 'Verified Citizen'}</strong></div>
                    <div><span className="text-mutedtext block">Worker</span><strong>{complaintDetails.worker_name || 'Unassigned'}</strong></div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-sm text-deepnavy">📍 {complaintDetails.location}</strong>
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                          (complaintDetails.latitude && complaintDetails.longitude)
                            ? `${complaintDetails.location || ''} ${complaintDetails.latitude},${complaintDetails.longitude}`.trim()
                            : (complaintDetails.location || '')
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-2xs hover:shadow-xs cursor-pointer"
                        title="Open exact pin on Google Maps"
                      >
                        <span>🗺️</span>
                        <span>View on Google Maps</span>
                        <span className="text-[10px]">↗</span>
                      </a>
                    </div>
                    <p className="text-slate-600">{complaintDetails.description || 'No narrative description provided.'}</p>
                  </div>

                  <div className="space-y-4">
                    {/* Citizen Incident Photos (All Attached Photos) */}
                    <div>
                      {(() => {
                        const allPhotos = (Array.isArray(complaintDetails.photo_urls) && complaintDetails.photo_urls.length > 0)
                          ? complaintDetails.photo_urls
                          : (complaintDetails.photo_url ? [complaintDetails.photo_url] : []);
                        
                        return (
                          <div>
                            <div className="flex items-center justify-between mb-2">
                              <span className="font-bold text-deepnavy text-xs uppercase tracking-wider block">
                                Citizen Incident Evidence:
                              </span>
                              {allPhotos.length > 0 ? (
                                <span className="text-[11px] font-bold text-teal-700 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-md">
                                  {allPhotos.length} Photo{allPhotos.length > 1 ? 's' : ''} Attached
                                </span>
                              ) : (
                                <span className="text-[11px] text-mutedtext italic">No photos attached</span>
                              )}
                            </div>

                            {allPhotos.length > 0 ? (
                              <div className={`grid gap-2.5 ${
                                allPhotos.length === 1 ? 'grid-cols-1 max-w-sm' :
                                allPhotos.length === 2 ? 'grid-cols-2' :
                                allPhotos.length === 3 ? 'grid-cols-3' :
                                allPhotos.length === 4 ? 'grid-cols-2 sm:grid-cols-4' :
                                'grid-cols-2 sm:grid-cols-3 md:grid-cols-5'
                              }`}>
                                {allPhotos.map((pUrl, pIdx) => {
                                  const resolved = resolveMediaUrl(pUrl);
                                  if (!resolved) return null;
                                  return (
                                    <a
                                      key={pIdx}
                                      href={resolved}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="group relative rounded-xl overflow-hidden border border-slate-200 aspect-video bg-slate-100 hover:shadow-md transition-all block cursor-pointer"
                                      title={`Photo #${pIdx + 1} - Click to view full image in new tab`}
                                    >
                                      <img
                                        src={resolved}
                                        alt={`Citizen incident evidence ${pIdx + 1}`}
                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                      />
                                      <span className="absolute bottom-1.5 left-1.5 bg-black/60 text-white text-[10px] font-bold px-2 py-0.5 rounded">
                                        #{pIdx + 1}
                                      </span>
                                      <span className="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 transition-opacity bg-white/90 text-slate-800 rounded-full p-1 text-[10px] shadow-sm">
                                        🔍 Full View
                                      </span>
                                    </a>
                                  );
                                })}
                              </div>
                            ) : null}
                          </div>
                        );
                      })()}
                    </div>

                    {/* Field Resolution Proof (if completed by worker) */}
                    {resolveMediaUrl(complaintDetails.proof_url) && (
                      <div>
                        <span className="font-bold text-emerald-700 text-xs uppercase tracking-wider block mb-1.5">
                          ✓ Field Crew Resolution Proof:
                        </span>
                        <a
                          href={resolveMediaUrl(complaintDetails.proof_url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block group relative rounded-xl overflow-hidden border border-emerald-200 aspect-video bg-slate-100 max-w-sm"
                          title="Click to view full completion proof image"
                        >
                          <img
                            src={resolveMediaUrl(complaintDetails.proof_url)}
                            alt="Resolution proof"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                          />
                          <span className="absolute bottom-1.5 left-1.5 bg-emerald-800/80 text-white text-[10px] font-bold px-2 py-0.5 rounded">
                            Resolution Proof
                          </span>
                        </a>
                      </div>
                    )}
                  </div>

                  <div>
                    <h4 className="font-bold uppercase tracking-wider text-deepnavy mb-2">Timeline Audit Trail</h4>
                    <div className="space-y-2 border-l-2 border-slate-200 pl-3">
                      {complaintDetails.timeline?.map((t, i) => (
                        <div key={i} className="bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                          <div className="flex justify-between font-bold text-deepnavy">
                            <span>{t.action} ({t.status})</span>
                            <span className="text-[10px] text-mutedtext">{new Date(t.created_at).toLocaleString('en-IN')}</span>
                          </div>
                          <p className="text-slate-600 mt-0.5">{t.notes}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => { setActiveModal(null); setComplaintDetails(null); }}
                className="px-5 py-2 rounded-xl bg-slate-800 text-white font-bold text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 7: ADD DEPARTMENT WORKER (OWN DEPT SCOPED)         */}
      {/* ======================================================== */}
      {showAddWorkerModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-fade-in">
            <div className="p-5 bg-civicblue text-white flex justify-between items-center">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-100">
                  {user?.department_name || 'Department Sector'}
                </span>
                <h3 className="text-lg font-bold">Add Department Worker</h3>
              </div>
              <button onClick={() => setShowAddWorkerModal(false)} className="text-white text-sm">✕</button>
            </div>

            <form onSubmit={handleCreateDeptWorker} className="p-6 space-y-3 text-xs">
              {workerModalError && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 font-semibold">
                  {workerModalError}
                </div>
              )}

              <div>
                <label className="block font-bold uppercase tracking-wider text-deepnavy mb-1">Assigned Department</label>
                <input
                  type="text"
                  disabled
                  value={user?.department_name || 'Your Assigned Department'}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 text-slate-600 font-semibold"
                />
              </div>

              <div>
                <label className="block font-bold uppercase tracking-wider text-deepnavy mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={newWorkerData.name}
                  onChange={(e) => setNewWorkerData({ ...newWorkerData, name: e.target.value })}
                  placeholder="e.g. Rajesh Kumar"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold uppercase tracking-wider text-deepnavy mb-1">Email *</label>
                  <input
                    type="email"
                    required
                    value={newWorkerData.email}
                    onChange={(e) => setNewWorkerData({ ...newWorkerData, email: e.target.value })}
                    placeholder="worker@municipality.gov"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase tracking-wider text-deepnavy mb-1">Phone</label>
                  <input
                    type="tel"
                    value={newWorkerData.phone}
                    onChange={(e) => setNewWorkerData({ ...newWorkerData, phone: e.target.value })}
                    placeholder="+91 98765..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold uppercase tracking-wider text-deepnavy mb-1">Password *</label>
                <input
                  type="password"
                  required
                  value={newWorkerData.password}
                  onChange={(e) => setNewWorkerData({ ...newWorkerData, password: e.target.value })}
                  placeholder="Min 8 chars (incl. letter & number)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-bold uppercase tracking-wider text-deepnavy mb-1">Skills / Specialization</label>
                <input
                  type="text"
                  value={newWorkerData.skills}
                  onChange={(e) => setNewWorkerData({ ...newWorkerData, skills: e.target.value })}
                  placeholder="e.g. Pipe Fitting, Asphalt Patching"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold uppercase tracking-wider text-deepnavy mb-1">Age (18-80)</label>
                  <input
                    type="number"
                    min="18"
                    max="80"
                    value={newWorkerData.age}
                    onChange={(e) => setNewWorkerData({ ...newWorkerData, age: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase tracking-wider text-deepnavy mb-1">Max Capacity</label>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    value={newWorkerData.max_capacity}
                    onChange={(e) => setNewWorkerData({ ...newWorkerData, max_capacity: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddWorkerModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-5 py-2 rounded-xl bg-civicblue hover:bg-brightblue text-white font-bold shadow-sm"
                >
                  {actionLoading ? 'Creating...' : 'Create Worker'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
