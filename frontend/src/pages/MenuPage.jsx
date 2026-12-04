import React, { useState, useEffect, useRef } from 'react';
import { Utensils, UtensilsCrossed, Search, Plus, Minus, Trash2, ShoppingBag, CheckCircle2, QrCode, Sparkles, ChevronDown, ChefHat, Send, Clock, Lock, Filter, Flame, Globe, UserCheck } from 'lucide-react';
import { api } from '../services/api';
import MenuDishStrip from '../components/MenuDishStrip';
import ExposureSlider from '../components/ExposureSlider';
import { findItemInCatalog, calculateCartTotal, resolveDishImageUrl } from '../utils/menuRegistry';
import { useRestaurantBranding } from '../context/RestaurantBrandingContext';
import { isRestaurantOpenNow, getRestaurantStatusDetails } from '../utils/restaurantTimings';

// Customer Enhancement Components
import CustomerDishDetailModal from '../components/customer/CustomerDishDetailModal';
import CustomerOrderTrackingModal from '../components/customer/CustomerOrderTrackingModal';
import CustomerBillModal from '../components/customer/CustomerBillModal';
import CustomerEngagementModal from '../components/customer/CustomerEngagementModal';
import CustomerBottomNav from '../components/customer/CustomerBottomNav';
import CustomerMobileMenuView from '../components/customer/CustomerMobileMenuView';
import { onSocketEvent } from '../services/socket';

export default function MenuPage({ onOpenDemoModal }) {
  const { brandName } = useRestaurantBranding();
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [vegOnly, setVegOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' ? window.innerWidth <= 768 : false);

  const [ratingOrderData, setRatingOrderData] = useState(null);
  const dismissedRatingOrderIds = useRef(new Set());

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);
  // Table session initialized strictly from explicit QR scan URL parameter (?table=)
  const normalizeTableCode = (val) => {
    const raw = String(val || '').trim().toUpperCase();
    if (!raw) return '';
    const match = raw.match(/^(?:T-|TABLE\s*)?0*(\d+)$/i);
    return match ? String(parseInt(match[1], 10)) : raw;
  };

  const [unauthorizedTableAccess, setUnauthorizedTableAccess] = useState(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const urlTableParam = urlParams.get('table')?.trim().toUpperCase() || '';
      const urlQrToken = (urlParams.get('qrToken') || urlParams.get('token') || '').trim();
      const savedTable = (sessionStorage.getItem('flavora_scanned_table') || localStorage.getItem('flavora_scanned_table') || '').trim().toUpperCase();
      if (urlTableParam && !urlQrToken && savedTable && normalizeTableCode(savedTable) !== normalizeTableCode(urlTableParam)) {
        return true;
      }
    } catch (e) { }
    return false;
  });

  const [isVerifyingTableQr, setIsVerifyingTableQr] = useState(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const urlTableParam = urlParams.get('table')?.trim() || '';
      const urlQrToken = (urlParams.get('qrToken') || urlParams.get('token') || '').trim();
      return Boolean(urlTableParam && urlQrToken);
    } catch (e) {
      return false;
    }
  });

  const [tableNum, setTableNum] = useState(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const urlTableParam = urlParams.get('table');
      const urlQrToken = (urlParams.get('qrToken') || urlParams.get('token') || '').trim();
      const saved = sessionStorage.getItem('flavora_scanned_table') || localStorage.getItem('flavora_scanned_table') || '';
      const savedUpper = saved ? saved.trim().toUpperCase() : '';

      if (urlTableParam && urlTableParam.trim()) {
        const upper = urlTableParam.trim().toUpperCase();
        // If a qrToken is present, wait for backend verification before activating tableNum
        if (urlQrToken) {
          return '';
        }
        // Block if the user manually changed ?table= to a different table than their scanned table
        if (savedUpper && normalizeTableCode(savedUpper) !== normalizeTableCode(upper)) {
          return '';
        }
        sessionStorage.setItem('flavora_scanned_table', upper);
        localStorage.setItem('flavora_scanned_table', upper);
        return upper;
      }
      return savedUpper;
    } catch (e) {
      return '';
    }
  });

  const getCartStorageKey = (targetTable, targetSessionToken) => {
    const t = targetTable || tableNum || (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('table') : '') || sessionStorage.getItem('flavora_scanned_table') || '';
    const sessToken = targetSessionToken || activeTableSession?.sessionToken || '';
    if (t) {
      const clean = String(t).toUpperCase().replace(/[^A-Z0-9-]/g, '');
      return sessToken ? `flavora_cart_${clean}_${sessToken}` : `flavora_cart_${clean}`;
    }
    return 'flavora_cart_GENERAL';
  };

  const [cart, setCart] = useState({});
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);
  const [isCustomerOrdersModalOpen, setIsCustomerOrdersModalOpen] = useState(false);
  const [isCategoryDrawerOpen, setIsCategoryDrawerOpen] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [isEditingName, setIsEditingName] = useState(false);
  const [chefNotes, setChefNotes] = useState('');
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [orderSuccessMsg, setOrderSuccessMsg] = useState(null);
  const [tableOccupiedInfo, setTableOccupiedInfo] = useState(null);
  const [activeTableSession, setActiveTableSession] = useState(null);

  // New Customer Enhancement States
  const [selectedDishForDetail, setSelectedDishForDetail] = useState(null);
  const [isOrderTrackingOpen, setIsOrderTrackingOpen] = useState(false);
  const [isBillModalOpen, setIsBillModalOpen] = useState(false);
  const autoPoppedBillRef = React.useRef(false);
  const [isEngagementModalOpen, setIsEngagementModalOpen] = useState(false);
  const [engagementTab, setEngagementTab] = useState('rating');
  const [currentLanguage, setCurrentLanguage] = useState('en');
  const [priceFilter, setPriceFilter] = useState('all'); // 'all', 'under200', 'under500', '500plus', 'lowHigh', 'highLow'
  const [spiceFilter, setSpiceFilter] = useState('all'); // 'all', 'Mild', 'Medium', 'Spicy'
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [customerNavTab, setCustomerNavTab] = useState('menu');

  const [settings, setSettings] = useState(() => {
    try {
      const saved = localStorage.getItem('flavora_restaurant_settings');
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });

  const [outOfStockItems, setOutOfStockItems] = useState(() => {
    try {
      const saved = localStorage.getItem('flavora_out_of_stock_items');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  useEffect(() => {
    const handleStockUpdate = () => {
      try {
        const saved = localStorage.getItem('flavora_out_of_stock_items');
        if (saved) setOutOfStockItems(JSON.parse(saved));
      } catch (e) { }
    };
    handleStockUpdate();
    window.addEventListener('flavora_menu_updated', handleStockUpdate);
    window.addEventListener('storage', handleStockUpdate);
    return () => {
      window.removeEventListener('flavora_menu_updated', handleStockUpdate);
      window.removeEventListener('storage', handleStockUpdate);
    };
  }, []);

  // Always auto-scroll to top when category changes or Customer Menu loads
  useEffect(() => {
    const scrollToTop = () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      if (typeof document !== 'undefined') {
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
        const scrollContainers = document.querySelectorAll('.customer-mobile-menu-page, .menu-page, .mobile-customer-view');
        scrollContainers.forEach(el => {
          if (el && el.scrollTop) el.scrollTop = 0;
        });
      }
    };
    scrollToTop();
    const timer = setTimeout(scrollToTop, 50);
    return () => clearTimeout(timer);
  }, [selectedCategory]);

  useEffect(() => {
    const fetchLatestSettings = () => {
      api.getSettings()
        .then((data) => {
          if (data && typeof data === 'object') {
            setSettings(prev => {
              const updated = { ...prev, ...data };
              try {
                localStorage.setItem('flavora_restaurant_settings', JSON.stringify(updated));
              } catch (e) { }
              return updated;
            });
          }
        })
        .catch(() => { });
    };

    fetchLatestSettings();
    const interval = setInterval(fetchLatestSettings, 8000);

    const handleSettingsSync = () => {
      try {
        const saved = localStorage.getItem('flavora_restaurant_settings');
        if (saved) setSettings(JSON.parse(saved));
      } catch (e) { }
    };
    window.addEventListener('flavora_settings_updated', handleSettingsSync);
    window.addEventListener('storage', handleSettingsSync);
    return () => {
      clearInterval(interval);
      window.removeEventListener('flavora_settings_updated', handleSettingsSync);
      window.removeEventListener('storage', handleSettingsSync);
    };
  }, []);

  const isClosedNow = !isRestaurantOpenNow(settings);
  const statusDetails = getRestaurantStatusDetails(settings);

  const [placedTableOrders, setPlacedTableOrders] = useState(() => {
    try {
      if (unauthorizedTableAccess || isVerifyingTableQr) return [];
      const currentTable = tableNum || (typeof window !== 'undefined' ? (sessionStorage.getItem('flavora_scanned_table') || localStorage.getItem('flavora_scanned_table')) : '');
      if (currentTable) {
        const cleanT = String(currentTable).trim().toUpperCase().replace('TABLE', '').replace('T-', '');
        const saved = localStorage.getItem(`flavora_table_orders_${cleanT}`) ||
                      localStorage.getItem(`flavora_table_orders_${currentTable}`) ||
                      localStorage.getItem(`flavora_orders_${cleanT}`);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed.filter(o => {
              const isClosedOrPaid = o.status === 'Completed' || o.status === 'Paid' || o.status === 'Cancelled' || o.payment === 'Paid' || o.payment === 'Completed' || o.paymentStatus === 'Paid';
              return o.status && !isClosedOrPaid;
            });
          }
        }
      }
    } catch (e) { }
    return [];
  });

  const [tableCleaningInfo, setTableCleaningInfo] = useState(null);
  const [currentTableStatus, setCurrentTableStatus] = useState('Available');

  // Poll backend API for real-time table occupancy & cleaning status across mobile devices
  useEffect(() => {
    if (!tableNum || unauthorizedTableAccess || isVerifyingTableQr) return;

    const checkTableStatus = async () => {
      try {
        const isGeneric = (n) => !n || ['guest diner', 'guest', 'valued guest', '-', 'n/a', 'null', 'undefined', 'test diner', 'test', 'test customer', 'test guest'].includes(String(n).trim().toLowerCase());
        const cleanTableNum = String(tableNum).replace(/[^0-9]/g, '');

        // 1. Query active session (Backend Source of Truth for both Receptionist & Direct Walk-In)
        let activeSess = null;
        let sessTableStatus = null;
        let sessRes = null;
        try {
          sessRes = await api.getActiveTableSession(tableNum);
          if (sessRes && (sessRes.tableStatus === 'Cleaning' || sessRes.message === 'Table Unavailable — Cleaning')) {
            sessTableStatus = 'Cleaning';
          }
          const sess = sessRes && sessRes.data !== undefined ? sessRes.data : sessRes;
          if (sess && (sess._id || sess.sessionToken)) {
            activeSess = sess;
          }
        } catch (e) {
          activeSess = null;
        }

        // 2. Fetch table record from DB & local storage to check table status (e.g. Cleaning, Reserved)
        let matchedTbl = null;
        try {
          const dbTables = await api.getTables();
          let allTables = Array.isArray(dbTables) ? dbTables : [];
          try {
            const localSaved = localStorage.getItem('flavora_tables');
            if (localSaved) {
              const parsed = JSON.parse(localSaved);
              if (Array.isArray(parsed)) {
                // DB tables MUST take precedence over stale localStorage cache!
                allTables = [...allTables, ...parsed];
              }
            }
          } catch (e) { }

          matchedTbl = allTables.find(t => {
            const tNum = String(t.num || t.number || t.name || '').replace(/[^0-9]/g, '');
            return tNum && cleanTableNum && String(parseInt(tNum, 10)) === String(parseInt(cleanTableNum, 10));
          });
        } catch (e) { }

        // If table is Cleaning in DB or Session API, no active session should be displayed
        if ((matchedTbl && matchedTbl.status === 'Cleaning') || sessTableStatus === 'Cleaning') {
          activeSess = null;
        }

        if (activeSess) {
          setActiveTableSession(activeSess);
          const cleanTbl = String(tableNum || 'GENERAL').toUpperCase().replace(/[^A-Z0-9-]/g, '');
          const selfName = sessionStorage.getItem(`flavora_guest_name_${cleanTbl}_${activeSess.sessionToken}`);

          const sessName = activeSess.guestName && !isGeneric(activeSess.guestName) ? activeSess.guestName.trim() : '';
          const resvName = sessRes?.reservation?.guestName && !isGeneric(sessRes.reservation.guestName) ? sessRes.reservation.guestName.trim() : '';
          const bestName = selfName && selfName.trim() ? selfName.trim() : (sessName || resvName);

          if (bestName) {
            setGuestName(prev => (prev && !isGeneric(prev) && prev !== bestName) ? prev : bestName);
          } else {
            setGuestName(prev => (prev && !isGeneric(prev)) ? prev : '');
          }

          // Cart sync: load cart strictly for this session
          const cartKey = getCartStorageKey(tableNum, activeSess.sessionToken);
          const savedCart = localStorage.getItem(cartKey);
          if (savedCart) {
            try { setCart(JSON.parse(savedCart)); } catch (e) { setCart({}); }
          }
        } else {
          setActiveTableSession(null);
          setGuestName(prev => (prev && !isGeneric(prev)) ? prev : '');
          setCart({});
        }

        // 3. Check active order status across backend orders and local storage
        let orders = [];
        try {
          const sessToken = activeTableSession?.sessionToken || sessionStorage.getItem(`flavora_session_token_${tableNum}`);
          if (sessToken) {
            orders = await api.getOrders(sessToken);
          }
        } catch (e) { }

        let localOrders = [];
        try {
          const saved = localStorage.getItem('flavora_manager_orders');
          if (saved) localOrders = JSON.parse(saved);
        } catch (e) { }

        const allOrderSources = [...(Array.isArray(orders) ? orders : []), ...(Array.isArray(localOrders) ? localOrders : [])];
        let activeBackendOrders = [];
        if (allOrderSources.length > 0 && (!matchedTbl || matchedTbl.status !== 'Cleaning')) {
          const seen = new Set();
          activeBackendOrders = allOrderSources.filter(ord => {
            const rawId = ord.orderId || ord.id || ord._id;
            if (!rawId || seen.has(String(rawId))) return false;
            seen.add(String(rawId));

            const ordTableDigits = String(ord.table || ord.tableNumber || '').replace(/[^0-9]/g, '');
            const isMatch = ordTableDigits && cleanTableNum && String(parseInt(ordTableDigits, 10)) === String(parseInt(cleanTableNum, 10));
            const isClosedOrPaid = ord.status === 'Completed' || ord.status === 'Paid' || ord.status === 'Cancelled' || ord.payment === 'Paid' || ord.payment === 'Completed' || ord.paymentStatus === 'Paid';

            if (!isMatch || isClosedOrPaid) return false;

            // Session isolation check: if activeSession exists, ensure order belongs to this active session
            if (activeSess) {
              const hasSessionTag = Boolean(ord.sessionId || ord.sessionToken);
              if (hasSessionTag) {
                const matchesSession = Boolean(
                  (ord.sessionId && (String(ord.sessionId) === String(activeSess._id) || String(ord.sessionId) === String(activeSess.sessionToken))) ||
                  (ord.sessionToken && String(ord.sessionToken) === String(activeSess.sessionToken)) ||
                  (activeSess.orderId && (String(activeSess.orderId) === String(ord.orderId) || String(activeSess.orderId) === String(ord._id)))
                );
                if (!matchesSession) return false;
              } else if (activeSess.seatedAt && ord.createdAt) {
                const orderTime = new Date(ord.createdAt).getTime();
                const sessionTime = new Date(activeSess.seatedAt).getTime();
                if (orderTime < sessionTime - 60000) return false;
              }
            }

            return true;
          });
        }

        if (activeBackendOrders.length > 0) {
          const isGeneric = (n) => !n || ['guest diner', 'guest', 'valued guest', '-', 'n/a', 'null', 'undefined', 'test diner', 'test', 'test customer', 'test guest'].includes(String(n).trim().toLowerCase());
          const ordWithCustomer = activeBackendOrders.find(o => o.customer && !isGeneric(o.customer));
          if (ordWithCustomer && ordWithCustomer.customer) {
            setGuestName(prev => (prev && !isGeneric(prev)) ? prev : ordWithCustomer.customer.trim());
          }
        }

        let isBillGen = false;
        if (activeBackendOrders.length > 0) {
          const primaryActive = activeBackendOrders[0];
          isBillGen = Boolean(
            primaryActive.isBillGenerated ||
            primaryActive.billGenerated ||
            primaryActive.status === 'Bill Generated' ||
            primaryActive.status === 'Billing' ||
            primaryActive.payment === 'Awaiting Payment' ||
            primaryActive.paymentStatus === 'Awaiting Payment'
          );

          setTableOccupiedInfo({
            isOccupied: true,
            orderId: primaryActive.orderId || primaryActive.id || primaryActive._id,
            status: primaryActive.status || 'Placed',
            isBillGenerated: isBillGen
          });

          const mappedActive = activeBackendOrders.map(ao => ({
            _id: ao._id || ao.id,
            orderId: ao.orderId || ao.id || ao._id,
            table: ao.table || tableNum,
            customer: ao.customer || 'Guest Diner',
            status: ao.status || 'Placed',
            chefStatus: ao.chefStatus || 'NEW',
            waiterStatus: ao.waiterStatus || 'PENDING',
            payment: ao.payment || 'Pending',
            paymentStatus: ao.paymentStatus || 'Pending',
            isBillGenerated: Boolean(
              ao.isBillGenerated ||
              ao.billGenerated ||
              ao.status === 'Bill Generated' ||
              ao.status === 'Billing' ||
              ao.payment === 'Awaiting Payment' ||
              ao.paymentStatus === 'Awaiting Payment'
            ),
            items: ao.items || [],
            totalAmount: ao.total || 0,
            total: ao.total || 0,
            chefNotes: ao.notes || '',
            sessionId: ao.sessionId || '',
            sessionToken: ao.sessionToken || '',
            createdAt: ao.createdAt || new Date().toISOString()
          }));
          setPlacedTableOrders(mappedActive);
          try {
            const cleanT = String(tableNum).toUpperCase().replace('TABLE', '').replace('T-', '').trim();
            localStorage.setItem(`flavora_table_orders_${cleanT}`, JSON.stringify(mappedActive));
            localStorage.setItem(`flavora_table_orders_${tableNum}`, JSON.stringify(mappedActive));
            localStorage.setItem(`flavora_orders_${cleanT}`, JSON.stringify(mappedActive));
          } catch (e) { }
        } else if (Array.isArray(orders)) {
          setTableOccupiedInfo(null);
          setPlacedTableOrders([]);
          try {
            const cleanT = String(tableNum).toUpperCase().replace('TABLE', '').replace('T-', '').trim();
            localStorage.removeItem(`flavora_table_orders_${cleanT}`);
            localStorage.removeItem(`flavora_table_orders_${tableNum}`);
            localStorage.removeItem(`flavora_orders_${cleanT}`);
          } catch (e) { }
        }

          // Check for recently paid/completed order on this table belonging to CURRENT session
          const recentCompletedOrder = allOrderSources.find(ord => {
            const ordTableDigits = String(ord.table || ord.tableNumber || '').replace(/[^0-9]/g, '');
            const isMatch = ordTableDigits && cleanTableNum && String(parseInt(ordTableDigits, 10)) === String(parseInt(cleanTableNum, 10));
            const isPaidOrCompleted = ord.status === 'Completed' || ord.status === 'Paid' || ord.payment === 'Paid' || ord.paymentStatus === 'Paid';
            const belongsToCurrentSession = activeSess && (
              (ord.sessionId && (ord.sessionId === String(activeSess._id) || ord.sessionId === activeSess.sessionToken)) ||
              (ord.sessionToken && ord.sessionToken === activeSess.sessionToken)
            );
            return isMatch && isPaidOrCompleted && belongsToCurrentSession;
          });

          if (recentCompletedOrder) {
            const compId = recentCompletedOrder.orderId || recentCompletedOrder.id || recentCompletedOrder._id;
            if (compId && !sessionStorage.getItem(`flavora_rated_${compId}`) && !dismissedRatingOrderIds.current.has(compId)) {
              dismissedRatingOrderIds.current.add(compId);
              setRatingOrderData(recentCompletedOrder);
              setIsBillModalOpen(false);
              setEngagementTab('rating');
              setIsEngagementModalOpen(true);
            }
          }

        // 4. Determine resolved table status for customer view
        let resolvedStatus = 'Available';
        if ((matchedTbl && matchedTbl.status === 'Cleaning') || sessTableStatus === 'Cleaning') {
          resolvedStatus = 'Cleaning';
          let targetTime = matchedTbl && matchedTbl.cleaningUntil ? new Date(matchedTbl.cleaningUntil).getTime() : null;
          if (!targetTime) {
            const localKey = `flavora_cleaning_start_${matchedTbl?.num || matchedTbl?.number || tableNum}`;
            const startTime = localStorage.getItem(localKey);
            if (startTime) {
              targetTime = parseInt(startTime, 10) + (10 * 60 * 1000);
            }
          }
          const remainingMs = targetTime ? (targetTime - Date.now()) : 0;
          setTableCleaningInfo({
            isCleaning: true,
            tableNum: matchedTbl?.num || matchedTbl?.number || `T-${cleanTableNum.padStart(2, '0')}`,
            remainingSec: remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0
          });
        } else {
          setTableCleaningInfo(null);
          if (isBillGen || (matchedTbl && matchedTbl.status === 'Billing')) {
            resolvedStatus = 'Bill Generated';
            if (!autoPoppedBillRef.current) {
              autoPoppedBillRef.current = true;
              setIsBillModalOpen(true);
            }
          } else {
            autoPoppedBillRef.current = false;
            if (activeBackendOrders.length > 0 || (matchedTbl && matchedTbl.status === 'Occupied') || (activeSess && activeSess.status === 'ACTIVE')) {
              resolvedStatus = 'Occupied';
            } else if (matchedTbl && matchedTbl.status === 'Reserved') {
              resolvedStatus = 'Reserved';
            } else {
              resolvedStatus = 'Available';
            }
          }
        }

        setCurrentTableStatus(resolvedStatus);
      } catch (err) {
        console.warn("Could not fetch backend table status:", err);
      }
    };

    checkTableStatus();
    const interval = setInterval(checkTableStatus, 3000);

    const unsubSession = onSocketEvent('table_session_updated', (data) => {
      checkTableStatus();
    });
    const unsubTable = onSocketEvent('table_updated', (data) => {
      checkTableStatus();
    });
    const unsubOrder = onSocketEvent('order_status_updated', () => checkTableStatus());
    const unsubOrderCreated = onSocketEvent('order_created', () => checkTableStatus());

    // ── Lifecycle events: Chef Accept → Cooking → Ready, Waiter Serving → Served ──
    // These are the actual socket events emitted by the backend on each transition.
    // Without these, the customer tracking screen stayed stuck at "Placed" because
    // chef_accepted / chef_preparing / chef_ready never triggered checkTableStatus.
    const unsubChefAccepted  = onSocketEvent('chef_accepted',  () => checkTableStatus());
    const unsubChefPreparing = onSocketEvent('chef_preparing', () => checkTableStatus());
    const unsubChefReady     = onSocketEvent('chef_ready',     () => checkTableStatus());
    const unsubWaiterServing = onSocketEvent('waiter_serving', () => checkTableStatus());
    const unsubWaiterServed  = onSocketEvent('waiter_served',  () => checkTableStatus());
    const unsubOrderUpdated  = onSocketEvent('order_updated',  () => checkTableStatus());
    const unsubItemCancelled = onSocketEvent('order_item_cancelled', () => checkTableStatus());
    const unsubBillGen = onSocketEvent('bill_generated', (data) => {
      checkTableStatus();
      const cleanCurrentT = String(tableNum || '').replace(/[^0-9]/g, '');
      const eventT = String(data?.table || data?.order?.table || '').replace(/[^0-9]/g, '');
      if (!cleanCurrentT || (eventT && cleanCurrentT === eventT)) {
        setIsBillModalOpen(true);
      }
    });

    window.addEventListener('flavora_orders_updated', checkTableStatus);
    window.addEventListener('flavora_tables_updated', checkTableStatus);
    window.addEventListener('storage', checkTableStatus);
    return () => {
      clearInterval(interval);
      if (typeof unsubSession === 'function') unsubSession();
      if (typeof unsubTable === 'function') unsubTable();
      if (typeof unsubOrder === 'function') unsubOrder();
      if (typeof unsubOrderCreated === 'function') unsubOrderCreated();
      if (typeof unsubBillGen === 'function') unsubBillGen();
      if (typeof unsubChefAccepted === 'function') unsubChefAccepted();
      if (typeof unsubChefPreparing === 'function') unsubChefPreparing();
      if (typeof unsubChefReady === 'function') unsubChefReady();
      if (typeof unsubWaiterServing === 'function') unsubWaiterServing();
      if (typeof unsubWaiterServed === 'function') unsubWaiterServed();
      if (typeof unsubOrderUpdated === 'function') unsubOrderUpdated();
      if (typeof unsubItemCancelled === 'function') unsubItemCancelled();
      window.removeEventListener('flavora_orders_updated', checkTableStatus);
      window.removeEventListener('flavora_tables_updated', checkTableStatus);
      window.removeEventListener('storage', checkTableStatus);
    };
  }, [tableNum]);

  // Event-driven rating modal trigger (e.g. online settlement completed by customer)
  useEffect(() => {
    const handlePaymentCompleted = (e) => {
      const orderId = e?.detail?.orderId || placedTableOrders[0]?.orderId || ratingOrderData?.orderId;
      if (orderId && !sessionStorage.getItem(`flavora_rated_${orderId}`)) {
        setIsBillModalOpen(false);
        setEngagementTab('rating');
        setIsEngagementModalOpen(true);
      }
    };

    const handleOpenRatingModal = (e) => {
      setIsBillModalOpen(false);
      setEngagementTab('rating');
      setIsEngagementModalOpen(true);
    };

    window.addEventListener('flavora_payment_completed', handlePaymentCompleted);
    window.addEventListener('flavora_open_rating_modal', handleOpenRatingModal);
    return () => {
      window.removeEventListener('flavora_payment_completed', handlePaymentCompleted);
      window.removeEventListener('flavora_open_rating_modal', handleOpenRatingModal);
    };
  }, [placedTableOrders, ratingOrderData]);

  const isTableBillGenerated = Boolean(
    currentTableStatus === 'Bill Generated' ||
    tableOccupiedInfo?.isBillGenerated ||
    placedTableOrders.some(o =>
      o.isBillGenerated ||
      o.status === 'Bill Generated' ||
      o.status === 'Billing' ||
      o.payment === 'Awaiting Payment' ||
      o.paymentStatus === 'Awaiting Payment'
    )
  );

  const isAddDisabled = Boolean(
    !tableNum ||
    currentTableStatus === 'Cleaning' ||
    currentTableStatus === 'Bill Generated' ||
    isTableBillGenerated
  );

  const addDisabledReason = !tableNum
    ? 'Scan QR to Order'
    : currentTableStatus === 'Cleaning'
      ? 'Table Unavailable • Cleaning in Progress'
      : (isTableBillGenerated || currentTableStatus === 'Bill Generated')
        ? 'Bill Generated • Ordering Closed'
        : '';

  useEffect(() => {
    let isCancelled = false;

    const verifyAndSyncTableFromUrl = async () => {
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const urlTableParam = urlParams.get('table');
        const nextTable = urlTableParam && urlTableParam.trim() ? urlTableParam.trim().toUpperCase() : '';
        const urlQrToken = (urlParams.get('qrToken') || urlParams.get('token') || '').trim();
        const savedTable = (sessionStorage.getItem('flavora_scanned_table') || localStorage.getItem('flavora_scanned_table') || '').trim().toUpperCase();

        if (!nextTable) {
          if (!isCancelled) {
            setUnauthorizedTableAccess(false);
            setIsVerifyingTableQr(false);
          }
          return;
        }

        if (urlQrToken) {
          if (!isCancelled) setIsVerifyingTableQr(true);
          try {
            const res = await api.verifyTableQr(nextTable, urlQrToken);
            if (isCancelled) return;
            if (res && res.valid) {
              sessionStorage.setItem('flavora_scanned_table', nextTable);
              localStorage.setItem('flavora_scanned_table', nextTable);
              sessionStorage.setItem('flavora_scanned_qr_token', urlQrToken);
              localStorage.setItem('flavora_scanned_qr_token', urlQrToken);
              setUnauthorizedTableAccess(false);
              setIsVerifyingTableQr(false);
              if (nextTable !== tableNum) {
                setTableNum(nextTable);
                setActiveTableSession(null);
                setGuestName('');
                setCart({});
              }
              return;
            }
          } catch (err) {
            if (isCancelled) return;
          }
          setUnauthorizedTableAccess(true);
          setIsVerifyingTableQr(false);
          setTableNum('');
          setActiveTableSession(null);
          setPlacedTableOrders([]);
          setTableOccupiedInfo(null);
          return;
        }

        // No qrToken in URL: block if customer changed ?table= to a different table than their scanned table
        if (savedTable && normalizeTableCode(savedTable) !== normalizeTableCode(nextTable)) {
          setUnauthorizedTableAccess(true);
          setIsVerifyingTableQr(false);
          setTableNum('');
          setActiveTableSession(null);
          setPlacedTableOrders([]);
          setTableOccupiedInfo(null);
          return;
        }

        setUnauthorizedTableAccess(false);
        setIsVerifyingTableQr(false);
        if (nextTable !== tableNum) {
          setTableNum(nextTable);
          setActiveTableSession(null);
          setGuestName('');
          setCart({});
        }
      } catch (e) { }
    };

    verifyAndSyncTableFromUrl();
    window.addEventListener('popstate', verifyAndSyncTableFromUrl);
    return () => {
      isCancelled = true;
      window.removeEventListener('popstate', verifyAndSyncTableFromUrl);
    };
  }, [tableNum]);

  const confirmedDinerName = React.useMemo(() => {
    if (!activeTableSession) return '';
    const cleanTbl = String(tableNum || 'GENERAL').toUpperCase().replace(/[^A-Z0-9-]/g, '');
    const isGeneric = (n) => !n || ['guest diner', 'guest', 'valued guest', '-', 'n/a', 'null', 'undefined', 'test diner', 'test', 'test customer', 'test guest'].includes(String(n).trim().toLowerCase());
    
    const hasSubmittedOnThisDevice = sessionStorage.getItem(`flavora_order_submitted_${cleanTbl}_${activeTableSession.sessionToken}`) === 'true';

    // 1. Receptionist/Waiter seated guest name assigned to session
    if (activeTableSession.guestName && !isGeneric(activeTableSession.guestName)) {
      return activeTableSession.guestName.trim();
    }

    // 2. Only lock as confirmed card if an order has been submitted on this device
    if (hasSubmittedOnThisDevice) {
      const selfName = sessionStorage.getItem(`flavora_guest_name_${cleanTbl}_${activeTableSession.sessionToken}`);
      if (selfName && selfName.trim() && !isGeneric(selfName)) {
        return selfName.trim();
      }
      const cleanGuest = (guestName || '').trim();
      if (cleanGuest && !isGeneric(cleanGuest)) {
        return cleanGuest;
      }
    }

    return '';
  }, [activeTableSession, placedTableOrders, guestName, tableNum]);

  const updateCartState = (newCart, targetTbl, targetSessToken) => {
    setCart(newCart);
    try {
      const sess = targetSessToken || activeTableSession?.sessionToken;
      const key = getCartStorageKey(targetTbl || tableNum, sess);
      if (Object.keys(newCart).length === 0) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, JSON.stringify(newCart));
      }
      window.dispatchEvent(new Event('flavora_cart_updated'));
    } catch (e) { }
  };

  useEffect(() => {
    const handleCartSync = () => {
      try {
        const key = getCartStorageKey(tableNum, activeTableSession?.sessionToken);
        const saved = localStorage.getItem(key);
        if (saved) {
          setCart(JSON.parse(saved));
        } else {
          setCart({});
        }
      } catch (e) { }
    };
    window.addEventListener('flavora_cart_updated', handleCartSync);
    return () => window.removeEventListener('flavora_cart_updated', handleCartSync);
  }, [tableNum, activeTableSession?.sessionToken]);

  const getCartItemQuantity = (dishId) => {
    if (!cart || !dishId) return 0;
    let total = 0;
    Object.keys(cart).forEach(key => {
      const entry = cart[key];
      if (entry === undefined || entry === null) return;
      if (typeof entry === 'number') {
        if (key === dishId || key.startsWith(`${dishId}_`)) {
          total += entry;
        }
      } else if (typeof entry === 'object') {
        const entryDishId = entry.id || entry.menuItemId || entry.dishId || key.split('_')[0];
        if (entryDishId === dishId || key === dishId || key.startsWith(`${dishId}_`)) {
          total += Number(entry.quantity || entry.qty || 0);
        }
      }
    });
    return total;
  };

  const handleAddToCart = (id, qty = 1, options = null) => {
    if (!tableNum) {
      alert(`Ordering is available exclusively for Dine-In guests via Table QR Code. Please scan your dining table's QR code to unlock dish ordering.`);
      return;
    }
    if (currentTableStatus === 'Cleaning') {
      alert(`Table ${tableNum} is currently unavailable due to cleaning & sanitization. Please wait until table cleaning is completed.`);
      return;
    }
    if (isTableBillGenerated || currentTableStatus === 'Bill Generated') {
      alert(`The bill has already been generated for Table ${tableNum || 'this table'}. Additional items cannot be added.`);
      return;
    }

    const dish = findItemInCatalog(id, menuItems);
    const dishName = dish ? dish.name : id;
    const basePrice = options?.basePrice !== undefined ? Number(options.basePrice) : Number(dish?.price || 0);

    const spiceLevel = options?.spiceLevel || options?.selectedSpiceLevel || dish?.spiceLevel || dish?.spice || 'Medium';
    const spiceLevelPrice = options?.spiceLevelPrice !== undefined ? Number(options.spiceLevelPrice) : 0;

    const addOns = options?.selectedAddOns || options?.customizations || options?.addOns || [];
    const sortedAddOnsKey = addOns.map(a => (typeof a === 'string' ? a : (a.name || '')).trim().toLowerCase()).sort().join('|');

    const itemKey = `${id}_${spiceLevel.toLowerCase()}_${sortedAddOnsKey}`;

    const existingEntry = cart[itemKey] || (typeof cart[id] === 'object' ? cart[id] : null);
    const targetKey = existingEntry ? (cart[itemKey] ? itemKey : id) : itemKey;
    const currentQty = existingEntry ? Number(existingEntry.quantity || existingEntry.qty || 0) : (typeof cart[id] === 'number' ? cart[id] : 0);
    const newQty = currentQty + qty;

    const addOnsCost = addOns.reduce((sum, a) => sum + Number(a.price || 0), 0);
    const unitPrice = options?.unitPrice !== undefined ? Number(options.unitPrice) : (basePrice + spiceLevelPrice + addOnsCost);

    const newItemObj = {
      key: targetKey,
      menuItemId: id,
      id: id,
      name: dishName,
      basePrice: basePrice,
      spiceLevel: spiceLevel,
      selectedSpiceLevel: spiceLevel,
      spiceLevelPrice: spiceLevelPrice,
      selectedAddOns: addOns,
      addOns: addOns,
      customizations: addOns,
      instructions: options?.instructions || '',
      unitPrice: unitPrice,
      price: unitPrice,
      quantity: newQty,
      totalPrice: Number((unitPrice * newQty).toFixed(2))
    };

    const updated = { ...cart, [targetKey]: newItemObj };
    updateCartState(updated);
  };

  const handleDecreaseQty = (keyOrId) => {
    if (!keyOrId) return;

    let targetKey = keyOrId;
    let existing = cart[keyOrId];

    if (!existing) {
      const matchingKey = Object.keys(cart).find(k => {
        const entry = cart[k];
        if (!entry) return false;
        if (typeof entry === 'object') {
          const entryDishId = entry.id || entry.menuItemId || entry.dishId || k.split('_')[0];
          return entryDishId === keyOrId || k === keyOrId || k.startsWith(`${keyOrId}_`);
        }
        return k === keyOrId || k.startsWith(`${keyOrId}_`);
      });
      if (matchingKey) {
        targetKey = matchingKey;
        existing = cart[matchingKey];
      }
    }

    if (!existing) return;

    let updated = { ...cart };
    if (typeof existing === 'number') {
      if (existing <= 1) {
        delete updated[targetKey];
      } else {
        updated[targetKey] = existing - 1;
      }
    } else if (typeof existing === 'object') {
      const q = Number(existing.quantity || existing.qty || 1);
      if (q <= 1) {
        delete updated[targetKey];
      } else {
        const newQty = q - 1;
        updated[targetKey] = {
          ...existing,
          quantity: newQty,
          totalPrice: Number((existing.unitPrice * newQty).toFixed(2))
        };
      }
    }
    updateCartState(updated);
  };

  const handleDeleteItem = (keyOrId) => {
    const updated = { ...cart };
    delete updated[keyOrId];
    updateCartState(updated);
  };

  const handleClearCart = () => {
    updateCartState({});
  };

  const [menuItems, setMenuItems] = useState([]);

  useEffect(() => {
    const loadMenu = () => {
      const formatItem = (item) => {
        if (!item) return null;
        const extractName = (n) => {
          if (!n) return '';
          if (typeof n === 'string') return n;
          if (typeof n === 'number') return String(n);
          if (typeof n === 'object') return extractName(n.name || n.title || n.label || '');
          return String(n);
        };
        const cleanName = extractName(item.name || item.title || item) || 'Dish Item';

        return {
          id: item._id || item.id || cleanName,
          _id: item._id || item.id,
          rawId: String(item._id || item.id || ''),
          dishId: item._id || item.id || item.dishId,
          name: cleanName,
          category: typeof item.category === 'object' ? (item.category.name || String(item.category)) : (item.category || 'Main Course'),
          price: Number(item.price || 0),
          isVeg: item.isVeg !== undefined ? item.isVeg : true,
          available: item.available !== undefined ? item.available : (item.isAvailable !== undefined ? item.isAvailable : true),
          bestseller: item.bestseller !== undefined ? item.bestseller : (item.isBestseller !== undefined ? item.isBestseller : false),
          desc: typeof item.desc === 'object' ? (item.desc.desc || String(item.desc)) : (item.desc || ''),
          prepTime: typeof item.prepTime === 'object' ? String(item.prepTime.prepTime || '') : (item.prepTime || '15 mins'),
          spice: typeof item.spice === 'object' ? String(item.spice.spice || '') : (item.spiceLevel || item.spice || 'Medium'),
          img: resolveDishImageUrl(item)
        };
      };

      const mergedMap = new Map();

      // 1. Load Admin-saved dishes from localStorage (flavora_dishes)
      try {
        const savedLocal = localStorage.getItem('flavora_dishes');
        if (savedLocal) {
          const parsed = JSON.parse(savedLocal);
          if (Array.isArray(parsed) && parsed.length > 0) {
            parsed.forEach(item => {
              if (item && item.name) {
                const key = (item.name || '').toLowerCase().trim();
                mergedMap.set(key, formatItem(item));
              }
            });
          }
        }
      } catch (e) { }

      // Immediately set initial items from Admin local storage if present
      const initialItems = Array.from(mergedMap.values());
      setMenuItems(initialItems);

      // 2. Fetch live Admin menu items from backend API database
      api.getMenuItems()
        .then((data) => {
          if (Array.isArray(data) && data.length > 0) {
            const apiMap = new Map();
            data.forEach(item => {
              if (item && item.name) {
                const key = (item.name || '').toLowerCase().trim();
                apiMap.set(key, formatItem(item));
              }
            });
            const updatedItems = Array.from(apiMap.values());
            setMenuItems(updatedItems);
            try {
              localStorage.setItem('flavora_dishes', JSON.stringify(updatedItems));
            } catch (e) { }
          } else if (initialItems.length === 0) {
            setMenuItems([]);
          }
        })
        .catch((err) => {
          console.log('Using local Admin menu items on MenuPage:', err.message);
        });
    };

    loadMenu();
    window.addEventListener('flavora_dishes_updated', loadMenu);
    window.addEventListener('storage', loadMenu);
    return () => {
      window.removeEventListener('flavora_dishes_updated', loadMenu);
      window.removeEventListener('storage', loadMenu);
    };
  }, []);

  const KNOWN_CATEGORY_ICONS = {
    'all': '🍽️',
    'starters': '🥗',
    'main course': '🍲',
    'mains': '🍲',
    'curries': '🍛',
    'biryani': '🍚',
    'breads': '🫓',
    'south indian': '🥞',
    'southindian': '🥞',
    'desserts': '🍨',
    'beverages': '🥤',
    'thalis': '🍱',
    'combos': '🎁',
    'snacks': '🍿',
    'tandoori': '🍢',
    'soups': '🥣',
    'salads': '🥗'
  };

  const getCategoryIcon = (catName) => {
    const c = (catName || '').toLowerCase().trim();
    if (KNOWN_CATEGORY_ICONS[c]) return KNOWN_CATEGORY_ICONS[c];
    for (const [key, icon] of Object.entries(KNOWN_CATEGORY_ICONS)) {
      if (c.includes(key)) return icon;
    }
    return '✨';
  };

  // Build dynamic list of categories present in menuItems for the Category Drawer
  const dynamicCategories = React.useMemo(() => {
    const catMap = new Map();
    catMap.set('all', { id: 'all', label: 'All Dishes', icon: '🍽️' });

    // Default categories list
    const defaultCats = [
      { id: 'starters', label: 'Starters', icon: '🥗' },
      { id: 'main course', label: 'Main Course', icon: '🍲' },
      { id: 'curries', label: 'Curries', icon: '🍛' },
      { id: 'biryani', label: 'Biryani', icon: '🍚' },
      { id: 'breads', label: 'Breads', icon: '🫓' },
      { id: 'south indian', label: 'South Indian', icon: '🥞' },
      { id: 'desserts', label: 'Desserts', icon: '🍨' },
      { id: 'beverages', label: 'Beverages', icon: '🥤' }
    ];
    defaultCats.forEach(cat => catMap.set(cat.id, cat));

    // Extract any extra custom categories created by Admin
    (menuItems || []).forEach(item => {
      if (item && item.category) {
        const trimmed = item.category.trim();
        const lowerKey = trimmed.toLowerCase();
        if (!catMap.has(lowerKey)) {
          catMap.set(lowerKey, {
            id: lowerKey,
            label: trimmed,
            icon: getCategoryIcon(trimmed)
          });
        }
      }
    });

    return Array.from(catMap.values());
  }, [menuItems]);

  const matchCategory = (itemCategory, selectedCat) => {
    if (!selectedCat || selectedCat === 'all' || selectedCat === 'All') return true;
    const catLower = (itemCategory || 'Main Course').toLowerCase().trim();
    const selLower = selectedCat.toLowerCase().trim();

    if (selLower === 'mains' || selLower === 'main course' || selLower === 'main-course' || selLower === 'maincourse') {
      return (
        catLower.includes('main') ||
        catLower.includes('curry') ||
        catLower.includes('curries') ||
        catLower.includes('biryani') ||
        catLower.includes('gravy') ||
        catLower.includes('thali') ||
        catLower.includes('combo') ||
        catLower.includes('rice') ||
        catLower === 'main course' ||
        catLower === 'mains' ||
        !itemCategory
      );
    }
    if (selLower === 'starters' || selLower === 'starter') return catLower.includes('starter') || catLower.includes('appetizer') || catLower.includes('tandoori') || catLower.includes('kebab');
    if (selLower === 'curries' || selLower === 'curry') return catLower.includes('curry') || catLower.includes('curries') || catLower.includes('gravy') || catLower.includes('main');
    if (selLower === 'biryani') return catLower.includes('biryani') || catLower.includes('pulao') || catLower.includes('rice') || catLower.includes('main');
    if (selLower === 'breads' || selLower === 'bread') return catLower.includes('bread') || catLower.includes('roti') || catLower.includes('naan') || catLower.includes('paratha');
    if (selLower === 'desserts' || selLower === 'dessert') return catLower.includes('dessert') || catLower.includes('sweet') || catLower.includes('ice');
    if (selLower === 'beverages' || selLower === 'beverage') return catLower.includes('beverage') || catLower.includes('drink') || catLower.includes('shake') || catLower.includes('juice');
    if (selLower === 'southindian' || selLower === 'south indian') return catLower.includes('south') || catLower.includes('dosa') || catLower.includes('idli');

    return catLower === selLower || catLower.includes(selLower) || selLower.includes(catLower);
  };

  const filteredItems = menuItems.filter(item => {
    const matchesCategory = matchCategory(item.category, selectedCategory);
    const matchesVeg = vegOnly ? item.isVeg : true;
    const matchesSearch = item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (item.desc && item.desc.toLowerCase().includes(searchQuery.toLowerCase()));

    // Price filter matching
    let matchesPrice = true;
    const price = Number(item.price || 0);
    if (priceFilter === 'under200') matchesPrice = price <= 200;
    else if (priceFilter === 'under500') matchesPrice = price <= 500;
    else if (priceFilter === '500plus') matchesPrice = price > 500;

    // Spice filter matching
    let matchesSpice = true;
    if (spiceFilter !== 'all') {
      const itemSpice = String(item.spice || item.spiceLevel || 'Medium').toLowerCase();
      matchesSpice = itemSpice.includes(spiceFilter.toLowerCase());
    }

    return matchesCategory && matchesVeg && matchesSearch && matchesPrice && matchesSpice;
  }).sort((a, b) => {
    if (priceFilter === 'lowHigh') return (Number(a.price) || 0) - (Number(b.price) || 0);
    if (priceFilter === 'highLow') return (Number(b.price) || 0) - (Number(a.price) || 0);
    return 0;
  });

  const totalCartCount = Object.values(cart).reduce((sum, val) => sum + (typeof val === 'number' ? val : Number(val?.quantity || val?.qty || 1)), 0);
  const totalCartPrice = calculateCartTotal(cart, menuItems);

  // Group filtered dishes dynamically by category
  const getNormalizedCategoryKey = (cat) => {
    const c = (cat || '').toLowerCase().trim();
    if (!c || c === 'main course' || c === 'mains' || c === 'main-course' || c.includes('main')) return 'Main Course';
    if (c.includes('starter')) return 'Starters';
    if (c.includes('biryani')) return 'Biryani';
    if (c.includes('bread') || c.includes('roti') || c.includes('naan')) return 'Breads';
    if (c.includes('south')) return 'South Indian';
    if (c.includes('dessert') || c.includes('sweet')) return 'Desserts';
    if (c.includes('beverage') || c.includes('drink')) return 'Beverages';
    if (c.includes('curry') || c.includes('curries')) return 'Curries';
    return (cat || '').trim() || 'Main Course';
  };

  const groupedDishes = React.useMemo(() => {
    const groupsMap = {};

    filteredItems.forEach(item => {
      const normCat = getNormalizedCategoryKey(item.category);
      if (!groupsMap[normCat]) {
        groupsMap[normCat] = [];
      }
      groupsMap[normCat].push(item);
    });

    return Object.keys(groupsMap).map(catName => ({
      key: catName,
      icon: getCategoryIcon(catName),
      items: groupsMap[catName]
    }));
  }, [filteredItems]);

  const handleSendOrderToChefAndManager = async (e) => {
    e.preventDefault();
    if (isClosedNow) {
      alert(statusDetails.closedMessage);
      return;
    }
    if (currentTableStatus === 'Cleaning' || tableCleaningInfo?.isCleaning) {
      alert(`Table ${tableNum} is currently unavailable due to cleaning & sanitization. Please wait until table cleaning is completed.`);
      return;
    }
    if (isTableBillGenerated || currentTableStatus === 'Bill Generated') {
      alert(`The bill has already been generated for Table ${tableNum || 'your table'}. Additional items cannot be placed.`);
      return;
    }
    if (totalCartCount === 0) return;

    setIsSubmittingOrder(true);
    const orderItems = Object.entries(cart).map(([key, val]) => {
      if (typeof val === 'object' && val !== null) {
        return {
          menuItemId: val.menuItemId || val.id || key,
          id: val.id || val.menuItemId || key,
          name: val.name,
          basePrice: Number(val.basePrice || val.price || 0),
          spiceLevel: val.spiceLevel || val.selectedSpiceLevel || 'Medium',
          selectedSpiceLevel: val.selectedSpiceLevel || val.spiceLevel || 'Medium',
          spiceLevelPrice: Number(val.spiceLevelPrice || 0),
          selectedAddOns: val.selectedAddOns || val.addOns || [],
          addOns: val.selectedAddOns || val.addOns || [],
          unitPrice: Number(val.unitPrice || val.price || 0),
          price: Number(val.unitPrice || val.price || 0),
          quantity: Number(val.quantity || val.qty || 1),
          totalPrice: Number(val.totalPrice || ((val.unitPrice || val.price) * (val.quantity || 1)))
        };
      }
      const dish = findItemInCatalog(key, menuItems);
      const bPrice = dish ? dish.price : 0;
      return {
        menuItemId: dish ? (dish.id || dish._id) : key,
        id: dish ? (dish.id || dish._id) : key,
        name: dish ? dish.name : key,
        basePrice: bPrice,
        spiceLevel: 'Medium',
        selectedSpiceLevel: 'Medium',
        spiceLevelPrice: 0,
        selectedAddOns: [],
        addOns: [],
        unitPrice: bPrice,
        price: bPrice,
        quantity: Number(val || 1),
        totalPrice: bPrice * Number(val || 1)
      };
    });

    const activeTable = tableNum;
    const generatedOrderId = `ORD-${Math.floor(1000 + Math.random() * 9000)}`;

    const orderPayload = {
      orderId: generatedOrderId,
      table: activeTable,
      type: 'Dine-In',
      customer: guestName.trim() || 'Guest Diner',
      sessionId: activeTableSession?._id ? String(activeTableSession._id) : (activeTableSession?.sessionToken || ''),
      sessionToken: activeTableSession?.sessionToken || '',
      notes: chefNotes.trim(),
      items: orderItems,
      total: totalCartPrice,
      status: 'Placed',
      chefStatus: 'NEW',
      waiterStatus: 'PENDING'
    };

    try {
      // 1. Send HTTP POST request to backend API
      const persistedOrder = await api.createOrder(orderPayload);

      // 2. SUCCESS! The backend persisted the order document in MongoDB database.
      setIsSubmittingOrder(false);
      setIsCheckoutModalOpen(false);
      const sessTok = activeTableSession?.sessionToken || '';
      const cartKey = getCartStorageKey(activeTable || tableNum, sessTok);
      try {
        localStorage.removeItem(cartKey);
        localStorage.removeItem('flavora_active_cart'); // Clear legacy single key if exists
      } catch (e) { }
      setCart({});
      window.dispatchEvent(new Event('flavora_cart_updated'));
      if (guestName.trim()) {
        try {
          const cleanTbl = String(activeTable || tableNum || 'GENERAL').toUpperCase().replace(/[^A-Z0-9-]/g, '');
          sessionStorage.setItem(`flavora_guest_name_${cleanTbl}_${sessTok}`, guestName.trim());
          sessionStorage.setItem(`flavora_order_submitted_${cleanTbl}_${sessTok}`, 'true');
        } catch (e) { }
        setActiveTableSession(prev => prev ? { ...prev, guestName: guestName.trim() } : prev);
        setIsEditingName(false);
      }
      setChefNotes('');

      const backendOrderId = persistedOrder?.orderId || persistedOrder?._id || 'ORD-SUCCESS';

      // 3. Display order success modal ONLY with the backend-returned order ID
      setOrderSuccessMsg({
        table: persistedOrder?.table || activeTable,
        orderId: backendOrderId,
        total: persistedOrder?.total || totalCartPrice
      });

      // 4. Update local storage & table states
      try {
        const cleanT = activeTable.toUpperCase().replace('TABLE', '').replace('T-', '').trim();
        const savedOrders = Array.isArray(placedTableOrders) ? [...placedTableOrders] : [];

        const existingIdx = savedOrders.findIndex(o => {
          const oTable = String(o.table || '').toUpperCase().replace('TABLE', '').replace('T-', '').trim();
          return oTable === cleanT;
        });

        if (existingIdx >= 0) {
          const existingOrd = savedOrders[existingIdx];
          const mergedItems = [...(existingOrd.items || [])];
          orderItems.forEach(ni => {
            const mIdx = mergedItems.findIndex(mi => mi.name.toLowerCase() === ni.name.toLowerCase());
            if (mIdx >= 0) {
              mergedItems[mIdx].quantity = (mergedItems[mIdx].quantity || 1) + ni.quantity;
            } else {
              mergedItems.push({ ...ni });
            }
          });
          savedOrders[existingIdx] = {
            ...existingOrd,
            items: mergedItems,
            totalAmount: (existingOrd.totalAmount || 0) + totalCartPrice,
            orderId: backendOrderId
          };
        } else {
          savedOrders.push({
            orderId: backendOrderId,
            table: activeTable,
            customer: guestName.trim() || 'Guest Diner',
            items: orderItems,
            totalAmount: totalCartPrice,
            chefNotes: chefNotes.trim(),
            status: 'Placed'
          });
        }

        setPlacedTableOrders(savedOrders);
        localStorage.setItem(`flavora_table_orders_${cleanT}`, JSON.stringify(savedOrders));
        localStorage.setItem(`flavora_table_orders_${activeTable}`, JSON.stringify(savedOrders));
        localStorage.setItem(`flavora_orders_${cleanT}`, JSON.stringify(savedOrders));
        localStorage.setItem(`flavora_table_session_${cleanT}`, JSON.stringify({ isOccupied: true, orderId: backendOrderId }));
        window.dispatchEvent(new Event('flavora_orders_updated'));
      } catch (e) { }

      window.dispatchEvent(new Event('flavora_tables_updated'));
    } catch (err) {
      // API call failed! DO NOT show fake success modal or fake order ID!
      setIsSubmittingOrder(false);
      console.error('Failed to submit order to database:', err);
      alert(`Order placement failed: ${err.message || 'Server connection error. Please try again.'}`);
    }
  };

  const isFixedTableBarActive = Boolean(tableNum);

  if (isVerifyingTableQr) {
    return (
      <div style={{ minHeight: '75vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem', backgroundColor: '#F8FAFC' }}>
        <div style={{ background: '#FFFFFF', borderRadius: '20px', padding: '2rem 2.5rem', textAlign: 'center', border: '1px solid #E2E8F0', maxWidth: '400px', width: '100%' }}>
          <QrCode size={36} color="#0F4D3A" style={{ margin: '0 auto 1rem' }} />
          <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.15rem', fontWeight: 700, color: '#0F172A' }}>Verifying Table QR...</h3>
          <p style={{ margin: 0, fontSize: '0.9rem', color: '#64748B' }}>Confirming your dining table access.</p>
        </div>
      </div>
    );
  }

  if (unauthorizedTableAccess) {
    const lockedTable = (typeof window !== 'undefined' && (sessionStorage.getItem('flavora_scanned_table') || localStorage.getItem('flavora_scanned_table'))) || '';
    const lockedToken = (typeof window !== 'undefined' && (sessionStorage.getItem('flavora_scanned_qr_token') || localStorage.getItem('flavora_scanned_qr_token'))) || '';
    const returnUrl = lockedTable
      ? `/?table=${encodeURIComponent(lockedTable)}${lockedToken ? `&qrToken=${encodeURIComponent(lockedToken)}` : ''}`
      : '/menu';

    return (
      <div style={{ minHeight: '80vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem', backgroundColor: '#F8FAFC' }}>
        <div style={{ background: '#FFFFFF', borderRadius: '24px', padding: '2.25rem 1.75rem', textAlign: 'center', border: '1px solid #FECACA', boxShadow: '0 12px 30px rgba(15, 23, 42, 0.06)', maxWidth: '440px', width: '100%' }}>
          <div style={{ width: '64px', height: '64px', borderRadius: '999px', backgroundColor: '#FEF2F2', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1.25rem' }}>
            <Lock size={30} color="#DC2626" />
          </div>
          <h2 style={{ margin: '0 0 0.6rem', fontSize: '1.35rem', fontWeight: 800, color: '#0F172A' }}>
            Unauthorized Table Access
          </h2>
          <p style={{ margin: '0 0 1.5rem', fontSize: '0.95rem', lineHeight: 1.55, color: '#475569' }}>
            You are not authorized to view another table&apos;s details by changing the table number in the URL. Please scan the QR code placed on your dining table.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {lockedTable && (
              <button
                type="button"
                onClick={() => { window.location.href = returnUrl; }}
                style={{ padding: '0.8rem 1.25rem', borderRadius: '12px', border: 'none', backgroundColor: '#0F4D3A', color: '#FFFFFF', fontWeight: 700, fontSize: '0.95rem', cursor: 'pointer' }}
              >
                Return to My Table ({lockedTable})
              </button>
            )}
            <button
              type="button"
              onClick={() => { window.location.href = '/menu'; }}
              style={{ padding: '0.75rem 1.25rem', borderRadius: '12px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', color: '#334155', fontWeight: 600, fontSize: '0.9rem', cursor: 'pointer' }}
            >
              Browse General Menu
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (isMobile) {
    return (
      <div className="menu-page mobile-customer-view" style={{ position: 'relative', backgroundColor: '#F8FAFC', color: '#0F172A' }}>
        <CustomerMobileMenuView
          brandName={brandName}
          tableNum={tableNum}
          menuItems={menuItems}
          filteredItems={filteredItems}
          groupedDishes={groupedDishes}
          dynamicCategories={dynamicCategories}
          selectedCategory={selectedCategory}
          setSelectedCategory={setSelectedCategory}
          vegOnly={vegOnly}
          setVegOnly={setVegOnly}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          priceFilter={priceFilter}
          setPriceFilter={setPriceFilter}
          spiceFilter={spiceFilter}
          setSpiceFilter={setSpiceFilter}
          cart={cart}
          totalCartCount={totalCartCount}
          totalCartPrice={totalCartPrice}
          handleAddToCart={handleAddToCart}
          handleDecreaseQty={handleDecreaseQty}
          setSelectedDishForDetail={setSelectedDishForDetail}
          setIsCheckoutModalOpen={setIsCheckoutModalOpen}
          setIsCustomerOrdersModalOpen={setIsCustomerOrdersModalOpen}
          setIsCategoryDrawerOpen={setIsCategoryDrawerOpen}
          outOfStockItems={outOfStockItems}
          placedTableOrders={placedTableOrders}
          activeTableSession={activeTableSession}
          isClosedNow={isClosedNow}
          statusDetails={statusDetails}
          isTableBillGenerated={isTableBillGenerated}
          currentTableStatus={currentTableStatus}
          tableCleaningInfo={tableCleaningInfo}
          isAddDisabled={isAddDisabled}
          disabledReason={addDisabledReason}
          confirmedDinerName={confirmedDinerName}
          setIsOrderTrackingOpen={setIsOrderTrackingOpen}
          onViewBill={() => setIsBillModalOpen(true)}
        />

        {/* Category Drawer Modal */}
        {isCategoryDrawerOpen && (
          <div className="admin-modal-backdrop" onClick={() => setIsCategoryDrawerOpen(false)} style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: '0', zIndex: 10000 }}>
            <div
              className="admin-modal-card"
              onClick={(e) => e.stopPropagation()}
              style={{
                maxWidth: '520px',
                width: '100%',
                borderRadius: '24px 24px 0 0',
                overflow: 'hidden',
                boxShadow: '0 -10px 40px rgba(0,0,0,0.35)',
                backgroundColor: '#FFFFFF'
              }}
            >
              <div style={{ backgroundColor: '#0F2A1D', color: '#FFFFFF', padding: '1.1rem 1.4rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <Utensils size={22} strokeWidth={2.2} color="#FF8A00" />
                  <h3 style={{ color: '#FFFFFF', fontSize: '1.1rem', fontWeight: 800, margin: 0 }}>
                    Select Menu Category
                  </h3>
                </div>
                <button className="admin-modal-close" onClick={() => setIsCategoryDrawerOpen(false)} style={{ color: '#FFFFFF' }}>×</button>
              </div>

              <div style={{ padding: '1.25rem', backgroundColor: '#FAF6EE', maxHeight: '65vh', overflowY: 'auto' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem' }}>
                  {dynamicCategories.map((cat) => {
                    const isActive = selectedCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setSelectedCategory(cat.id);
                          setIsCategoryDrawerOpen(false);
                          window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
                          if (typeof document !== 'undefined') {
                            document.documentElement.scrollTop = 0;
                            document.body.scrollTop = 0;
                          }
                        }}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: '1rem 0.6rem',
                          borderRadius: '14px',
                          border: '2px solid',
                          borderColor: isActive ? '#FF8A00' : '#EAE3D2',
                          backgroundColor: isActive ? '#1E4636' : '#FFFFFF',
                          color: isActive ? '#FFFFFF' : '#0F2A1D',
                          fontWeight: 800,
                          fontSize: '0.82rem',
                          cursor: 'pointer',
                          boxShadow: isActive ? '0 6px 16px rgba(30,70,54,0.35)' : '0 2px 6px rgba(0,0,0,0.03)',
                          transition: 'all 0.15s ease',
                          gap: '0.4rem'
                        }}
                      >
                        <span style={{ fontSize: '1.6rem' }}>{cat.icon}</span>
                        <span style={{ textAlign: 'center', lineHeight: 1.2 }}>{cat.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ padding: '0.85rem 1.4rem', backgroundColor: '#FFFFFF', borderTop: '1px solid #EAE3D2', textAlign: 'center' }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setIsCategoryDrawerOpen(false)}
                  style={{ width: '100%', borderRadius: '10px', fontWeight: 800, padding: '0.65rem', borderColor: '#1E4636', color: '#1E4636' }}
                >
                  Close Category Menu
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Dish Detailed Info Modal */}
        {selectedDishForDetail && (
          <CustomerDishDetailModal
            dish={selectedDishForDetail}
            isBillGenerated={isTableBillGenerated}
            isAddDisabled={isAddDisabled}
            disabledReason={addDisabledReason}
            onClose={() => setSelectedDishForDetail(null)}
            onAddToCart={(dishObj, qty, options) => {
              if (isAddDisabled) {
                alert(addDisabledReason || 'Ordering is currently locked for this table.');
                return;
              }
              handleAddToCart(dishObj.id || dishObj._id, qty, options);
              setSelectedDishForDetail(null);
            }}
            language={currentLanguage}
          />
        )}

        {/* Real-time Order Tracking Modal */}
        {isOrderTrackingOpen && (
          <CustomerOrderTrackingModal
            activeOrder={placedTableOrders[0] || null}
            orders={placedTableOrders}
            tableNum={tableNum}
            onClose={() => setIsOrderTrackingOpen(false)}
            onAddMoreItems={() => setIsOrderTrackingOpen(false)}
            onViewBill={() => {
              setIsOrderTrackingOpen(false);
              setIsBillModalOpen(true);
            }}
          />
        )}

        {/* Live Running Bill Modal */}
        {isBillModalOpen && (
          <CustomerBillModal
            activeOrder={placedTableOrders[0] || ratingOrderData || null}
            tableNum={tableNum}
            onClose={() => setIsBillModalOpen(false)}
            onPaymentSuccess={() => {
              setAppliedCoupon(null);
              setIsBillModalOpen(false);
              setEngagementTab('rating');
              setIsEngagementModalOpen(true);
            }}
            onOpenRating={() => {
              setIsBillModalOpen(false);
              setEngagementTab('rating');
              setIsEngagementModalOpen(true);
            }}
            appliedCoupon={appliedCoupon}
            setAppliedCoupon={setAppliedCoupon}
            loyaltyPoints={250}
            brandSettings={{ brandName }}
          />
        )}

        {/* Engagement Modal */}
        {isEngagementModalOpen && (
          <CustomerEngagementModal
            activeTab={engagementTab}
            onClose={() => {
              setIsEngagementModalOpen(false);
              const compId = ratingOrderData?.orderId || ratingOrderData?.id || ratingOrderData?._id || placedTableOrders[0]?.orderId;
              if (compId) dismissedRatingOrderIds.current.add(compId);
            }}
            activeOrder={placedTableOrders[0] || ratingOrderData || null}
            tableNum={tableNum}
            currentLanguage={currentLanguage}
            onLanguageChange={(lang) => setCurrentLanguage(lang)}
          />
        )}

        {/* Mobile Checkout Modal */}
        {isCheckoutModalOpen && (
          <div className="admin-modal-backdrop customer-qr-checkout-backdrop" onClick={() => setIsCheckoutModalOpen(false)} style={{ zIndex: 99999 }}>
            <div
              className="admin-modal-card customer-qr-checkout-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="admin-modal-header customer-qr-modal-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0, flex: '1 1 auto' }}>
                  <ChefHat size={22} color="#FF8A00" style={{ flexShrink: 0 }} />
                  <h3 className="admin-modal-title customer-qr-modal-title">
                    {tableNum ? `Send Order — Table ${tableNum}` : 'Review Cart & Send Order'}
                  </h3>
                </div>
                <button
                  type="button"
                  className="admin-modal-close customer-qr-modal-close"
                  onClick={() => setIsCheckoutModalOpen(false)}
                  aria-label="Close modal"
                >
                  ×
                </button>
              </div>

              <form onSubmit={handleSendOrderToChefAndManager} className="customer-qr-modal-form">

                {/* Order Items Summary */}
                <div className="customer-qr-dishes-box">
                  <div className="customer-qr-dishes-header">
                    <span className="customer-qr-dishes-title">{tableNum ? `SELECTED DISHES (TABLE ${tableNum}):` : 'SELECTED DISHES IN YOUR CART:'}</span>
                    <div className="customer-qr-dishes-actions">
                      <span className="customer-qr-dish-count-badge">
                        {totalCartCount} {totalCartCount === 1 ? 'Dish' : 'Dishes'}
                      </span>
                    </div>
                  </div>

                  <div className="customer-qr-dishes-list">
                    {Object.entries(cart).map(([key, val]) => {
                      const isObj = typeof val === 'object' && val !== null;
                      const dish = isObj ? val : findItemInCatalog(key, menuItems);
                      if (!dish) return null;

                      const rawDishName = isObj ? (val.name?.name || val.name || dish.name) : dish.name;
                      const dishDisplayName = typeof rawDishName === 'object' ? (rawDishName?.name || String(rawDishName || 'Dish Item')) : String(rawDishName || 'Dish Item');

                      const itemQty = isObj ? (val.quantity || val.qty || 1) : val;
                      const itemUnitPrice = isObj ? (val.unitPrice !== undefined ? val.unitPrice : val.price) : dish.price;
                      const itemTotalPrice = isObj ? (val.totalPrice !== undefined ? val.totalPrice : itemUnitPrice * itemQty) : (dish.price * itemQty);
                      const rawSpice = isObj ? (val.spiceLevel || val.selectedSpiceLevel) : null;
                      const spiceName = typeof rawSpice === 'object' ? (rawSpice?.name || String(rawSpice)) : rawSpice;
                      const spiceAdj = isObj ? (val.spiceLevelPrice || 0) : 0;
                      const addOnsList = isObj ? (val.selectedAddOns || val.addOns || val.customizations || []) : [];

                      return (
                        <div key={key} className="customer-qr-cart-row" style={{ padding: '0.75rem 0', borderBottom: '1px solid #F1F5F9' }}>
                          <div className="customer-qr-cart-info" style={{ flex: 1 }}>
                            <div className="customer-qr-cart-name" style={{ fontWeight: 800, color: '#0F2A1D', fontSize: '0.92rem' }}>
                              {dishDisplayName}
                            </div>
                            
                            {/* Customization Details Badges */}
                            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
                              {spiceName && (
                                <span style={{ fontSize: '0.72rem', color: '#C2410C', backgroundColor: '#FFF7ED', border: '1px solid #FFEDD5', padding: '0.1rem 0.4rem', borderRadius: '4px', fontWeight: 700 }}>
                                  🌶️ {String(spiceName)}{spiceAdj > 0 ? ` (+₹${spiceAdj})` : ''}
                                </span>
                              )}
                              {addOnsList.length > 0 && addOnsList.map((a, aIdx) => {
                                const aName = typeof a === 'object' ? (a?.name?.name || a?.name || String(a)) : String(a);
                                const aPrice = typeof a === 'object' ? Number(a?.price || 0) : 0;
                                return (
                                  <span key={aIdx} style={{ fontSize: '0.72rem', color: '#166534', backgroundColor: '#F0FDF4', border: '1px solid #BBF7D0', padding: '0.1rem 0.4rem', borderRadius: '4px', fontWeight: 700 }}>
                                    + {aName} {aPrice > 0 ? `(+₹${aPrice})` : '(Free)'}
                                  </span>
                                );
                              })}
                            </div>

                            <div className="customer-qr-cart-unit-price" style={{ fontSize: '0.76rem', color: '#64748B', marginTop: '0.2rem', fontWeight: 600 }}>
                              Unit Price: ₹{itemUnitPrice}
                            </div>
                          </div>

                          <div className="customer-qr-cart-controls" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <div className="customer-qr-qty-picker">
                              <button
                                type="button"
                                onClick={() => handleDecreaseQty(key)}
                                className="customer-qr-qty-btn"
                                aria-label="Decrease quantity"
                              >
                                <Minus size={13} />
                              </button>
                              <span className="customer-qr-qty-val">{itemQty}</span>
                              <button
                                type="button"
                                disabled={isTableBillGenerated}
                                onClick={() => !isTableBillGenerated && handleAddToCart(dish.menuItemId || dish.id || key, 1, isObj ? val : null)}
                                className="customer-qr-qty-btn"
                                aria-label="Increase quantity"
                                style={{
                                  opacity: isTableBillGenerated ? 0.5 : 1,
                                  cursor: isTableBillGenerated ? 'not-allowed' : 'pointer'
                                }}
                              >
                                <Plus size={13} />
                              </button>
                            </div>
                            <span className="customer-qr-row-price" style={{ fontWeight: 900, color: '#166534', fontSize: '0.95rem', minWidth: '55px', textAlign: 'right' }}>
                              ₹{itemTotalPrice}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="customer-qr-total-row">
                    <span className="customer-qr-total-label">Total Amount Payable:</span>
                    <span>₹{totalCartPrice}</span>
                  </div>
                </div>

                {/* Table Number Display */}
                <div className="admin-form-group mb-3">
                  <label className="form-label" style={{ fontWeight: 800, fontSize: '0.84rem', color: '#475569', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Lock size={14} color="#1E4636" />
                    <span>Assigned Dining Table</span>
                  </label>

                  {tableNum ? (
                    <div style={{
                      backgroundColor: '#FAF6EE',
                      border: '1.5px solid #E5DBC8',
                      borderRadius: '10px',
                      padding: '0.65rem 0.95rem',
                      display: 'flex',
                      alignItems: 'center',
                      justify: 'space-between',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.02)'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span style={{
                          backgroundColor: '#E07A3C',
                          color: '#FFFFFF',
                          padding: '0.2rem 0.65rem',
                          borderRadius: '6px',
                          fontSize: '0.86rem',
                          fontWeight: 900,
                          letterSpacing: '0.02em'
                        }}>
                          Table {tableNum}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div style={{
                      backgroundColor: '#FEF2F2',
                      border: '1.5px solid #FCA5A5',
                      borderRadius: '10px',
                      padding: '0.65rem 0.95rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      color: '#991B1B',
                      fontSize: '0.82rem',
                      fontWeight: 700
                    }}>
                      <QrCode size={16} color="#DC2626" />
                      <span>No Table QR Code scanned. Please scan your dining table's QR code.</span>
                    </div>
                  )}
                </div>

                {/* DINER NAME INPUT / CONFIRMED CARD */}
                {confirmedDinerName && !isEditingName ? (
                  <div className="admin-form-group mb-3">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                      <label className="form-label" style={{ fontWeight: 800, fontSize: '0.84rem', color: '#166534', display: 'flex', alignItems: 'center', gap: '0.35rem', margin: 0 }}>
                        <UserCheck size={16} color="#15803D" />
                        <span>Diner Name</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setIsEditingName(true)}
                        style={{ fontSize: '0.72rem', color: '#166534', fontWeight: 800, backgroundColor: '#DCFCE7', border: 'none', padding: '0.2rem 0.55rem', borderRadius: '6px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
                      >
                        ✏️ Edit Name
                      </button>
                    </div>
                    <div style={{
                      backgroundColor: '#F0FDF4',
                      border: '1.5px solid #86EFAC',
                      borderRadius: '12px',
                      padding: '0.85rem 1rem',
                      color: '#166534',
                      boxShadow: '0 2px 6px rgba(22, 101, 52, 0.06)'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                          <span style={{ fontSize: '1.4rem' }}>👤</span>
                          <div>
                            <div style={{ color: '#0F2A1D', fontWeight: 900, fontSize: '1.08rem', lineHeight: 1.2 }}>
                              {confirmedDinerName}
                            </div>
                            <div style={{ fontSize: '0.74rem', color: '#15803D', fontWeight: 700, marginTop: '0.2rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                              <span>✅ Confirmed for Table {tableNum || ''}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="admin-form-group mb-3">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                      <label className="form-label" style={{ fontWeight: 700, fontSize: '0.86rem', color: '#0F2A1D', margin: 0 }}>
                        Your Name / Diner Name
                      </label>
                      {confirmedDinerName && isEditingName && (
                        <button
                          type="button"
                          onClick={() => setIsEditingName(false)}
                          style={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 700, background: 'none', border: 'none', cursor: 'pointer' }}
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      maxLength={20}
                      placeholder="Enter your full name (e.g. Kiran)"
                      value={guestName}
                      onChange={(e) => {
                        const sanitized = e.target.value
                          .replace(/[^a-zA-Z ]/g, '')
                          .replace(/^\s+/, '')
                          .replace(/\s{2,}/g, ' ')
                          .slice(0, 20);
                        setGuestName(sanitized);
                        try {
                          const cleanTbl = String(tableNum || 'GENERAL').toUpperCase().replace(/[^A-Z0-9-]/g, '');
                          sessionStorage.setItem(`flavora_guest_name_${cleanTbl}_${activeTableSession?.sessionToken || 'anon'}`, sanitized);
                        } catch (err) { }
                      }}
                      onBlur={(e) => {
                        const val = e.target.value
                          .replace(/[^a-zA-Z ]/g, '')
                          .replace(/^\s+/, '')
                          .replace(/\s{2,}/g, ' ')
                          .trim()
                          .slice(0, 20);
                        setGuestName(val);
                        if (!val) return;
                        try {
                          const cleanTbl = String(tableNum || 'GENERAL').toUpperCase().replace(/[^A-Z0-9-]/g, '');
                          sessionStorage.setItem(`flavora_guest_name_${cleanTbl}_${activeTableSession?.sessionToken || 'anon'}`, val);
                        } catch (err) { }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.target.blur();
                      }}
                      className="form-control"
                      style={{
                        padding: '0.75rem 1rem',
                        fontSize: '0.92rem',
                        borderRadius: '10px',
                        border: '1.5px solid #CBD5E1',
                        backgroundColor: '#FFFFFF',
                        fontWeight: 600
                      }}
                    />
                  </div>
                )}

                {/* Instructions for Chef */}
                <div className="admin-form-group mb-4">
                  <label className="form-label" style={{ fontWeight: 700 }}>Special Cooking Instructions for Chef</label>
                  <textarea
                    rows="2"
                    placeholder="e.g. Less spicy, extra butter, no green chilis..."
                    value={chefNotes}
                    onChange={(e) => setChefNotes(e.target.value)}
                    className="form-control"
                    style={{ fontSize: '0.88rem', minHeight: '85px' }}
                  />
                </div>

                {isClosedNow && (
                  <div style={{ backgroundColor: '#FEF2F2', border: '1px solid #FCA5A5', color: '#991B1B', padding: '0.7rem 0.9rem', borderRadius: '10px', fontSize: '0.8rem', fontWeight: 700, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Clock size={16} color="#DC2626" />
                    <span>Restaurant is currently closed. You can add dishes to cart, but order placement is disabled while closed.</span>
                  </div>
                )}

                {isTableBillGenerated && (
                  <div style={{ backgroundColor: '#FEF2F2', border: '1px solid #FCA5A5', color: '#991B1B', padding: '0.7rem 0.9rem', borderRadius: '10px', fontSize: '0.8rem', fontWeight: 700, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Clock size={16} color="#DC2626" />
                    <span>Bill has already been generated for Table {tableNum}. Additional items cannot be added or placed.</span>
                  </div>
                )}

                <div className="customer-qr-footer-actions">
                  <button
                    type="button"
                    className="btn btn-outline customer-qr-btn-secondary"
                    onClick={() => setIsCheckoutModalOpen(false)}
                  >
                    <span>{isTableBillGenerated ? 'Close' : 'Add More Items'}</span>
                  </button>

                  <button
                    type="submit"
                    disabled={isSubmittingOrder || isClosedNow || isTableBillGenerated}
                    className="btn btn-primary customer-qr-btn-primary"
                    style={{
                      backgroundColor: (isClosedNow || isTableBillGenerated) ? '#94A3B8' : '#FF8A00',
                      borderColor: (isClosedNow || isTableBillGenerated) ? '#94A3B8' : '#FF8A00',
                      cursor: (isClosedNow || isTableBillGenerated) ? 'not-allowed' : 'pointer',
                      opacity: (isClosedNow || isTableBillGenerated) ? 0.7 : 1
                    }}
                  >
                    <Send size={15} />
                    <span>{isClosedNow ? 'Closed for Orders' : (isTableBillGenerated ? 'Bill Generated • Ordering Closed' : (isSubmittingOrder ? 'Placing Order...' : 'Confirm & Place Order'))}</span>
                  </button>
                </div>

              </form>
            </div>
          </div>
        )}

        {/* Mobile Customer Orders Modal */}
        {isCustomerOrdersModalOpen && (
          <div className="admin-modal-backdrop" onClick={() => setIsCustomerOrdersModalOpen(false)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', zIndex: 99999 }}>
            <div
              className="admin-modal-card"
              onClick={(e) => e.stopPropagation()}
              style={{
                maxWidth: '480px',
                width: '100%',
                borderRadius: '18px',
                overflow: 'hidden',
                boxShadow: '0 20px 50px rgba(0,0,0,0.35)'
              }}
            >
              <div className="admin-modal-header" style={{ backgroundColor: '#0F2A1D', color: '#FFFFFF', padding: '1.25rem 1.4rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <span style={{ backgroundColor: '#E07A3C', color: '#FFFFFF', fontSize: '0.82rem', fontWeight: 800, padding: '0.2rem 0.6rem', borderRadius: '6px' }}>
                    Table {tableNum}
                  </span>
                  <h3 className="admin-modal-title" style={{ color: '#FFFFFF', fontSize: '1.1rem', margin: 0 }}>
                    My Table Ordered Items
                  </h3>
                </div>
                <button className="admin-modal-close" onClick={() => setIsCustomerOrdersModalOpen(false)} style={{ color: '#FFFFFF' }}>×</button>
              </div>

              <div style={{ padding: '1.4rem', maxHeight: '75vh', overflowY: 'auto' }}>
                {placedTableOrders.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '2rem 1rem', color: '#64748B' }}>
                    <ShoppingBag size={36} color="#94A3B8" style={{ margin: '0 auto 0.5rem auto' }} />
                    <div style={{ fontWeight: 700, color: '#1E4636' }}>No active orders placed for Table {tableNum}</div>
                    <div style={{ fontSize: '0.8rem', marginTop: '0.25rem' }}>Browse the menu and add dishes to place an order.</div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                    {placedTableOrders.map((ord, idx) => {
                      const itemsList = Array.isArray(ord.items) ? ord.items : [];
                      const activeItems = itemsList.filter(it => it.status !== 'CANCELLED' && it.status !== 'Cancelled');
                      const calculatedSum = activeItems.reduce((acc, it) => {
                        const q = Number(it.quantity || it.qty || it.count || 1);
                        const rawP = Number(it.price || it.unitPrice || 0);
                        const catalogMatch = (menuItems || []).find(m => (m.name || '').toLowerCase() === (it.name || '').toLowerCase());
                        const fp = rawP > 0 ? rawP : (catalogMatch ? Number(catalogMatch.price || 0) : 0);
                        return acc + (fp * q);
                      }, 0);

                      return (
                        <div key={ord._id || idx} style={{ backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '14px', padding: '1rem' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', borderBottom: '1px solid #CBD5E1', paddingBottom: '0.5rem' }}>
                            <span style={{ fontWeight: 800, fontSize: '0.85rem', color: '#0F2A1D' }}>Order #{ord.orderId || (ord._id ? ord._id.substring(18) : idx + 1)}</span>
                            <span style={{ fontSize: '0.74rem', fontWeight: 800, padding: '0.2rem 0.55rem', borderRadius: '6px', backgroundColor: ord.status === 'Ready' ? '#DCFCE7' : '#FEF3C7', color: ord.status === 'Ready' ? '#166534' : '#92400E' }}>
                              {ord.status || 'Placed'}
                            </span>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                            {activeItems.map((item, iIdx) => {
                              const rawItemName = typeof item.name === 'object' ? (item.name?.name || String(item.name || 'Dish Item')) : String(item.name || 'Dish Item');
                              return (
                                <div key={iIdx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}>
                                  <span>{rawItemName} x {item.quantity || item.qty || 1}</span>
                                  <span style={{ fontWeight: 700 }}>₹{(Number(item.price || 0)) * Number(item.quantity || item.qty || 1)}</span>
                                </div>
                              );
                            })}
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed #CBD5E1', marginTop: '0.75rem', paddingTop: '0.5rem', fontWeight: 900, color: '#0F2A1D', fontSize: '0.9rem' }}>
                            <span>Total</span>
                            <span>₹{calculatedSum}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Real-time Order Tracking Modal */}
        {isOrderTrackingOpen && (
          <CustomerOrderTrackingModal
            activeOrder={placedTableOrders[0] || null}
            orders={placedTableOrders}
            tableNum={tableNum}
            onClose={() => {
              setIsOrderTrackingOpen(false);
              setCustomerNavTab('menu');
            }}
            onAddMoreItems={() => {
              setIsOrderTrackingOpen(false);
              setCustomerNavTab('menu');
              window.scrollTo({ top: 400, behavior: 'smooth' });
            }}
            onViewBill={() => {
              setIsOrderTrackingOpen(false);
              setCustomerNavTab('bill');
              setIsBillModalOpen(true);
            }}
          />
        )}

        {/* Live Running Bill & Settlement Modal */}
        {isBillModalOpen && (
          <CustomerBillModal
            activeOrder={placedTableOrders[0] || ratingOrderData || null}
            tableNum={tableNum}
            onClose={() => {
              setIsBillModalOpen(false);
              setCustomerNavTab('menu');
            }}
            onPaymentSuccess={() => {
              setAppliedCoupon(null);
              setIsBillModalOpen(false);
              setCustomerNavTab('more');
              setEngagementTab('rating');
              setIsEngagementModalOpen(true);
            }}
            onOpenRating={() => {
              setIsBillModalOpen(false);
              setCustomerNavTab('more');
              setEngagementTab('rating');
              setIsEngagementModalOpen(true);
            }}
            appliedCoupon={appliedCoupon}
            setAppliedCoupon={setAppliedCoupon}
            loyaltyPoints={250}
            brandSettings={{ brandName }}
          />
        )}

        {/* Engagement Modal (Rating, Table Booking, Referral, Language) */}
        {isEngagementModalOpen && (
          <CustomerEngagementModal
            activeTab={engagementTab}
            onClose={() => {
              setIsEngagementModalOpen(false);
              setCustomerNavTab('menu');
              const compId = ratingOrderData?.orderId || ratingOrderData?.id || ratingOrderData?._id || placedTableOrders[0]?.orderId;
              if (compId) dismissedRatingOrderIds.current.add(compId);
            }}
            activeOrder={placedTableOrders[0] || ratingOrderData || null}
            tableNum={tableNum}
          />
        )}

        {/* Dish Detail Modal */}
        {selectedDishForDetail && (
          <CustomerDishDetailModal
            dish={selectedDishForDetail}
            onClose={() => setSelectedDishForDetail(null)}
            onAddToCart={handleAddToCart}
            cartQty={cart[selectedDishForDetail._id || selectedDishForDetail.id] || 0}
            isAddDisabled={isAddDisabled}
            disabledReason={addDisabledReason}
          />
        )}

        {/* Mobile Customer Bottom Nav */}
        <CustomerBottomNav
          activeTab={customerNavTab}
          activeOrderCount={placedTableOrders.length}
          onSelectTab={(tab) => {
            setCustomerNavTab(tab);
            if (tab === 'menu') {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            } else if (tab === 'orders') {
              setIsOrderTrackingOpen(true);
            } else if (tab === 'bill') {
              setIsBillModalOpen(true);
            } else if (tab === 'more') {
              setEngagementTab('rating');
              setIsEngagementModalOpen(true);
            }
          }}
        />
      </div>
    );
  }

  return (
    <div className="menu-page" style={{ position: 'relative', backgroundColor: '#FFFDF8', color: '#1A202C', paddingTop: isFixedTableBarActive ? '48px' : '0', paddingBottom: totalCartCount > 0 ? '6rem' : '0' }}>

      {/* ================= TABLE CLEANING NOTICE OVERLAY ================= */}
      {tableCleaningInfo?.isCleaning && (
        <div
          style={{
            backgroundColor: '#FFFBEB',
            borderBottom: '3px solid #F59E0B',
            padding: '1rem 1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            boxShadow: '0 4px 20px rgba(245, 158, 11, 0.2)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{ backgroundColor: '#FEF3C7', padding: '0.6rem', borderRadius: '12px', color: '#D97706' }}>
              <Sparkles size={24} />
            </div>
            <div>
              <div style={{ fontSize: '0.95rem', fontWeight: 900, color: '#92400E' }}>
                Table {tableCleaningInfo.tableNum} is currently being prepared.
              </div>
              <div style={{ fontSize: '0.8rem', color: '#B45309', fontWeight: 600, marginTop: '0.15rem' }}>
                Please wait until the table is available.
              </div>
            </div>
          </div>

          <div style={{ backgroundColor: '#FEF3C7', padding: '0.45rem 0.85rem', borderRadius: '10px', fontSize: '0.82rem', fontWeight: 800, color: '#D97706', fontFamily: 'monospace' }}>
            ⏱️ {Math.floor(tableCleaningInfo.remainingSec / 60)}m {tableCleaningInfo.remainingSec % 60}s
          </div>
        </div>
      )}

      {/* ================= CUSTOMER SEATED QR BADGE STRIP (SINGLE LINE FIT AT TOP) ================= */}
      {isFixedTableBarActive && (
        <div className="customer-seated-bar">
          {/* Left Side: Table Badge & Real-Time Table Status Badge */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0, flexShrink: 1 }}>
            <span style={{ backgroundColor: '#E07A3C', color: '#FFFFFF', padding: '0.2rem 0.6rem', borderRadius: '6px', fontSize: '0.78rem', fontWeight: 800, whiteSpace: 'nowrap', flexShrink: 0 }}>
              Table {tableNum}
            </span>
            {(() => {
              const statusUpper = String(currentTableStatus || '').toUpperCase();
              let statusText = 'Available';
              let badgeBg = '#DCFCE7';
              let badgeColor = '#166534';
              let badgeBorder = '1px solid #86EFAC';

              if (statusUpper === 'CLEANING' || tableCleaningInfo?.isCleaning) {
                statusText = 'Cleaning';
                badgeBg = '#FEF3C7';
                badgeColor = '#92400E';
                badgeBorder = '1px solid #FCD34D';
              } else if (
                statusUpper === 'OCCUPIED' ||
                statusUpper === 'ORDER IN PROGRESS' ||
                statusUpper === 'BILL GENERATED' ||
                statusUpper === 'BILLING' ||
                placedTableOrders.length > 0 ||
                (activeTableSession && activeTableSession.status === 'ACTIVE')
              ) {
                statusText = 'Occupied';
                badgeBg = '#FEF3C7';
                badgeColor = '#92400E';
                badgeBorder = '1px solid #FCD34D';
              } else if (statusUpper === 'RESERVED') {
                statusText = 'Reserved';
                badgeBg = '#EEF2FF';
                badgeColor = '#3730A3';
                badgeBorder = '1px solid #C7D2FE';
              }

              return (
                <span style={{
                  backgroundColor: badgeBg,
                  color: badgeColor,
                  padding: '0.2rem 0.55rem',
                  borderRadius: '9999px',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  whiteSpace: 'nowrap',
                  border: badgeBorder
                }}>
                  {statusText}
                </span>
              );
            })()}
          </div>

          {/* Right Side: My Orders (if any) + Cart Button */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
            {placedTableOrders.length > 0 && (
              <button
                type="button"
                onClick={() => setIsOrderTrackingOpen(true)}
                style={{
                  backgroundColor: '#F2C14E',
                  color: '#0F2A1D',
                  border: 'none',
                  padding: '0.25rem 0.55rem',
                  borderRadius: '8px',
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                  whiteSpace: 'nowrap'
                }}
              >
                <ShoppingBag size={12} />
                <span>Orders ({placedTableOrders.length})</span>
              </button>
            )}

            {/* Red Oval Cart Badge */}
            <button
              type="button"
              onClick={() => setIsCheckoutModalOpen(true)}
              style={{
                backgroundColor: '#B91C1C',
                color: '#FFFFFF',
                border: '1px solid rgba(255,255,255,0.3)',
                padding: '0.25rem 0.75rem',
                borderRadius: '9999px',
                fontSize: '0.76rem',
                fontWeight: 800,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.3rem',
                whiteSpace: 'nowrap',
                boxShadow: '0 2px 8px rgba(185, 28, 28, 0.4)'
              }}
            >
              <ShoppingBag size={13} />
              <span>Cart {totalCartCount > 0 ? `(${totalCartCount})` : ''}</span>
            </button>
          </div>
        </div>
      )}

      {/* Restaurant Closed Banner (Shown when restaurant is closed) */}
      {isClosedNow && (
        <div style={{
          backgroundColor: '#FEF2F2',
          border: '1.5px solid #FCA5A5',
          borderRadius: '14px',
          padding: '0.85rem 1.25rem',
          margin: '1rem auto 0.5rem auto',
          maxWidth: '1200px',
          display: 'flex',
          alignItems: 'center',
          gap: '0.85rem',
          boxShadow: '0 4px 16px rgba(220, 38, 38, 0.08)'
        }}>
          <div style={{ backgroundColor: '#DC2626', color: '#FFFFFF', padding: '0.55rem', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Clock size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#991B1B', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <span>🔴 RESTAURANT IS CURRENTLY CLOSED FOR ORDERS</span>
            </div>
            <p style={{ fontSize: '0.82rem', color: '#7F1D1D', margin: '0.2rem 0 0 0', fontWeight: 600 }}>
              {statusDetails.closedMessage}
            </p>
          </div>
        </div>
      )}

      {/* Scan QR Required Banner (Shown when customer opens menu without scanning a Table QR code) */}
      {!tableNum && (
        <div style={{
          backgroundColor: '#FFFBEB',
          border: '1.5px solid #FCD34D',
          borderRadius: '14px',
          padding: '0.85rem 1.25rem',
          margin: '1rem auto 0.5rem auto',
          maxWidth: '1200px',
          display: 'flex',
          alignItems: 'center',
          gap: '0.85rem',
          boxShadow: '0 4px 16px rgba(245, 158, 11, 0.08)'
        }}>
          <div style={{ backgroundColor: '#F59E0B', color: '#FFFFFF', padding: '0.55rem', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <QrCode size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#92400E', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <span>📲 Scan Table QR Code to Place an Order</span>
            </div>
            <p style={{ fontSize: '0.82rem', color: '#78350F', margin: '0.2rem 0 0 0', fontWeight: 600 }}>
              Ordering is available exclusively for Dine-In guests. Please scan the QR code on your dining table to unlock dish ordering.
            </p>
          </div>
        </div>
      )}

      {/* Active Table Order Info Banner */}
      {tableNum && currentTableStatus === 'Order in Progress' && (
        <div style={{
          backgroundColor: '#EFF6FF',
          border: '1.5px solid #60A5FA',
          borderRadius: '14px',
          padding: '0.85rem 1.25rem',
          margin: '1rem auto 0.5rem auto',
          maxWidth: '1200px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.85rem',
          boxShadow: '0 4px 16px rgba(37, 99, 235, 0.08)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div style={{ backgroundColor: '#2563EB', color: '#FFFFFF', padding: '0.55rem', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Clock size={22} />
            </div>
            <div>
              <div style={{ fontSize: '0.95rem', fontWeight: 900, color: '#1E40AF', display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <span>📍 Table {tableNum} — Order in Progress</span>
                <span style={{ backgroundColor: '#DBEAFE', color: '#1E40AF', fontSize: '0.72rem', padding: '0.15rem 0.55rem', borderRadius: '9999px', fontWeight: 800, border: '1px solid #BFDBFE' }}>
                  ⏳ Order in Progress
                </span>
              </div>
              <p style={{ fontSize: '0.82rem', color: '#1D4ED8', margin: '0.2rem 0 0 0', fontWeight: 600 }}>
                Dishes are currently being prepared or served for this table. Adding additional items is locked until the table becomes available.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Bill Generated Notice Banner */}
      {tableNum && (currentTableStatus === 'Bill Generated' || isTableBillGenerated) && (
        <div style={{
          backgroundColor: '#FFFBEB',
          border: '1.5px solid #FCD34D',
          borderRadius: '14px',
          padding: '0.85rem 1.25rem',
          margin: '1rem auto 0.5rem auto',
          maxWidth: '1200px',
          display: 'flex',
          alignItems: 'center',
          gap: '0.85rem',
          boxShadow: '0 4px 16px rgba(245, 158, 11, 0.08)'
        }}>
          <div style={{ backgroundColor: '#D97706', color: '#FFFFFF', padding: '0.55rem', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Clock size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.95rem', fontWeight: 900, color: '#92400E', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <span>🧾 Bill Generated for Table {tableNum}</span>
            </div>
            <p style={{ fontSize: '0.82rem', color: '#78350F', margin: '0.2rem 0 0 0', fontWeight: 600 }}>
              The bill has been generated for this table. Additional dishes cannot be placed until payment is completed.
            </p>
          </div>
        </div>
      )}

      {/* Success Alert Banner */}
      {orderSuccessMsg && (
        <div style={{ backgroundColor: '#DCFCE7', border: '1.5px solid #22C55E', color: '#166534', padding: '1rem 1.5rem', margin: '1.5rem auto', maxWidth: '800px', borderRadius: '12px', textAlign: 'center', boxShadow: '0 8px 24px rgba(0,0,0,0.08)' }}>
          <CheckCircle2 size={28} color="#22C55E" style={{ margin: '0 auto 0.5rem auto' }} />
          <h3 style={{ fontSize: '1.2rem', fontWeight: 800, margin: '0 0 0.25rem 0', color: '#166534' }}>
            🎉 Order Sent to Kitchen & Manager!
          </h3>
          <p style={{ fontSize: '0.9rem', margin: 0 }}>
            Order <strong>#{orderSuccessMsg.orderId}</strong> for <strong>{orderSuccessMsg.table}</strong> has been transmitted. Total: <strong>₹{orderSuccessMsg.total}</strong>
          </p>
          <button className="btn btn-outline" onClick={() => setOrderSuccessMsg(null)} style={{ marginTop: '0.75rem', padding: '0.35rem 1rem', fontSize: '0.8rem', backgroundColor: '#FFFFFF' }}>
            Dismiss
          </button>
        </div>
      )}

      {/* ================= 1. EDITORIAL PAGE HERO SECTION ================= */}
      <section style={{ backgroundColor: '#FAF6EE', padding: '1.25rem 1.5rem 1.25rem 1.5rem', textAlign: 'center', borderBottom: '1px solid #EAE3D2' }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto' }}>

          <h1 style={{ fontSize: 'clamp(2.2rem, 4vw, 3rem)', fontFamily: "var(--font-heading), 'Poppins', 'Inter', sans-serif", fontWeight: 800, color: '#1E4636', margin: '0 0 0.75rem 0', lineHeight: 1.15 }}>
            Dive Into Delicious Meal Dishes
          </h1>

          {/* Dynamic Single Source of Truth Horizontal Dish Strip */}
          <MenuDishStrip menuItems={menuItems} />

        </div>
      </section>

      {/* ================= 2. SEARCH & VEG TOGGLE BAR ================= */}
      <section style={{ backgroundColor: '#FAF6EE', padding: '1rem 1.25rem', borderBottom: '1px dashed #E2D7C5' }}>
        <div className="customer-filter-bar-container" style={{ maxWidth: '1200px', margin: '0 auto' }}>

          {/* Search Box */}
          <div style={{ position: 'relative', flexGrow: 1, minWidth: 0, width: '100%' }}>
            <Search size={18} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: '#64748B' }} />
            <input
              type="text"
              placeholder="Search dishes, ingredients..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                height: '44px',
                paddingLeft: '2.6rem',
                paddingRight: '1rem',
                borderRadius: '9999px',
                border: '1.5px solid #D8CEBC',
                backgroundColor: '#FFFFFF',
                fontSize: '0.9rem',
                fontWeight: 600,
                outline: 'none',
                boxSizing: 'border-box'
              }}
            />
          </div>

          {/* Filters Group (Veg Toggle + Price Dropdown + Spice Level Dropdown) */}
          <div className="customer-filter-scroll-group">

            {/* Veg Only Toggle Switch */}
            <div
              onClick={() => setVegOnly(!vegOnly)}
              title={vegOnly ? "Showing Veg Only dishes (Click to show all)" : "Click to filter Veg Only dishes"}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: '#FFFFFF',
                padding: '0.45rem 0.85rem',
                borderRadius: '16px',
                border: '1.5px solid #CBD5E1',
                cursor: 'pointer',
                userSelect: 'none',
                flexShrink: 0,
                boxShadow: '0 2px 6px rgba(0,0,0,0.04)',
                height: '42px',
                boxSizing: 'border-box'
              }}
            >
              {/* Horizontal Pill Track */}
              <div
                style={{
                  width: '46px',
                  height: '16px',
                  borderRadius: '10px',
                  backgroundColor: vegOnly ? '#DCFCE7' : '#E2E8F0',
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  transition: 'background-color 0.25s ease'
                }}
              >
                {/* Sliding Green Veg Square Knob */}
                <div
                  style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '7px',
                    border: '2px solid #166534',
                    backgroundColor: '#FFFFFF',
                    boxShadow: '0 2px 6px rgba(0,0,0,0.15)',
                    position: 'absolute',
                    top: '-4px',
                    left: vegOnly ? '24px' : '-2px',
                    transition: 'left 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  {/* Center Green Dot */}
                  <div
                    style={{
                      width: '10px',
                      height: '10px',
                      borderRadius: '50%',
                      backgroundColor: '#166534'
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Price Range Filter Dropdown */}
            <select
              value={priceFilter}
              onChange={(e) => setPriceFilter(e.target.value)}
              style={{
                padding: '0.45rem 0.85rem',
                borderRadius: '16px',
                border: '1.5px solid #CBD5E1',
                backgroundColor: '#FFFFFF',
                fontSize: '0.82rem',
                fontWeight: 700,
                color: '#334155',
                cursor: 'pointer',
                outline: 'none',
                height: '42px',
                flexShrink: 0,
                boxSizing: 'border-box'
              }}
            >
              <option value="all">💰 All Prices</option>
              <option value="under200">Under ₹200</option>
              <option value="under500">Under ₹500</option>
              <option value="500plus">₹500+</option>
              <option value="lowHigh">Price: Low to High</option>
              <option value="highLow">Price: High to Low</option>
            </select>

            {/* Spice Level Filter Dropdown */}
            <select
              value={spiceFilter}
              onChange={(e) => setSpiceFilter(e.target.value)}
              style={{
                padding: '0.45rem 0.85rem',
                borderRadius: '16px',
                border: '1.5px solid #CBD5E1',
                backgroundColor: '#FFFFFF',
                fontSize: '0.82rem',
                fontWeight: 700,
                color: '#334155',
                cursor: 'pointer',
                outline: 'none',
                height: '42px',
                flexShrink: 0,
                boxSizing: 'border-box'
              }}
            >
              <option value="all">🌶️ All Spice Levels</option>
              <option value="Mild">Mild</option>
              <option value="Medium">Medium</option>
              <option value="Spicy">Spicy</option>
            </select>

          </div>

        </div>
      </section>

      {/* ================= 3. ALL DISHES EDITORIAL LIST GROUPED BY CATEGORY ================= */}
      <section style={{ backgroundColor: '#FAF6EE', padding: '2rem 1.5rem 1.5rem 1.5rem' }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto' }}>

          {/* Centered Section Header */}
          <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '36px', height: '36px', borderRadius: '50%', backgroundColor: '#EBF4F0', marginBottom: '0.5rem' }}>
              <Sparkles size={18} color="#1E4636" />
            </div>
            <h2 style={{ fontSize: '2.2rem', fontFamily: "var(--font-heading), 'Poppins', 'Inter', sans-serif", fontWeight: 800, color: '#1E4636', margin: 0 }}>
              {brandName} Culinary Special Menu
            </h2>
            <p style={{ color: '#64748B', fontSize: '0.92rem', marginTop: '0.3rem' }}>
              Hand-crafted gourmet recipes, clay-roasted kebabs, and authentic royal flavors.
            </p>
          </div>

          {filteredItems.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '3rem 1.5rem', backgroundColor: '#FFFFFF', borderRadius: '16px', border: '1px dashed #D8CEBC' }}>
              <Utensils size={40} style={{ color: '#94A3B8', marginBottom: '1rem' }} />
              <h3 style={{ color: '#1E4636', fontSize: '1.25rem', fontWeight: 800, marginBottom: '0.5rem' }}>No dishes found</h3>
              <p style={{ color: '#64748B', fontSize: '0.9rem' }}>Try adjusting your search query or category filter.</p>
            </div>
          ) : (
            <div>
              {groupedDishes.map(group => (
                <div key={group.key} style={{ marginBottom: '2rem' }}>

                  {/* Category Alignment Section Title Header */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '1.25rem', borderBottom: '2px solid #EAE3D2', paddingBottom: '0.5rem' }}>
                    <span style={{ fontSize: '1.4rem' }}>{group.icon}</span>
                    <h3 style={{ fontSize: '1.35rem', fontWeight: 800, color: '#1E4636', margin: 0, fontFamily: "var(--font-heading), 'Poppins', sans-serif" }}>
                      {group.key}
                    </h3>
                  </div>

                  {/* 2-Column Clean Grid of Aligned Dish Rows under this Category */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: '1.25rem 2rem' }}>
                    {group.items.map(item => {
                      const qty = cart[item.id] || 0;
                      const itemId = item._id || item.id;
                      const isOutInStore = outOfStockItems.includes(itemId) || outOfStockItems.includes(item.name);
                      const isAvailable = item.available !== false && item.isAvailable !== false && !isOutInStore;

                      return (
                        <div
                          key={item.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.85rem',
                            paddingBottom: '1.25rem',
                            borderBottom: '1px dashed #E2D7C5',
                            position: 'relative'
                          }}
                        >
                          {/* Left: Thumbnail Image */}
                          <div
                            onClick={() => setSelectedDishForDetail(item)}
                            style={{ width: '68px', height: '68px', borderRadius: '12px', overflow: 'hidden', flexShrink: 0, position: 'relative', boxShadow: '0 4px 12px rgba(0,0,0,0.06)', cursor: 'pointer' }}
                          >
                            <img
                              src={resolveDishImageUrl(item)}
                              alt=""
                              onError={(e) => {
                                e.currentTarget.onerror = null;
                                e.currentTarget.src = '/hero_dish_2.png';
                              }}
                              style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: isAvailable ? 1 : 0.6 }}
                            />
                            {!isAvailable && (
                              <div style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <span style={{ fontSize: '0.62rem', fontWeight: 800, color: '#FFFFFF', backgroundColor: '#DC2626', padding: '2px 5px', borderRadius: '4px' }}>OFFLINE</span>
                              </div>
                            )}
                          </div>

                          {/* Middle: Dish Info */}
                          <div style={{ flexGrow: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.2rem', flexWrap: 'wrap' }}>
                              {/* Veg / Non-Veg Indicator */}
                              <span style={{ display: 'inline-block', width: '14px', height: '14px', border: `2px solid ${item.isVeg ? '#166534' : '#DC2626'}`, borderRadius: '3px', position: 'relative', flexShrink: 0 }}>
                                <span style={{ position: 'absolute', inset: '2px', backgroundColor: item.isVeg ? '#166534' : '#DC2626', borderRadius: '50%' }}></span>
                              </span>

                              <h3
                                onClick={() => setSelectedDishForDetail(item)}
                                style={{ fontSize: '1rem', fontWeight: 800, color: '#0F2A1D', margin: 0, fontFamily: "var(--font-heading), 'Poppins', 'Inter', sans-serif", lineHeight: 1.25, cursor: 'pointer' }}
                              >
                                {item.name}
                              </h3>

                              {item.bestseller && (
                                <span style={{ backgroundColor: '#FEF3C7', color: '#92400E', fontSize: '0.64rem', fontWeight: 800, padding: '0.1rem 0.4rem', borderRadius: '9999px', border: '1px solid #FCD34D' }}>
                                  ⭐ Best
                                </span>
                              )}
                            </div>

                            <p style={{ fontSize: '0.82rem', color: '#64748B', margin: '0 0 0.35rem 0', lineHeight: 1.35, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                              {item.desc || 'Prepared fresh with premium ingredients & hand-ground spices.'}
                            </p>

                            <div style={{ fontSize: '0.75rem', color: '#94A3B8', fontWeight: 600 }}>
                              ⏱️ {item.prepTime || '15 mins'} • {item.spice || 'Medium'}
                            </div>
                          </div>

                          {/* Right: Price & Interactive Action */}
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.5rem', flexShrink: 0 }}>
                            <span style={{ fontSize: '1.15rem', fontWeight: 900, color: '#1E4636' }}>
                              ₹{item.price}
                            </span>

                            {!isAvailable ? (
                              <button
                                type="button"
                                disabled
                                style={{
                                  backgroundColor: '#CBD5E1',
                                  color: '#64748B',
                                  cursor: 'not-allowed',
                                  opacity: 0.85,
                                  border: '1px solid #94A3B8',
                                  boxShadow: 'none',
                                  fontWeight: 700,
                                  fontSize: '0.78rem',
                                  padding: '0.35rem 0.85rem',
                                  borderRadius: '8px'
                                }}
                              >
                                Out of Stock
                              </button>
                            ) : !tableNum ? (
                              <span style={{ fontSize: '0.75rem', color: '#94A3B8', fontWeight: 700, fontStyle: 'italic', backgroundColor: '#F1F5F9', padding: '0.3rem 0.75rem', borderRadius: '6px', border: '1px solid #E2E8F0' }}>
                                Scan QR to Order
                              </span>
                            ) : isAddDisabled ? (
                              <button
                                type="button"
                                disabled
                                title={
                                  currentTableStatus === 'Cleaning'
                                    ? `Table ${tableNum} is currently unavailable due to cleaning & sanitization.`
                                    : currentTableStatus === 'Order in Progress'
                                      ? `Table ${tableNum} currently has an order in progress.`
                                      : isTableBillGenerated || currentTableStatus === 'Bill Generated'
                                        ? `Bill has already been generated for Table ${tableNum}. Additional items cannot be added.`
                                        : 'Table is currently unavailable.'
                                }
                                style={{
                                  backgroundColor: '#F1F5F9',
                                  color: '#94A3B8',
                                  border: '1.5px solid #CBD5E1',
                                  borderRadius: '8px',
                                  padding: '0.45rem 1rem',
                                  fontWeight: 800,
                                  fontSize: '0.78rem',
                                  cursor: 'not-allowed',
                                  whiteSpace: 'nowrap'
                                }}
                              >
                                <span>
                                  {currentTableStatus === 'Cleaning'
                                    ? 'CLEANING'
                                    : currentTableStatus === 'Order in Progress'
                                      ? 'IN PROGRESS'
                                      : isTableBillGenerated || currentTableStatus === 'Bill Generated'
                                        ? 'BILL GEN'
                                        : 'LOCKED'}
                                </span>
                              </button>
                            ) : qty > 0 ? (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#1E4636', color: '#FFFFFF', padding: '0.2rem 0.5rem', borderRadius: '8px' }}>
                                <button
                                  type="button"
                                  onClick={() => handleDecreaseQty(item.id)}
                                  style={{ background: 'none', border: 'none', color: '#FFFFFF', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '2px' }}
                                >
                                  <Minus size={14} />
                                </button>
                                <span style={{ fontWeight: 800, fontSize: '0.88rem', minWidth: '18px', textAlign: 'center' }}>{qty}</span>
                                <button
                                  type="button"
                                  disabled={isAddDisabled}
                                  onClick={() => !isAddDisabled && handleAddToCart(item.id)}
                                  style={{ background: 'none', border: 'none', color: isAddDisabled ? '#94A3B8' : '#FFFFFF', cursor: isAddDisabled ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', padding: '2px' }}
                                >
                                  <Plus size={14} />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleAddToCart(item.id)}
                                style={{
                                  backgroundColor: '#1E4636',
                                  color: '#FFFFFF',
                                  border: 'none',
                                  borderRadius: '8px',
                                  padding: '0.45rem 1.25rem',
                                  fontWeight: 800,
                                  fontSize: '0.82rem',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  letterSpacing: '0.04em',
                                  boxShadow: '0 2px 8px rgba(30, 70, 54, 0.25)',
                                  transition: 'transform 0.15s ease'
                                }}
                              >
                                <span>ADD</span>
                              </button>
                            )}
                          </div>

                        </div>
                      );
                    })}
                  </div>

                </div>
              ))}
            </div>
          )}

        </div>
      </section>



      {/* Swiggy-Style Circular Floating MENU Button at Bottom-Right (Orange, Icon Only) */}
      <button
        type="button"
        onClick={() => setIsCategoryDrawerOpen(true)}
        aria-label="Open Menu Categories"
        className="customer-floating-menu-btn"
        onMouseEnter={(e) => {
          e.currentTarget.style.transform = 'scale(1.08)';
          e.currentTarget.style.boxShadow = '0 12px 32px rgba(255, 122, 0, 0.6)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.transform = 'scale(1)';
          e.currentTarget.style.boxShadow = '0 8px 25px rgba(255, 122, 0, 0.45)';
        }}
      >
        <UtensilsCrossed size={26} strokeWidth={2.4} color="#FFFFFF" />
      </button>



      {/* ================= 6. CATEGORY SELECTION BOTTOM DRAWER ================= */}
      {isCategoryDrawerOpen && (
        <div className="admin-modal-backdrop" onClick={() => setIsCategoryDrawerOpen(false)} style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: '0', zIndex: 10000 }}>
          <div
            className="admin-modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: '520px',
              width: '100%',
              borderRadius: '24px 24px 0 0',
              overflow: 'hidden',
              boxShadow: '0 -10px 40px rgba(0,0,0,0.35)',
              backgroundColor: '#FFFFFF'
            }}
          >
            {/* Drawer Header */}
            <div style={{ backgroundColor: '#0F2A1D', color: '#FFFFFF', padding: '1.1rem 1.4rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <Utensils size={22} strokeWidth={2.2} color="#FF8A00" />
                <h3 style={{ color: '#FFFFFF', fontSize: '1.1rem', fontWeight: 800, margin: 0 }}>
                  Select Menu Category
                </h3>
              </div>
              <button className="admin-modal-close" onClick={() => setIsCategoryDrawerOpen(false)} style={{ color: '#FFFFFF' }}>×</button>
            </div>

            {/* Categories Grid List */}
            <div style={{ padding: '1.25rem', backgroundColor: '#FAF6EE', maxHeight: '65vh', overflowY: 'auto' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem' }}>
                {dynamicCategories.map((cat) => {
                  const isActive = selectedCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setSelectedCategory(cat.id);
                        setIsCategoryDrawerOpen(false);
                      }}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '1rem 0.6rem',
                        borderRadius: '14px',
                        border: '2px solid',
                        borderColor: isActive ? '#FF8A00' : '#EAE3D2',
                        backgroundColor: isActive ? '#1E4636' : '#FFFFFF',
                        color: isActive ? '#FFFFFF' : '#0F2A1D',
                        fontWeight: 800,
                        fontSize: '0.82rem',
                        cursor: 'pointer',
                        boxShadow: isActive ? '0 6px 16px rgba(30,70,54,0.35)' : '0 2px 6px rgba(0,0,0,0.03)',
                        transition: 'all 0.15s ease',
                        gap: '0.4rem'
                      }}
                    >
                      <span style={{ fontSize: '1.6rem' }}>{cat.icon}</span>
                      <span style={{ textAlign: 'center', lineHeight: 1.2 }}>{cat.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ padding: '0.85rem 1.4rem', backgroundColor: '#FFFFFF', borderTop: '1px solid #EAE3D2', textAlign: 'center' }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setIsCategoryDrawerOpen(false)}
                style={{ width: '100%', borderRadius: '10px', fontWeight: 800, padding: '0.65rem', borderColor: '#1E4636', color: '#1E4636' }}
              >
                Close Category Menu
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ================= 7. CHECKOUT MODAL FOR TABLE ORDERING ================= */}
      {isCheckoutModalOpen && (
        <div className="admin-modal-backdrop customer-qr-checkout-backdrop" onClick={() => setIsCheckoutModalOpen(false)}>
          <div
            className="admin-modal-card customer-qr-checkout-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="admin-modal-header customer-qr-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0, flex: '1 1 auto' }}>
                <ChefHat size={22} color="#FF8A00" style={{ flexShrink: 0 }} />
                <h3 className="admin-modal-title customer-qr-modal-title">
                  {tableNum ? `Send Order — Table ${tableNum}` : 'Review Cart & Send Order'}
                </h3>
              </div>
              <button
                type="button"
                className="admin-modal-close customer-qr-modal-close"
                onClick={() => setIsCheckoutModalOpen(false)}
                aria-label="Close modal"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSendOrderToChefAndManager} className="customer-qr-modal-form">

              {/* Order Items Summary */}
              <div className="customer-qr-dishes-box">
                <div className="customer-qr-dishes-header">
                  <span className="customer-qr-dishes-title">{tableNum ? `SELECTED DISHES (TABLE ${tableNum}):` : 'SELECTED DISHES IN YOUR CART:'}</span>
                  <div className="customer-qr-dishes-actions">
                    <span className="customer-qr-dish-count-badge">
                      {totalCartCount} {totalCartCount === 1 ? 'Dish' : 'Dishes'}
                    </span>
                  </div>
                </div>

                <div className="customer-qr-dishes-list">
                  {Object.entries(cart).map(([id, qty]) => {
                    const numQty = typeof qty === 'object' && qty !== null ? Number(qty.quantity || qty.qty || 1) : Number(qty || 0);
                    if (numQty <= 0) return null;
                    const rawId = typeof qty === 'object' && qty !== null && qty.id ? qty.id : id.split('_')[0];
                    const dish = findItemInCatalog(rawId, menuItems) || (typeof qty === 'object' ? qty : null);
                    if (!dish) return null;

                    const rawDishName = dish?.name;
                    const dishDisplayName = typeof rawDishName === 'object' ? (rawDishName?.name || String(rawDishName || 'Dish Item')) : String(rawDishName || 'Dish Item');
                    const unitPrice = typeof qty === 'object' && qty !== null && qty.unitPrice !== undefined ? Number(qty.unitPrice) : Number(dish?.price || 0);
                    return (
                      <div key={id} className="customer-qr-cart-row">
                        {/* Left: Dish Name & Unit Price */}
                        <div className="customer-qr-cart-info">
                          <div className="customer-qr-cart-name">
                            {dishDisplayName}
                          </div>
                          <div className="customer-qr-cart-unit-price">₹{unitPrice} each</div>
                        </div>

                        {/* Right: Quantity Adjuster & Row Total */}
                        <div className="customer-qr-cart-controls">
                          <div className="customer-qr-qty-picker">
                            <button
                              type="button"
                              onClick={() => handleDecreaseQty(dish.id || id)}
                              className="customer-qr-qty-btn"
                              aria-label="Decrease quantity"
                            >
                              <Minus size={13} />
                            </button>
                            <span className="customer-qr-qty-val">{numQty}</span>
                            <button
                              type="button"
                              disabled={isTableBillGenerated}
                              onClick={() => !isTableBillGenerated && handleAddToCart(dish.id || id)}
                              className="customer-qr-qty-btn"
                              aria-label="Increase quantity"
                              style={{
                                opacity: isTableBillGenerated ? 0.5 : 1,
                                cursor: isTableBillGenerated ? 'not-allowed' : 'pointer'
                              }}
                            >
                              <Plus size={13} />
                            </button>
                          </div>
                          <span className="customer-qr-row-price">₹{unitPrice * numQty}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="customer-qr-total-row">
                  <span className="customer-qr-total-label">Total Amount Payable:</span>
                  <span>₹{totalCartPrice}</span>
                </div>
              </div>

              {/* Table Number Display (Locked from QR scan - strictly non-editable) */}
              <div className="admin-form-group mb-3">
                <label className="form-label" style={{ fontWeight: 800, fontSize: '0.84rem', color: '#475569', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Lock size={14} color="#1E4636" />
                  <span>Assigned Dining Table</span>
                </label>

                {tableNum ? (
                  <div style={{
                    backgroundColor: '#FAF6EE',
                    border: '1.5px solid #E5DBC8',
                    borderRadius: '10px',
                    padding: '0.65rem 0.95rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.02)'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span style={{
                        backgroundColor: '#E07A3C',
                        color: '#FFFFFF',
                        padding: '0.2rem 0.65rem',
                        borderRadius: '6px',
                        fontSize: '0.86rem',
                        fontWeight: 900,
                        letterSpacing: '0.02em'
                      }}>
                        Table {tableNum}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div style={{
                    backgroundColor: '#FEF2F2',
                    border: '1.5px solid #FCA5A5',
                    borderRadius: '10px',
                    padding: '0.65rem 0.95rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    color: '#991B1B',
                    fontSize: '0.82rem',
                    fontWeight: 700
                  }}>
                    <QrCode size={16} color="#DC2626" />
                    <span>No Table QR Code scanned. Please scan your dining table's QR code.</span>
                  </div>
                )}
              </div>

              {/* DINER NAME INPUT / CONFIRMED CARD */}
              {confirmedDinerName && !isEditingName ? (
                <div className="admin-form-group mb-3">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                    <label className="form-label" style={{ fontWeight: 800, fontSize: '0.84rem', color: '#166534', display: 'flex', alignItems: 'center', gap: '0.35rem', margin: 0 }}>
                      <UserCheck size={16} color="#15803D" />
                      <span>Diner Name</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsEditingName(true)}
                      style={{ fontSize: '0.72rem', color: '#166534', fontWeight: 800, backgroundColor: '#DCFCE7', border: 'none', padding: '0.2rem 0.55rem', borderRadius: '6px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
                    >
                      ✏️ Edit Name
                    </button>
                  </div>
                  <div style={{
                    backgroundColor: '#F0FDF4',
                    border: '1.5px solid #86EFAC',
                    borderRadius: '12px',
                    padding: '0.85rem 1rem',
                    color: '#166534',
                    boxShadow: '0 2px 6px rgba(22, 101, 52, 0.06)'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                        <span style={{ fontSize: '1.4rem' }}>👤</span>
                        <div>
                          <div style={{ color: '#0F2A1D', fontWeight: 900, fontSize: '1.08rem', lineHeight: 1.2 }}>
                            {confirmedDinerName}
                          </div>
                          <div style={{ fontSize: '0.74rem', color: '#15803D', fontWeight: 700, marginTop: '0.2rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                            <span>✅ Confirmed for Table {tableNum || ''}</span>
                          </div>
                        </div>
                      </div>

                    </div>
                  </div>
                </div>
              ) : (
                <div className="admin-form-group mb-3">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                    <label className="form-label" style={{ fontWeight: 700, fontSize: '0.86rem', color: '#0F2A1D', margin: 0 }}>
                      Your Name / Diner Name
                    </label>
                    {confirmedDinerName && isEditingName && (
                      <button
                        type="button"
                        onClick={() => setIsEditingName(false)}
                        style={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 700, background: 'none', border: 'none', cursor: 'pointer' }}
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    maxLength={20}
                    placeholder="Enter your full name (e.g. Kiran)"
                    value={guestName}
                    onChange={(e) => {
                      const sanitized = e.target.value
                        .replace(/[^a-zA-Z ]/g, '')
                        .replace(/^\s+/, '')
                        .replace(/\s{2,}/g, ' ')
                        .slice(0, 20);
                      setGuestName(sanitized);
                      try {
                        const cleanTbl = String(tableNum || 'GENERAL').toUpperCase().replace(/[^A-Z0-9-]/g, '');
                        sessionStorage.setItem(`flavora_guest_name_${cleanTbl}_${activeTableSession?.sessionToken || 'anon'}`, sanitized);
                      } catch (err) { }
                    }}
                    onBlur={(e) => {
                      const val = e.target.value
                        .replace(/[^a-zA-Z ]/g, '')
                        .replace(/^\s+/, '')
                        .replace(/\s{2,}/g, ' ')
                        .trim()
                        .slice(0, 20);
                      setGuestName(val);
                      if (!val) return;
                      try {
                        const cleanTbl = String(tableNum || 'GENERAL').toUpperCase().replace(/[^A-Z0-9-]/g, '');
                        sessionStorage.setItem(`flavora_guest_name_${cleanTbl}_${activeTableSession?.sessionToken || 'anon'}`, val);
                      } catch (err) { }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.target.blur();
                    }}
                    className="form-control"
                    style={{
                      borderRadius: '10px',
                      padding: '0.75rem 0.95rem',
                      fontSize: '0.92rem',
                      fontWeight: 600,
                      border: '1.5px solid #CBD5E1',
                      backgroundColor: '#FFFFFF'
                    }}
                  />
                </div>
              )}

              {/* Instructions for Chef */}
              <div className="admin-form-group mb-4">
                <label className="form-label" style={{ fontWeight: 700 }}>Special Cooking Instructions for Chef</label>
                <textarea
                  rows="2"
                  placeholder="e.g. Less spicy, extra butter, no green chilis..."
                  value={chefNotes}
                  onChange={(e) => setChefNotes(e.target.value)}
                  className="form-control"
                  style={{ fontSize: '0.88rem', minHeight: '85px' }}
                />
              </div>

              {isClosedNow && (
                <div style={{ backgroundColor: '#FEF2F2', border: '1px solid #FCA5A5', color: '#991B1B', padding: '0.7rem 0.9rem', borderRadius: '10px', fontSize: '0.8rem', fontWeight: 700, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Clock size={16} color="#DC2626" />
                  <span>Restaurant is currently closed. You can add dishes to cart, but order placement is disabled while closed.</span>
                </div>
              )}

              {isTableBillGenerated && (
                <div style={{ backgroundColor: '#FEF2F2', border: '1px solid #FCA5A5', color: '#991B1B', padding: '0.7rem 0.9rem', borderRadius: '10px', fontSize: '0.8rem', fontWeight: 700, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Clock size={16} color="#DC2626" />
                  <span>Bill has already been generated for Table {tableNum}. Additional items cannot be added or placed.</span>
                </div>
              )}

              <div className="customer-qr-footer-actions">
                <button
                  type="button"
                  className="btn btn-outline customer-qr-btn-secondary"
                  onClick={() => setIsCheckoutModalOpen(false)}
                >
                  <span>{isTableBillGenerated ? 'Close' : 'Add More Items'}</span>
                </button>

                <button
                  type="submit"
                  disabled={isSubmittingOrder || isClosedNow || isTableBillGenerated}
                  className="btn btn-primary customer-qr-btn-primary"
                  style={{
                    backgroundColor: (isClosedNow || isTableBillGenerated) ? '#94A3B8' : '#FF8A00',
                    borderColor: (isClosedNow || isTableBillGenerated) ? '#94A3B8' : '#FF8A00',
                    cursor: (isClosedNow || isTableBillGenerated) ? 'not-allowed' : 'pointer',
                    opacity: (isClosedNow || isTableBillGenerated) ? 0.7 : 1
                  }}
                >
                  <Send size={15} />
                  <span>{isClosedNow ? 'Closed for Orders' : (isTableBillGenerated ? 'Bill Generated • Ordering Closed' : (isSubmittingOrder ? 'Placing Order...' : 'Confirm & Place Order'))}</span>
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* ================= 8. CUSTOMER "MY TABLE ORDERS ONLY" MODAL ================= */}
      {isCustomerOrdersModalOpen && (
        <div className="admin-modal-backdrop" onClick={() => setIsCustomerOrdersModalOpen(false)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div
            className="admin-modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: '480px',
              width: '100%',
              borderRadius: '18px',
              overflow: 'hidden',
              boxShadow: '0 20px 50px rgba(0,0,0,0.35)'
            }}
          >
            <div className="admin-modal-header" style={{ backgroundColor: '#0F2A1D', color: '#FFFFFF', padding: '1.25rem 1.4rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <span style={{ backgroundColor: '#E07A3C', color: '#FFFFFF', fontSize: '0.82rem', fontWeight: 800, padding: '0.2rem 0.6rem', borderRadius: '6px' }}>
                  Table {tableNum}
                </span>
                <h3 className="admin-modal-title" style={{ color: '#FFFFFF', fontSize: '1.1rem', margin: 0 }}>
                  My Table Ordered Items
                </h3>
              </div>
              <button className="admin-modal-close" onClick={() => setIsCustomerOrdersModalOpen(false)} style={{ color: '#FFFFFF' }}>×</button>
            </div>

            <div style={{ padding: '1.4rem', maxHeight: '75vh', overflowY: 'auto' }}>
              {placedTableOrders.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem 1rem', color: '#64748B' }}>
                  <ShoppingBag size={36} color="#94A3B8" style={{ margin: '0 auto 0.5rem auto' }} />
                  <div style={{ fontWeight: 700, color: '#1E4636' }}>No active orders placed for Table {tableNum}</div>
                  <div style={{ fontSize: '0.8rem', marginTop: '0.25rem' }}>Browse the menu and add dishes to place an order.</div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                  {placedTableOrders.map((ord, idx) => {
                    const itemsList = Array.isArray(ord.items) ? ord.items : [];

                    // Filter active non-cancelled items for total calculation
                    const activeItems = itemsList.filter(it => it.status !== 'CANCELLED' && it.status !== 'Cancelled');
                    const calculatedSum = activeItems.reduce((acc, it) => {
                      const q = Number(it.quantity || it.qty || it.count || 1);
                      const rawP = Number(it.price || it.unitPrice || 0);
                      const catalogMatch = (menuItems || []).find(m => (m.name || '').toLowerCase() === (it.name || '').toLowerCase());
                      const fp = rawP > 0 ? rawP : (catalogMatch ? Number(catalogMatch.price || 0) : 0);
                      return acc + (fp * q);
                    }, 0);

                    const displayTotal = calculatedSum;

                    // Collect unique cancelled dish names for explicit display
                    const cancelledNames = [];

                    itemsList.forEach(it => {
                      if (it.status === 'CANCELLED' || it.status === 'Cancelled') {
                        const rawName = typeof it.name === 'object' ? (it.name?.name || 'Dish Item') : (it.name || 'Dish Item');
                        const nameStr = String(rawName).trim();
                        if (nameStr && nameStr !== 'Dish Item' && !cancelledNames.includes(nameStr)) {
                          cancelledNames.push(nameStr);
                        }
                      }
                    });

                    const noteText = String(ord.chefNotes || ord.notes || '');
                    if (noteText.includes('Cancelled dishes:')) {
                      const match = noteText.match(/Cancelled dishes:\s*([^|(]+)/i);
                      if (match && match[1]) {
                        const parts = match[1].split(',').map(s => (typeof s === 'object' ? String(s.name || '') : String(s)).trim()).filter(Boolean);
                        parts.forEach(p => {
                          let resolved = p;
                          if (/^[0-9a-fA-F]{24}$/.test(p)) {
                            const matchInItems = (ord.items || []).find(i => String(i._id || i.id || i.itemId || i.dishId || '') === p);
                            if (matchInItems && matchInItems.name) {
                              resolved = typeof matchInItems.name === 'object' ? (matchInItems.name.name || '') : String(matchInItems.name);
                            } else {
                              const matchInCat = (menuItems || []).find(m => String(m._id || m.id || m.rawId || m.dishId || '') === p);
                              if (matchInCat && matchInCat.name) {
                                resolved = typeof matchInCat.name === 'object' ? (matchInCat.name.name || '') : String(matchInCat.name);
                              } else resolved = '';
                            }
                          }
                          const cleanStr = String(resolved || '').trim();
                          if (cleanStr && cleanStr !== 'Dish Item' && !cancelledNames.includes(cleanStr)) {
                            cancelledNames.push(cleanStr);
                          }
                        });
                      }
                    }

                    // Filter out cancellation metadata from chef notes
                    const cleanChefNote = (() => {
                      const n = String(ord.chefNotes || ord.notes || '').trim();
                      if (!n) return '';
                      const parts = n.split('|').map(p => p.trim()).filter(p =>
                        p &&
                        !p.toLowerCase().includes('cancelled dishes') &&
                        !p.toLowerCase().includes('customer changed mind') &&
                        !p.toLowerCase().includes('dish item')
                      );
                      return parts.join(' | ');
                    })();

                    return (
                      <div key={ord.orderId || idx} style={{ backgroundColor: '#FAF6EE', border: '1.5px solid #EAE3D2', borderRadius: '14px', padding: '1rem 1.1rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem', borderBottom: '1px solid #EAE3D2', paddingBottom: '0.45rem' }}>
                          <div>
                            <span style={{ fontWeight: 800, color: '#1E4636', fontSize: '0.92rem' }}>#{ord.orderId || `ORD-${idx + 1}`}</span>
                            <span style={{ fontSize: '0.76rem', color: '#64748B', marginLeft: '0.5rem' }}>Dine-In • Table {tableNum}</span>
                          </div>
                          <span style={{ backgroundColor: '#DCFCE7', color: '#15803D', fontSize: '0.72rem', fontWeight: 800, padding: '0.2rem 0.55rem', borderRadius: '9999px' }}>
                            ● {ord.status || 'Preparing in Kitchen'}
                          </span>
                        </div>

                        {/* Items List */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginBottom: '0.65rem' }}>
                          {itemsList.map((it, i) => {
                            const isCancelledItem = it.status === 'CANCELLED' || it.status === 'Cancelled';
                            const qty = Number(it.quantity || it.qty || it.count || 1);
                            const rawP = Number(it.price || it.unitPrice || 0);
                            const rawName = typeof it.name === 'object' ? (it.name?.name || 'Dish Item') : (it.name || 'Dish Item');
                            const itemName = String(rawName);
                            const catalogMatch = (menuItems || []).find(m => (m.name || '').toLowerCase() === itemName.toLowerCase());
                            const price = rawP > 0 ? rawP : (catalogMatch ? Number(catalogMatch.price || 0) : 0);
                            const itemTotal = price * qty;

                            return (
                              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.86rem', color: isCancelledItem ? '#94A3B8' : '#334155' }}>
                                <span style={{ textDecoration: isCancelledItem ? 'line-through' : 'none' }}>
                                  <strong style={{ color: isCancelledItem ? '#94A3B8' : '#E07A3C', marginRight: '0.35rem' }}>{qty}x</strong>
                                  {itemName}
                                </span>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                  <span style={{ fontWeight: 700, color: isCancelledItem ? '#94A3B8' : '#1E4636', textDecoration: isCancelledItem ? 'line-through' : 'none' }}>₹{itemTotal}</span>
                                  {isCancelledItem && (
                                    <span style={{ fontSize: '0.68rem', fontWeight: 800, backgroundColor: '#FEE2E2', color: '#991B1B', border: '1px solid #FCA5A5', padding: '0.15rem 0.45rem', borderRadius: '6px' }}>
                                      ❌ Cancelled
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Explicit Cancelled Items Block */}
                        {cancelledNames.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', marginTop: '0.4rem', marginBottom: '0.65rem', padding: '0.5rem 0.65rem', backgroundColor: '#FEF2F2', border: '1px solid #FCA5A5', borderRadius: '8px' }}>
                            {cancelledNames.map((name, cIdx) => (
                              <div key={cIdx} style={{ fontSize: '0.82rem', fontWeight: 800, color: '#991B1B', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                <span>🔴 Cancelled:</span>
                                <span style={{ fontWeight: 900 }}>{typeof name === 'object' ? (name.name || String(name)) : String(name)}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Optional Custom Chef Note */}
                        {cleanChefNote && (
                          <div style={{ fontSize: '0.78rem', color: '#9A3412', backgroundColor: '#FFF7ED', padding: '0.4rem 0.6rem', borderRadius: '6px', marginBottom: '0.65rem' }}>
                            📝 Note: {cleanChefNote}
                          </div>
                        )}

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '0.4rem', borderTop: '1px dashed #D5C9B5', fontWeight: 900, color: '#0F2A1D', fontSize: '0.95rem' }}>
                          <span>Order Total</span>
                          <span style={{ color: '#E07A3C' }}>₹{displayTotal}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="admin-modal-footer" style={{ justifyContent: 'space-between', backgroundColor: '#F8FAFC' }}>
              <div style={{ fontSize: '0.82rem', color: '#64748B', fontWeight: 600 }}>
                📍 Table {tableNum} Dine-In Session
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setIsCustomerOrdersModalOpen(false)}
                  style={{ backgroundColor: '#FF8A00', color: '#FFFFFF', border: 'none', fontWeight: 800, fontSize: '0.82rem', padding: '0.45rem 0.9rem', borderRadius: '8px', cursor: 'pointer' }}
                >
                  + Add More Dishes
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setIsCustomerOrdersModalOpen(false)}
                  style={{ backgroundColor: '#1E4636', color: '#FFFFFF', border: 'none', fontWeight: 800, fontSize: '0.82rem', padding: '0.45rem 0.9rem', borderRadius: '8px', cursor: 'pointer' }}
                >
                  Close
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* ================= 9. NEW CUSTOMER ENHANCEMENT MODALS ================= */}

      {/* Dish Detailed Info Modal */}
      {selectedDishForDetail && (
        <CustomerDishDetailModal
          dish={selectedDishForDetail}
          isBillGenerated={isTableBillGenerated}
          isAddDisabled={isAddDisabled}
          disabledReason={addDisabledReason}
          onClose={() => setSelectedDishForDetail(null)}
          onAddToCart={(dishObj, qty, options) => {
            if (isAddDisabled) {
              alert(addDisabledReason || 'Ordering is currently locked for this table.');
              return;
            }
            handleAddToCart(dishObj.id || dishObj._id, qty, options);
            setSelectedDishForDetail(null);
          }}
          language={currentLanguage}
        />
      )}

      {/* Real-time Order Tracking Modal */}
      {/* Customer Mobile Order Tracking Modal */}
      {isOrderTrackingOpen && (
        <CustomerOrderTrackingModal
          activeOrder={placedTableOrders[0] || null}
          orders={placedTableOrders}
          tableNum={tableNum}
          onClose={() => {
            setIsOrderTrackingOpen(false);
            setCustomerNavTab('menu');
          }}
          onAddMoreItems={() => {
            setIsOrderTrackingOpen(false);
            setCustomerNavTab('menu');
            window.scrollTo({ top: 400, behavior: 'smooth' });
          }}
          onViewBill={() => {
            setIsOrderTrackingOpen(false);
            setCustomerNavTab('bill');
            setIsBillModalOpen(true);
          }}
        />
      )}

      {/* Live Running Bill & Settlement Modal */}
      {isBillModalOpen && (
        <CustomerBillModal
          activeOrder={placedTableOrders[0] || ratingOrderData || null}
          tableNum={tableNum}
          onClose={() => {
            setIsBillModalOpen(false);
            setCustomerNavTab('menu');
          }}
          onPaymentSuccess={() => {
            setAppliedCoupon(null);
            setIsBillModalOpen(false);
            setCustomerNavTab('more');
            setEngagementTab('rating');
            setIsEngagementModalOpen(true);
          }}
          onOpenRating={() => {
            setIsBillModalOpen(false);
            setCustomerNavTab('more');
            setEngagementTab('rating');
            setIsEngagementModalOpen(true);
          }}
          appliedCoupon={appliedCoupon}
          setAppliedCoupon={setAppliedCoupon}
          loyaltyPoints={250}
          brandSettings={{ brandName }}
        />
      )}

      {/* Engagement Modal (Rating, Table Booking, Referral, Language) */}
      {isEngagementModalOpen && (
        <CustomerEngagementModal
          activeTab={engagementTab}
          onClose={() => {
            setIsEngagementModalOpen(false);
            setCustomerNavTab('menu');
            const compId = ratingOrderData?.orderId || ratingOrderData?.id || ratingOrderData?._id || placedTableOrders[0]?.orderId;
            if (compId) dismissedRatingOrderIds.current.add(compId);
          }}
          activeOrder={placedTableOrders[0] || ratingOrderData || null}
          tableNum={tableNum}
        />
      )}

      {/* Customer Mobile Bottom Navigation Bar */}
      <CustomerBottomNav
        activeTab={customerNavTab}
        activeOrderCount={placedTableOrders.length}
        onSelectTab={(tab) => {
          setCustomerNavTab(tab);
          if (tab === 'menu') {
            window.scrollTo({ top: 400, behavior: 'smooth' });
          } else if (tab === 'orders') {
            setIsOrderTrackingOpen(true);
          } else if (tab === 'bill') {
            setIsBillModalOpen(true);
          } else if (tab === 'more') {
            setEngagementTab('rating');
            setIsEngagementModalOpen(true);
          }
        }}
      />

    </div>
  );
}
