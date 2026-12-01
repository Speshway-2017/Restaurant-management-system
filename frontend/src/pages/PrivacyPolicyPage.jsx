import React from 'react';
import { Shield, Lock, Database, Eye, UserCheck } from 'lucide-react';
import { useRestaurantBranding } from '../context/RestaurantBrandingContext';

export default function PrivacyPolicyPage({ setActivePage }) {
  const { brandName } = useRestaurantBranding();

  const policies = [
    {
      icon: Database,
      color: 'var(--color-primary)',
      title: '1. Information We Collect',
      body: `When you book a table, place an order, or sign in as a staff member on ${brandName}, we collect only the information needed to deliver our services—such as your name, phone number, email address, table reservation details, order history, and staff attendance/role records.`
    },
    {
      icon: Eye,
      color: 'var(--color-secondary)',
      title: '2. How We Use Your Data',
      body: `Your information is used strictly to confirm table reservations, prepare and serve orders accurately, generate GST invoices, send order status updates, and manage internal restaurant operations.`
    },
    {
      icon: Lock,
      color: 'var(--color-success)',
      title: '3. Data Storage & Security',
      body: `All operational data is stored securely in encrypted MongoDB Atlas databases, and uploaded media assets are hosted on Cloudinary CDN over HTTPS. Passwords are hashed using bcrypt, and API access is protected with JWT authentication and Role-Based Access Control (RBAC).`
    },
    {
      icon: UserCheck,
      color: '#D97706',
      title: '4. Your Rights & Data Deletion',
      body: `In alignment with the Digital Personal Data Protection (DPDP) Act, you may request access to, correction of, or deletion of your personal account and associated profile data at any time.`
    }
  ];

  return (
    <div className="privacy-policy-page">
      <section className="page-hero-banner-unified">
        <div style={{ maxWidth: '800px', margin: '0 auto' }}>
          <div className="page-hero-badge-unified">
            <Shield size={14} />
            <span>PRIVACY &amp; DATA PROTECTION</span>
          </div>

          <h1 className="page-hero-title-unified">
            Privacy Policy
          </h1>

          <p className="page-hero-subtitle-unified">
            How {brandName} collects, protects, and respects your personal and operational information.
          </p>
        </div>
      </section>

      <section className="section">
        <div style={{ maxWidth: '900px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {policies.map((item, idx) => {
            const Icon = item.icon;
            return (
              <div key={idx} className="card">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem' }}>
                  <Icon size={24} style={{ color: item.color, flexShrink: 0 }} />
                  <h2 className="text-h2" style={{ fontSize: '1.25rem', margin: 0 }}>
                    {item.title}
                  </h2>
                </div>
                <p className="text-body" style={{ color: 'var(--color-neutral-700)', lineHeight: 1.7 }}>
                  {item.body}
                </p>
              </div>
            );
          })}

          <div className="card" style={{ background: 'var(--color-neutral-100)' }}>
            <h3 className="text-h2" style={{ fontSize: '1.1rem', marginBottom: '0.5rem' }}>
              Want to Delete Your Account?
            </h3>
            <p className="text-body" style={{ color: 'var(--color-neutral-700)', lineHeight: 1.7, marginBottom: '1rem' }}>
              You can follow our step-by-step account deletion guide or reach out to our support team at{' '}
              <strong>contact@flavorakitchen.in</strong>.
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button className="btn btn-primary" onClick={() => setActivePage && setActivePage('delete-account')}>
                Delete Account Steps
              </button>
              <button className="btn btn-outline" onClick={() => setActivePage && setActivePage('terms')}>
                Terms &amp; Conditions
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
