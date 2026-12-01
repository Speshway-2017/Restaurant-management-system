import React from 'react';
import { Trash2, CheckCircle2, Mail, ShieldAlert, Clock } from 'lucide-react';
import { useRestaurantBranding } from '../context/RestaurantBrandingContext';

export default function DeleteAccountPage({ setActivePage }) {
  const { brandName } = useRestaurantBranding();

  const steps = [
    {
      step: 'Step 1',
      title: 'Sign in to Your Account',
      desc: `Open ${brandName} (web or mobile app) and log in with your registered email address and password.`
    },
    {
      step: 'Step 2',
      title: 'Go to Profile / Account Settings',
      desc: 'Open your Profile or Account Settings page from the navigation menu (or contact your Branch Manager / Admin if your account is managed by restaurant staff).'
    },
    {
      step: 'Step 3',
      title: 'Submit an Account Deletion Request',
      desc: 'Select "Delete Account" or send a deletion request from your registered email to contact@flavorakitchen.in with the subject line "Account Deletion Request" and your registered phone/email.'
    },
    {
      step: 'Step 4',
      title: 'Identity Verification & Confirmation',
      desc: 'Our team verifies your identity to prevent unauthorized deletion and permanently removes your account profile within 7 business days.'
    }
  ];

  return (
    <div className="delete-account-page">
      <section className="page-hero-banner-unified">
        <div style={{ maxWidth: '800px', margin: '0 auto' }}>
          <div className="page-hero-badge-unified">
            <Trash2 size={14} />
            <span>ACCOUNT &amp; DATA DELETION</span>
          </div>

          <h1 className="page-hero-title-unified">
            How to Delete Your Account
          </h1>

          <p className="page-hero-subtitle-unified">
            Follow the steps below to permanently delete your {brandName} account and associated personal data.
          </p>
        </div>
      </section>

      <section className="section">
        <div style={{ maxWidth: '900px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Step-by-Step Cards */}
          <div className="card card-prominent">
            <h2 className="text-h2" style={{ color: 'var(--color-primary)', marginBottom: '1.25rem' }}>
              Account Deletion Steps
            </h2>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {steps.map((item, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '1rem',
                    padding: '1rem',
                    borderRadius: '10px',
                    background: 'var(--color-neutral-100)',
                    border: '1px solid var(--color-neutral-200)'
                  }}
                >
                  <span
                    style={{
                      background: 'var(--color-primary)',
                      color: '#FFFFFF',
                      fontWeight: 700,
                      fontSize: '0.78rem',
                      padding: '0.35rem 0.7rem',
                      borderRadius: '9999px',
                      whiteSpace: 'nowrap',
                      flexShrink: 0
                    }}
                  >
                    {item.step}
                  </span>
                  <div>
                    <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 0.25rem 0', color: 'var(--color-neutral-900)' }}>
                      {item.title}
                    </h3>
                    <p style={{ margin: 0, color: 'var(--color-neutral-700)', fontSize: '0.92rem', lineHeight: 1.6 }}>
                      {item.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* What gets deleted vs retained */}
          <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem' }}>
            <div className="card">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.75rem' }}>
                <CheckCircle2 size={22} style={{ color: 'var(--color-success)' }} />
                <h3 className="text-h2" style={{ fontSize: '1.1rem', margin: 0 }}>Data Deleted</h3>
              </div>
              <p className="text-body" style={{ color: 'var(--color-neutral-700)', fontSize: '0.92rem', lineHeight: 1.65 }}>
                Your user profile, login credentials, saved preferences, profile avatar, and uploaded personal documents are permanently erased from our active database and media storage.
              </p>
            </div>

            <div className="card">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.75rem' }}>
                <ShieldAlert size={22} style={{ color: '#D97706' }} />
                <h3 className="text-h2" style={{ fontSize: '1.1rem', margin: 0 }}>Legal Retention</h3>
              </div>
              <p className="text-body" style={{ color: 'var(--color-neutral-700)', fontSize: '0.92rem', lineHeight: 1.65 }}>
                Completed GST billing records and statutory tax invoices may be retained in anonymized form solely as required by Indian tax and accounting regulations.
              </p>
            </div>
          </div>

          {/* Support CTA */}
          <div className="card" style={{ background: 'var(--color-neutral-100)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
                <Clock size={18} style={{ color: 'var(--color-primary)' }} />
                <strong style={{ color: 'var(--color-neutral-900)' }}>Processing Time: Up to 7 Business Days</strong>
              </div>
              <p style={{ margin: 0, color: 'var(--color-neutral-700)', fontSize: '0.9rem' }}>
                Need help right away? Email <strong>contact@flavorakitchen.in</strong> or reach out via our Contact page.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <a
                href="mailto:contact@flavorakitchen.in?subject=Account%20Deletion%20Request"
                className="btn btn-primary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', textDecoration: 'none' }}
              >
                <Mail size={16} />
                <span>Email Deletion Request</span>
              </a>
              <button className="btn btn-outline" onClick={() => setActivePage && setActivePage('contact')}>
                Contact Support
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
