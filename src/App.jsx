import { useState, useEffect, useCallback } from "react";
import {
  BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from "recharts";

// ─── FLASK API URL ────────────────────────────────────────────────────────────
const FLASK_URL = "http://localhost:5000";

// ─── MOCK DATA (fallback if Flask server is offline) ─────────────────────────
const INITIAL_WORKERS = [
  { id: "EMP001", name: "Youssef Ben Ali",    role: "Software Engineer",  joinDate: "2022-03-15", photo: null },
  { id: "EMP002", name: "Mariem Trabelsi",    role: "Product Designer",   joinDate: "2021-07-01", photo: null },
  { id: "EMP003", name: "Karim Mansouri",     role: "DevOps Engineer",    joinDate: "2023-01-10", photo: null },
  { id: "EMP004", name: "Sana Bouazizi",      role: "QA Engineer",        joinDate: "2020-11-22", photo: null },
  { id: "EMP005", name: "Ahmed Gharbi",       role: "Backend Developer",  joinDate: "2022-09-05", photo: null },
  { id: "EMP006", name: "Nour Khelifi",       role: "Frontend Developer", joinDate: "2023-06-18", photo: null },
];

const TODAY_PRESENT = ["EMP001", "EMP002", "EMP004", "EMP006"];

function generateHistory(workerId, days = 30) {
  const seed = workerId.charCodeAt(workerId.length - 1);
  const history = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const dayOfWeek = d.getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const rand = ((seed * (i + 7)) % 10) / 10;
    history.push({
      date: d.toISOString().slice(0, 10),
      label: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      present: isWeekend ? 0 : rand > 0.18 ? 1 : 0,
    });
  }
  return history;
}

// ─── API (real Flask + mock fallback) ────────────────────────────────────────
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

let workersDB = [...INITIAL_WORKERS];
let presentToday = [...TODAY_PRESENT];

const api = {
  getWorkers: async () => {
    await delay(200);
    return [...workersDB];
  },

  // Tries Flask first, falls back to mock
  getAttendance: async () => {
    try {
      const res = await fetch(`${FLASK_URL}/attendance`, { signal: AbortSignal.timeout(2000) });
      if (!res.ok) throw new Error();
      return await res.json();
    } catch {
      return [...presentToday];
    }
  },

  addWorker: async (w) => {
    await delay(400);
    workersDB = [...workersDB, w];
    return w;
  },

  removeWorker: async (id) => {
    await delay(400);
    workersDB = workersDB.filter(w => w.id !== id);
    presentToday = presentToday.filter(p => p !== id);
  },

  // Mark present manually from UI (also hits Flask if available)
  markPresent: async (workerId) => {
    try {
      await fetch(`${FLASK_URL}/attendance/mark`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ worker_id: workerId }),
        signal: AbortSignal.timeout(2000),
      });
    } catch {
      // Flask offline — update mock
      if (!presentToday.includes(workerId)) {
        presentToday = [...presentToday, workerId];
      }
    }
  },

  // Mark absent manually from UI
  markAbsent: async (workerId) => {
    try {
      await fetch(`${FLASK_URL}/attendance/remove`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ worker_id: workerId }),
        signal: AbortSignal.timeout(2000),
      });
    } catch {
      presentToday = presentToday.filter(p => p !== workerId);
    }
  },

  getProfile: async (id) => {
    await delay(300);
    const w = workersDB.find(w => w.id === id);
    const history = generateHistory(id, 30);
    const present30 = history.filter(d => d.present).length;
    const workdays = history.filter(d => {
      const day = new Date(d.date).getDay();
      return day !== 0 && day !== 6;
    }).length;
    return { ...w, history, present30, attendanceRate: Math.round((present30 / workdays) * 100) };
  },
};

// ─── HELPERS ──────────────────────────────────────────────────────────────────
function getInitials(name) {
  return name.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase();
}

function Avatar({ worker, size = 40 }) {
  const colors = ["#3b82f6","#8b5cf6","#ec4899","#f59e0b","#10b981","#06b6d4"];
  const idx = worker.id.charCodeAt(worker.id.length - 1) % colors.length;
  const bg = colors[idx];
  if (worker.photo) {
    return <img src={worker.photo} alt={worker.name} style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover" }} />;
  }
  return (
    <div style={{
      width: size, height: size, borderRadius: "50%", background: bg,
      display: "flex", alignItems: "center", justifyContent: "center",
      color: "#fff", fontWeight: 700, fontSize: size * 0.36,
      flexShrink: 0, letterSpacing: "0.05em"
    }}>
      {getInitials(worker.name)}
    </div>
  );
}

// ─── TOAST ────────────────────────────────────────────────────────────────────
function Toast({ toasts, remove }) {
  return (
    <div style={{ position: "fixed", bottom: 24, right: 24, zIndex: 9999, display: "flex", flexDirection: "column", gap: 8 }}>
      {toasts.map(t => (
        <div key={t.id} onClick={() => remove(t.id)} style={{
          padding: "12px 18px", borderRadius: 10, cursor: "pointer",
          background: t.type === "error" ? "#ef4444" : t.type === "success" ? "#10b981" : "#3b82f6",
          color: "#fff", fontWeight: 500, fontSize: 14, boxShadow: "0 4px 20px rgba(0,0,0,0.25)",
          animation: "slideIn 0.25s ease", maxWidth: 300
        }}>
          {t.message}
        </div>
      ))}
    </div>
  );
}

function useToast() {
  const [toasts, setToasts] = useState([]);
  const add = useCallback((message, type = "info") => {
    const id = Date.now();
    setToasts(p => [...p, { id, message, type }]);
    setTimeout(() => setToasts(p => p.filter(t => t.id !== id)), 3500);
  }, []);
  const remove = useCallback((id) => setToasts(p => p.filter(t => t.id !== id)), []);
  return { toasts, add, remove };
}

// ─── CONFIRM DIALOG ───────────────────────────────────────────────────────────
function ConfirmDialog({ worker, onConfirm, onCancel }) {
  return (
    <div style={{
      position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 1000,
      display: "flex", alignItems: "center", justifyContent: "center", padding: 16
    }}>
      <div style={{
        background: "#1e2433", border: "1px solid #2d3548", borderRadius: 16,
        padding: 32, maxWidth: 400, width: "100%", boxShadow: "0 24px 80px rgba(0,0,0,0.5)"
      }}>
        <div style={{ fontSize: 40, textAlign: "center", marginBottom: 16 }}>⚠️</div>
        <h3 style={{ color: "#f1f5f9", textAlign: "center", margin: "0 0 8px", fontSize: 18, fontFamily: "'Sora', sans-serif" }}>
          Remove Worker
        </h3>
        <p style={{ color: "#94a3b8", textAlign: "center", margin: "0 0 28px", fontSize: 14, lineHeight: 1.6 }}>
          Are you sure you want to remove <strong style={{ color: "#f1f5f9" }}>{worker.name}</strong>? This action cannot be undone.
        </p>
        <div style={{ display: "flex", gap: 12 }}>
          <button onClick={onCancel} style={{
            flex: 1, padding: "10px 0", borderRadius: 10, border: "1px solid #2d3548",
            background: "transparent", color: "#94a3b8", cursor: "pointer", fontSize: 14, fontWeight: 600
          }}>Cancel</button>
          <button onClick={onConfirm} style={{
            flex: 1, padding: "10px 0", borderRadius: 10, border: "none",
            background: "#ef4444", color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 700
          }}>Remove</button>
        </div>
      </div>
    </div>
  );
}

// ─── ADD WORKER MODAL ─────────────────────────────────────────────────────────
function AddWorkerModal({ onAdd, onClose, toast }) {
  const [form, setForm] = useState({ name: "", role: "", photo: null });
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState(null);

  const handlePhoto = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => { setPreview(ev.target.result); setForm(f => ({ ...f, photo: ev.target.result })); };
    reader.readAsDataURL(file);
  };

  const submit = async () => {
    if (!form.name.trim() || !form.role.trim()) { toast("Please fill in all fields", "error"); return; }
    setLoading(true);
    const newWorker = {
      id: "EMP" + String(Date.now()).slice(-4),
      name: form.name.trim(),
      role: form.role.trim(),
      joinDate: new Date().toISOString().slice(0, 10),
      photo: form.photo,
    };
    await onAdd(newWorker);
    setLoading(false);
    onClose();
  };

  return (
    <div style={{
      position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 1000,
      display: "flex", alignItems: "center", justifyContent: "center", padding: 16
    }}>
      <div style={{
        background: "#1e2433", border: "1px solid #2d3548", borderRadius: 20,
        padding: 32, maxWidth: 440, width: "100%", boxShadow: "0 24px 80px rgba(0,0,0,0.5)"
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
          <h3 style={{ color: "#f1f5f9", margin: 0, fontSize: 18, fontFamily: "'Sora', sans-serif" }}>Add New Worker</h3>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: 20 }}>✕</button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginBottom: 24, gap: 10 }}>
          <div style={{
            width: 80, height: 80, borderRadius: "50%", border: "2px dashed #2d3548",
            overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center",
            background: "#151a28", cursor: "pointer", position: "relative"
          }}>
            {preview
              ? <img src={preview} alt="preview" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              : <span style={{ fontSize: 28 }}>📷</span>
            }
          </div>
          <label style={{
            padding: "6px 14px", borderRadius: 8, border: "1px solid #2d3548",
            color: "#94a3b8", fontSize: 12, cursor: "pointer", fontWeight: 600
          }}>
            Upload Photo <input type="file" accept="image/*" style={{ display: "none" }} onChange={handlePhoto} />
          </label>
        </div>

        {["name", "role"].map(field => (
          <div key={field} style={{ marginBottom: 16 }}>
            <label style={{ display: "block", color: "#64748b", fontSize: 12, fontWeight: 700, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.08em" }}>
              {field === "name" ? "Full Name" : "Role / Position"}
            </label>
            <input
              value={form[field]}
              onChange={e => setForm(f => ({ ...f, [field]: e.target.value }))}
              placeholder={field === "name" ? "e.g. Ahmed Ben Salem" : "e.g. Backend Developer"}
              style={{
                width: "100%", padding: "10px 14px", borderRadius: 10, boxSizing: "border-box",
                background: "#151a28", border: "1px solid #2d3548", color: "#f1f5f9",
                fontSize: 14, outline: "none"
              }}
            />
          </div>
        ))}

        <button onClick={submit} disabled={loading} style={{
          width: "100%", padding: "12px 0", borderRadius: 12, border: "none",
          background: loading ? "#334155" : "linear-gradient(135deg,#3b82f6,#8b5cf6)",
          color: "#fff", fontWeight: 700, fontSize: 15, cursor: loading ? "not-allowed" : "pointer", marginTop: 8
        }}>
          {loading ? "Adding..." : "Add Worker"}
        </button>
      </div>
    </div>
  );
}

// ─── PROFILE VIEW ─────────────────────────────────────────────────────────────
function ProfileView({ workerId, onBack }) {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState(30);

  useEffect(() => {
    setLoading(true);
    api.getProfile(workerId).then(p => { setProfile(p); setLoading(false); });
  }, [workerId]);

  if (loading) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 400 }}>
      <div style={{ color: "#64748b", fontSize: 15 }}>Loading profile…</div>
    </div>
  );

  const filtered = profile.history.slice(-range);
  const chartData = filtered.map(d => ({
    name: d.label,
    Present: d.present,
    Absent: d.present ? 0 : 1,
  }));

  return (
    <div style={{ animation: "fadeIn 0.3s ease" }}>
      <button onClick={onBack} style={{
        display: "flex", alignItems: "center", gap: 8, background: "none",
        border: "1px solid #2d3548", borderRadius: 10, color: "#94a3b8",
        padding: "8px 16px", cursor: "pointer", marginBottom: 28, fontSize: 14, fontWeight: 600
      }}>← Back</button>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 20, marginBottom: 24 }}>
        <div style={{
          background: "#1e2433", border: "1px solid #2d3548", borderRadius: 20,
          padding: 28, display: "flex", flexDirection: "column", alignItems: "center", gap: 14
        }}>
          <Avatar worker={profile} size={80} />
          <div style={{ textAlign: "center" }}>
            <div style={{ color: "#f1f5f9", fontWeight: 700, fontSize: 18, fontFamily: "'Sora',sans-serif" }}>{profile.name}</div>
            <div style={{ color: "#3b82f6", fontSize: 13, fontWeight: 600, marginTop: 4 }}>{profile.role}</div>
          </div>
          {[
            ["Employee ID", profile.id],
            ["Joined", new Date(profile.joinDate).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })],
          ].map(([label, value]) => (
            <div key={label} style={{ width: "100%", background: "#151a28", borderRadius: 10, padding: "10px 14px" }}>
              <div style={{ color: "#64748b", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em" }}>{label}</div>
              <div style={{ color: "#f1f5f9", fontSize: 14, marginTop: 3, fontWeight: 600 }}>{value}</div>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            {[
              { label: "Days Present (30d)", value: profile.present30, color: "#10b981", icon: "✓" },
              { label: "Attendance Rate", value: profile.attendanceRate + "%", color: "#3b82f6", icon: "%" },
              { label: "Days Absent (30d)", value: 30 - profile.present30, color: "#ef4444", icon: "✗" },
              { label: "Workdays (30d)", value: profile.history.filter(d => new Date(d.date).getDay() % 6 !== 0).length, color: "#8b5cf6", icon: "📅" },
            ].map(({ label, value, color, icon }) => (
              <div key={label} style={{
                background: "#1e2433", border: "1px solid #2d3548", borderRadius: 16, padding: 20,
                display: "flex", alignItems: "center", gap: 14
              }}>
                <div style={{ width: 44, height: 44, borderRadius: 12, background: color + "22", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, color, fontWeight: 900 }}>
                  {icon}
                </div>
                <div>
                  <div style={{ color: "#64748b", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</div>
                  <div style={{ color, fontSize: 24, fontWeight: 800, fontFamily: "'Sora',sans-serif" }}>{value}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div style={{ background: "#1e2433", border: "1px solid #2d3548", borderRadius: 20, padding: 28 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
          <div style={{ color: "#f1f5f9", fontWeight: 700, fontSize: 16, fontFamily: "'Sora',sans-serif" }}>Attendance History</div>
          <div style={{ display: "flex", gap: 8 }}>
            {[7, 14, 30].map(r => (
              <button key={r} onClick={() => setRange(r)} style={{
                padding: "6px 14px", borderRadius: 8, border: "none", cursor: "pointer", fontSize: 13, fontWeight: 600,
                background: range === r ? "linear-gradient(135deg,#3b82f6,#8b5cf6)" : "#151a28",
                color: range === r ? "#fff" : "#64748b"
              }}>
                {r}d
              </button>
            ))}
          </div>
        </div>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={chartData} barSize={range > 14 ? 6 : 12} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#2d3548" vertical={false} />
            <XAxis dataKey="name" tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} axisLine={false}
              interval={range === 30 ? 6 : range === 14 ? 2 : 0} />
            <YAxis tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} axisLine={false} />
            <Tooltip contentStyle={{ background: "#1e2433", border: "1px solid #2d3548", borderRadius: 10, color: "#f1f5f9" }}
              cursor={{ fill: "rgba(255,255,255,0.03)" }} />
            <Legend wrapperStyle={{ color: "#94a3b8", fontSize: 13 }} />
            <Bar dataKey="Present" fill="#10b981" radius={[4, 4, 0, 0]} />
            <Bar dataKey="Absent"  fill="#ef444466" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ─── WORKER CARD ──────────────────────────────────────────────────────────────
function WorkerCard({ worker, isPresent, onView, onRemove, onToggleStatus, view }) {
  const [toggling, setToggling] = useState(false);

  const handleToggle = async (e) => {
    e.stopPropagation();
    setToggling(true);
    await onToggleStatus(worker.id, isPresent);
    setToggling(false);
  };

  if (view === "list") {
    return (
      <div style={{
        background: "#1e2433", border: "1px solid #2d3548", borderRadius: 14,
        padding: "14px 18px", display: "flex", alignItems: "center", gap: 14,
        transition: "border-color 0.2s",
      }}
        onMouseEnter={e => e.currentTarget.style.borderColor = "#3b82f680"}
        onMouseLeave={e => e.currentTarget.style.borderColor = "#2d3548"}
      >
        <Avatar worker={worker} size={42} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ color: "#f1f5f9", fontWeight: 700, fontSize: 15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{worker.name}</div>
          <div style={{ color: "#64748b", fontSize: 13 }}>{worker.role}</div>
        </div>

        {/* Status toggle button */}
        <button onClick={handleToggle} disabled={toggling} style={{
          display: "flex", alignItems: "center", gap: 6, padding: "5px 14px",
          borderRadius: 20, border: "none", cursor: toggling ? "not-allowed" : "pointer",
          background: isPresent ? "#10b98122" : "#ef444422",
          color: isPresent ? "#10b981" : "#ef4444",
          fontSize: 13, fontWeight: 700, flexShrink: 0, transition: "all 0.2s"
        }}>
          {toggling ? "…" : isPresent ? "✓ Present" : "✗ Absent"}
        </button>

        <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
          <button onClick={() => onView(worker.id)} style={{
            padding: "6px 14px", borderRadius: 8, border: "1px solid #2d3548",
            background: "none", color: "#94a3b8", cursor: "pointer", fontSize: 13, fontWeight: 600
          }}>Profile</button>
          <button onClick={() => onRemove(worker)} style={{
            padding: "6px 12px", borderRadius: 8, border: "none",
            background: "#ef444422", color: "#ef4444", cursor: "pointer", fontSize: 14
          }}>✕</button>
        </div>
      </div>
    );
  }

  return (
    <div style={{
      background: "#1e2433", border: "1px solid #2d3548", borderRadius: 18, padding: 22,
      display: "flex", flexDirection: "column", alignItems: "center", gap: 14,
      transition: "all 0.2s", position: "relative"
    }}
      onMouseEnter={e => { e.currentTarget.style.borderColor = "#3b82f680"; e.currentTarget.style.transform = "translateY(-2px)"; }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = "#2d3548"; e.currentTarget.style.transform = "none"; }}
    >
      <button onClick={() => onRemove(worker)} style={{
        position: "absolute", top: 12, right: 12, width: 28, height: 28, borderRadius: "50%",
        border: "none", background: "#ef444422", color: "#ef4444", cursor: "pointer", fontSize: 14,
        display: "flex", alignItems: "center", justifyContent: "center"
      }}>✕</button>
      <Avatar worker={worker} size={60} />
      <div style={{ textAlign: "center" }}>
        <div style={{ color: "#f1f5f9", fontWeight: 700, fontSize: 15 }}>{worker.name}</div>
        <div style={{ color: "#64748b", fontSize: 12, marginTop: 3 }}>{worker.role}</div>
        <div style={{ color: "#475569", fontSize: 11, marginTop: 2 }}>{worker.id}</div>
      </div>

      {/* Clickable status badge — click to toggle */}
      <button onClick={handleToggle} disabled={toggling} title="Click to toggle attendance" style={{
        display: "flex", alignItems: "center", gap: 6, padding: "5px 14px",
        borderRadius: 20, border: "none", cursor: toggling ? "not-allowed" : "pointer",
        background: isPresent ? "#10b98122" : "#ef444422",
        color: isPresent ? "#10b981" : "#ef4444",
        fontSize: 13, fontWeight: 700, transition: "all 0.2s"
      }}>
        {toggling ? "…" : isPresent ? "✓ Present" : "✗ Absent"}
      </button>

      <button onClick={() => onView(worker.id)} style={{
        width: "100%", padding: "8px 0", borderRadius: 10, border: "1px solid #2d3548",
        background: "none", color: "#94a3b8", cursor: "pointer", fontSize: 13, fontWeight: 700,
        transition: "all 0.15s"
      }}
        onMouseEnter={e => { e.currentTarget.style.background = "#3b82f622"; e.currentTarget.style.color = "#3b82f6"; e.currentTarget.style.borderColor = "#3b82f655"; }}
        onMouseLeave={e => { e.currentTarget.style.background = "none"; e.currentTarget.style.color = "#94a3b8"; e.currentTarget.style.borderColor = "#2d3548"; }}
      >
        View Profile →
      </button>
    </div>
  );
}

// ─── MAIN APP ─────────────────────────────────────────────────────────────────
export default function App() {
  const [workers, setWorkers]       = useState([]);
  const [present, setPresent]       = useState([]);
  const [loading, setLoading]       = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [flaskOnline, setFlaskOnline] = useState(false);
  const [view, setView]             = useState("grid");
  const [search, setSearch]         = useState("");
  const [showAdd, setShowAdd]       = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(null);
  const [selectedWorker, setSelectedWorker] = useState(null);
  const { toasts, add: toast, remove: removeToast } = useToast();

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true); else setRefreshing(true);
    try {
      const [ws, ps] = await Promise.all([api.getWorkers(), api.getAttendance()]);
      setWorkers(ws);
      setPresent(ps);
      // Check if Flask responded (not mock fallback)
      try {
        const check = await fetch(`${FLASK_URL}/attendance`, { signal: AbortSignal.timeout(1500) });
        setFlaskOnline(check.ok);
      } catch {
        setFlaskOnline(false);
      }
    } catch {
      toast("Failed to load data", "error");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Auto-refresh every 5 seconds to pick up face scan updates
  useEffect(() => {
    loadData();
    const interval = setInterval(() => loadData(true), 5000);
    return () => clearInterval(interval);
  }, [loadData]);

  const handleAdd = async (worker) => {
    await api.addWorker(worker);
    await loadData(true);
    toast(`${worker.name} added successfully`, "success");
  };

  const handleRemoveConfirm = async () => {
    if (!confirmRemove) return;
    await api.removeWorker(confirmRemove.id);
    await loadData(true);
    toast(`${confirmRemove.name} removed`, "info");
    setConfirmRemove(null);
  };

  // Toggle attendance status manually or via face scan
  const handleToggleStatus = async (workerId, currentlyPresent) => {
    if (currentlyPresent) {
      await api.markAbsent(workerId);
      setPresent(p => p.filter(id => id !== workerId));
      toast("Marked as absent", "info");
    } else {
      await api.markPresent(workerId);
      setPresent(p => [...p, workerId]);
      toast("Marked as present ✓", "success");
    }
  };

  const filtered = workers.filter(w =>
    w.name.toLowerCase().includes(search.toLowerCase()) ||
    w.role.toLowerCase().includes(search.toLowerCase()) ||
    w.id.toLowerCase().includes(search.toLowerCase())
  );

  const presentCount = workers.filter(w => present.includes(w.id)).length;

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Sora:wght@400;600;700;800&family=DM+Sans:wght@400;500;600&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #0f1420; font-family: 'DM Sans', sans-serif; color: #f1f5f9; }
        input::placeholder { color: #475569; }
        input:focus { outline: 2px solid #3b82f640 !important; border-color: #3b82f680 !important; }
        ::-webkit-scrollbar { width: 6px; }
        ::-webkit-scrollbar-track { background: #151a28; }
        ::-webkit-scrollbar-thumb { background: #2d3548; border-radius: 3px; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
        @keyframes slideIn { from { opacity: 0; transform: translateX(20px); } to { opacity: 1; transform: none; } }
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.4} }
      `}</style>

      <div style={{ minHeight: "100vh", background: "#0f1420" }}>
        {/* Header */}
        <div style={{
          background: "#151a28", borderBottom: "1px solid #1e2a3a",
          padding: "0 24px", position: "sticky", top: 0, zIndex: 100
        }}>
          <div style={{ maxWidth: 1200, margin: "0 auto", display: "flex", alignItems: "center", height: 64, gap: 16 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{
                width: 36, height: 36, borderRadius: 10,
                background: "linear-gradient(135deg,#3b82f6,#8b5cf6)",
                display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18
              }}>👁</div>
              <div>
                <div style={{ fontFamily: "'Sora',sans-serif", fontWeight: 800, fontSize: 16, letterSpacing: "-0.02em", color: "#f1f5f9" }}>
                  FaceAttend
                </div>
                <div style={{ fontSize: 11, color: "#475569", fontWeight: 500 }}>CV Attendance System</div>
              </div>
            </div>

            {/* Flask status indicator */}
            <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "4px 12px", borderRadius: 20, background: flaskOnline ? "#10b98118" : "#ef444418", border: `1px solid ${flaskOnline ? "#10b98140" : "#ef444440"}` }}>
              <div style={{
                width: 7, height: 7, borderRadius: "50%",
                background: flaskOnline ? "#10b981" : "#ef4444",
                animation: flaskOnline ? "pulse 2s infinite" : "none"
              }} />
              <span style={{ fontSize: 11, fontWeight: 700, color: flaskOnline ? "#10b981" : "#ef4444" }}>
                {flaskOnline ? "AI Scanner Online" : "AI Scanner Offline"}
              </span>
            </div>

            <div style={{ flex: 1 }} />
            <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
              <div style={{ display: "flex", gap: 10 }}>
                <div style={{ textAlign: "center" }}>
                  <div style={{ color: "#10b981", fontWeight: 800, fontSize: 18, fontFamily: "'Sora',sans-serif", lineHeight: 1 }}>{presentCount}</div>
                  <div style={{ color: "#64748b", fontSize: 10, fontWeight: 700, textTransform: "uppercase" }}>Present</div>
                </div>
                <div style={{ width: 1, background: "#1e2a3a" }} />
                <div style={{ textAlign: "center" }}>
                  <div style={{ color: "#ef4444", fontWeight: 800, fontSize: 18, fontFamily: "'Sora',sans-serif", lineHeight: 1 }}>{workers.length - presentCount}</div>
                  <div style={{ color: "#64748b", fontSize: 10, fontWeight: 700, textTransform: "uppercase" }}>Absent</div>
                </div>
              </div>
              <div style={{ width: 1, background: "#1e2a3a", height: 32 }} />
              <div style={{ fontSize: 13, color: "#64748b" }}>
                {new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
              </div>
            </div>
          </div>
        </div>

        <div style={{ maxWidth: 1200, margin: "0 auto", padding: "28px 24px" }}>
          {selectedWorker ? (
            <ProfileView workerId={selectedWorker} onBack={() => setSelectedWorker(null)} />
          ) : (
            <>
              {/* Controls bar */}
              <div style={{ display: "flex", gap: 12, marginBottom: 24, flexWrap: "wrap", alignItems: "center" }}>
                <div style={{ position: "relative", flex: 1, minWidth: 200 }}>
                  <span style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "#475569", fontSize: 16 }}>🔍</span>
                  <input
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Search workers by name, role or ID…"
                    style={{
                      width: "100%", padding: "10px 14px 10px 40px", borderRadius: 12,
                      background: "#1e2433", border: "1px solid #2d3548",
                      color: "#f1f5f9", fontSize: 14
                    }}
                  />
                </div>

                <div style={{ display: "flex", gap: 4, background: "#1e2433", border: "1px solid #2d3548", borderRadius: 10, padding: 3 }}>
                  {["grid", "list"].map(v => (
                    <button key={v} onClick={() => setView(v)} style={{
                      padding: "6px 14px", borderRadius: 8, border: "none", cursor: "pointer",
                      background: view === v ? "#2d3548" : "none",
                      color: view === v ? "#f1f5f9" : "#64748b", fontSize: 13, fontWeight: 600
                    }}>
                      {v === "grid" ? "⊞ Grid" : "☰ List"}
                    </button>
                  ))}
                </div>

                <button onClick={() => loadData(true)} disabled={refreshing} style={{
                  padding: "10px 16px", borderRadius: 12, border: "1px solid #2d3548",
                  background: "none", color: "#94a3b8", cursor: "pointer", fontSize: 14, fontWeight: 600,
                  display: "flex", alignItems: "center", gap: 6
                }}>
                  <span style={refreshing ? { display: "inline-block", animation: "spin 0.8s linear infinite" } : {}}>↻</span>
                  {refreshing ? "Refreshing…" : "Refresh"}
                </button>

                <button onClick={() => setShowAdd(true)} style={{
                  padding: "10px 20px", borderRadius: 12, border: "none",
                  background: "linear-gradient(135deg,#3b82f6,#8b5cf6)",
                  color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 700,
                  display: "flex", alignItems: "center", gap: 8
                }}>
                  + Add Worker
                </button>
              </div>

              {/* Stats strip */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 14, marginBottom: 24 }}>
                {[
                  { label: "Total Workers", value: workers.length, color: "#3b82f6", bg: "#3b82f611" },
                  { label: "Present Today", value: presentCount, color: "#10b981", bg: "#10b98111" },
                  { label: "Absent Today",  value: workers.length - presentCount, color: "#ef4444", bg: "#ef444411" },
                ].map(({ label, value, color, bg }) => (
                  <div key={label} style={{ background: bg, border: `1px solid ${color}33`, borderRadius: 14, padding: "16px 20px" }}>
                    <div style={{ color: "#64748b", fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</div>
                    <div style={{ color, fontSize: 28, fontWeight: 800, fontFamily: "'Sora',sans-serif", lineHeight: 1.2, marginTop: 4 }}>{value}</div>
                  </div>
                ))}
              </div>

              {/* Hint bar */}
              <div style={{ background: "#1e2433", border: "1px solid #2d3548", borderRadius: 10, padding: "10px 16px", marginBottom: 20, display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 14 }}>💡</span>
                <span style={{ color: "#64748b", fontSize: 13 }}>
                  Click on a worker's <strong style={{ color: "#94a3b8" }}>Present / Absent</strong> badge to manually toggle their status. When the AI scanner is online, status updates automatically every 5 seconds.
                </span>
              </div>

              {/* Worker list/grid */}
              {loading ? (
                <div style={{ display: "flex", justifyContent: "center", padding: 80 }}>
                  <div style={{ width: 36, height: 36, borderRadius: "50%", border: "3px solid #2d3548", borderTopColor: "#3b82f6", animation: "spin 0.8s linear infinite" }} />
                </div>
              ) : filtered.length === 0 ? (
                <div style={{ textAlign: "center", padding: 80, color: "#475569" }}>
                  <div style={{ fontSize: 40, marginBottom: 12 }}>👤</div>
                  <div style={{ fontSize: 16, fontWeight: 600 }}>No workers found</div>
                  <div style={{ fontSize: 14, marginTop: 6 }}>Try a different search or add a new worker</div>
                </div>
              ) : (
                <div style={view === "grid" ? {
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
                  gap: 16, animation: "fadeIn 0.3s ease"
                } : {
                  display: "flex", flexDirection: "column", gap: 10, animation: "fadeIn 0.3s ease"
                }}>
                  {filtered.map(worker => (
                    <WorkerCard
                      key={worker.id}
                      worker={worker}
                      isPresent={present.includes(worker.id)}
                      onView={setSelectedWorker}
                      onRemove={setConfirmRemove}
                      onToggleStatus={handleToggleStatus}
                      view={view}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {showAdd && <AddWorkerModal onAdd={handleAdd} onClose={() => setShowAdd(false)} toast={toast} />}
      {confirmRemove && (
        <ConfirmDialog worker={confirmRemove} onConfirm={handleRemoveConfirm} onCancel={() => setConfirmRemove(null)} />
      )}
      <Toast toasts={toasts} remove={removeToast} />
    </>
  );
}