import React from 'react';
import { FileText, ShieldCheck, Scale, CreditCard, AlertCircle } from 'lucide-react';
import { useRestaurantBranding } from '../context/RestaurantBrandingContext';

export default function TermsConditionsPage({ setActivePage }) {
  const { brandName } = useRestaurantBranding();

  const sections = [
    {
      icon: Scale,
      color: 'var(--color-primary)',
      title: '1. Acceptance of Terms',
      body: `By accessing or using ${brandName} (including our dining menu, table reservation portal, QR ordering, and staff management platform), you agree to be bound by these Terms & Conditions and all applicable laws and regulations.`
    },
    {
      icon: CreditCard,
      color: 'var(--color-secondary)',
      title: '2. Reservations, Orders & Payments',
      body: `All table bookings and food orders placed through ${brandName} are subject to availability and restaurant operating hours. Menu prices are listed in INR and applicable GST/taxes are calculated at checkout. Payments processed via UPI, cards, or cash are recorded against your order receipt.`
    },
    {
      icon: AlertCircle,
      color: '#D97706',
      title: '3. Cancellations & Refunds',
      body: `Table reservations may be modified or cancelled prior to the scheduled seating time. Once an order enters kitchen preparation, cancellations or modifications may not be possible. Eligible refunds for failed or duplicate digital payments are processed back to the original payment method within 5–7 business days.`
    },
    {
      icon: ShieldCheck,
      color: 'var(--color-success)',
      title: '4. Acceptable Use & Account Security',
      body: `Staff and authorized users are responsible for maintaining the confidentiality of their login credentials and must not share access tokens or attempt unauthorized actions outside their assigned role permissions.`
    }
  ];

  return (
    <div className="terms-page">
      <section className="page-hero-banner-unified">
        <div style={{ maxWidth: '800px', margin: '0 auto' }}>
          <div className="page-hero-badge-unified">
            <FileText size={14} />
            <span>LEGAL AGREEMENT</span>
          </div>

          <h1 className="page-hero-title-unified">
            Terms &amp; Conditions
          </h1>

          <p className="page-hero-subtitle-unified">
            Please read these terms carefully before using {brandName} dining services, reservations, and platform features.
          </p>
        </div>
      </section>

      <section className="section">
        <div style={{ maxWidth: '900px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {sections.map((sec, idx) => {
            const Icon = sec.icon;
            return (
              <div key={idx} className="card">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem' }}>
                  <Icon size={24} style={{ color: sec.color, flexShrink: 0 }} />
                  <h2 className="text-h2" style={{ fontSize: '1.25rem', margin: 0 }}>
                    {sec.title}
                  </h2>
                </div>
                <p className="text-body" style={{ color: 'var(--color-neutral-700)', lineHeight: 1.7 }}>
                  {sec.body}
                </p>
              </div>
            );
          })}

          <div className="card" style={{ background: 'var(--color-neutral-100)' }}>
            <h3 className="text-h2" style={{ fontSize: '1.1rem', marginBottom: '0.5rem' }}>
              5. Contact &amp; Updates
            </h3>
            <p className="text-body" style={{ color: 'var(--color-neutral-700)', lineHeight: 1.7, marginBottom: '1rem' }}>
              We may update these Terms &amp; Conditions periodically. For questions regarding these terms, please contact us at{' '}
              <strong>contact@flavorakitchen.in</strong> or visit our Contact page.
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button className="btn btn-primary" onClick={() => setActivePage && setActivePage('contact')}>
                Contact Us
              </button>
              <button className="btn btn-outline" onClick={() => setActivePage && setActivePage('privacy')}>
                View Privacy Policy
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
