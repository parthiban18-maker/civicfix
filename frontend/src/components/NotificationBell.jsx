import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';

export default function NotificationBell({ tone = 'light', refreshTrigger = 0, onNotificationClick }) {
  const { token, API_BASE } = useAuth();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef(null);

  const loadNotifications = useCallback(async () => {
    if (!token) return;
    try {
      setLoading(true);
      const res = await fetch(`${API_BASE}/notifications`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setNotifications(await res.json());
      }
    } catch (err) {
      console.error('Failed to load notifications:', err);
    } finally {
      setLoading(false);
    }
  }, [API_BASE, token]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications, refreshTrigger]);

  useEffect(() => {
    if (!open) return undefined;
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const markSingleRead = async (notif) => {
    if (!notif.is_read) {
      try {
        const res = await fetch(`${API_BASE}/notifications/${notif.id}/read`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${token}` }
        });
        if (res.ok) {
          setNotifications(prev => prev.map(n => (n.id === notif.id ? { ...n, is_read: 1 } : n)));
        }
      } catch (err) {
        console.error('Failed to mark notification read:', err);
      }
    }
    if (onNotificationClick && notif.complaint_id) {
      onNotificationClick(notif.complaint_id);
      setOpen(false);
    }
  };

  const markAllRead = async () => {
    try {
      const res = await fetch(`${API_BASE}/notifications/mark-all-read`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setNotifications(prev => prev.map(n => ({ ...n, is_read: 1 })));
      }
    } catch (err) {
      console.error('Failed to mark all notifications read:', err);
    }
  };

  const unreadCount = notifications.filter(n => !n.is_read).length;

  const buttonClasses = tone === 'dark'
    ? 'relative px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/20 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer'
    : 'relative px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-deepnavy border border-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer';

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) loadNotifications();
        }}
        className={buttonClasses}
        title="View personal notifications"
        aria-label="Notifications"
      >
        <span>🔔</span>
        <span className="hidden sm:inline">Alerts</span>
        {unreadCount > 0 && (
          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-4 top-20 sm:inset-auto sm:right-0 sm:mt-2 w-auto sm:w-96 max-w-sm sm:max-w-none mx-auto sm:mx-0 bg-white rounded-2xl shadow-2xl border border-slate-200 z-50 overflow-hidden text-left text-maintext animate-fade-in">
          <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-xs uppercase tracking-wider text-deepnavy">
                Notifications ({notifications.length})
              </h3>
              <p className="text-[10px] text-mutedtext">
                {unreadCount > 0 ? `${unreadCount} unread update(s)` : 'All caught up'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="text-[11px] font-bold text-civicblue hover:underline cursor-pointer"
                >
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-xs font-bold px-1"
                aria-label="Close notifications"
              >
                ✕
              </button>
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {loading && notifications.length === 0 ? (
              <div className="p-6 text-center text-xs text-mutedtext">Loading notifications...</div>
            ) : notifications.length === 0 ? (
              <div className="p-8 text-center text-xs text-mutedtext">
                No notifications for your account yet.
              </div>
            ) : (
              notifications.slice(0, 15).map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => markSingleRead(n)}
                  className={`w-full text-left p-3.5 hover:bg-blue-50/40 transition-colors flex flex-col gap-1 cursor-pointer ${
                    !n.is_read ? 'bg-blue-50/50 border-l-4 border-l-civicblue' : 'bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-bold text-xs ${
                      n.type === 'ALERT' || n.type === 'WARNING' ? 'text-rose-700' :
                      n.type === 'SUCCESS' ? 'text-emerald-700' :
                      'text-deepnavy'
                    }`}>
                      {n.title}
                    </span>
                    {!n.is_read && (
                      <span className="w-2 h-2 rounded-full bg-civicblue flex-shrink-0" title="Unread" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">{n.message}</p>
                  <div className="text-[10px] text-slate-400 flex justify-between items-center pt-0.5">
                    <span>{new Date(n.created_at).toLocaleString('en-IN')}</span>
                    {onNotificationClick && n.complaint_id && (
                      <span className="text-civicblue font-semibold">View ticket →</span>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
