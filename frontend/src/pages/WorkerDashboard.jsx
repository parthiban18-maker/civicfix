import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { resolveMediaUrl } from '../config/api';
import NotificationBell from '../components/NotificationBell';

export default function WorkerDashboard() {
  const { user, token, API_BASE } = useAuth();
  const [activeSection, setActiveSection] = useState('tasks'); // 'tasks' | 'performance'
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('All');

  // Performance State
  const [performanceData, setPerformanceData] = useState(null);
  const [loadingPerformance, setLoadingPerformance] = useState(false);

  // Action Modals
  const [evidenceModalTask, setEvidenceModalTask] = useState(null);
  const [blockedModalTask, setBlockedModalTask] = useState(null);
  const [blockedType, setBlockedType] = useState('Fake Complaint / Spurious (No issue found on site)');
  const [blockedReason, setBlockedReason] = useState('');
  const [blockedFile, setBlockedFile] = useState(null);
  const [blockedPreview, setBlockedPreview] = useState(null);
  const [proofFile, setProofFile] = useState(null);
  const [proofPreview, setProofPreview] = useState(null);
  const [proofNotes, setProofNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadTasks = async () => {
    try {
      setLoading(true);
      const res = await fetch(`${API_BASE}/worker/tasks?status=${statusFilter}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setTasks(await res.json());
      }
    } catch (err) {
      console.error('Failed to load tasks:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadPerformance = async () => {
    try {
      setLoadingPerformance(true);
      const res = await fetch(`${API_BASE}/worker/my-performance`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setPerformanceData(await res.json());
      }
    } catch (err) {
      console.error('Failed to load performance records:', err);
    } finally {
      setLoadingPerformance(false);
    }
  };

  useEffect(() => {
    loadTasks();
    loadPerformance();
  }, [statusFilter]);

  // Update Status to In Progress
  const handleStartWork = async (id) => {
    try {
      const res = await fetch(`${API_BASE}/worker/tasks/${id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: 'In Progress', notes: 'Field crew arrived on site. Commenced inspection & repairs.' })
      });
      if (res.ok) {
        loadTasks();
      } else {
        const err = await res.json();
        alert(err.error);
      }
    } catch (e) {
      alert('Error updating status');
    }
  };

  // Submit Blocked Status
  const handleMarkBlocked = async (e) => {
    e.preventDefault();
    const finalReason = blockedReason.trim()
      ? `${blockedType}: ${blockedReason.trim()}`
      : blockedType;

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('status', 'Blocked');
      formData.append('blocked_reason', finalReason);
      formData.append('notes', finalReason);
      if (blockedFile) {
        formData.append('proof', blockedFile);
      }

      const res = await fetch(`${API_BASE}/worker/tasks/${blockedModalTask.id}/status`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      });
      if (res.ok) {
        setBlockedModalTask(null);
        setBlockedReason('');
        setBlockedFile(null);
        setBlockedPreview(null);
        loadTasks();
      } else {
        const err = await res.json();
        alert(err.error);
      }
    } catch (e) {
      alert('Error marking task blocked');
    } finally {
      setSubmitting(false);
    }
  };

  // Submit Evidence & Send for Verification
  const handleSubmitEvidence = async (e) => {
    e.preventDefault();
    if (!proofFile) return alert('Photo proof of completed repair is mandatory');

    setSubmitting(true);
    try {
      const data = new FormData();
      data.append('proof', proofFile);
      data.append('notes', proofNotes.trim() || 'Work completed per engineering specifications.');

      const res = await fetch(`${API_BASE}/worker/tasks/${evidenceModalTask.id}/submit-evidence`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: data
      });

      if (res.ok) {
        setEvidenceModalTask(null);
        setProofFile(null);
        setProofPreview(null);
        setProofNotes('');
        loadTasks();
      } else {
        const err = await res.json();
        alert(err.error);
      }
    } catch (e) {
      alert('Error uploading proof');
    } finally {
      setSubmitting(false);
    }
  };

  // Metrics
  const assignedCount = tasks.filter(t => t.status === 'Assigned').length;
  const inProgressCount = tasks.filter(t => t.status === 'In Progress').length;
  const blockedCount = tasks.filter(t => t.status === 'Blocked').length;
  const awaitingCount = tasks.filter(t => t.status === 'Awaiting Verification').length;
  const resolvedCount = tasks.filter(t => t.status === 'Resolved').length;

  return (
    <div className="min-h-screen bg-[#F4F8FD] flex flex-col">
      
      {/* Top Banner Header */}
      <div className="bg-gradient-to-r from-amber-600 via-orange-600 to-amber-700 text-white sticky top-20 z-30 shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 text-white flex items-center justify-center font-bold shadow-sm">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold leading-tight">Field Worker Queue</h1>
                <span className="text-[11px] font-bold bg-white/20 px-2.5 py-0.5 rounded-full">
                  Dispatched Work Orders
                </span>
              </div>
              <p className="text-xs text-amber-100 mt-0.5">
                Technician: {user?.name} | {user?.skills || 'Field Engineering Crew'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <NotificationBell tone="dark" refreshTrigger={tasks.length} />
            <button
              onClick={loadTasks}
              className="px-3.5 py-2 rounded-xl bg-white/20 hover:bg-white/30 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <span>↻ Refresh Task Queue</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full flex-grow">
        
        {/* Section Switcher Tabs */}
        <div className="flex flex-wrap gap-2 mb-8 bg-white p-2 rounded-2xl border border-slate-200 shadow-xs max-w-md">
          <button
            id="tab-worker-tasks"
            onClick={() => setActiveSection('tasks')}
            className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeSection === 'tasks'
                ? 'bg-[#102B4E] text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            📋 Dispatched Tasks ({tasks.length})
          </button>
          <button
            id="tab-worker-performance"
            onClick={() => {
              setActiveSection('performance');
              loadPerformance();
            }}
            className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeSection === 'performance'
                ? 'bg-[#102B4E] text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            ⭐ My Performance ({performanceData?.overview?.total_reviews || 0})
          </button>
        </div>

        {/* SECTION 1: DISPATCHED TASK QUEUE */}
        {activeSection === 'tasks' && (
          <div>
            {/* Metric Cards Row */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 mb-8">
          <div className="bg-white p-4 rounded-2xl border border-blue-100 shadow-xs">
            <div className="text-[11px] font-bold uppercase tracking-wider text-civicblue">Dispatched</div>
            <div className="text-2xl font-extrabold text-deepnavy mt-1">{assignedCount}</div>
            <div className="text-[10px] text-mutedtext">Needs commencement</div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-amber-100 shadow-xs">
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-600">In Progress</div>
            <div className="text-2xl font-extrabold text-amber-600 mt-1">{inProgressCount}</div>
            <div className="text-[10px] text-mutedtext">Active site work</div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-red-100 shadow-xs">
            <div className="text-[11px] font-bold uppercase tracking-wider text-red-600">Blocked</div>
            <div className="text-2xl font-extrabold text-red-600 mt-1">{blockedCount}</div>
            <div className="text-[10px] text-mutedtext">Pending site clearance</div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-purple-100 shadow-xs">
            <div className="text-[11px] font-bold uppercase tracking-wider text-violetaccent">Submitted</div>
            <div className="text-2xl font-extrabold text-violetaccent mt-1">{awaitingCount}</div>
            <div className="text-[10px] text-mutedtext">Awaiting admin signoff</div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-emerald-100 shadow-xs">
            <div className="text-[11px] font-bold uppercase tracking-wider text-tealaccent">Verified Solved</div>
            <div className="text-2xl font-extrabold text-tealaccent mt-1">{resolvedCount}</div>
            <div className="text-[10px] text-mutedtext">Completed & approved</div>
          </div>
        </div>

        {/* Status Filter Tab Pills */}
        <div className="flex flex-wrap gap-2 mb-6">
          {['All', 'Assigned', 'In Progress', 'Blocked', 'Awaiting Verification', 'Resolved'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                statusFilter === st
                  ? 'bg-amber-500 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        {/* Task Cards Grid */}
        {loading ? (
          <div className="p-12 text-center text-mutedtext bg-white rounded-2xl border border-slate-200">
            <div className="w-8 h-8 border-4 border-warmamber border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
            <span>Loading dispatched tasks...</span>
          </div>
        ) : tasks.length === 0 ? (
          <div className="p-12 text-center text-mutedtext bg-white rounded-2xl border border-slate-200">
            <div className="text-3xl mb-2">📋</div>
            <p className="font-bold text-deepnavy text-base">No assignments yet.</p>
            <p className="text-xs mt-1">Check back when new work orders are dispatched by Department Administration.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {tasks.map((task) => (
              <div 
                key={task.id} 
                className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm hover:shadow-md transition-all flex flex-col justify-between"
              >
                <div>
                  
                  {/* Top Bar */}
                  <div className="flex justify-between items-start gap-2 mb-3">
                    <div>
                      <span className="font-mono text-xs font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                        {task.complaint_code}
                      </span>
                      <h3 className="text-base font-bold text-deepnavy mt-1.5">{task.title}</h3>
                    </div>

                    <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full whitespace-nowrap ${
                      task.status === 'Resolved' ? 'bg-emerald-100 text-emerald-800' :
                      task.status === 'In Progress' ? 'bg-amber-100 text-amber-800 animate-pulse' :
                      task.status === 'Blocked' ? 'bg-red-100 text-red-800' :
                      task.status === 'Awaiting Verification' ? 'bg-purple-100 text-purple-800' :
                      'bg-blue-100 text-blue-800'
                    }`}>
                      {task.status}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 mb-3">{task.description}</p>

                  <div className="space-y-2 text-xs text-slate-600 bg-slate-50 p-3.5 rounded-2xl border border-slate-100 mb-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200/60">
                      <div><strong className="text-deepnavy">📍 Location:</strong> {task.location}</div>
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                          (task.latitude && task.longitude)
                            ? `${task.location || ''} ${task.latitude},${task.longitude}`.trim()
                            : (task.location || '')
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-bold inline-flex items-center gap-1 transition-colors shadow-2xs hover:shadow-xs cursor-pointer"
                        title="Navigate to location on Google Maps"
                      >
                        <span>🗺️</span>
                        <span>Google Maps</span>
                        <span className="text-[10px]">↗</span>
                      </a>
                    </div>
                    <div><strong>📂 Category:</strong> {task.category}</div>
                    <div>
                      <strong>⏰ Deadline (IST):</strong>{' '}
                      <span className={task.is_overdue === 1 ? 'text-red-600 font-bold' : 'font-medium'}>
                        {task.formatted_deadline || 'Not set'}
                      </span>
                      {task.is_overdue === 1 && (
                        <span className="ml-2 text-[10px] text-red-700 bg-red-100 px-1.5 py-0.5 rounded font-bold">
                          ⚠️ SLA BREACHED
                        </span>
                      )}
                    </div>
                    {task.citizen_name && (
                      <div><strong>👤 Citizen Contact:</strong> {task.citizen_name} ({task.citizen_phone || 'Protected'})</div>
                    )}
                  </div>

                  {/* Citizen Photo Attachments (All Attached Photos) */}
                  {(() => {
                    const allPhotos = (Array.isArray(task.photo_urls) && task.photo_urls.length > 0)
                      ? task.photo_urls
                      : (task.photo_url ? [task.photo_url] : []);
                    if (allPhotos.length === 0) return null;

                    return (
                      <div className="mb-4">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-[11px] font-bold text-deepnavy uppercase tracking-wider block">
                            Citizen Incident Evidence:
                          </span>
                          <span className="text-[10px] font-bold text-teal-700 bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                            {allPhotos.length} Photo{allPhotos.length > 1 ? 's' : ''} Attached
                          </span>
                        </div>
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
                                  alt={`Citizen evidence ${pIdx + 1}`}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                />
                                <span className="absolute bottom-1 left-1 bg-black/60 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
                                  #{pIdx + 1}
                                </span>
                                <span className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity bg-white/90 text-slate-800 rounded-full p-1 text-[9px]">
                                  🔍
                                </span>
                              </a>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Existing Proof if submitted */}
                  {resolveMediaUrl(task.proof_url) && (
                    <div className="mb-4">
                      <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider block mb-1">
                        ✓ Your Submitted Resolution Proof:
                      </span>
                      <a
                        href={resolveMediaUrl(task.proof_url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block group relative rounded-xl overflow-hidden border border-emerald-200 aspect-video bg-slate-100"
                        title="Click to view full completion proof image"
                      >
                        <img 
                          src={resolveMediaUrl(task.proof_url)} 
                          alt="Proof" 
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200" 
                        />
                        <span className="absolute bottom-1.5 left-1.5 bg-emerald-800/80 text-white text-[10px] font-bold px-2 py-0.5 rounded">
                          Resolution Proof
                        </span>
                      </a>
                    </div>
                  )}

                </div>

                {/* Status Action Buttons */}
                <div className="pt-4 border-t border-slate-100">
                  {task.status === 'Assigned' && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => handleStartWork(task.id)}
                        className="py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-sm flex items-center justify-center gap-1.5"
                      >
                        <span>▶ Start On-Site Work</span>
                      </button>

                      <button
                        onClick={() => { setBlockedModalTask(task); setBlockedReason(''); }}
                        className="py-2.5 px-3 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 font-semibold text-xs border border-red-200"
                      >
                        Report Blocked
                      </button>
                    </div>
                  )}

                  {task.status === 'In Progress' && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => { setEvidenceModalTask(task); setProofFile(null); setProofPreview(null); setProofNotes(''); }}
                        className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-tealaccent to-emerald-500 hover:from-teal-600 hover:to-emerald-600 text-white font-bold text-xs shadow-md flex items-center justify-center gap-1.5"
                      >
                        <span>📸 Upload Proof & Finish</span>
                      </button>

                      <button
                        onClick={() => { setBlockedModalTask(task); setBlockedReason(''); }}
                        className="py-2.5 px-3 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 font-semibold text-xs border border-red-200"
                      >
                        Report Blocked
                      </button>
                    </div>
                  )}

                  {task.status === 'Blocked' && (
                    <div className="p-3 bg-red-50 rounded-xl border border-red-200 text-xs">
                      <span className="font-bold text-red-700 block">Blocked on Site:</span>
                      <span className="text-slate-700">{task.blocked_reason}</span>
                      <button
                        onClick={() => handleStartWork(task.id)}
                        className="mt-2 w-full py-1.5 bg-amber-500 text-white rounded-lg font-bold text-[11px]"
                      >
                        Site Cleared — Resume Work
                      </button>
                    </div>
                  )}

                  {task.status === 'Awaiting Verification' && (
                    <div className="p-3 bg-purple-50 rounded-xl border border-purple-200 text-xs text-center text-violetaccent font-bold">
                      ⏳ Evidence submitted. Awaiting Department Admin inspection and signoff.
                    </div>
                  )}

                  {task.status === 'Resolved' && (
                    <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-xs text-center text-tealaccent font-bold">
                      ✓ Ticket verified & closed by Department Administration.
                    </div>
                  )}
                </div>

              </div>
            ))}
          </div>
        )}
        </div>
        )}

        {/* ======================================================== */}
        {/* SECTION 2: MY PERFORMANCE & CITIZEN FEEDBACK              */}
        {/* ======================================================== */}
        {activeSection === 'performance' && (
          <div className="space-y-8 animate-fade-in">
            
            {/* Header Banner */}
            <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600 bg-amber-50 px-2.5 py-1 rounded-full border border-amber-200">
                  Technician Service Record
                </span>
                <h2 className="text-xl font-extrabold text-deepnavy mt-2">
                  My Performance & Citizen Ratings
                </h2>
                <p className="text-xs text-mutedtext mt-0.5">
                  Private ratings and citizen feedback submitted for completed repairs handled by {user?.name}.
                </p>
              </div>

              <button
                onClick={loadPerformance}
                className="self-start md:self-auto px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>↻ Refresh Performance</span>
              </button>
            </div>

            {loadingPerformance ? (
              <div className="p-16 text-center text-mutedtext bg-white rounded-3xl border border-slate-200">
                <div className="w-8 h-8 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
                <span>Loading your official performance records...</span>
              </div>
            ) : !performanceData ? (
              <div className="p-12 text-center text-mutedtext bg-white rounded-3xl border border-slate-200">
                Failed to load performance metrics.
              </div>
            ) : (
              <div className="space-y-8">
                
                {/* 1. Overview KPI Cards Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {/* Average Rating */}
                  <div className="bg-white p-5 rounded-2xl border border-amber-200 shadow-xs flex flex-col justify-between">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-amber-600">Average Rating</div>
                      <div className="flex items-baseline gap-2 mt-2">
                        <span className="text-3xl font-extrabold text-deepnavy">
                          {performanceData.overview.total_reviews > 0 ? performanceData.overview.average_rating.toFixed(1) : '—'}
                        </span>
                        <span className="text-xs text-slate-400 font-bold">/ 5.0</span>
                      </div>
                      <div className="text-amber-400 text-lg mt-1">
                        {performanceData.overview.total_reviews > 0
                          ? '★'.repeat(Math.round(performanceData.overview.average_rating)) + '☆'.repeat(5 - Math.round(performanceData.overview.average_rating))
                          : '☆☆☆☆☆'}
                      </div>
                    </div>
                    <div className="text-[10px] text-mutedtext mt-3 pt-2 border-t border-slate-100">
                      Based on {performanceData.overview.total_reviews} citizen reviews
                    </div>
                  </div>

                  {/* Total Reviews Received */}
                  <div className="bg-white p-5 rounded-2xl border border-blue-100 shadow-xs flex flex-col justify-between">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-civicblue">Total Reviews</div>
                      <div className="text-3xl font-extrabold text-deepnavy mt-2">
                        {performanceData.overview.total_reviews}
                      </div>
                      <div className="text-xs text-mutedtext mt-1">
                        Completed repairs reviewed
                      </div>
                    </div>
                    <div className="text-[10px] text-mutedtext mt-3 pt-2 border-t border-slate-100">
                      From verified resolved tickets
                    </div>
                  </div>

                  {/* Citizen Satisfaction Rate */}
                  <div className="bg-white p-5 rounded-2xl border border-emerald-100 shadow-xs flex flex-col justify-between">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-tealaccent">Citizen Satisfaction</div>
                      <div className="text-3xl font-extrabold text-tealaccent mt-2">
                        {performanceData.overview.satisfaction_rate}%
                      </div>
                      <div className="text-xs text-mutedtext mt-1">
                        Positive feedback ratio
                      </div>
                    </div>
                    <div className="text-[10px] text-mutedtext mt-3 pt-2 border-t border-slate-100">
                      {performanceData.overview.positive_reviews} of {performanceData.overview.total_reviews} reviews rated 4+ stars
                    </div>
                  </div>

                  {/* Feedback Sentiment Breakdown */}
                  <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-xs flex flex-col justify-between">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-violetaccent">Sentiment Breakdown</div>
                      <div className="flex items-center gap-3 mt-3 text-xs font-bold">
                        <span className="text-emerald-700 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200">
                          👍 {performanceData.overview.positive_reviews} Positive
                        </span>
                        <span className="text-red-700 bg-red-50 px-2 py-1 rounded-lg border border-red-200">
                          ⚠️ {performanceData.overview.negative_reviews} Negative
                        </span>
                      </div>
                    </div>
                    <div className="text-[10px] text-mutedtext mt-3 pt-2 border-t border-slate-100">
                      {performanceData.overview.neutral_reviews} neutral reviews (3 stars)
                    </div>
                  </div>
                </div>

                {/* 2. Category Performance & Rating Distribution Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  
                  {/* Category-wise Performance Ratings */}
                  <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-deepnavy pb-2 border-b border-slate-100">
                      Category-Wise Rating Breakdown
                    </h3>

                    {[
                      { key: 'behaviour', label: 'Worker Behaviour' },
                      { key: 'response_time', label: 'Response Time' },
                      { key: 'work_quality', label: 'Quality of Work' },
                      { key: 'professionalism', label: 'Professionalism' },
                      { key: 'resolution', label: 'Problem Resolution' }
                    ].map((cat) => {
                      const score = performanceData.categories[cat.key] || 0;
                      const pct = Math.min(100, Math.round((score / 5) * 100));

                      return (
                        <div key={cat.key} className="space-y-1.5">
                          <div className="flex justify-between items-center text-xs">
                            <span className="font-semibold text-slate-700">{cat.label}</span>
                            <span className="font-bold text-deepnavy">
                              {score > 0 ? `${score.toFixed(1)} / 5.0` : '—'}
                            </span>
                          </div>
                          <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                            <div 
                              className={`h-full rounded-full transition-all duration-500 ${
                                score >= 4 ? 'bg-emerald-500' :
                                score >= 3 ? 'bg-amber-400' :
                                score > 0 ? 'bg-red-400' : 'bg-slate-200'
                              }`}
                              style={{ width: `${pct}%` }}
                            ></div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Star Rating Distribution */}
                  <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-deepnavy pb-2 border-b border-slate-100">
                      Star Rating Distribution
                    </h3>

                    {[5, 4, 3, 2, 1].map((stars) => {
                      const count = performanceData.rating_distribution[stars] || 0;
                      const total = performanceData.overview.total_reviews || 0;
                      const pct = total > 0 ? Math.round((count / total) * 100) : 0;

                      return (
                        <div key={stars} className="flex items-center gap-3 text-xs">
                          <span className="font-bold text-amber-500 w-12 text-right">{stars} ★</span>
                          <div className="flex-grow bg-slate-100 h-2.5 rounded-full overflow-hidden">
                            <div 
                              className="h-full bg-amber-400 rounded-full transition-all duration-500"
                              style={{ width: `${pct}%` }}
                            ></div>
                          </div>
                          <span className="text-[11px] text-mutedtext w-12 text-right">
                            {count} ({pct}%)
                          </span>
                        </div>
                      );
                    })}

                    {/* Monthly Trends Snapshot */}
                    {performanceData.monthly_trends && performanceData.monthly_trends.length > 0 && (
                      <div className="pt-4 border-t border-slate-100">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                          Monthly Performance Activity
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {performanceData.monthly_trends.map((m) => (
                            <div key={m.month} className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-center min-w-[75px]">
                              <div className="text-[10px] text-mutedtext font-mono">{m.month}</div>
                              <div className="text-xs font-extrabold text-amber-600 mt-0.5">★ {m.average_rating}</div>
                              <div className="text-[9px] text-slate-500">{m.count} rev.</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                </div>

                {/* 3. Individual Review Details & Citizen Comments */}
                <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-6">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                    <h3 className="text-base font-bold text-deepnavy">
                      Citizen Feedback & Comments ({performanceData.reviews.length})
                    </h3>
                    <span className="text-xs text-mutedtext">Latest verified reviews</span>
                  </div>

                  {performanceData.reviews.length === 0 ? (
                    <div className="py-12 text-center text-mutedtext">
                      <p className="text-sm font-semibold">No citizen reviews submitted yet.</p>
                      <p className="text-xs mt-1">
                        Once citizens rate your completed repair work, individual evaluations and feedback quotes will appear here.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {performanceData.reviews.map((rev) => (
                        <div 
                          key={rev.id} 
                          className="p-5 rounded-2xl bg-gradient-to-b from-white to-slate-50/50 border border-slate-200 shadow-2xs space-y-3"
                        >
                          {/* Review Card Header */}
                          <div className="flex justify-between items-start gap-2">
                            <div>
                              <span className="font-mono text-xs font-bold text-civicblue">
                                {rev.complaint_code}
                              </span>
                              <div className="font-bold text-xs text-deepnavy line-clamp-1 mt-0.5">
                                {rev.complaint_title}
                              </div>
                            </div>

                            <div className="text-right">
                              <div className="text-amber-500 font-extrabold text-sm">
                                {'★'.repeat(rev.overall_rating)}{'☆'.repeat(5 - rev.overall_rating)}
                              </div>
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-block mt-0.5 ${
                                rev.sentiment === 'Positive' ? 'bg-emerald-100 text-emerald-800' :
                                rev.sentiment === 'Negative' ? 'bg-red-100 text-red-800' :
                                'bg-slate-100 text-slate-700'
                              }`}>
                                {rev.sentiment || 'Positive'}
                              </span>
                            </div>
                          </div>

                          {/* Citizen Comment */}
                          <p className="text-xs text-slate-700 italic bg-white p-3 rounded-xl border border-slate-200">
                            "{rev.comments || 'Satisfied with resolution quality.'}"
                          </p>

                          {/* Category Ratings Pills */}
                          <div className="flex flex-wrap gap-1.5 text-[10px]">
                            <span className="bg-slate-100 px-2 py-0.5 rounded-md text-slate-700">
                              Behaviour: <strong>{rev.behaviour_rating || rev.overall_rating}★</strong>
                            </span>
                            <span className="bg-slate-100 px-2 py-0.5 rounded-md text-slate-700">
                              Response: <strong>{rev.response_time_rating || rev.overall_rating}★</strong>
                            </span>
                            <span className="bg-slate-100 px-2 py-0.5 rounded-md text-slate-700">
                              Quality: <strong>{rev.work_quality_rating || rev.overall_rating}★</strong>
                            </span>
                            <span className="bg-slate-100 px-2 py-0.5 rounded-md text-slate-700">
                              Resolution: <strong>{rev.resolution_rating || rev.overall_rating}★</strong>
                            </span>
                          </div>

                          {/* Review Footer */}
                          <div className="text-[11px] text-mutedtext flex justify-between items-center pt-2 border-t border-slate-100">
                            <span>Reviewed by: {rev.citizen_name || 'Citizen'}</span>
                            <span>{rev.formatted_date}</span>
                          </div>

                        </div>
                      ))}
                    </div>
                  )}
                </div>

              </div>
            )}
          </div>
        )}

      </div>

      {/* ======================================================== */}
      {/* MODAL 1: UPLOAD COMPLETION EVIDENCE                      */}
      {/* ======================================================== */}
      {evidenceModalTask && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden animate-fade-in">
            <div className="p-5 bg-gradient-to-r from-tealaccent to-emerald-500 text-white flex justify-between items-center">
              <div>
                <span className="text-xs font-mono font-bold text-emerald-100">{evidenceModalTask.complaint_code}</span>
                <h3 className="text-lg font-bold">Upload Completion Proof</h3>
              </div>
              <button onClick={() => setEvidenceModalTask(null)} className="text-white text-sm">✕</button>
            </div>

            <form onSubmit={handleSubmitEvidence} className="p-6 space-y-4">
              <p className="text-xs text-slate-600">
                You must attach a clear photograph showing the completed repair at the location before submitting for official verification signoff.
              </p>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">
                  After-Repair Photograph *
                </label>
                {proofPreview ? (
                  <div className="relative rounded-2xl overflow-hidden border border-slate-200 h-44 bg-slate-50">
                    <img src={proofPreview} alt="Preview" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => { setProofFile(null); setProofPreview(null); }}
                      className="absolute top-2 right-2 bg-red-600 text-white text-xs px-2.5 py-1 rounded-lg"
                    >
                      ✕ Remove
                    </button>
                  </div>
                ) : (
                  <label className="border-2 border-dashed border-slate-300 hover:border-tealaccent rounded-2xl p-6 flex flex-col items-center justify-center cursor-pointer bg-slate-50 hover:bg-emerald-50/20 transition-all">
                    <span className="text-2xl mb-1">📸</span>
                    <span className="text-xs font-bold text-tealaccent">Click to capture or upload after-photo</span>
                    <span className="text-[11px] text-mutedtext mt-0.5">JPEG, PNG, WebP up to 10MB</span>
                    <input 
                      type="file" 
                      accept="image/*" 
                      required 
                      onChange={(e) => {
                        const file = e.target.files[0];
                        if (file) {
                          setProofFile(file);
                          setProofPreview(URL.createObjectURL(file));
                        }
                      }} 
                      className="hidden" 
                    />
                  </label>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">
                  Technician Work Notes
                </label>
                <textarea
                  rows="3"
                  value={proofNotes}
                  onChange={(e) => setProofNotes(e.target.value)}
                  placeholder="Materials used, measurements repaired, safety cones removed..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                ></textarea>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEvidenceModalTask(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-tealaccent hover:bg-emerald-600 text-white text-xs font-bold shadow-md"
                >
                  {submitting ? 'Uploading Proof...' : 'Submit for Verification'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 2: REPORT BLOCKED SITE                             */}
      {/* ======================================================== */}
      {blockedModalTask && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-fade-in">
            <div className="p-5 bg-red-600 text-white flex justify-between items-center">
              <div>
                <span className="text-xs font-mono font-bold text-red-200">{blockedModalTask.complaint_code}</span>
                <h3 className="text-lg font-bold">Report Site Obstruction / Blocked</h3>
              </div>
              <button onClick={() => setBlockedModalTask(null)} className="text-white text-sm">✕</button>
            </div>

            <form onSubmit={handleMarkBlocked} className="p-6 space-y-4">
              <p className="text-xs text-slate-600">
                Department Administration and the Citizen will be immediately notified. The task will be marked as Blocked / On Hold and removed from active in-progress work.
              </p>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">
                  Reason Category *
                </label>
                <select
                  value={blockedType}
                  onChange={(e) => setBlockedType(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-red-500"
                  required
                >
                  <option value="Fake Complaint / Spurious (No issue found on site)">Fake Complaint / Spurious (No issue found on site)</option>
                  <option value="Already Fixed / Resolved (No work needed)">Already Fixed / Resolved (No work needed)</option>
                  <option value="Physical Obstruction / Access Blocked">Physical Obstruction / Access Blocked</option>
                  <option value="Safety Hazard / Live Wire / Flooding Risk">Safety Hazard / Live Wire / Flooding Risk</option>
                  <option value="Severe Weather / Natural Barrier">Severe Weather / Natural Barrier</option>
                  <option value="Other Obstruction">Other Obstruction</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">
                  Additional Notes / Details
                </label>
                <textarea
                  rows="2"
                  value={blockedReason}
                  onChange={(e) => setBlockedReason(e.target.value)}
                  placeholder="e.g. Inspected spot, road is in good condition with no potholes found. Citizens confirmed issue was fixed yesterday..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-red-500"
                ></textarea>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">
                  Attach On-Site Photo Proof (Optional)
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setBlockedFile(file);
                        setBlockedPreview(URL.createObjectURL(file));
                      } else {
                        setBlockedFile(null);
                        setBlockedPreview(null);
                      }
                    }}
                    className="text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-red-100 file:text-red-700 hover:file:bg-red-200 cursor-pointer"
                  />
                  {blockedPreview && (
                    <div className="w-10 h-10 rounded-xl overflow-hidden border border-slate-300 shadow-2xs shrink-0">
                      <img src={blockedPreview} alt="Obstruction preview" className="w-full h-full object-cover" />
                    </div>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => { setBlockedModalTask(null); setBlockedFile(null); setBlockedPreview(null); }}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-md flex items-center gap-2"
                >
                  {submitting ? 'Submitting...' : 'Mark Blocked & Alert Admin'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
