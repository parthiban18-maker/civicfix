import React from 'react';
import { Link } from 'react-router-dom';

export default function LegalInfo({ mode = 'privacy' }) {
  const isPrivacy = mode === 'privacy';

  return (
    <div className="min-h-screen bg-[#F4F8FD] py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto bg-white rounded-3xl border border-slate-200 shadow-lg overflow-hidden">
        <div className="p-6 sm:p-8 bg-gradient-to-r from-[#102B4E] to-civicblue text-white">
          <span className="text-[11px] font-bold uppercase tracking-wider bg-white/15 px-3 py-1 rounded-full border border-white/20">
            CivicFix Municipal Governance
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold mt-3">
            {isPrivacy ? 'Privacy Policy' : 'Terms of Use'}
          </h1>
          <p className="text-xs text-blue-100 mt-1">
            Last updated: 2026 • Applicable to CivicFix Public &amp; Municipal Portals
          </p>
        </div>

        <div className="p-6 sm:p-8 space-y-6 text-sm text-slate-700 leading-relaxed">
          {isPrivacy ? (
            <>
              <section className="space-y-2">
                <h2 className="font-bold text-base text-deepnavy">1. Information Collected</h2>
                <p>
                  When citizens register and report civic infrastructure issues on CivicFix, the system stores your name, email address, optional contact number, complaint description, uploaded photographs, and manually entered or optional GPS location coordinates solely to dispatch and verify municipal repairs.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-bold text-base text-deepnavy">2. Location &amp; Photographic Evidence</h2>
                <p>
                  Browser GPS access is strictly opt-in. Reverse geocoding converts coordinates into readable street addresses for engineering teams. Uploaded JPEG, PNG, WebP, or GIF images are validated on the server and used strictly as incident and repair verification evidence.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-bold text-base text-deepnavy">3. Role-Based Access &amp; Security</h2>
                <p>
                  Passwords are stored with one-way bcrypt hashes. Access to complaint queues, worker contact data, notifications, and audit logs is restricted using JSON Web Token authentication and role-based municipal jurisdiction controls.
                </p>
              </section>
            </>
          ) : (
            <>
              <section className="space-y-2">
                <h2 className="font-bold text-base text-deepnavy">1. Acceptable Civic Reporting</h2>
                <p>
                  CivicFix is intended for submitting genuine civic infrastructure complaints such as potholes, water leaks, broken streetlights, drainage blockages, and public sanitation issues. Submitting fabricated reports, abusive media, or non-image files is prohibited.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-bold text-base text-deepnavy">2. Complaint Lifecycle &amp; Audit Records</h2>
                <p>
                  Citizens may withdraw un-assigned reports while in initial submission stages. Once a municipal technician is dispatched or work commences, complaints remain part of the verifiable municipal audit trail to maintain service-level accountability.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-bold text-base text-deepnavy">3. Administrative &amp; Field Personnel</h2>
                <p>
                  Department Administrators, Field Technicians, Unified Operations Officers, and Super Administrators must safeguard their credentials and handle citizen details only within assigned municipal repair workflows.
                </p>
              </section>
            </>
          )}

          <div className="pt-4 border-t border-slate-100 flex flex-wrap justify-between items-center gap-3 text-xs">
            <Link to="/" className="font-bold text-civicblue hover:underline">
              ← Return to CivicFix Home
            </Link>
            <Link
              to={isPrivacy ? '/terms' : '/privacy'}
              className="font-semibold text-mutedtext hover:text-deepnavy"
            >
              Read {isPrivacy ? 'Terms of Use' : 'Privacy Policy'} →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
