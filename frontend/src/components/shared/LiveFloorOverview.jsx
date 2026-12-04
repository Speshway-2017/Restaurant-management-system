import React, { useState } from 'react';
import { LayoutGrid, ChevronRight, X, User, Phone, ShoppingBag, Clock, Users } from 'lucide-react';

const normalizeTableNum = (val) => {
  const raw = String(val || '').trim().toUpperCase();
  if (!raw) return '';
  const match = raw.match(/^(?:T-|TABLE\s*)?0*(\d+)$/i);
  return match ? String(parseInt(match[1], 10)) : raw;
};

const getStatusBadgeStyle = (status) => {
  const s = String(status || 'Pending').toLowerCase();
  if (s === 'completed' || s === 'paid' || s === 'served') {
    return { bg: '#DCFCE7', color: '#166534', border: '#86EFAC' };
  }
  if (s === 'ready' || s === 'ready to serve') {
    return { bg: '#DBEAFE', color: '#1D4ED8', border: '#93C5FD' };
  }
  if (s === 'preparing' || s === 'cooking') {
    return { bg: '#FEF3C7', color: '#B45309', border: '#FDE68A' };
  }
  if (s === 'bill generated' || s === 'awaiting payment') {
    return { bg: '#F3E8FF', color: '#7E22CE', border: '#D8B4FE' };
  }
  if (s === 'cancelled') {
    return { bg: '#FEE2E2', color: '#DC2626', border: '#FCA5A5' };
  }
  return { bg: '#FFF7ED', color: '#C2410C', border: '#FDBA74' };
};

export default function LiveFloorOverview({
  tables = [],
  orders = [],
  subtitle = 'Real-time table statuses.',
  onManageTables,
}) {
  const [selectedTable, setSelectedTable] = useState(null);

  const getTableOrders = (tbl) => {
    if (!tbl || tbl.status === 'Available' || tbl.status === 'Cleaning') {
      return [];
    }
    const tblKey = normalizeTableNum(tbl?.num || tbl?.number || tbl?.name);
    if (!tblKey) return [];
    const currentOrdId = String(tbl?.orderId || tbl?.currentOrder || '').replace(/^#/i, '').trim();

    return (Array.isArray(orders) ? orders : []).filter((ord) => {
      const ordKey = normalizeTableNum(ord.table || ord.tableNumber || ord.tableNum);
      if (!ordKey || ordKey !== tblKey) return false;

      const ordStatus = String(ord.status || ord.orderStatus || '').toLowerCase();
      const payStatus = String(ord.paymentStatus || ord.payment || '').toLowerCase();
      const isClosed =
        ordStatus === 'completed' ||
        ordStatus === 'paid' ||
        ordStatus === 'cancelled' ||
        ordStatus === 'expired' ||
        payStatus === 'paid' ||
        payStatus === 'completed';

      if (isClosed) {
        const thisOrdId = String(ord.orderId || ord.id || '').replace(/^#/i, '').trim();
        return Boolean(currentOrdId && thisOrdId && currentOrdId === thisOrdId);
      }
      return true;
    });
  };

  const getTableCustomerInfo = (tbl, tableOrders) => {
    const firstOrdWithCustomer = tableOrders.find(
      (o) =>
        (o.customer && o.customer !== '-' && o.customer !== 'Guest Diner') ||
        (o.guestName && o.guestName !== '-' && o.guestName !== 'Guest Diner') ||
        o.phone
    );
    const name =
      (tbl?.customer && tbl.customer !== '-' ? tbl.customer : '') ||
      (tbl?.guest && tbl.guest !== '-' ? tbl.guest : '') ||
      (tbl?.guestName && tbl.guestName !== '-' ? tbl.guestName : '') ||
      firstOrdWithCustomer?.customer ||
      firstOrdWithCustomer?.guestName ||
      'Guest Diner';
    const phone = tbl?.phone || firstOrdWithCustomer?.phone || '—';
    return { name, phone };
  };

  const parseAmount = (val) => {
    if (typeof val === 'number' && !Number.isNaN(val)) return val;
    const cleaned = String(val ?? 0).replace(/[^0-9.]/g, '');
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  };

  const modalOrders = selectedTable ? getTableOrders(selectedTable) : [];
  const modalCustomer = selectedTable ? getTableCustomerInfo(selectedTable, modalOrders) : { name: '—', phone: '—' };
  const modalWaiterName =
    selectedTable?.assignedWaiterName ||
    modalOrders.find((o) => o.waiterName || (o.waiter && o.waiter !== 'QR Self-Order'))?.waiterName ||
    modalOrders.find((o) => o.waiter)?.waiter ||
    'Unassigned';
  const modalChefName =
    modalOrders.find((o) => o.chefName || o.chef || o.preparedBy)?.chefName ||
    modalOrders.find((o) => o.chef)?.chef ||
    'Kitchen KDS';

  return (
    <>
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <h2 style={{ fontSize: '1.15rem', fontWeight: 900, color: '#1C130E', margin: 0, display: 'flex', alignItems: 'center', gap: '0.45rem', fontFamily: 'var(--font-heading)' }}>
              <LayoutGrid size={19} color="#7A1C1C" />
              <span>Live Dining Floor Layout Overview</span>
            </h2>
            <p style={{ fontSize: '0.78rem', color: '#64748B', margin: '0.2rem 0 0 0' }}>
              {subtitle} Click any table to view customer details, orders, and order statuses.
            </p>
          </div>

          {onManageTables && (
            <button
              onClick={onManageTables}
              style={{
                backgroundColor: '#1E4636',
                color: '#FFFFFF',
                border: 'none',
                padding: '0.35rem 0.85rem',
                borderRadius: '9999px',
                fontSize: '0.78rem',
                fontWeight: 800,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem'
              }}
            >
              <span>Manage All Tables</span>
              <ChevronRight size={15} color="#F2C14E" />
            </button>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.65rem' }}>
          {tables.map((tbl) => {
            const tblNum = tbl.num || tbl.number || tbl.name || 'T-01';
            const isOccupied = tbl.status === 'Occupied';
            const isAvailable = tbl.status === 'Available';
            const isCleaning = tbl.status === 'Cleaning';
            const isReserved = tbl.status === 'Reserved';

            let bg = '#F8FAFC';
            let border = '#CBD5E1';
            let text = '#475569';
            let dot = '#94A3B8';

            if (isOccupied) {
              bg = '#FEF2F2';
              border = '#FCA5A5';
              text = '#991B1B';
              dot = '#DC2626';
            } else if (isAvailable) {
              bg = '#F0FDF4';
              border = '#86EFAC';
              text = '#166534';
              dot = '#16A34A';
            } else if (isCleaning) {
              bg = '#FFF7ED';
              border = '#FFEDD5';
              text = '#C2410C';
              dot = '#EA580C';
            } else if (isReserved) {
              bg = '#FEFCE8';
              border = '#FDE047';
              text = '#854D0E';
              dot = '#CA8A04';
            }

            return (
              <div
                key={tbl._id || tbl.id || tblNum}
                onClick={() => setSelectedTable({ ...tbl, num: tblNum })}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedTable({ ...tbl, num: tblNum });
                  }
                }}
                style={{
                  backgroundColor: bg,
                  border: `1.5px solid ${border}`,
                  borderRadius: '12px',
                  padding: '0.6rem 0.75rem',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  transition: 'all 0.15s ease',
                  cursor: 'pointer'
                }}
                title={`Click to view ${tblNum} customer & order details`}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 900, fontSize: '0.84rem', color: text }}>{tblNum}</span>
                  <span style={{ fontSize: '0.7rem', fontWeight: 800, color: text, display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                    <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: dot }} />
                    {tbl.status || 'Available'}
                  </span>
                </div>

                {isOccupied ? (
                  <div style={{ marginTop: '0.3rem', paddingTop: '0.3rem', borderTop: '1px dashed #FCA5A5' }}>
                    <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#991B1B', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      👤 {tbl.customer && tbl.customer !== '-' ? tbl.customer : (tbl.guest && tbl.guest !== '-' ? tbl.guest : 'Guest Diner')}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.15rem', fontSize: '0.7rem', color: '#7F1D1D', fontWeight: 800 }}>
                      <span>{tbl.orderId || 'ORD-ACTIVE'}</span>
                      <span style={{ color: '#991B1B', fontWeight: 900 }}>{tbl.amount && tbl.amount !== '-' ? tbl.amount : ''}</span>
                    </div>
                  </div>
                ) : isReserved ? (
                  <div style={{ marginTop: '0.3rem', paddingTop: '0.3rem', borderTop: '1px dashed #FDE047' }}>
                    <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#854D0E', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      👤 {tbl.customer && tbl.customer !== '-' ? tbl.customer : (tbl.guest && tbl.guest !== '-' ? tbl.guest : 'Reserved Guest')}
                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: '0.72rem', color: '#64748B', marginTop: '0.25rem', fontWeight: 600 }}>
                    {tbl.cap || tbl.seats || 4} Seats • {tbl.zone || tbl.section || 'Main Dining'}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Table Customer & Orders Details Modal */}
      {selectedTable && (
        <div
          onClick={() => setSelectedTable(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(4px)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '18px',
              maxWidth: '680px',
              width: '100%',
              maxHeight: '88vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 24px 48px rgba(0, 0, 0, 0.25)',
              overflow: 'hidden'
            }}
          >
            {/* Header */}
            <div style={{
              backgroundColor: '#0F2A1D',
              color: '#FFFFFF',
              padding: '1.1rem 1.4rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#FFFFFF' }}>
                    Table {selectedTable.num}
                  </h3>
                  <span style={{
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    padding: '0.2rem 0.6rem',
                    borderRadius: '9999px',
                    backgroundColor: selectedTable.status === 'Occupied' ? '#FEE2E2' : '#DCFCE7',
                    color: selectedTable.status === 'Occupied' ? '#DC2626' : '#166534'
                  }}>
                    {selectedTable.status || 'Available'}
                  </span>
                </div>
                <div style={{ fontSize: '0.78rem', color: '#CBD5E1', marginTop: '0.2rem' }}>
                  {selectedTable.cap || selectedTable.seats || 4} Seats • {selectedTable.zone || selectedTable.section || 'Main Dining'}
                  {selectedTable.assignedWaiterName ? ` • Waiter: ${selectedTable.assignedWaiterName}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTable(null)}
                style={{ background: 'none', border: 'none', color: '#FFFFFF', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: '1.25rem 1.4rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Customer Details Card */}
              <div style={{ backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '12px', padding: '0.9rem 1rem' }}>
                <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#64748B', textTransform: 'uppercase', marginBottom: '0.5rem' }}>
                  Customer Details
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <User size={16} color="#1E4636" />
                    <div>
                      <div style={{ fontSize: '0.72rem', color: '#64748B' }}>Customer Name</div>
                      <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0F172A' }}>
                        {selectedTable.status === 'Available' && modalOrders.length === 0 ? 'No active guest' : modalCustomer.name}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Phone size={16} color="#1E4636" />
                    <div>
                      <div style={{ fontSize: '0.72rem', color: '#64748B' }}>Contact</div>
                      <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0F172A' }}>{modalCustomer.phone}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Users size={16} color="#1E4636" />
                    <div>
                      <div style={{ fontSize: '0.72rem', color: '#64748B' }}>Waiter Name</div>
                      <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0F172A' }}>
                        {modalWaiterName}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Users size={16} color="#B45309" />
                    <div>
                      <div style={{ fontSize: '0.72rem', color: '#64748B' }}>Chef Name</div>
                      <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0F172A' }}>
                        {modalChefName}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Orders & Order Statuses */}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.6rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 800, fontSize: '0.92rem', color: '#0F172A' }}>
                    <ShoppingBag size={16} color="#1E4636" />
                    <span>Table Orders ({modalOrders.length})</span>
                  </div>
                </div>

                {modalOrders.length === 0 ? (
                  <div style={{ padding: '1.5rem', textAlign: 'center', backgroundColor: '#F8FAFC', borderRadius: '12px', border: '1px dashed #CBD5E1', color: '#64748B', fontSize: '0.86rem' }}>
                    No orders placed for Table {selectedTable.num}.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {modalOrders.map((ord, idx) => {
                      const ordStatus = ord.status || ord.orderStatus || 'Pending';
                      const badge = getStatusBadgeStyle(ordStatus);
                      const itemsList = Array.isArray(ord.rawItems) && ord.rawItems.length > 0
                        ? ord.rawItems
                        : (Array.isArray(ord.items) ? ord.items : []);
                      const itemsString = typeof ord.items === 'string' ? ord.items : '';
                      const totalAmt = parseAmount(ord.rawTotal ?? ord.totalAmount ?? ord.total ?? ord.amount);
                      const ordWaiter = ord.waiterName || ord.waiter || selectedTable.assignedWaiterName || 'Unassigned';
                      const ordChef = ord.chefName || ord.chef || ord.preparedBy || 'Kitchen KDS';
                      return (
                        <div
                          key={ord._id || ord.id || ord.orderId || idx}
                          style={{
                            border: '1px solid #E2E8F0',
                            borderRadius: '12px',
                            padding: '0.9rem 1rem',
                            backgroundColor: '#FFFFFF'
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.5rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                              <span style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0F2A1D' }}>
                                {ord.orderId || ord.id || `ORD-${idx + 1}`}
                              </span>
                              <span style={{
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                padding: '0.2rem 0.55rem',
                                borderRadius: '9999px',
                                backgroundColor: badge.bg,
                                color: badge.color,
                                border: `1px solid ${badge.border}`
                              }}>
                                Status: {ordStatus}
                              </span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', fontSize: '0.76rem', color: '#64748B' }}>
                              {(ord.paymentStatus || ord.payment) && (
                                <span style={{ fontWeight: 700, color: '#334155' }}>
                                  Payment: {ord.paymentStatus || ord.payment}
                                </span>
                              )}
                              {ord.createdAt && (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                                  <Clock size={12} />
                                  {new Date(ord.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              )}
                            </div>
                          </div>

                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', fontSize: '0.78rem', color: '#475569', marginBottom: '0.45rem' }}>
                            <span><strong>Waiter:</strong> {ordWaiter}</span>
                            <span><strong>Chef:</strong> {ordChef}</span>
                          </div>

                          {itemsList.length > 0 ? (
                            <div style={{ borderTop: '1px dashed #E2E8F0', paddingTop: '0.45rem', marginTop: '0.35rem', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                              {itemsList.map((item, i) => (
                                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: '#334155' }}>
                                  <span>{item.qty || item.quantity || 1} × {item.name || item.title}</span>
                                  <span style={{ fontWeight: 600 }}>₹{Number(item.price || 0) * Number(item.qty || item.quantity || 1)}</span>
                                </div>
                              ))}
                            </div>
                          ) : itemsString ? (
                            <div style={{ borderTop: '1px dashed #E2E8F0', paddingTop: '0.45rem', marginTop: '0.35rem', fontSize: '0.82rem', color: '#334155' }}>
                              {itemsString}
                            </div>
                          ) : null}

                          <div style={{ borderTop: '1px solid #F1F5F9', marginTop: '0.5rem', paddingTop: '0.45rem', display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '0.86rem', color: '#0F172A' }}>
                            <span>Order Total</span>
                            <span>₹{totalAmt.toLocaleString('en-IN')}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
