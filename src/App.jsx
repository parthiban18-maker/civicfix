import React, { useState, useEffect } from 'react';

const API_BASE = 'http://localhost:5000/api';

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const [user, setUser] = useState(JSON.parse(localStorage.getItem('user') || 'null'));

  // Auth Form State
  const [isRegister, setIsRegister] = useState(false);
  const [authData, setAuthData] = useState({ name: '', email: '', password: '', role: 'CITIZEN' });

  const handleAuth = async (e) => {
    e.preventDefault();
    const endpoint = isRegister ? '/auth/register' : '/auth/login';
    const res = await fetch(`${API_BASE}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(authData)
    });
    const data = await res.json();
    if (res.ok) {
      setToken(data.token);
      setUser(data.user);
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
    } else {
      alert(data.error);
    }
  };

  const logout = () => {
    setToken('');
    setUser(null);
    localStorage.clear();
  };

  return (
    <div className="min-h-screen">
      <header className="bg-blue-600 text-white p-4 shadow flex justify-between items-center">
        <h1 className="text-xl font-bold tracking-wide">CivicFix — Work Management</h1>
        {token && (
          <div className="flex items-center gap-4">
            <span className="text-sm bg-blue-700 px-3 py-1 rounded">
              {user.name} ({user.role})
            </span>
            <button onClick={logout} className="bg-red-500 hover:bg-red-600 px-3 py-1 rounded text-sm">
              Logout
            </button>
          </div>
        )}
      </header>

      <main className="max-w-5xl mx-auto p-4">
        {!token ? (
          <div className="max-w-md mx-auto mt-10 bg-white p-6 rounded shadow border">
            <h2 className="text-xl font-bold mb-4">{isRegister ? 'Register' : 'Login'}</h2>
            <form onSubmit={handleAuth} className="space-y-3">
              {isRegister && (
                <div>
                  <label className="block text-sm">Full Name</label>
                  <input
                    type="text"
                    required
                    className="w-full border p-2 rounded"
                    value={authData.name}
                    onChange={(e) => setAuthData({ ...authData, name: e.target.value })}
                  />
                </div>
              )}
              <div>
                <label className="block text-sm">Email</label>
                <input
                  type="email"
                  required
                  className="w-full border p-2 rounded"
                  value={authData.email}
                  onChange={(e) => setAuthData({ ...authData, email: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-sm">Password</label>
                <input
                  type="password"
                  required
                  className="w-full border p-2 rounded"
                  value={authData.password}
                  onChange={(e) => setAuthData({ ...authData, password: e.target.value })}
                />
              </div>
              {isRegister && (
                <div>
                  <label className="block text-sm">Role</label>
                  <select
                    className="w-full border p-2 rounded"
                    value={authData.role}
                    onChange={(e) => setAuthData({ ...authData, role: e.target.value })}
                  >
                    <option value="CITIZEN">Citizen</option>
                    <option value="WORKER">Field Worker</option>
                  </select>
                </div>
              )}
              <button type="submit" className="w-full bg-blue-600 text-white p-2 rounded font-medium">
                {isRegister ? 'Sign Up' : 'Log In'}
              </button>
            </form>
            <button
              onClick={() => setIsRegister(!isRegister)}
              className="mt-4 text-xs text-blue-600 underline block text-center w-full"
            >
              {isRegister ? 'Already have an account? Login' : 'Need an account? Register'}
            </button>
            <div className="mt-4 text-xs bg-gray-100 p-2 rounded border">
              <strong>Pre-seeded Logins:</strong>
              <div>Admin: <code>admin@civicfix.com</code> / <code>password123</code></div>
              <div>Worker: <code>worker@civicfix.com</code> / <code>password123</code></div>
            </div>
          </div>
        ) : (
          <div>
            {user.role === 'CITIZEN' && <CitizenView token={token} />}
            {user.role === 'ADMIN' && <AdminView token={token} />}
            {user.role === 'WORKER' && <WorkerView token={token} />}
          </div>
        )}
      </main>
    </div>
  );
}

// ---------------- CITIZEN COMPONENT ----------------
function CitizenView({ token }) {
  const [complaints, setComplaints] = useState([]);
  const [formData, setFormData] = useState({ title: '', category: 'Pothole', location: '', description: '' });
  const [photo, setPhoto] = useState(null);

  const fetchComplaints = async () => {
    const res = await fetch(`${API_BASE}/complaints/my`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await res.json();
    setComplaints(data);
  };

  useEffect(() => { fetchComplaints(); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const data = new FormData();
    data.append('title', formData.title);
    data.append('category', formData.category);
    data.append('location', formData.location);
    data.append('description', formData.description);
    if (photo) data.append('photo', photo);

    const res = await fetch(`${API_BASE}/complaints`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: data
    });
    if (res.ok) {
      setFormData({ title: '', category: 'Pothole', location: '', description: '' });
      setPhoto(null);
      fetchComplaints();
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <div className="bg-white p-5 rounded shadow border">
        <h3 className="font-bold text-lg mb-3">Report a Civic Problem</h3>
        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            type="text"
            placeholder="Issue summary (e.g., Pothole near Anna Nagar)"
            required
            className="w-full border p-2 rounded"
            value={formData.title}
            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
          />
          <select
            className="w-full border p-2 rounded"
            value={formData.category}
            onChange={(e) => setFormData({ ...formData, category: e.target.value })}
          >
            <option value="Pothole">Pothole</option>
            <option value="Streetlight">Broken Streetlight</option>
            <option value="Garbage">Garbage Accumulation</option>
            <option value="Water Leakage">Water Leakage</option>
          </select>
          <input
            type="text"
            placeholder="Location/Landmark"
            required
            className="w-full border p-2 rounded"
            value={formData.location}
            onChange={(e) => setFormData({ ...formData, location: e.target.value })}
          />
          <textarea
            placeholder="Description..."
            rows={2}
            className="w-full border p-2 rounded"
            value={formData.description}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          />
          <div>
            <label className="block text-xs text-gray-500 mb-1">Upload Photo</label>
            <input type="file" onChange={(e) => setPhoto(e.target.files[0])} />
          </div>
          <button type="submit" className="w-full bg-blue-600 text-white py-2 rounded font-medium">
            Submit Complaint
          </button>
        </form>
      </div>

      <div className="bg-white p-5 rounded shadow border">
        <h3 className="font-bold text-lg mb-3">My Complaints & Tracking</h3>
        <div className="space-y-3 overflow-y-auto max-h-[500px]">
          {complaints.map((c) => (
            <div key={c.id} className="border p-3 rounded">
              <div className="flex justify-between items-start">
                <span className="font-semibold text-sm">{c.title}</span>
                <span className={`text-xs px-2 py-1 rounded font-bold ${
                  c.status === 'RESOLVED' ? 'bg-green-100 text-green-700' :
                  c.status === 'IN_PROGRESS' ? 'bg-yellow-100 text-yellow-700' :
                  c.status === 'ASSIGNED' ? 'bg-purple-100 text-purple-700' : 'bg-gray-200'
                }`}>
                  {c.status}
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-1">📍 {c.location} | {c.category}</p>
              {c.photo_url && (
                <img src={c.photo_url} alt="Reported" className="w-full h-32 object-cover mt-2 rounded" />
              )}
              {c.status === 'RESOLVED' && c.proof_url && (
                <div className="mt-2 bg-green-50 p-2 rounded border border-green-200">
                  <span className="text-xs font-bold text-green-800">Resolution Proof:</span>
                  <img src={c.proof_url} alt="Fixed" className="w-full h-32 object-cover mt-1 rounded" />
                  {c.worker_notes && <p className="text-xs italic mt-1 text-gray-600">Note: {c.worker_notes}</p>}
                </div>
              )}
            </div>
          ))}
          {complaints.length === 0 && <p className="text-sm text-gray-400">No complaints registered yet.</p>}
        </div>
      </div>
    </div>
  );
}

// ---------------- ADMIN COMPONENT ----------------
function AdminView({ token }) {
  const [complaints, setComplaints] = useState([]);
  const [workers, setWorkers] = useState([]);
  const [selectedWorker, setSelectedWorker] = useState({});

  const loadData = async () => {
    const compRes = await fetch(`${API_BASE}/admin/complaints`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const workRes = await fetch(`${API_BASE}/admin/workers`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    setComplaints(await compRes.json());
    setWorkers(await workRes.json());
  };

  useEffect(() => { loadData(); }, []);

  const handleAssign = async (complaintId) => {
    const workerId = selectedWorker[complaintId];
    if (!workerId) return alert('Select a worker first');

    await fetch(`${API_BASE}/admin/assign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ complaint_id: complaintId, worker_id: workerId })
    });
    loadData();
  };

  return (
    <div className="bg-white p-5 rounded shadow border">
      <h3 className="font-bold text-lg mb-4">Admin Dashboard: Task Assignment</h3>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b bg-gray-100">
              <th className="p-2">ID</th>
              <th className="p-2">Title</th>
              <th className="p-2">Location</th>
              <th className="p-2">Status</th>
              <th className="p-2">Assigned To</th>
              <th className="p-2">Action</th>
            </tr>
          </thead>
          <tbody>
            {complaints.map((c) => (
              <tr key={c.id} className="border-b">
                <td className="p-2">{c.id}</td>
                <td className="p-2 font-medium">{c.title}</td>
                <td className="p-2">{c.location}</td>
                <td className="p-2">
                  <span className="text-xs px-2 py-1 rounded font-bold bg-gray-100">{c.status}</span>
                </td>
                <td className="p-2">{c.worker_name || 'Unassigned'}</td>
                <td className="p-2">
                  {c.status === 'PENDING' ? (
                    <div className="flex gap-2">
                      <select
                        className="border text-xs p-1 rounded"
                        onChange={(e) => setSelectedWorker({ ...selectedWorker, [c.id]: e.target.value })}
                        defaultValue=""
                      >
                        <option value="" disabled>Select Worker</option>
                        {workers.map((w) => (
                          <option key={w.id} value={w.id}>{w.name}</option>
                        ))}
                      </select>
                      <button
                        onClick={() => handleAssign(c.id)}
                        className="bg-blue-600 text-white text-xs px-2 py-1 rounded"
                      >
                        Assign
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs text-gray-400">Assigned</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------- WORKER COMPONENT ----------------
function WorkerView({ token }) {
  const [tasks, setTasks] = useState([]);
  const [proofFile, setProofFile] = useState({});
  const [notes, setNotes] = useState({});

  const loadTasks = async () => {
    const res = await fetch(`${API_BASE}/worker/tasks`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    setTasks(await res.json());
  };

  useEffect(() => { loadTasks(); }, []);

  const updateStatus = async (id, status) => {
    await fetch(`${API_BASE}/worker/tasks/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status })
    });
    loadTasks();
  };

  const handleResolve = async (id) => {
    if (!proofFile[id]) return alert('Upload proof of resolution');
    const data = new FormData();
    data.append('proof', proofFile[id]);
    data.append('notes', notes[id] || '');

    await fetch(`${API_BASE}/worker/tasks/${id}/resolve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: data
    });
    loadTasks();
  };

  return (
    <div className="bg-white p-5 rounded shadow border">
      <h3 className="font-bold text-lg mb-4">Assigned Work Queue</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {tasks.map((t) => (
          <div key={t.id} className="border p-4 rounded bg-gray-50 flex flex-col justify-between">
            <div>
              <div className="flex justify-between">
                <h4 className="font-bold">{t.title}</h4>
                <span className="text-xs font-bold uppercase">{t.status}</span>
              </div>
              <p className="text-sm mt-1 text-gray-600">{t.description}</p>
              <p className="text-xs text-gray-500 mt-2">📍 {t.location}</p>
              {t.photo_url && (
                <img src={t.photo_url} alt="Problem" className="h-32 w-full object-cover rounded mt-2" />
              )}
            </div>

            <div className="mt-4 border-t pt-3 space-y-2">
              {t.status === 'ASSIGNED' && (
                <button
                  onClick={() => updateStatus(t.id, 'IN_PROGRESS')}
                  className="w-full bg-yellow-500 text-white py-1 rounded text-sm font-semibold"
                >
                  Mark In Progress
                </button>
              )}
              {t.status === 'IN_PROGRESS' && (
                <div className="space-y-2">
                  <input
                    type="file"
                    className="text-xs"
                    onChange={(e) => setProofFile({ ...proofFile, [t.id]: e.target.files[0] })}
                  />
                  <input
                    type="text"
                    placeholder="Work details/notes..."
                    className="w-full border p-1 text-xs rounded"
                    onChange={(e) => setNotes({ ...notes, [t.id]: e.target.value })}
                  />
                  <button
                    onClick={() => handleResolve(t.id)}
                    className="w-full bg-green-600 text-white py-1 rounded text-sm font-semibold"
                  >
                    Upload Proof & Resolve
                  </button>
                </div>
              )}
              {t.status === 'RESOLVED' && (
                <span className="text-xs text-green-700 font-bold block text-center">✔ Ticket Closed</span>
              )}
            </div>
          </div>
        ))}
        {tasks.length === 0 && <p className="text-sm text-gray-400">No tasks assigned.</p>}
      </div>
    </div>
  );
}