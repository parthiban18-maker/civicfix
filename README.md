# CivicFix — Smart Civic Infrastructure Monitoring & Complaint Management Platform

> **Your City. Our Priority.**  
> *Better Infrastructure. Brighter Future.*

CivicFix is a full-stack civic infrastructure monitoring, incident reporting, workforce allocation, and resolution platform. It connects municipal administrators, field crews, and urban residents to deliver transparent, accountable infrastructure maintenance.

---

## 🏛️ Executive Summary & Key Highlights

- **Role-Based Web Portals:** Integrates public discovery, five dedicated role login portals (`Citizen`, `Department Admin`, `Field Worker`, `Super Admin`, and `Unified Operations Admin`), citizen self-registration, and tailored dashboards.
- **Authentic Persistence:** Backed by SQLite (`backend/civicfix.db`) with relational constraints, complaint timelines, deadline history, citizen/worker feedback, notifications, and audit logs.
- **Real-Time SLA Overdue Detection:** Uses server-side India Standard Time (IST) evaluation with a 30-second background monitor to detect breached deadlines, alert administrators, and update overdue metrics.
- **Chronological FCFS Queue:** First-Come-First-Served (`created_at ASC, id ASC`) ordering alongside priority, status, department, and deadline sorting modes.

---

## 🎨 Visual Design System & Palette

| Role / Element | Primary Color | Accent Hex | Purpose |
| :--- | :--- | :--- | :--- |
| **Municipal Identity** | Deep Navy | `#102B4E` | Headers, municipal footer, command branding |
| **Citizen** | Teal & Emerald | `#08A88A` / `#DDF8EF` | Citizen portal, report action, review stars |
| **Department Admin** | Civic Blue | `#1769E0` / `#3288FF` | Department queue, validation, crew dispatch |
| **Worker / Crew** | Warm Amber | `#FFAA24` / `#FF7A00` | Field operations, job cards, evidence submission |
| **Super Admin** | Royal Violet | `#8054E9` / `#5E2AD8` | Municipal overview, SLA monitor, audit logs |
| **Unified Admin** | Deep Azure | `#0A4D68` / `#163866` | Cross-department routing & workforce matrix |
| **Background / Neutral** | Light Blue-Grey | `#F4F8FD` / `#183153` | Clean contrast, readable typography |

---

## 🛠️ Technology Stack

- **Frontend:** React 18, Vite 4, Tailwind CSS, React Router DOM v7.
- **Backend:** Node.js, Express.js REST API, JSON Web Tokens (JWT), Multer upload storage, Bcrypt password hashing.
- **Database:** SQLite 3 (`backend/civicfix.db`) with relational timeline tracking and audit logging.
- **Timezone Standard:** Stored in ISO 8601 UTC on server; formatted in **India Standard Time (IST)** across dashboards.

---

## 🚦 End-to-End Complaint Lifecycle Workflow

```mermaid
graph TD
    A[1. Citizen Submits Complaint + Photo] --> B[2. Auto-Routed to Department Queue]
    B --> C[3. Dept Admin Reviews & Validates Priority/Risk]
    C --> D[4. Dept Admin Sets Resolution SLA Deadline]
    D --> E[5. Admin Dispatches Qualified Worker]
    E --> F[6. Worker Marks 'In Progress' on Site]
    F -->|If Blocked| G[Worker Marks 'Blocked' with Reason & Notifies Admin]
    F --> H[7. Worker Uploads Completion Proof Photo]
    H --> I[8. Status Transitions to 'Awaiting Verification']
    I -->|Rework Needed| F
    I -->|Approved| J[9. Admin Verifies & Signs Off -> 'Resolved']
    J --> K[10. Complaint Exits Overdue Monitor; Delay Archived]
    K --> L[11. Citizen Submits Rating & Feedback]
    L --> M[12. Command Portals Inspect Analytics & Worker Feedback]
```

---

## ⚡ Live SLA Overdue Engine

1. **Server-Side Evaluation:** Evaluates deadlines against the backend server clock.
2. **Background Monitor:** Runs every 30 seconds to detect SLA breaches, marks `is_overdue = 1`, records audit logs, and notifies administrators.
3. **Overdue Monitoring:** Dedicated overdue views display complaint code, category, responsible department, assigned crew, deadline in IST, and elapsed overdue duration.
4. **Verified Resolution Exit:** Once approved as Resolved, `is_overdue` clears while preserving SLA metrics in analytics reports.

---

## 🚀 How to Run Locally

### Prerequisites
- Node.js (v18 or higher)
- NPM

### 1. Configure Environment Variables
Copy `backend/.env.example` to `backend/.env` and `.env.example` to `.env` and supply secure configuration values (`JWT_SECRET`, `PORT`, `CLIENT_ORIGIN`, `VITE_API_URL`).

### 2. Start the Backend API Server
```bash
cd "c:\python programs\isp final project\backend"
node server.js
```
*The backend starts on the configured port (default `5000`).*

### 3. Start the Frontend Client
```bash
cd "c:\python programs\isp final project\frontend"
npm run dev
```

---

## 📂 Project Directory Structure

```text
c:\python programs\isp final project\
├── assets/                          # Primary visual references & category images
├── backend/                         # Express.js REST API
│   ├── civicfix.db                  # Persistent SQLite database
│   ├── server.js                    # Core server, auth, SLA daemon, and routes
│   └── uploads/                     # Uploaded complaint and completion proof images
├── frontend/                        # React + Vite application
│   ├── index.html                   # Fonts & meta headers
│   ├── package.json
│   ├── vite.config.js
│   ├── public/                      # Local assets & category images
│   └── src/
│       ├── App.jsx                  # Route definitions & protected guards
│       ├── index.css                # Utilities & design tokens
│       ├── context/
│       │   └── AuthContext.jsx      # Role-based authentication context
│       ├── components/
│       │   ├── Navbar.jsx           # Global navigation with role indicator
│       │   └── Footer.jsx           # Municipal footer
│       └── pages/
│           ├── Home.jsx             # Public landing page with 5 role portals
│           ├── CitizenLogin.jsx     # Citizen login portal
│           ├── DeptAdminLogin.jsx   # Department Admin login portal
│           ├── WorkerLogin.jsx      # Field Crew login portal
│           ├── SuperAdminLogin.jsx  # Super Admin login portal
│           ├── UnifiedAdminLogin.jsx # Unified Admin login portal
│           ├── Register.jsx         # Citizen self-registration
│           ├── ForgotPassword.jsx   # Password reset portal
│           ├── CitizenDashboard.jsx # Citizen complaint tracker & report modal
│           ├── DeptAdminDashboard.jsx # Department validation & dispatch queue
│           ├── WorkerDashboard.jsx  # Field worker tasks & proof upload
│           ├── SuperAdminDashboard.jsx # Municipal command, SLA monitor & analytics
│           └── UnifiedAdminDashboard.jsx # Cross-department routing & workforce matrix
└── README.md
```

---

## 🛡️ Security & Role-Based Access Control (RBAC)

- **Backend Enforcement:** API routes verify JWT validity and required roles (`requireRole(...)`).
- **Account Authentication:** Citizens register through `/register`; staff and administrators authenticate with credential-verified accounts through their respective portals.
- **File Upload Protection:** Handled via Multer with image MIME-type filtering and file size limits.
- **Audit Trails:** Administrative and operational actions are recorded in `audit_logs` with actor details, timestamps, and IP metadata.

---

## 📜 License
Developed for municipal infrastructure operations and academic evaluation under the CivicFix Project.  
© 2026 CivicFix. All rights reserved.
