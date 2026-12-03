import React, { useState, useEffect } from 'react';
import {
  Users, Plus, Search, CheckCircle2, Clock, UserCheck, Edit, Trash2, X, MoreVertical,
  ShieldCheck, Mail, Phone, RefreshCw, Eye, EyeOff, Ban, AlertCircle, Calendar, Filter,
  Flame, Utensils, Award, ChevronLeft, ChevronRight, Building2, ArrowLeft,
  User, MapPin, Briefcase, Shield, Activity
} from 'lucide-react';
import { api } from '../../services/api';
import { getSocket, joinSocketRooms, onSocketEvent } from '../../services/socket';

const format24to12 = (time24) => {
  if (!time24) return '';
  const [hStr, mStr] = String(time24).split(':');
  let h = parseInt(hStr, 10);
  const m = mStr || '00';
  if (isNaN(h)) return time24;
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12;
  if (h === 0) h = 12;
  const hFormatted = String(h).padStart(2, '0');
  return `${hFormatted}:${m} ${ampm}`;
};

const parseShiftTo24 = (shiftStr) => {
  if (!shiftStr) return { start: '09:00', end: '17:00' };
  const parts = String(shiftStr).split(/[-–—]/);
  if (parts.length < 2) return { start: '09:00', end: '17:00' };

  const parseSingle = (str, fallback) => {
    const trimmed = (str || '').trim();
    const match = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
    if (!match) return fallback;
    let h = parseInt(match[1], 10);
    const m = match[2];
    const ampm = (match[3] || '').toUpperCase();
    if (ampm === 'PM' && h < 12) h += 12;
    if (ampm === 'AM' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${m}`;
  };

  return {
    start: parseSingle(parts[0], '09:00'),
    end: parseSingle(parts[1], '17:00')
  };
};

export default function ManagerStaffPage() {
  const [activeTabSection, setActiveTabSection] = useState('availability'); // 'availability', 'history', 'roster'
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState(null);
  const [viewingStaff, setViewingStaff] = useState(null);
  const [viewingStaffTab, setViewingStaffTab] = useState('details'); // 'details' | 'attendance'
  const [openMenuId, setOpenMenuId] = useState(null);
  const [toastMessage, setToastMessage] = useState(null);
  const [showStaffPassword, setShowStaffPassword] = useState(false);
  const [phoneWarning, setPhoneWarning] = useState('');
  const [isCheckingPhone, setIsCheckingPhone] = useState(false);

  useEffect(() => {
    const handleClickOutside = () => {
      setOpenMenuId(null);
    };
    if (openMenuId !== null) {
      window.addEventListener('click', handleClickOutside);
    }
    return () => {
      window.removeEventListener('click', handleClickOutside);
    };
  }, [openMenuId]);

  // Monthly Attendance State for Viewing Staff Modal
  const [monthlyHistoryList, setMonthlyHistoryList] = useState([]);
  const [isLoadingMonthly, setIsLoadingMonthly] = useState(false);

  const getCurrentIstMonthStr = () => {
    try {
      const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit' });
      return formatter.format(new Date()); // 'YYYY-MM'
    } catch (e) {
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    }
  };

  const [selectedMonth, setSelectedMonth] = useState(getCurrentIstMonthStr());

  useEffect(() => {
    if (viewingStaff) {
      setSelectedMonth(getCurrentIstMonthStr());
    }
  }, [viewingStaff]);

  const getDaysInMonthIst = (monthStr) => {
    if (!monthStr || !monthStr.includes('-')) return [];
    const [yearStr, mStr] = monthStr.split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(mStr, 10);

    const totalDays = new Date(year, month, 0).getDate();
    const dates = [];

    for (let day = totalDays; day >= 1; day--) {
      const dayFormattedStr = String(day).padStart(2, '0');
      const dateStr = `${yearStr}-${mStr.padStart(2, '0')}-${dayFormattedStr}`;
      
      const dObj = new Date(year, month - 1, day);
      const displayDate = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      }).format(dObj);

      dates.push({ dateStr, displayDate });
    }
    return dates;
  };

  const formatMonthYearLabel = (monthStr) => {
    if (!monthStr || !monthStr.includes('-')) return monthStr || '';
    const [yearStr, mStr] = monthStr.split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(mStr, 10);
    const dObj = new Date(year, month - 1, 1);
    return new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', month: 'long', year: 'numeric' }).format(dObj);
  };

  const handlePrevMonth = () => {
    if (!selectedMonth || !selectedMonth.includes('-')) return;
    const [yStr, mStr] = selectedMonth.split('-');
    let year = parseInt(yStr, 10);
    let month = parseInt(mStr, 10) - 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
    setSelectedMonth(`${year}-${String(month).padStart(2, '0')}`);
  };

  const handleNextMonth = () => {
    if (!selectedMonth || !selectedMonth.includes('-')) return;
    const currentIstMonth = getCurrentIstMonthStr();
    if (selectedMonth >= currentIstMonth) return;

    const [yStr, mStr] = selectedMonth.split('-');
    let year = parseInt(yStr, 10);
    let month = parseInt(mStr, 10) + 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    const nextStr = `${year}-${String(month).padStart(2, '0')}`;
    if (nextStr <= currentIstMonth) {
      setSelectedMonth(nextStr);
    }
  };

  const normalizeDateStr = (rawDateStr, fallbackLoginAt) => {
    if (!rawDateStr && fallbackLoginAt) {
      try {
        const d = new Date(fallbackLoginAt);
        if (!isNaN(d.getTime())) {
          return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
        }
      } catch (e) {}
    }
    if (!rawDateStr) return '';
    const str = String(rawDateStr).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;

    const ddmmyyyyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (ddmmyyyyMatch) {
      return `${ddmmyyyyMatch[3]}-${ddmmyyyyMatch[2].padStart(2, '0')}-${ddmmyyyyMatch[1].padStart(2, '0')}`;
    }

    try {
      const parsed = new Date(str);
      if (!isNaN(parsed.getTime())) {
        return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(parsed);
      }
    } catch (e) {}

    return str;
  };

  useEffect(() => {
    if (viewingStaff) {
      setIsLoadingMonthly(true);
      const stId = String(viewingStaff._id || viewingStaff.staffId || viewingStaff.id || '');
      const targetMonth = selectedMonth || getCurrentIstMonthStr();

      api.getStaffAttendanceHistory({ staffId: stId, month: targetMonth })
        .then(res => {
          const fetchedHistory = res?.history || res?.records || [];
          const monthDays = getDaysInMonthIst(targetMonth);

          const fullMonthList = monthDays.map(day => {
            const match = fetchedHistory.find(h => {
              if (!h) return false;
              const hDateNorm = normalizeDateStr(h.date, h.loginAt || (h.sessions && h.sessions[0] && h.sessions[0].loginAt));
              return hDateNorm === day.dateStr;
            });

            if (match) {
              return {
                ...match,
                displayDate: day.displayDate
              };
            }
            return {
              id: `${stId}_${day.dateStr}`,
              date: day.dateStr,
              displayDate: day.displayDate,
              sessions: [],
              loginTimeFormatted: '—',
              logoutTimeFormatted: '—',
              durationFormatted: '0m',
              totalDurationMinutes: 0,
              status: 'offline'
            };
          });

          setMonthlyHistoryList(fullMonthList);
        })
        .catch(err => {
          console.warn('Failed to fetch monthly attendance history:', err.message);
        })
        .finally(() => {
          setIsLoadingMonthly(false);
        });
    } else {
      setMonthlyHistoryList([]);
    }
  }, [viewingStaff, selectedMonth]);

  // Staff Availability State
  const [availabilitySummary, setAvailabilitySummary] = useState({
    totalStaff: 0,
    availableChefs: 0,
    availableWaiters: 0,
    availableReceptionists: 0,
    offlineStaff: 0
  });
  const [currentAvailabilityList, setCurrentAvailabilityList] = useState([]);
  const [availabilityFilter, setAvailabilityFilter] = useState('All'); // 'All', 'available', 'offline', 'chef', 'waiter'

  const getTodayIstDateStr = () => {
    try {
      const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
      return formatter.format(new Date());
    } catch (e) {
      return new Date().toISOString().split('T')[0];
    }
  };

  // Attendance History State
  const [historyList, setHistoryList] = useState([]);
  const [historyFilters, setHistoryFilters] = useState({
    date: getTodayIstDateStr(), // Default to Today in Asia/Kolkata (IST)
    role: 'All',
    status: 'All',
    search: ''
  });
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  const getSessionUser = () => {
    const raw = sessionStorage.getItem('flavora_user_data') || localStorage.getItem('flavora_user_data');
    if (raw) {
      try { return JSON.parse(raw); } catch (e) {}
    }
    return null;
  };
  const sessionUser = getSessionUser();
  const managerAccountKey = sessionUser?._id || sessionUser?.id || sessionUser?.email || 'manager';

  const [staffList, setStaffList] = useState([]);

  const fetchBackendStaff = async () => {
    try {
      const data = await api.getStaff();
      if (Array.isArray(data)) {
        const mapped = data.map((stf, idx) => ({
          ...stf,
          _id: String(stf._id || stf.id || ''),
          staffId: String(stf._id || stf.id || ''),
          id: stf._id || stf.id || idx + 1,
          empId: stf.empId || '',
          name: stf.name || 'Staff Member',
          role: stf.role || 'Waiter',
          email: stf.email || '',
          phone: stf.phone || '',
          branch: stf.branch || 'Jubilee Hills (Main Branch)',
          department: stf.department || (String(stf.role || '').toLowerCase().includes('chef') ? 'Kitchen & Culinary Operations' : String(stf.role || '').toLowerCase().includes('reception') ? 'Front Desk & Guest Relations' : 'Dining Floor & Table Service'),
          shift: stf.scheduledShift || stf.shift || '09:00 AM – 05:00 PM',
          checkInTime: stf.checkInTime || '09:00 AM',
          checkOutTime: stf.checkOutTime || '05:00 PM',
          status: stf.status || 'Active',
          joinedDate: stf.joinedDate || (stf.createdAt ? new Date(stf.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '12 Oct 2026')
        }));
        setStaffList(mapped);
      }
    } catch (err) {
      console.warn("Backend staff fetch notice:", err.message);
    }
  };

  const fetchCurrentAvailability = async () => {
    try {
      const res = await api.getStaffAvailabilityCurrent();
      if (res && res.success) {
        const staffList = res.staff || [];
        setCurrentAvailabilityList(staffList);

        const recCount = staffList.filter(s => 
          (s.normRole === 'receptionist' || String(s.role || '').toLowerCase().includes('reception') || String(s.role || '').toLowerCase().includes('host')) && 
          s.status === 'available'
        ).length;

        const chefCount = staffList.filter(s => 
          (s.normRole === 'chef' || String(s.role || '').toLowerCase().includes('chef')) && 
          s.status === 'available'
        ).length;

        const waiterCount = staffList.filter(s => 
          (s.normRole === 'waiter' || String(s.role || '').toLowerCase().includes('waiter')) && 
          s.status === 'available'
        ).length;

        const offlineCount = staffList.filter(s => s.status === 'offline').length;

        setAvailabilitySummary({
          totalStaff: staffList.length,
          availableChefs: (res.summary && res.summary.availableChefs !== undefined) ? res.summary.availableChefs : chefCount,
          availableWaiters: (res.summary && res.summary.availableWaiters !== undefined) ? res.summary.availableWaiters : waiterCount,
          availableReceptionists: (res.summary && typeof res.summary.availableReceptionists === 'number' && res.summary.availableReceptionists > 0) 
            ? res.summary.availableReceptionists 
            : recCount,
          offlineStaff: (res.summary && res.summary.offlineStaff !== undefined) ? res.summary.offlineStaff : offlineCount
        });
      }
    } catch (err) {
      console.warn("Failed to fetch staff availability:", err.message);
    }
  };

  const fetchAttendanceHistory = async () => {
    setIsLoadingHistory(true);
    try {
      const res = await api.getStaffAttendanceHistory({
        date: historyFilters.date,
        role: historyFilters.role,
        status: historyFilters.status,
        search: historyFilters.search
      });
      if (res && res.success) {
        setHistoryList(res.history || []);
      }
    } catch (err) {
      console.warn("Failed to fetch attendance history:", err.message);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  useEffect(() => {
    fetchBackendStaff();
    fetchCurrentAvailability();
    fetchAttendanceHistory();
  }, [managerAccountKey]);

  useEffect(() => {
    fetchAttendanceHistory();
  }, [historyFilters.date, historyFilters.role, historyFilters.status, historyFilters.search]);

  // Refs for tracking active filters and modal state without re-binding socket listeners
  const historyFiltersRef = React.useRef(historyFilters);
  const viewingStaffRef = React.useRef(viewingStaff);
  const selectedMonthRef = React.useRef(selectedMonth);

  React.useEffect(() => { historyFiltersRef.current = historyFilters; }, [historyFilters]);
  React.useEffect(() => { viewingStaffRef.current = viewingStaff; }, [viewingStaff]);
  React.useEffect(() => { selectedMonthRef.current = selectedMonth; }, [selectedMonth]);

  // Real-Time Socket Listener for Staff Availability & Attendance Events
  useEffect(() => {
    const socket = getSocket();

    // Ensure manager joins socket rooms upon mount
    try {
      const rawUser = sessionStorage.getItem('flavora_user_data') || localStorage.getItem('flavora_user_data');
      if (rawUser) {
        joinSocketRooms(JSON.parse(rawUser));
      }
    } catch (e) {}

    const handleStaffUpdate = (payload) => {
      console.log('[Attendance] staffAttendanceUpdated received in Manager Staff page:', payload);
      
      const updatedStaffId = String(payload?.staffId || payload?.id || payload?.userId || '');

      // 1. Immediate local React state update for zero-latency card & counter re-render
      if (updatedStaffId) {
        setCurrentAvailabilityList(prevList => {
          const nextList = prevList.map(st => {
            const stId = String(st.staffId || st.id || st._id || '');
            if (stId === updatedStaffId) {
              const isAvail = payload.status === 'available';
              return {
                ...st,
                status: payload.status,
                loginTimeFormatted: payload.loginTimeFormatted || st.loginTimeFormatted,
                logoutTimeFormatted: isAvail ? 'Currently Active' : (payload.logoutTimeFormatted || st.logoutTimeFormatted),
                totalWorkingHoursToday: payload.durationFormatted || st.totalWorkingHoursToday,
                loginAt: payload.loginAt || st.loginAt,
                logoutAt: payload.logoutAt || st.logoutAt,
                activeSession: isAvail
              };
            }
            return st;
          });

          // Recalculate all staff counters immediately
          const recCount = nextList.filter(s => 
            (s.normRole === 'receptionist' || String(s.role || '').toLowerCase().includes('reception') || String(s.role || '').toLowerCase().includes('host')) && 
            s.status === 'available'
          ).length;

          const chefCount = nextList.filter(s => 
            (s.normRole === 'chef' || String(s.role || '').toLowerCase().includes('chef')) && 
            s.status === 'available'
          ).length;

          const waiterCount = nextList.filter(s => 
            (s.normRole === 'waiter' || String(s.role || '').toLowerCase().includes('waiter')) && 
            s.status === 'available'
          ).length;

          const offlineCount = nextList.filter(s => s.status === 'offline').length;

          setAvailabilitySummary({
            totalStaff: nextList.length,
            availableChefs: chefCount,
            availableWaiters: waiterCount,
            availableReceptionists: recCount,
            offlineStaff: offlineCount
          });

          return nextList;
        });
      }

      // 2. Authoritative backend refetch from database source of truth
      fetchCurrentAvailability();
      
      const todayStr = getTodayIstDateStr();
      const currentHistDate = historyFiltersRef.current?.date;
      if (!currentHistDate || currentHistDate === todayStr) {
        fetchAttendanceHistory();
      }
      
      // Auto-refetch monthly log for open staff details modal
      if (viewingStaffRef.current) {
        const viewingId = String(viewingStaffRef.current._id || viewingStaffRef.current.staffId || viewingStaffRef.current.id || '');
        if (!updatedStaffId || viewingId === updatedStaffId) {
          const targetMonth = selectedMonthRef.current || getCurrentIstMonthStr();
          api.getStaffAttendanceHistory({ staffId: viewingId, month: targetMonth })
            .then(res => {
              const fetchedHistory = res?.history || res?.records || [];
              const monthDays = getDaysInMonthIst(targetMonth);
              const fullMonthList = monthDays.map(day => {
                const match = fetchedHistory.find(h => {
                  if (!h) return false;
                  const hDateNorm = normalizeDateStr(h.date, h.loginAt || (h.sessions && h.sessions[0] && h.sessions[0].loginAt));
                  return hDateNorm === day.dateStr;
                });
                if (match) return { ...match, displayDate: day.displayDate };
                return {
                  id: `${viewingId}_${day.dateStr}`,
                  date: day.dateStr,
                  displayDate: day.displayDate,
                  sessions: [],
                  loginTimeFormatted: '—',
                  logoutTimeFormatted: '—',
                  durationFormatted: '0m',
                  totalDurationMinutes: 0,
                  status: 'offline'
                };
              });
              setMonthlyHistoryList(fullMonthList);
            })
            .catch(() => {});
        }
      }

      if (payload && payload.staffName) {
        showToast(`🔔 Staff Status Update: ${payload.staffName} is now ${String(payload.status).toUpperCase()}`);
      }
    };

    const handleReconnect = () => {
      console.log('[Socket] Reconnected! Resyncing staff availability from backend API...');
      fetchCurrentAvailability();
      fetchAttendanceHistory();
    };

    const unsub1 = onSocketEvent('staffAvailabilityUpdated', handleStaffUpdate);
    const unsub2 = onSocketEvent('staff_attendance_updated', handleStaffUpdate);
    const unsub3 = onSocketEvent('staffAttendanceUpdated', handleStaffUpdate);
    const unsub4 = onSocketEvent('staff_updated', () => {
      fetchBackendStaff();
      fetchCurrentAvailability();
    });

    socket.on('connect', handleReconnect);

    return () => {
      if (unsub1) unsub1();
      if (unsub2) unsub2();
      if (unsub3) unsub3();
      if (unsub4) unsub4();
      socket.off('connect', handleReconnect);
    };
  }, []);

  const [formData, setFormData] = useState({
    name: '',
    empId: '',
    role: 'Chef',
    email: '',
    password: '',
    phone: '',
    shiftStart: '09:00',
    shiftEnd: '17:00',
    shift: '09:00 AM – 05:00 PM',
    status: 'Active'
  });

  const saveStaffList = (newList) => {
    setStaffList(newList);
    try {
      localStorage.setItem(`flavora_staff_list_${managerAccountKey}`, JSON.stringify(newList));
    } catch (e) {}
  };

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleToggleStaffStatus = async (stf, newStatus) => {
    const targetId = stf._id || stf.id || stf.staffId;
    const actionVerb = newStatus === 'Blocked' ? 'BLOCK' : newStatus === 'Suspended' ? 'SUSPEND' : 'ACTIVATE';
    const confirmMsg = newStatus === 'Blocked'
      ? `Are you sure you want to BLOCK ${stf.name}? They will be prevented from logging in.`
      : newStatus === 'Suspended'
      ? `Are you sure you want to SUSPEND ${stf.name}? Their login access will be temporarily put on hold.`
      : `Are you sure you want to reactivate ${stf.name}'s account to ACTIVE?`;

    if (!window.confirm(confirmMsg)) {
      return;
    }

    try {
      await api.updateStaff(targetId, { status: newStatus });
      showToast(`✓ Staff member ${stf.name} status updated to ${newStatus}.`);
      setOpenMenuId(null);
      if (viewingStaff && String(viewingStaff._id || viewingStaff.id) === String(targetId)) {
        setViewingStaff(prev => ({ ...prev, status: newStatus }));
      }
      fetchBackendStaff();
      fetchCurrentAvailability();
    } catch (err) {
      alert(err.message || `Failed to update status to ${newStatus}.`);
    }
  };

  const handleOpenAddModal = () => {
    setEditingStaff(null);
    setShowStaffPassword(false);
    setPhoneWarning('');
    setFormData({
      name: '',
      empId: '',
      role: 'Chef',
      email: '',
      password: '',
      phone: '',
      shiftStart: '09:00',
      shiftEnd: '17:00',
      shift: '09:00 AM – 05:00 PM',
      status: 'Active'
    });
    setIsAddModalOpen(true);
  };

  const handleOpenEditModal = (stf) => {
    setEditingStaff(stf);
    setShowStaffPassword(false);
    setPhoneWarning('');
    const parsedTimes = parseShiftTo24(stf.shift || '11:00 AM – 10:00 PM');
    let normalizedRole = 'Waiter';
    const r = String(stf.role || '').toLowerCase();
    if (r.includes('chef')) normalizedRole = 'Chef';
    else if (r.includes('reception') || r.includes('cashier') || r.includes('host')) normalizedRole = 'Receptionist';
    else normalizedRole = 'Waiter';

    setFormData({
      name: stf.name || '',
      empId: stf.empId || '',
      role: normalizedRole,
      email: stf.email || '',
      password: '',
      phone: stf.phone || '',
      shiftStart: parsedTimes.start,
      shiftEnd: parsedTimes.end,
      shift: stf.shift || `${format24to12(parsedTimes.start)} – ${format24to12(parsedTimes.end)}`,
      status: stf.status || 'Active'
    });
    setOpenMenuId(null);
    setIsAddModalOpen(true);
  };

  const handlePhoneChange = async (rawValue) => {
    const cleanDigits = String(rawValue || '').replace(/[^0-9]/g, '').slice(0, 10);
    setFormData(prev => ({ ...prev, phone: cleanDigits }));

    if (cleanDigits.length < 10) {
      setPhoneWarning('');
      return;
    }

    const currentId = editingStaff?.id || editingStaff?._id;
    const localMatch = staffList.find(st => {
      const stId = st.id || st._id;
      if (currentId && String(stId) === String(currentId)) return false;
      const stDigits = String(st.phone || '').replace(/[^0-9]/g, '');
      return stDigits.slice(-10) === cleanDigits;
    });

    if (localMatch) {
      setPhoneWarning(`⚠️ Mobile number already exists`);
      return;
    }

    setIsCheckingPhone(true);
    try {
      const res = await api.checkStaffPhone(cleanDigits, currentId || '');
      if (res && res.exists) {
        setPhoneWarning(`⚠️ Mobile number already exists`);
      } else {
        setPhoneWarning('');
      }
    } catch (err) {
      console.warn("Phone check error:", err.message);
    } finally {
      setIsCheckingPhone(false);
    }
  };

  const handleSubmitStaff = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      alert('Please enter staff name.');
      return;
    }
    if (!editingStaff && (!formData.password || !formData.password.trim())) {
      alert('Please enter account login password for the staff member.');
      return;
    }

    if (formData.phone) {
      const digitsOnly = String(formData.phone).replace(/[^0-9]/g, '');
      if (digitsOnly.length > 0 && digitsOnly.length < 10) {
        alert('Mobile number must be at least 10 digits.');
        return;
      }

      if (phoneWarning) {
        alert(phoneWarning.replace(/^[⚠️\s]+/, ''));
        return;
      }

      try {
        const currentId = editingStaff?.id || editingStaff?._id;
        const res = await api.checkStaffPhone(digitsOnly, currentId || '');
        if (res && res.exists) {
          const warnMsg = `Mobile number ${formData.phone} already exists in database`;
          setPhoneWarning(`⚠️ ${warnMsg}`);
          alert(warnMsg);
          return;
        }
      } catch (err) { }
    }

    const computedShift = `${format24to12(formData.shiftStart)} – ${format24to12(formData.shiftEnd)}`;
    const payload = {
      name: formData.name.trim(),
      role: formData.role,
      email: formData.email.trim() || `${formData.name.toLowerCase().replace(/[^a-z0-9]/g, '')}@flavora.in`,
      phone: formData.phone.trim(),
      scheduledShift: computedShift,
      shift: computedShift,
      checkInTime: format24to12(formData.shiftStart),
      checkOutTime: format24to12(formData.shiftEnd),
      status: formData.status || 'Active'
    };

    if (!editingStaff && formData.empId && formData.empId.trim()) {
      payload.empId = formData.empId.trim();
    }

    if (formData.password && formData.password.trim()) {
      payload.password = formData.password.trim();
    }

    if (editingStaff) {
      try {
        const targetId = editingStaff.id || editingStaff._id || editingStaff.staffId;
        await api.updateStaff(targetId, payload);
        if (viewingStaff && String(viewingStaff.id || viewingStaff._id) === String(targetId)) {
          setViewingStaff(prev => ({ ...prev, ...payload }));
        }
      } catch (err) {
        alert(err.message || 'Failed to update staff in database.');
        return;
      }
      showToast('Staff member details updated successfully.');
    } else {
      try {
        if (!payload.password) payload.password = 'password123';
        await api.createStaff(payload);
      } catch (err) {
        alert(err.message || 'Failed to save staff member.');
        return;
      }
      showToast(`✓ New staff member ${formData.name} saved to database!`);
    }
    setIsAddModalOpen(false);
    fetchBackendStaff();
    fetchCurrentAvailability();
  };

  const handleDeleteStaff = async (stfId, stfName) => {
    if (window.confirm(`Are you sure you want to remove ${stfName} from staff details?`)) {
      try {
        await api.deleteStaff(stfId);
      } catch (err) { }
      showToast(`Staff member ${stfName} removed.`);
      setOpenMenuId(null);
      fetchBackendStaff();
      fetchCurrentAvailability();
    }
  };

  const rosterStaffList = staffList.filter(stf => {
    const r = String(stf.role || '').toLowerCase();
    return !r.includes('admin') && !r.includes('manager');
  });

  const filteredStaffRoster = rosterStaffList.filter(stf => {
    const matchesSearch = !searchQuery || 
      (stf.name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (stf.role || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (stf.phone || '').toLowerCase().includes(searchQuery.toLowerCase());

    const matchesRole = roleFilter === 'All' || 
      (roleFilter === 'Waiters' && stf.role.toLowerCase().includes('waiter')) ||
      (roleFilter === 'Receptionists' && (stf.role.toLowerCase().includes('receptionist') || stf.role.toLowerCase().includes('host'))) ||
      (roleFilter === 'Chefs' && stf.role.toLowerCase().includes('chef'));

    return matchesSearch && matchesRole;
  });

  const filteredAvailabilityList = currentAvailabilityList.filter(stf => {
    const r = String(stf.role || stf.normRole || '').toLowerCase();
    if (r.includes('manager') || r.includes('admin')) return false;
    if (availabilityFilter === 'available') return stf.status === 'available';
    if (availabilityFilter === 'offline') return stf.status === 'offline';
    if (availabilityFilter === 'chef') return stf.normRole === 'chef';
    if (availabilityFilter === 'waiter') return stf.normRole === 'waiter';
    if (availabilityFilter === 'receptionist') return stf.normRole === 'receptionist';
    return true;
  });

  const visibleHistoryList = historyList.filter(s => {
    const r = String(s.role || '').toLowerCase();
    return !r.includes('manager') && !r.includes('admin');
  });

  if (viewingStaff) {
    const liveStaff = currentAvailabilityList.find(s => 
      String(s.id || s.staffId || s._id) === String(viewingStaff._id || viewingStaff.staffId || viewingStaff.id)
    );
    const isCurrentlyAvailable = liveStaff ? (liveStaff.status === 'available' || liveStaff.activeSession) : false;
    const hasCheckedInToday = Boolean(liveStaff?.loginTimeFormatted && liveStaff?.loginTimeFormatted !== '—');

    return (
      <div className="admin-subpage-container" style={{ paddingBottom: '3rem' }}>
        {/* Toast Notification Banner */}
        {toastMessage && (
          <div style={{
            position: 'fixed',
            top: '20px',
            right: '20px',
            backgroundColor: '#0F2A1D',
            color: '#FFFFFF',
            padding: '0.75rem 1.25rem',
            borderRadius: '10px',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.2)',
            zIndex: 99999,
            fontSize: '0.85rem',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            border: '1px solid #285A46'
          }}>
            <CheckCircle2 size={16} color="#4ADE80" />
            <span>{toastMessage}</span>
          </div>
        )}

        {/* Page Breadcrumb & Back Navigation */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
          <div>
            <div className="page-breadcrumb-bar">
              <span style={{ cursor: 'pointer', textDecoration: 'underline' }} onClick={() => setViewingStaff(null)}>Staff Management</span>
              <span className="crumb-sep">›</span>
              <span className="crumb-current">{viewingStaffTab === 'details' ? 'Staff Details' : 'Attendance Details'}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', marginTop: '0.35rem' }}>
              <button
                type="button"
                onClick={() => setViewingStaff(null)}
                style={{
                  backgroundColor: '#FFFFFF',
                  border: '1.5px solid #CBD5E1',
                  padding: '0.45rem 0.85rem',
                  borderRadius: '10px',
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  color: '#1E293B',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                  transition: 'all 0.15s ease'
                }}
                onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = '#F8FAFC'; e.currentTarget.style.borderColor = '#94A3B8'; }}
                onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = '#FFFFFF'; e.currentTarget.style.borderColor = '#CBD5E1'; }}
              >
                <ArrowLeft size={15} />
                <span>Back to Staff Details</span>
              </button>
              <h1 className="admin-page-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <span>{viewingStaff.name}</span>
                <span style={{
                  fontSize: '0.84rem',
                  fontWeight: 800,
                  color: '#E07A3C',
                  fontFamily: 'monospace',
                  backgroundColor: '#FFF5ED',
                  padding: '0.2rem 0.65rem',
                  borderRadius: '8px',
                  border: '1px solid #FDBA74'
                }}>
                  {viewingStaff.empId || 'RMS-Staff'}
                </span>
              </h1>
            </div>
          </div>

          {/* Quick Action Buttons */}
          <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => {
                const target = viewingStaff;
                setViewingStaff(null);
                handleOpenEditModal(target);
              }}
              style={{
                backgroundColor: '#FFFFFF',
                border: '1px solid #CBD5E1',
                padding: '0.6rem 1.1rem',
                borderRadius: '12px',
                fontSize: '0.86rem',
                fontWeight: 800,
                cursor: 'pointer',
                color: '#1E293B',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                boxShadow: '0 2px 6px rgba(0,0,0,0.04)'
              }}
            >
              <Edit size={16} color="#2563EB" />
              <span>Edit Details</span>
            </button>

            <button
              type="button"
              onClick={() => handleToggleStaffStatus(viewingStaff, viewingStaff.status === 'Suspended' ? 'Active' : 'Suspended')}
              style={{
                backgroundColor: viewingStaff.status === 'Suspended' ? '#ECFDF5' : '#FFFBEB',
                border: '1px solid ' + (viewingStaff.status === 'Suspended' ? '#A7F3D0' : '#FDE68A'),
                padding: '0.6rem 1.1rem',
                borderRadius: '12px',
                fontSize: '0.86rem',
                fontWeight: 800,
                cursor: 'pointer',
                color: viewingStaff.status === 'Suspended' ? '#047857' : '#D97706',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem'
              }}
            >
              <AlertCircle size={16} color={viewingStaff.status === 'Suspended' ? '#047857' : '#D97706'} />
              <span>{viewingStaff.status === 'Suspended' ? 'Reactivate Staff' : 'Suspend Staff'}</span>
            </button>
          </div>
        </div>

        {/* Staff Profile Overview Card */}
        <div style={{
          backgroundColor: '#FFFFFF',
          borderRadius: '20px',
          padding: '1.5rem',
          marginBottom: '1.25rem',
          border: '1.5px solid #E2E8F0',
          boxShadow: '0 4px 16px rgba(0,0,0,0.03)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', flexWrap: 'wrap' }}>
            <div style={{
              width: '68px',
              height: '68px',
              borderRadius: '20px',
              backgroundColor: '#0F2A1D',
              color: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1.55rem',
              fontWeight: 900,
              boxShadow: '0 4px 12px rgba(15, 42, 29, 0.25)',
              position: 'relative'
            }}>
              {viewingStaff.name ? viewingStaff.name.slice(0, 2).toUpperCase() : 'ST'}
              <span style={{
                position: 'absolute',
                bottom: '-2px',
                right: '-2px',
                width: '18px',
                height: '18px',
                borderRadius: '50%',
                backgroundColor: isCurrentlyAvailable ? '#22C55E' : (hasCheckedInToday ? '#94A3B8' : '#D97706'),
                border: '3px solid #FFFFFF'
              }} title={isCurrentlyAvailable ? 'Currently Available' : (hasCheckedInToday ? 'Offline' : 'Not Checked In')} />
            </div>

            <div style={{ flex: 1, minWidth: '240px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <h2 style={{ margin: 0, fontSize: '1.45rem', fontWeight: 900, color: '#0F2A1D' }}>
                  {viewingStaff.name}
                </h2>
                <span style={{ fontWeight: 800, backgroundColor: '#FFF5ED', color: '#92400E', padding: '0.2rem 0.75rem', borderRadius: '8px', border: '1px solid #FDE68A', fontSize: '0.8rem' }}>
                  {viewingStaff.role}
                </span>
                {viewingStaff.status === 'Blocked' ? (
                  <span style={{
                    fontSize: '0.76rem',
                    fontWeight: 800,
                    backgroundColor: '#FEF2F2',
                    color: '#DC2626',
                    padding: '0.2rem 0.65rem',
                    borderRadius: '9999px',
                    border: '1px solid #FECACA',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem'
                  }}>
                    <Ban size={12} /> Blocked
                  </span>
                ) : viewingStaff.status === 'Suspended' ? (
                  <span style={{
                    fontSize: '0.76rem',
                    fontWeight: 800,
                    backgroundColor: '#FFFBEB',
                    color: '#D97706',
                    padding: '0.2rem 0.65rem',
                    borderRadius: '9999px',
                    border: '1px solid #FDE68A',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem'
                  }}>
                    <AlertCircle size={12} /> Suspended
                  </span>
                ) : (
                  <span style={{
                    fontSize: '0.76rem',
                    fontWeight: 800,
                    backgroundColor: '#DCFCE7',
                    color: '#15803D',
                    padding: '0.2rem 0.65rem',
                    borderRadius: '9999px',
                    border: '1px solid #86EFAC',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem'
                  }}>
                    <CheckCircle2 size={12} /> Active Account
                  </span>
                )}

                <span style={{
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  backgroundColor: isCurrentlyAvailable ? '#DCFCE7' : (hasCheckedInToday ? '#F1F5F9' : '#FEF3C7'),
                  color: isCurrentlyAvailable ? '#15803D' : (hasCheckedInToday ? '#475569' : '#92400E'),
                  padding: '0.2rem 0.65rem',
                  borderRadius: '9999px',
                  border: '1px solid ' + (isCurrentlyAvailable ? '#86EFAC' : (hasCheckedInToday ? '#CBD5E1' : '#FDE68A')),
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem'
                }}>
                  <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: isCurrentlyAvailable ? '#22C55E' : (hasCheckedInToday ? '#94A3B8' : '#D97706') }} />
                  {isCurrentlyAvailable ? 'Duty: Available' : (hasCheckedInToday ? 'Duty: Offline (Ended)' : 'Duty: Not Checked In')}
                </span>
              </div>

              <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#64748B', fontFamily: 'monospace', marginTop: '0.35rem' }}>
                EMP ID: {viewingStaff.empId || '—'} • Shift: {viewingStaff.shift || '09:00 AM – 05:00 PM'} • Branch: {viewingStaff.branch || 'Jubilee Hills (Main Branch)'}
              </div>
            </div>

            {/* Quick Contact Details */}
            <div style={{
              display: 'flex',
              gap: '1.5rem',
              backgroundColor: '#F8FAFC',
              padding: '0.85rem 1.25rem',
              borderRadius: '14px',
              border: '1px solid #E2E8F0',
              fontSize: '0.84rem'
            }}>
              <div>
                <div style={{ color: '#64748B', fontWeight: 600, fontSize: '0.74rem' }}>EMAIL</div>
                <div style={{ fontWeight: 800, color: '#1E293B', marginTop: '0.1rem' }}>{viewingStaff.email || '—'}</div>
              </div>
              <div style={{ borderLeft: '1px solid #CBD5E1', paddingLeft: '1.5rem' }}>
                <div style={{ color: '#64748B', fontWeight: 600, fontSize: '0.74rem' }}>MOBILE</div>
                <div style={{ fontWeight: 800, color: '#1E293B', marginTop: '0.1rem' }}>{viewingStaff.phone ? `+91 ${viewingStaff.phone}` : '—'}</div>
              </div>
            </div>
          </div>
        </div>

        {/* View Mode Tab Switcher */}
        <div style={{
          display: 'flex',
          gap: '0.75rem',
          backgroundColor: '#FFFFFF',
          padding: '0.45rem',
          borderRadius: '16px',
          border: '1.5px solid #E2E8F0',
          marginBottom: '1.5rem',
          boxShadow: '0 2px 8px rgba(0,0,0,0.02)'
        }}>
          <button
            type="button"
            onClick={() => setViewingStaffTab('details')}
            style={{
              flex: 1,
              padding: '0.75rem 1.25rem',
              borderRadius: '12px',
              border: 'none',
              backgroundColor: viewingStaffTab === 'details' ? '#0F2A1D' : 'transparent',
              color: viewingStaffTab === 'details' ? '#FFFFFF' : '#475569',
              fontWeight: 800,
              fontSize: '0.9rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
              transition: 'all 0.15s ease',
              boxShadow: viewingStaffTab === 'details' ? '0 4px 12px rgba(15, 42, 29, 0.15)' : 'none'
            }}
          >
            <User size={17} />
            <span>Staff Profile & Details</span>
          </button>

          <button
            type="button"
            onClick={() => setViewingStaffTab('attendance')}
            style={{
              flex: 1,
              padding: '0.75rem 1.25rem',
              borderRadius: '12px',
              border: 'none',
              backgroundColor: viewingStaffTab === 'attendance' ? '#0F2A1D' : 'transparent',
              color: viewingStaffTab === 'attendance' ? '#FFFFFF' : '#475569',
              fontWeight: 800,
              fontSize: '0.9rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
              transition: 'all 0.15s ease',
              boxShadow: viewingStaffTab === 'attendance' ? '0 4px 12px rgba(15, 42, 29, 0.15)' : 'none'
            }}
          >
            <Calendar size={17} />
            <span>Monthly Attendance Record ({formatMonthYearLabel(selectedMonth)})</span>
          </button>
        </div>

        {/* ================= TAB 1: STAFF DETAILS & PROFILE VIEW ================= */}
        {viewingStaffTab === 'details' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.25rem' }}>
            
            {/* Card 1: Personal & Identity Information */}
            <div style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '18px',
              padding: '1.5rem',
              border: '1.5px solid #E2E8F0',
              boxShadow: '0 4px 16px rgba(0,0,0,0.02)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '1.2rem', paddingBottom: '0.75rem', borderBottom: '1px solid #F1F5F9' }}>
                <User size={20} color="#0F2A1D" />
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 900, color: '#0F2A1D' }}>
                  Personal & Identity Details
                </h3>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', fontSize: '0.88rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748B', fontWeight: 600 }}>Full Name:</span>
                  <span style={{ fontWeight: 800, color: '#0F2A1D', fontSize: '0.95rem' }}>{viewingStaff.name}</span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748B', fontWeight: 600 }}>Employee ID:</span>
                  <span style={{
                    fontWeight: 900,
                    color: '#E07A3C',
                    fontFamily: 'monospace',
                    backgroundColor: '#FFF5ED',
                    padding: '0.2rem 0.6rem',
                    borderRadius: '6px',
                    border: '1px solid #FDBA74',
                    fontSize: '0.9rem'
                  }}>
                    {viewingStaff.empId || '—'}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748B', fontWeight: 600 }}>Designation / Role:</span>
                  <span style={{
                    fontWeight: 800,
                    backgroundColor: '#F8FAFC',
                    color: '#1E293B',
                    padding: '0.2rem 0.6rem',
                    borderRadius: '6px',
                    border: '1px solid #CBD5E1'
                  }}>
                    {viewingStaff.role}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748B', fontWeight: 600 }}>Account Status:</span>
                  <span style={{ fontWeight: 800, color: viewingStaff.status === 'Active' ? '#16A34A' : '#DC2626' }}>
                    {viewingStaff.status || 'Active'}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748B', fontWeight: 600 }}>Database Record ID:</span>
                  <span style={{ fontWeight: 700, color: '#94A3B8', fontFamily: 'monospace', fontSize: '0.78rem' }}>
                    {String(viewingStaff._id || viewingStaff.id || '—')}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748B', fontWeight: 600 }}>Identity Verification:</span>
                  <span style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                    fontSize: '0.78rem',
                    fontWeight: 800,
                    color: '#166534',
                    backgroundColor: '#DCFCE7',
                    padding: '0.2rem 0.6rem',
                    borderRadius: '9999px',
                    border: '1px solid #86EFAC'
                  }}>
                    <CheckCircle2 size={13} /> Verified Staff Member
                  </span>
                </div>
              </div>
            </div>

            {/* Card 2: Contact & Communication */}
            <div style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '18px',
              padding: '1.5rem',
              border: '1.5px solid #E2E8F0',
              boxShadow: '0 4px 16px rgba(0,0,0,0.02)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '1.2rem', paddingBottom: '0.75rem', borderBottom: '1px solid #F1F5F9' }}>
                <Mail size={20} color="#0F2A1D" />
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 900, color: '#0F2A1D' }}>
                  Contact & Communication
                </h3>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', fontSize: '0.88rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748B', fontWeight: 600 }}>Email Address:</span>
                  <span style={{ fontWeight: 800, color: '#0F2A1D' }}>{viewingStaff.email || '—'}</span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748B', fontWeight: 600 }}>Mobile Phone:</span>
                  <span style={{ fontWeight: 800, color: '#0F2A1D' }}>{viewingStaff.phone ? `+91 ${viewingStaff.phone}` : '—'}</span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748B', fontWeight: 600 }}>Branch / Location:</span>
                  <span style={{ fontWeight: 800, color: '#0F2A1D' }}>{viewingStaff.branch || 'Jubilee Hills (Main Branch)'}</span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748B', fontWeight: 600 }}>Department:</span>
                  <span style={{ fontWeight: 800, color: '#0F2A1D' }}>
                    {viewingStaff.department || (String(viewingStaff.role || '').toLowerCase().includes('chef') ? 'Kitchen & Culinary' : String(viewingStaff.role || '').toLowerCase().includes('reception') ? 'Front Desk & Guest Relations' : 'Dining Floor & Table Service')}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748B', fontWeight: 600 }}>Staff Pass Type:</span>
                  <span style={{ fontWeight: 800, color: '#475569' }}>Registered Kitchen/Dining Pass</span>
                </div>
              </div>
            </div>

            {/* Card 3: Shift Schedule & Working Hours */}
            <div style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '18px',
              padding: '1.5rem',
              border: '1.5px solid #E2E8F0',
              boxShadow: '0 4px 16px rgba(0,0,0,0.02)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '1.2rem', paddingBottom: '0.75rem', borderBottom: '1px solid #F1F5F9' }}>
                <Clock size={20} color="#0F2A1D" />
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 900, color: '#0F2A1D' }}>
                  Shift Schedule & Work Hours
                </h3>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', fontSize: '0.88rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748B', fontWeight: 600 }}>Assigned Shift:</span>
                  <span style={{ fontWeight: 800, color: '#0F2A1D' }}>{viewingStaff.shift || '09:00 AM – 05:00 PM'}</span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748B', fontWeight: 600 }}>Scheduled Check IN:</span>
                  <span style={{ fontWeight: 800, color: '#166534' }}>{viewingStaff.checkInTime || '09:00 AM'}</span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748B', fontWeight: 600 }}>Scheduled Check OUT:</span>
                  <span style={{ fontWeight: 800, color: '#B45309' }}>{viewingStaff.checkOutTime || '05:00 PM'}</span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748B', fontWeight: 600 }}>Shift Duration:</span>
                  <span style={{ fontWeight: 800, color: '#0F2A1D' }}>Full Time (Standard Shift)</span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748B', fontWeight: 600 }}>Date Onboarded:</span>
                  <span style={{ fontWeight: 700, color: '#64748B' }}>{viewingStaff.joinedDate || '12 Oct 2026'}</span>
                </div>
              </div>
            </div>

            {/* Card 4: Real-Time Duty & Today's Attendance Overview */}
            <div style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '18px',
              padding: '1.5rem',
              border: '1.5px solid ' + (isCurrentlyAvailable ? '#BBF7D0' : '#E2E8F0'),
              boxShadow: isCurrentlyAvailable ? '0 4px 16px rgba(34, 197, 94, 0.06)' : '0 4px 16px rgba(0,0,0,0.02)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.2rem', paddingBottom: '0.75rem', borderBottom: '1px solid #F1F5F9' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <Activity size={20} color={isCurrentlyAvailable ? '#15803D' : '#0F2A1D'} />
                  <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 900, color: '#0F2A1D' }}>
                    Today's Live Attendance
                  </h3>
                </div>
                <span style={{
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  backgroundColor: isCurrentlyAvailable ? '#DCFCE7' : (hasCheckedInToday ? '#F1F5F9' : '#FEF3C7'),
                  color: isCurrentlyAvailable ? '#15803D' : (hasCheckedInToday ? '#475569' : '#92400E'),
                  padding: '0.2rem 0.6rem',
                  borderRadius: '9999px',
                  border: '1px solid ' + (isCurrentlyAvailable ? '#86EFAC' : (hasCheckedInToday ? '#CBD5E1' : '#FDE68A'))
                }}>
                  {isCurrentlyAvailable ? '● Available' : (hasCheckedInToday ? '⚪ Offline (Ended)' : 'Not Checked In')}
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', fontSize: '0.88rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748B', fontWeight: 600 }}>Today's Check IN:</span>
                  <span style={{ fontWeight: 800, color: isCurrentlyAvailable ? '#15803D' : '#334155' }}>
                    {liveStaff?.loginTimeFormatted || '—'}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748B', fontWeight: 600 }}>Today's Check OUT:</span>
                  <span style={{ fontWeight: 800, color: isCurrentlyAvailable ? '#15803D' : '#475569' }}>
                    {isCurrentlyAvailable ? 'Currently Active' : (liveStaff?.logoutTimeFormatted || '—')}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748B', fontWeight: 600 }}>Logged Today:</span>
                  <span style={{ fontWeight: 900, color: '#0F2A1D', fontFamily: 'monospace' }}>
                    {liveStaff?.totalWorkingHoursToday || '0m'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setViewingStaffTab('attendance')}
                  style={{
                    marginTop: '0.5rem',
                    backgroundColor: '#F8FAFC',
                    border: '1.5px solid #CBD5E1',
                    padding: '0.65rem 1rem',
                    borderRadius: '10px',
                    fontSize: '0.82rem',
                    fontWeight: 800,
                    color: '#0F2A1D',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.45rem',
                    width: '100%',
                    transition: 'all 0.15s ease'
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = '#0F2A1D'; e.currentTarget.style.color = '#FFFFFF'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = '#F8FAFC'; e.currentTarget.style.color = '#0F2A1D'; }}
                >
                  <Calendar size={15} color="#E07A3C" />
                  <span>View Complete Monthly Attendance Log →</span>
                </button>
              </div>
            </div>

          </div>
        )}

        {/* ================= TAB 2: MONTHLY ATTENDANCE RECORD ================= */}
        {viewingStaffTab === 'attendance' && (
          <div style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '20px',
            border: '1px solid #E2E8F0',
            padding: '1.5rem',
            boxShadow: '0 4px 16px rgba(0,0,0,0.03)'
          }}>
            {/* Controls Bar */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '1rem' }}>
              <div style={{ fontSize: '1.1rem', fontWeight: 900, color: '#0F2A1D', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Calendar size={22} color="#0F2A1D" />
                <span>Monthly Attendance Record ({formatMonthYearLabel(selectedMonth)})</span>
              </div>
              
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', backgroundColor: '#F8FAFC', padding: '0.35rem 0.75rem', borderRadius: '12px', border: '1px solid #E2E8F0' }}>
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  title="Previous Month"
                  style={{ border: 'none', background: '#FFFFFF', padding: '0.4rem 0.75rem', borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.82rem', fontWeight: 800, color: '#334155', boxShadow: '0 1px 3px rgba(0,0,0,0.08)' }}
                >
                  <ChevronLeft size={16} />
                  <span>Prev Month</span>
                </button>
                <span style={{ fontSize: '0.92rem', fontWeight: 900, color: '#0F2A1D', minWidth: '130px', textAlign: 'center' }}>
                  {formatMonthYearLabel(selectedMonth)}
                </span>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  disabled={selectedMonth >= getCurrentIstMonthStr()}
                  title={selectedMonth >= getCurrentIstMonthStr() ? "Cannot navigate into future months" : "Next Month"}
                  style={{ border: 'none', background: selectedMonth >= getCurrentIstMonthStr() ? '#E2E8F0' : '#FFFFFF', padding: '0.4rem 0.75rem', borderRadius: '8px', cursor: selectedMonth >= getCurrentIstMonthStr() ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.82rem', fontWeight: 800, color: selectedMonth >= getCurrentIstMonthStr() ? '#94A3B8' : '#334155', boxShadow: selectedMonth >= getCurrentIstMonthStr() ? 'none' : '0 1px 3px rgba(0,0,0,0.08)', opacity: selectedMonth >= getCurrentIstMonthStr() ? 0.6 : 1 }}
                >
                  <span>Next Month</span>
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>

            {/* Full Page Attendance Table */}
            <div style={{ overflowX: 'auto', borderRadius: '14px', border: '1px solid #E2E8F0' }}>
              <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, textAlign: 'left', fontSize: '0.88rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#1C130E', color: '#FAF6EE', fontSize: '0.76rem', fontWeight: 800, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                    <th style={{ padding: '0.9rem 1.25rem', borderTopLeftRadius: '12px' }}>DATE (IST)</th>
                    <th style={{ padding: '0.9rem 1.25rem' }}>IN → OUT SESSIONS</th>
                    <th style={{ padding: '0.9rem 1.25rem' }}>LOGGED HOURS</th>
                    <th style={{ padding: '0.9rem 1.25rem', borderTopRightRadius: '12px' }}>STATUS</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoadingMonthly ? (
                    <tr>
                      <td colSpan="4" style={{ padding: '3.5rem', textAlign: 'center', color: '#64748B' }}>
                        <RefreshCw size={26} className="spin" style={{ display: 'block', margin: '0 auto 0.5rem auto' }} />
                        <span style={{ fontWeight: 700 }}>Fetching {formatMonthYearLabel(selectedMonth)} attendance log...</span>
                      </td>
                    </tr>
                  ) : monthlyHistoryList.length === 0 ? (
                    <tr>
                      <td colSpan="4" style={{ padding: '3rem', textAlign: 'center', color: '#94A3B8' }}>
                        No attendance records found for this month
                      </td>
                    </tr>
                  ) : (
                    monthlyHistoryList.map((item, idx) => {
                      const isAvailable = item.status === 'available';
                      const hasSessions = Array.isArray(item.sessions) && item.sessions.length > 0;
                      return (
                        <tr key={item.id || idx} style={{ backgroundColor: idx % 2 === 0 ? '#FFFFFF' : '#FDFBF7', borderBottom: '1px solid #F4EFEA' }}>
                          <td style={{ padding: '0.85rem 1.25rem', fontWeight: 700, color: '#334155', verticalAlign: 'top' }}>
                            {item.displayDate || item.date}
                          </td>
                          <td style={{ padding: '0.85rem 1.25rem', fontWeight: 800, color: '#15803D', verticalAlign: 'top' }}>
                            {hasSessions ? (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                                {item.sessions.map((s, sIdx) => {
                                  const isAuto = s.autoCheckout || (s.logoutTimeFormatted && String(s.logoutTimeFormatted).includes('Auto Checkout'));
                                  return (
                                    <div key={sIdx} style={{ fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', color: s.isCurrentlyActive ? '#2563EB' : (isAuto ? '#D97706' : '#15803D') }}>
                                      <span>{s.loginTimeFormatted} – {s.logoutTimeFormatted}</span>
                                      {isAuto && (
                                        <span style={{ fontSize: '0.72rem', fontWeight: 800, backgroundColor: '#FEF3C7', color: '#B45309', padding: '0.1rem 0.5rem', borderRadius: '4px', border: '1px solid #FDE68A' }}>
                                          Auto Checkout
                                        </span>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <span style={{ color: '#94A3B8', fontWeight: 600 }}>—</span>
                            )}
                          </td>
                          <td style={{ padding: '0.85rem 1.25rem', fontWeight: 800, color: '#0F2A1D', fontFamily: 'monospace', verticalAlign: 'top' }}>
                            {item.durationFormatted || '0m'}
                          </td>
                          <td style={{ padding: '0.85rem 1.25rem', verticalAlign: 'top' }}>
                            <span style={{
                              fontSize: '0.76rem',
                              fontWeight: 800,
                              backgroundColor: isAvailable ? '#DCFCE7' : (hasSessions ? '#F1F5F9' : '#F8FAFC'),
                              color: isAvailable ? '#15803D' : (hasSessions ? '#475569' : '#94A3B8'),
                              padding: '0.2rem 0.65rem',
                              borderRadius: '9999px',
                              border: '1px solid ' + (isAvailable ? '#86EFAC' : '#CBD5E1')
                            }}>
                              {isAvailable ? '● Available' : (hasSessions ? '⚪ Offline' : 'Not Checked In')}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="admin-subpage-container" style={{ paddingBottom: '3rem' }}>
      
      {/* Toast Notification Banner */}
      {toastMessage && (
        <div style={{
          position: 'fixed',
          top: '20px',
          right: '20px',
          backgroundColor: '#0F2A1D',
          color: '#FFFFFF',
          padding: '0.75rem 1.25rem',
          borderRadius: '10px',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.2)',
          zIndex: 99999,
          fontSize: '0.85rem',
          fontWeight: 700,
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          border: '1px solid #285A46'
        }}>
          <CheckCircle2 size={16} color="#4ADE80" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* ================= PAGE HEADER & NAVIGATION TABS ================= */}
      <div className="admin-dashboard-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
        <div>
          <div className="page-breadcrumb-bar">
            <span>Dashboard</span>
            <span className="crumb-sep">›</span>
            <span className="crumb-current">Staff Management</span>
          </div>
          <h1 className="admin-page-title" style={{ margin: 0 }}>Staff Management</h1>
          <p className="admin-page-subtitle" style={{ margin: '0.2rem 0 0 0' }}>Real-time Chef & Waiter login/logout status, active working hours, and shift history logs.</p>
        </div>

        {/* Action Button: + Add Staff */}
        <div style={{ display: 'flex', gap: '0.65rem' }}>
          <button
            onClick={fetchCurrentAvailability}
            style={{
              backgroundColor: '#FFFFFF',
              color: '#0F2A1D',
              border: '1px solid #CBD5E1',
              borderRadius: '12px',
              padding: '0.65rem 1rem',
              fontSize: '0.86rem',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem'
            }}
            title="Refresh availability"
          >
            <RefreshCw size={16} color="#0F2A1D" />
            <span>Sync Status</span>
          </button>

          <button
            onClick={handleOpenAddModal}
            style={{
              backgroundColor: '#0F2A1D',
              color: '#FFFFFF',
              border: '1px solid #285A46',
              borderRadius: '12px',
              padding: '0.65rem 1.25rem',
              fontSize: '0.86rem',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              boxShadow: '0 4px 14px rgba(15, 42, 29, 0.2)'
            }}
          >
            <Plus size={18} color="#F2C14E" />
            <span>Add New Staff</span>
          </button>
        </div>
      </div>

      {/* ================= SUMMARY CARDS (STAFF AVAILABILITY OVERVIEW) ================= */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
        gap: '1rem',
        marginBottom: '1.5rem'
      }}>
        {/* TOTAL STAFF */}
        <div style={{ backgroundColor: '#FFFFFF', borderRadius: '16px', border: '1px solid #E2E8F0', padding: '1.1rem 1.25rem', boxShadow: '0 2px 10px rgba(0,0,0,0.03)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
            <span style={{ fontSize: '0.76rem', fontWeight: 800, color: '#64748B', letterSpacing: '0.04em', textTransform: 'uppercase' }}>TOTAL STAFF</span>
            <div style={{ width: '36px', height: '36px', borderRadius: '10px', backgroundColor: '#F1F5F9', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Users size={18} color="#475569" />
            </div>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 900, color: '#0F2A1D' }}>
            {availabilitySummary.totalStaff}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#64748B', marginTop: '0.2rem', fontWeight: 600 }}>Registered Roster Staff</div>
        </div>

        {/* AVAILABLE CHEFS */}
        <div style={{ backgroundColor: '#FFFFFF', borderRadius: '16px', border: '1px solid #BBF7D0', padding: '1.1rem 1.25rem', boxShadow: '0 2px 10px rgba(22, 101, 52, 0.05)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
            <span style={{ fontSize: '0.76rem', fontWeight: 800, color: '#166534', letterSpacing: '0.04em', textTransform: 'uppercase' }}>AVAILABLE CHEFS</span>
            <div style={{ width: '36px', height: '36px', borderRadius: '10px', backgroundColor: '#DCFCE7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Flame size={18} color="#15803D" />
            </div>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 900, color: '#166534', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {availabilitySummary.availableChefs}
            <span style={{ fontSize: '0.75rem', backgroundColor: '#22C55E', color: '#FFFFFF', padding: '0.1rem 0.5rem', borderRadius: '9999px', fontWeight: 800 }}>
              ● LIVE ON DUTY
            </span>
          </div>
          <div style={{ fontSize: '0.75rem', color: '#15803D', marginTop: '0.2rem', fontWeight: 600 }}>Active Kitchen KDS Staff</div>
        </div>

        {/* AVAILABLE WAITERS */}
        <div style={{ backgroundColor: '#FFFFFF', borderRadius: '16px', border: '1px solid #BFDBFE', padding: '1.1rem 1.25rem', boxShadow: '0 2px 10px rgba(29, 78, 216, 0.05)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
            <span style={{ fontSize: '0.76rem', fontWeight: 800, color: '#1E40AF', letterSpacing: '0.04em', textTransform: 'uppercase' }}>AVAILABLE WAITERS</span>
            <div style={{ width: '36px', height: '36px', borderRadius: '10px', backgroundColor: '#DBEAFE', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <UserCheck size={18} color="#1D4ED8" />
            </div>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 900, color: '#1E40AF', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {availabilitySummary.availableWaiters}
            <span style={{ fontSize: '0.75rem', backgroundColor: '#3B82F6', color: '#FFFFFF', padding: '0.1rem 0.5rem', borderRadius: '9999px', fontWeight: 800 }}>
              ● FLOOR ACTIVE
            </span>
          </div>
          <div style={{ fontSize: '0.75rem', color: '#1D4ED8', marginTop: '0.2rem', fontWeight: 600 }}>Serving Dining Guests</div>
        </div>

        {/* AVAILABLE RECEPTIONISTS */}
        <div style={{ backgroundColor: '#FFFFFF', borderRadius: '16px', border: '1px solid #E9D5FF', padding: '1.1rem 1.25rem', boxShadow: '0 2px 10px rgba(126, 34, 206, 0.05)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
            <span style={{ fontSize: '0.76rem', fontWeight: 800, color: '#6B21A8', letterSpacing: '0.04em', textTransform: 'uppercase' }}>AVAILABLE RECEPTIONISTS</span>
            <div style={{ width: '36px', height: '36px', borderRadius: '10px', backgroundColor: '#F3E8FF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Building2 size={18} color="#7E22CE" />
            </div>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 900, color: '#6B21A8', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {availabilitySummary.availableReceptionists || 0}
            <span style={{ fontSize: '0.75rem', backgroundColor: '#9333EA', color: '#FFFFFF', padding: '0.1rem 0.5rem', borderRadius: '9999px', fontWeight: 800 }}>
              ● DESK ACTIVE
            </span>
          </div>
          <div style={{ fontSize: '0.75rem', color: '#7E22CE', marginTop: '0.2rem', fontWeight: 600 }}>Front Desk & Reservations</div>
        </div>
      </div>


      {/* ================= MAIN NAVIGATION TABS ================= */}
      <div style={{
        display: 'flex',
        gap: '0.5rem',
        borderBottom: '2px solid #E2E8F0',
        marginBottom: '1.25rem'
      }}>
        <button
          onClick={() => setActiveTabSection('availability')}
          style={{
            padding: '0.75rem 1.25rem',
            fontWeight: 800,
            fontSize: '0.9rem',
            border: 'none',
            borderBottom: activeTabSection === 'availability' ? '3px solid #0F2A1D' : '3px solid transparent',
            color: activeTabSection === 'availability' ? '#0F2A1D' : '#64748B',
            backgroundColor: 'transparent',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}
        >
          <UserCheck size={18} />
          <span>Staff Availability</span>
        </button>

        <button
          onClick={() => setActiveTabSection('history')}
          style={{
            padding: '0.75rem 1.25rem',
            fontWeight: 800,
            fontSize: '0.9rem',
            border: 'none',
            borderBottom: activeTabSection === 'history' ? '3px solid #0F2A1D' : '3px solid transparent',
            color: activeTabSection === 'history' ? '#0F2A1D' : '#64748B',
            backgroundColor: 'transparent',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}
        >
          <Calendar size={18} />
          <span>Attendance History</span>
        </button>

        <button
          onClick={() => setActiveTabSection('roster')}
          style={{
            padding: '0.75rem 1.25rem',
            fontWeight: 800,
            fontSize: '0.9rem',
            border: 'none',
            borderBottom: activeTabSection === 'roster' ? '3px solid #0F2A1D' : '3px solid transparent',
            color: activeTabSection === 'roster' ? '#0F2A1D' : '#64748B',
            backgroundColor: 'transparent',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}
        >
          <Users size={18} />
          <span>Staff Details</span>
        </button>
      </div>

      {/* ================= TAB 1: REAL-TIME STAFF AVAILABILITY ================= */}
      {activeTabSection === 'availability' && (
        <div>
          {/* Filter Bar */}
          <div style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '14px',
            border: '1px solid #E2E8F0',
            padding: '0.75rem 1rem',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem'
          }}>
            <div style={{ fontSize: '0.86rem', fontWeight: 800, color: '#0F2A1D' }}>
              CURRENT STAFF STATUS LOG
            </div>
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
              {[
                { id: 'All', label: 'All Staff' },
                { id: 'available', label: '🟢 Available Now' },
                { id: 'offline', label: '⚪ Offline' },
                { id: 'chef', label: '👨‍🍳 Chefs' },
                { id: 'waiter', label: '🤵 Waiters' },
                { id: 'receptionist', label: '🛎️ Receptionists' }
              ].map(f => (
                <button
                  key={f.id}
                  onClick={() => setAvailabilityFilter(f.id)}
                  style={{
                    padding: '0.4rem 0.8rem',
                    borderRadius: '8px',
                    border: 'none',
                    fontSize: '0.78rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    backgroundColor: availabilityFilter === f.id ? '#0F2A1D' : '#F1F5F9',
                    color: availabilityFilter === f.id ? '#FFFFFF' : '#64748B'
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Availability Cards Grid */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
            gap: '1rem'
          }}>
            {filteredAvailabilityList.length === 0 ? (
              <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '3rem', backgroundColor: '#FFFFFF', borderRadius: '16px', border: '1px solid #E2E8F0', color: '#64748B' }}>
                <UserCheck size={36} color="#CBD5E1" style={{ display: 'block', margin: '0 auto 0.5rem auto' }} />
                <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>No staff members match this filter</div>
              </div>
            ) : (
              filteredAvailabilityList.map(st => {
                const isAvailable = st.status === 'available' || st.activeSession;
                const hasCheckedInToday = Boolean(st.loginTimeFormatted && st.loginTimeFormatted !== '—');
                return (
                  <div
                    key={st.id}
                    onClick={() => setViewingStaff(st)}
                    style={{
                      backgroundColor: '#FFFFFF',
                      borderRadius: '16px',
                      border: '1.5px solid ' + (isAvailable ? '#BBF7D0' : '#E2E8F0'),
                      padding: '1.1rem 1.25rem',
                      boxShadow: isAvailable ? '0 4px 16px rgba(34, 197, 94, 0.06)' : '0 2px 8px rgba(0,0,0,0.02)',
                      position: 'relative',
                      cursor: 'pointer'
                    }}
                    title="Click to view full monthly attendance log"
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
                      <div>
                        <div style={{ fontSize: '1rem', fontWeight: 800, color: '#0F2A1D', textDecoration: 'underline decoration-dotted' }}>{st.name}</div>
                        <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748B', fontFamily: 'monospace' }}>{st.empId || '—'}</div>
                      </div>
                      <span style={{
                        fontSize: '0.74rem',
                        fontWeight: 800,
                        backgroundColor: isAvailable ? '#DCFCE7' : (hasCheckedInToday ? '#F1F5F9' : '#FEF3C7'),
                        color: isAvailable ? '#15803D' : (hasCheckedInToday ? '#64748B' : '#92400E'),
                        padding: '0.25rem 0.65rem',
                        borderRadius: '9999px',
                        border: '1px solid ' + (isAvailable ? '#86EFAC' : (hasCheckedInToday ? '#CBD5E1' : '#FDE68A')),
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.3rem'
                      }}>
                        <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: isAvailable ? '#22C55E' : (hasCheckedInToday ? '#94A3B8' : '#D97706') }} />
                        {isAvailable ? 'Available' : (hasCheckedInToday ? 'Offline (Ended)' : 'Not Checked In')}
                      </span>
                    </div>

                    <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.8rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#64748B', fontWeight: 600 }}>Role:</span>
                        <span style={{ fontWeight: 800, color: '#0F2A1D' }}>{st.role}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#64748B', fontWeight: 600 }}>Check IN:</span>
                        <span style={{ fontWeight: 800, color: isAvailable ? '#15803D' : '#334155' }}>
                          {st.loginTimeFormatted || '—'}
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#64748B', fontWeight: 600 }}>Check OUT:</span>
                        <span style={{ fontWeight: 800, color: isAvailable ? '#15803D' : '#475569' }}>
                          {isAvailable ? 'Currently Active' : (st.logoutTimeFormatted || '—')}
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed #E2E8F0', paddingTop: '0.4rem', marginTop: '0.2rem' }}>
                        <span style={{ color: '#64748B', fontWeight: 600 }}>Logged Today:</span>
                        <span style={{ fontWeight: 800, color: '#0F2A1D', fontFamily: 'monospace' }}>
                          {st.totalWorkingHoursToday || '0m'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ================= TAB 2: ATTENDANCE SESSION HISTORY ================= */}
      {activeTabSection === 'history' && (
        <div>
          {/* History Filters */}
          <div style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '16px',
            border: '1px solid #E2E8F0',
            padding: '1rem 1.25rem',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              {/* Date Selector */}
              <div>
                <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#64748B', marginBottom: '0.2rem' }}>DATE (IST)</label>
                <input
                  type="date"
                  value={historyFilters.date}
                  onChange={(e) => setHistoryFilters(prev => ({ ...prev, date: e.target.value }))}
                  style={{
                    padding: '0.45rem 0.75rem',
                    borderRadius: '8px',
                    border: '1px solid #CBD5E1',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    outline: 'none'
                  }}
                />
              </div>

              {/* Role Filter */}
              <div>
                <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#64748B', marginBottom: '0.2rem' }}>ROLE</label>
                <select
                  value={historyFilters.role}
                  onChange={(e) => setHistoryFilters(prev => ({ ...prev, role: e.target.value }))}
                  style={{
                    padding: '0.45rem 0.75rem',
                    borderRadius: '8px',
                    border: '1px solid #CBD5E1',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    outline: 'none',
                    backgroundColor: '#FFFFFF'
                  }}
                >
                  <option value="All">All Roles</option>
                  <option value="Chef">Chefs</option>
                  <option value="Waiter">Waiters</option>
                  <option value="Receptionist">Receptionists</option>
                </select>
              </div>

              {/* Status Filter */}
              <div>
                <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#64748B', marginBottom: '0.2rem' }}>STATUS</label>
                <select
                  value={historyFilters.status}
                  onChange={(e) => setHistoryFilters(prev => ({ ...prev, status: e.target.value }))}
                  style={{
                    padding: '0.45rem 0.75rem',
                    borderRadius: '8px',
                    border: '1px solid #CBD5E1',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    outline: 'none',
                    backgroundColor: '#FFFFFF'
                  }}
                >
                  <option value="All">All Statuses</option>
                  <option value="available">Available (Active)</option>
                  <option value="offline">Offline (Ended)</option>
                  <option value="not_checked_in">Not Checked In</option>
                </select>
              </div>

              {/* Search Staff Name */}
              <div>
                <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#64748B', marginBottom: '0.2rem' }}>SEARCH NAME</label>
                <input
                  type="text"
                  placeholder="Search staff name..."
                  value={historyFilters.search}
                  onChange={(e) => setHistoryFilters(prev => ({ ...prev, search: e.target.value }))}
                  style={{
                    padding: '0.45rem 0.75rem',
                    borderRadius: '8px',
                    border: '1px solid #CBD5E1',
                    fontSize: '0.82rem',
                    outline: 'none'
                  }}
                />
              </div>
            </div>

            <button
              onClick={fetchAttendanceHistory}
              style={{
                backgroundColor: '#0F2A1D',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '8px',
                padding: '0.5rem 1rem',
                fontSize: '0.8rem',
                fontWeight: 800,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                marginTop: 'auto'
              }}
            >
              <RefreshCw size={14} />
              <span>Apply Filters</span>
            </button>
          </div>

          {/* Attendance History Table */}
          <div style={{ backgroundColor: '#FFFFFF', borderRadius: '18px', border: '1px solid #E2E8F0', overflow: 'hidden', boxShadow: '0 4px 20px rgba(0, 0, 0, 0.03)' }}>
            <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '0', textAlign: 'left' }}>
              <thead>
                <tr style={{ backgroundColor: '#1C130E', color: '#FAF6EE', fontSize: '0.74rem', fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                  <th style={{ padding: '0.85rem 1.25rem' }}>DATE (IST)</th>
                  <th style={{ padding: '0.85rem 1.25rem' }}>STAFF MEMBER</th>
                  <th style={{ padding: '0.85rem 1.25rem' }}>ROLE</th>
                  <th style={{ padding: '0.85rem 1.25rem' }}>LOGIN (IN)</th>
                  <th style={{ padding: '0.85rem 1.25rem' }}>LOGOUT (OUT)</th>
                  <th style={{ padding: '0.85rem 1.25rem' }}>TOTAL DURATION</th>
                  <th style={{ padding: '0.85rem 1.25rem' }}>SESSION STATUS</th>
                </tr>
              </thead>
              <tbody>
                {isLoadingHistory ? (
                  <tr>
                    <td colSpan="7" style={{ padding: '3rem', textAlign: 'center', color: '#64748B' }}>
                      <RefreshCw size={24} className="spin" style={{ display: 'block', margin: '0 auto 0.5rem auto' }} />
                      <span>Loading attendance history...</span>
                    </td>
                  </tr>
                ) : visibleHistoryList.length === 0 ? (
                  <tr>
                    <td colSpan="7" style={{ padding: '3rem 1.5rem', textAlign: 'center', color: '#94A3B8' }}>
                      <Calendar size={36} color="#CBD5E1" style={{ display: 'block', margin: '0 auto 0.5rem auto' }} />
                      <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#475569' }}>No attendance sessions recorded for this date/filter</div>
                      <p style={{ fontSize: '0.8rem', color: '#94A3B8', marginTop: '0.2rem' }}>Staff IN/OUT logs will appear automatically when staff members check in.</p>
                    </td>
                  </tr>
                ) : (
                  visibleHistoryList.map((item, index) => {
                    const isAvailable = item.status === 'available';
                    const hasMultipleSessions = Array.isArray(item.sessions) && item.sessions.length > 0;
                    return (
                      <tr key={item.id || index} style={{ backgroundColor: index % 2 === 0 ? '#FFFFFF' : '#FDFBF7', borderBottom: '1px solid #F4EFEA', fontSize: '0.86rem' }}>
                        <td style={{ padding: '0.85rem 1.25rem', fontWeight: 700, color: '#334155', verticalAlign: 'top' }}>
                          {item.displayDate || item.date}
                        </td>
                        <td 
                          onClick={() => setViewingStaff(item)}
                          style={{ padding: '0.85rem 1.25rem', verticalAlign: 'top', cursor: 'pointer' }}
                          title="Click to view full monthly attendance log"
                        >
                          <div style={{ fontWeight: 800, color: '#0F2A1D', textDecoration: 'underline decoration-dotted' }}>{item.staffName}</div>
                          {item.empId && <div style={{ fontSize: '0.72rem', color: '#64748B', fontFamily: 'monospace' }}>{item.empId}</div>}
                        </td>
                        <td style={{ padding: '0.85rem 1.25rem', verticalAlign: 'top' }}>
                          <span style={{ fontSize: '0.76rem', fontWeight: 800, backgroundColor: '#F1F5F9', color: '#475569', padding: '0.2rem 0.6rem', borderRadius: '6px' }}>
                            {String(item.role || '').toUpperCase()}
                          </span>
                        </td>
                        <td style={{ padding: '0.85rem 1.25rem', fontWeight: 800, color: '#15803D', verticalAlign: 'top' }}>
                          {hasMultipleSessions ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                              {item.sessions.map((s, sIdx) => (
                                <div key={sIdx}>{s.loginTimeFormatted}</div>
                              ))}
                            </div>
                          ) : (
                            item.loginTimeFormatted || '—'
                          )}
                        </td>
                        <td style={{ padding: '0.85rem 1.25rem', fontWeight: 800, color: isAvailable ? '#2563EB' : '#475569', verticalAlign: 'top' }}>
                          {hasMultipleSessions ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                              {item.sessions.map((s, sIdx) => (
                                <div key={sIdx} style={{ color: s.isCurrentlyActive ? '#2563EB' : '#475569' }}>
                                  {s.logoutTimeFormatted}
                                </div>
                              ))}
                            </div>
                          ) : (
                            item.logoutTimeFormatted || '—'
                          )}
                        </td>
                        <td style={{ padding: '0.85rem 1.25rem', fontWeight: 800, color: '#0F2A1D', fontFamily: 'monospace', verticalAlign: 'top' }}>
                          {item.durationFormatted}
                        </td>
                        <td style={{ padding: '0.85rem 1.25rem', verticalAlign: 'top' }}>
                          <span style={{
                            fontSize: '0.74rem',
                            fontWeight: 800,
                            backgroundColor: isAvailable ? '#DCFCE7' : (item.status === 'not_checked_in' ? '#FEF2F2' : '#F1F5F9'),
                            color: isAvailable ? '#15803D' : (item.status === 'not_checked_in' ? '#DC2626' : '#64748B'),
                            padding: '0.2rem 0.65rem',
                            borderRadius: '9999px',
                            border: '1px solid ' + (isAvailable ? '#86EFAC' : (item.status === 'not_checked_in' ? '#FCA5A5' : '#CBD5E1'))
                          }}>
                            {isAvailable ? '● Available (Active)' : (item.status === 'not_checked_in' ? '🔴 Not Checked In' : '⚪ Offline (Ended)')}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= TAB 3: STAFF ROSTER & SHIFTS ================= */}
      {activeTabSection === 'roster' && (
        <div>
          {/* Controls & Filter Bar */}
          <div style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '16px',
            border: '1px solid #F0EAE1',
            padding: '0.85rem 1.25rem',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem'
          }}>
            {/* Search Bar */}
            <div style={{ position: 'relative', minWidth: '260px', flex: 1, maxWidth: '400px' }}>
              <Search size={16} color="#94A3B8" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
              <input
                type="text"
                placeholder="Search staff by name, role, or phone..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.55rem 0.85rem 0.55rem 2.2rem',
                  borderRadius: '10px',
                  border: '1px solid #CBD5E1',
                  fontSize: '0.82rem',
                  outline: 'none',
                  backgroundColor: '#F8FAFC'
                }}
              />
            </div>

            {/* Role Filter Pills */}
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
              {[
                { id: 'All', label: `All (${rosterStaffList.length})` },
                { id: 'Waiters', label: 'Waiters' },
                { id: 'Receptionists', label: 'Receptionists' },
                { id: 'Chefs', label: 'Chefs' }
              ].map(st => (
                <button
                  key={st.id}
                  onClick={() => setRoleFilter(st.id)}
                  style={{
                    padding: '0.4rem 0.85rem',
                    borderRadius: '8px',
                    border: 'none',
                    fontSize: '0.78rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    backgroundColor: roleFilter === st.id ? '#0F2A1D' : '#F1F5F9',
                    color: roleFilter === st.id ? '#FFFFFF' : '#64748B'
                  }}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          {/* Staff Roster Table */}
          <div style={{ backgroundColor: '#FFFFFF', borderRadius: '18px', border: '1px solid #F0EAE1', overflow: 'visible', boxShadow: '0 4px 20px rgba(0, 0, 0, 0.03)' }}>
            <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '0', textAlign: 'left' }}>
              <thead>
                <tr style={{ backgroundColor: '#1C130E', color: '#FAF6EE', fontSize: '0.74rem', fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                  <th style={{ padding: '0.85rem 1.25rem', borderTopLeftRadius: '16px' }}>STAFF NAME</th>
                  <th style={{ padding: '0.85rem 1.25rem' }}>ROLE</th>
                  <th style={{ padding: '0.85rem 1.25rem' }}>CONTACT INFO</th>
                  <th style={{ padding: '0.85rem 1.25rem' }}>ASSIGNED SHIFT</th>
                  <th style={{ padding: '0.85rem 1.25rem' }}>ACCOUNT STATUS</th>
                  <th style={{ padding: '0.85rem 1.25rem', textAlign: 'center', borderTopRightRadius: '16px' }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {filteredStaffRoster.length === 0 ? (
                  <tr>
                    <td colSpan="6" style={{ padding: '3rem 1.5rem', textAlign: 'center', color: '#94A3B8' }}>
                      <Users size={36} color="#CBD5E1" style={{ display: 'block', margin: '0 auto 0.5rem auto' }} />
                      <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#475569' }}>No staff members found</div>
                    </td>
                  </tr>
                ) : (
                  filteredStaffRoster.map((st, index) => (
                    <tr 
                      key={st.id} 
                      style={{ 
                        backgroundColor: index % 2 === 0 ? '#FFFFFF' : '#FDFBF7',
                        borderBottom: '1px solid #F4EFEA',
                        fontSize: '0.86rem',
                        position: 'relative'
                      }}
                    >
                      <td 
                        onClick={() => {
                          setViewingStaff(st);
                          setViewingStaffTab('details');
                        }}
                        style={{ padding: '0.85rem 1.25rem', verticalAlign: 'middle', cursor: 'pointer' }}
                        title="Click to view staff profile & details"
                      >
                        <div style={{ fontWeight: 800, color: '#0F2A1D', fontSize: '0.9rem', textDecoration: 'underline decoration-dotted' }}>{st.name}</div>
                        <div style={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 700, fontFamily: 'monospace' }}>{st.empId || '—'}</div>
                      </td>

                      <td style={{ padding: '0.85rem 1.25rem', verticalAlign: 'middle' }}>
                        <span style={{
                          fontSize: '0.76rem',
                          fontWeight: 800,
                          backgroundColor: '#FFF5ED',
                          color: '#92400E',
                          padding: '0.2rem 0.6rem',
                          borderRadius: '6px',
                          border: '1px solid #FDE68A'
                        }}>
                          {st.role}
                        </span>
                      </td>

                      <td style={{ padding: '0.85rem 1.25rem', verticalAlign: 'middle' }}>
                        {st.email && <div style={{ fontSize: '0.78rem', color: '#475569', display: 'flex', alignItems: 'center', gap: '0.3rem' }}><Mail size={12} color="#94A3B8" /> {st.email}</div>}
                        {st.phone && <div style={{ fontSize: '0.76rem', color: '#64748B', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.3rem', marginTop: '0.15rem' }}><Phone size={12} color="#94A3B8" /> +91 {st.phone}</div>}
                      </td>

                      <td style={{ padding: '0.85rem 1.25rem', color: '#334155', fontWeight: 600, verticalAlign: 'middle' }}>
                        {st.shift}
                      </td>

                      <td style={{ padding: '0.85rem 1.25rem', verticalAlign: 'middle' }}>
                        {st.status === 'Blocked' ? (
                          <span style={{
                            fontSize: '0.74rem',
                            fontWeight: 800,
                            backgroundColor: '#FEF2F2',
                            color: '#DC2626',
                            border: '1px solid #FECACA',
                            padding: '0.2rem 0.55rem',
                            borderRadius: '6px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem'
                          }}>
                            <Ban size={12} /> Blocked
                          </span>
                        ) : st.status === 'Suspended' ? (
                          <span style={{
                            fontSize: '0.74rem',
                            fontWeight: 800,
                            backgroundColor: '#FFFBEB',
                            color: '#D97706',
                            border: '1px solid #FDE68A',
                            padding: '0.2rem 0.55rem',
                            borderRadius: '6px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem'
                          }}>
                            <AlertCircle size={12} /> Suspended
                          </span>
                        ) : (
                          <span style={{
                            fontSize: '0.74rem',
                            fontWeight: 800,
                            backgroundColor: '#F0FDF4',
                            color: '#16A34A',
                            border: '1px solid #BBF7D0',
                            padding: '0.2rem 0.55rem',
                            borderRadius: '6px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem'
                          }}>
                            <CheckCircle2 size={12} /> Active
                          </span>
                        )}
                      </td>

                      <td style={{ padding: '0.85rem 1.25rem', textAlign: 'center', verticalAlign: 'middle', position: 'relative' }}>
                        <div style={{ position: 'relative', display: 'inline-block' }}>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenMenuId(openMenuId === st.id ? null : st.id);
                            }}
                            style={{
                              backgroundColor: openMenuId === st.id ? '#0F2A1D' : '#F1F5F9',
                              color: openMenuId === st.id ? '#FFFFFF' : '#475569',
                              border: '1px solid #CBD5E1',
                              borderRadius: '8px',
                              width: '34px',
                              height: '34px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                              transition: 'all 0.2s ease',
                              boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
                            }}
                            title="Staff Actions"
                          >
                            <MoreVertical size={16} />
                          </button>

                          {openMenuId === st.id && (
                            <div style={{
                              position: 'absolute',
                              right: 0,
                              top: 'calc(100% + 4px)',
                              backgroundColor: '#FFFFFF',
                              borderRadius: '12px',
                              boxShadow: '0 10px 30px rgba(15, 42, 29, 0.18)',
                              border: '1px solid #E2E8F0',
                              minWidth: '190px',
                              zIndex: 9999,
                              overflow: 'hidden',
                              padding: '0.4rem 0',
                              textAlign: 'left'
                            }}>
                              <button
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setViewingStaff(st);
                                  setViewingStaffTab('details');
                                }}
                                style={{
                                  width: '100%',
                                  padding: '0.6rem 0.9rem',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '0.6rem',
                                  fontSize: '0.82rem',
                                  fontWeight: 700,
                                  color: '#0F2A1D',
                                  backgroundColor: 'transparent',
                                  border: 'none',
                                  cursor: 'pointer'
                                }}
                                onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#F0FDF4'}
                                onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                              >
                                <Eye size={14} color="#059669" />
                                <span>View Details</span>
                              </button>

                              <button
                                onClick={() => {
                                  setOpenMenuId(null);
                                  handleOpenEditModal(st);
                                }}
                                style={{
                                  width: '100%',
                                  padding: '0.6rem 0.9rem',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '0.6rem',
                                  fontSize: '0.82rem',
                                  fontWeight: 700,
                                  color: '#1E293B',
                                  backgroundColor: 'transparent',
                                  border: 'none',
                                  cursor: 'pointer'
                                }}
                                onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#F8FAFC'}
                                onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                              >
                                <Edit size={14} color="#2563EB" />
                                <span>Edit Details</span>
                              </button>

                              <button
                                onClick={() => {
                                  setOpenMenuId(null);
                                  handleToggleStaffStatus(st, st.status === 'Suspended' ? 'Active' : 'Suspended');
                                }}
                                style={{
                                  width: '100%',
                                  padding: '0.6rem 0.9rem',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '0.6rem',
                                  fontSize: '0.82rem',
                                  fontWeight: 700,
                                  color: st.status === 'Suspended' ? '#059669' : '#D97706',
                                  backgroundColor: 'transparent',
                                  border: 'none',
                                  cursor: 'pointer'
                                }}
                                onMouseEnter={(e) => e.currentTarget.style.backgroundColor = st.status === 'Suspended' ? '#ECFDF5' : '#FFFBEB'}
                                onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                              >
                                {st.status === 'Suspended' ? <UserCheck size={14} color="#059669" /> : <AlertCircle size={14} color="#D97706" />}
                                <span>{st.status === 'Suspended' ? 'Reactivate Staff' : 'Suspend Staff'}</span>
                              </button>

                              <div style={{ borderTop: '1px solid #F1F5F9', margin: '0.3rem 0' }} />

                              <button
                                onClick={() => {
                                  setOpenMenuId(null);
                                  handleDeleteStaff(st.id, st.name);
                                }}
                                style={{
                                  width: '100%',
                                  padding: '0.6rem 0.9rem',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '0.6rem',
                                  fontSize: '0.82rem',
                                  fontWeight: 700,
                                  color: '#64748B',
                                  backgroundColor: 'transparent',
                                  border: 'none',
                                  cursor: 'pointer'
                                }}
                                onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#F8FAFC'}
                                onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                              >
                                <Trash2 size={14} color="#64748B" />
                                <span>Remove Staff</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= ADD / EDIT STAFF MODAL ================= */}
      {isAddModalOpen && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.6)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 99999,
          padding: '1rem'
        }}>
          <div style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '20px',
            maxWidth: '560px',
            width: '100%',
            maxHeight: '90vh',
            overflowY: 'auto',
            padding: '1.75rem',
            boxShadow: '0 20px 50px rgba(0,0,0,0.3)',
            border: '1px solid #EAE3D2',
            position: 'relative'
          }}>
            <button
              onClick={() => setIsAddModalOpen(false)}
              style={{ position: 'absolute', right: '1.25rem', top: '1.25rem', border: 'none', background: 'none', cursor: 'pointer' }}
            >
              <X size={20} color="#64748B" />
            </button>

            <h3 style={{ margin: '0 0 0.25rem 0', fontSize: '1.2rem', fontWeight: 900, color: '#0F2A1D' }}>
              {editingStaff ? 'Edit Staff Member Details' : 'Add New Staff Member'}
            </h3>
            <p style={{ margin: '0 0 1.25rem 0', fontSize: '0.8rem', color: '#64748B' }}>
              {editingStaff ? 'Update employee identity, assigned role, contact info, shift timing, and account status.' : 'Configure account login details, assigned role, and work shift hours.'}
            </p>

            <form onSubmit={handleSubmitStaff} autoComplete="off">
              {/* Chrome & Edge autofill deterrents: Prevents browser from pre-filling manager credentials */}
              <input type="text" name="decoy_username" style={{ display: 'none' }} tabIndex={-1} autoComplete="off" />
              <input type="password" name="decoy_password" style={{ display: 'none' }} tabIndex={-1} autoComplete="new-password" />

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '0.85rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#334155', marginBottom: '0.3rem' }}>
                      FULL NAME *
                    </label>
                    <input
                      type="text"
                      name="staff_registration_name"
                      autoComplete="off"
                      required
                      value={formData.name}
                      onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                      placeholder="e.g. Ramesh Kumar"
                      style={{ width: '100%', padding: '0.6rem 0.85rem', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '0.88rem', outline: 'none' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#334155', marginBottom: '0.3rem' }}>
                      EMPLOYEE ID {editingStaff ? <span style={{ fontWeight: 600, color: '#64748B' }}>(Permanent)</span> : <span style={{ fontWeight: 600, color: '#64748B' }}>(Auto-generated)</span>}
                    </label>
                    <input
                      type="text"
                      disabled
                      readOnly
                      value={formData.empId || (editingStaff ? '—' : 'Auto-generated on save')}
                      placeholder="Auto-generated on save"
                      style={{
                        width: '100%',
                        padding: '0.6rem 0.85rem',
                        borderRadius: '10px',
                        border: '1px solid #CBD5E1',
                        fontSize: '0.88rem',
                        outline: 'none',
                        fontFamily: 'monospace',
                        fontWeight: 700,
                        backgroundColor: '#F1F5F9',
                        color: '#64748B',
                        cursor: 'not-allowed'
                      }}
                      title="Employee ID is uniquely generated by database and cannot be modified"
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#334155', marginBottom: '0.3rem' }}>
                      STAFF ROLE *
                    </label>
                    <select
                      value={formData.role}
                      onChange={(e) => setFormData(prev => ({ ...prev, role: e.target.value }))}
                      style={{ width: '100%', padding: '0.6rem 0.85rem', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '0.88rem', outline: 'none', backgroundColor: '#FFFFFF', fontWeight: 700 }}
                    >
                      <option value="Chef">Chef</option>
                      <option value="Waiter">Waiter</option>
                      <option value="Receptionist">Receptionist</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#334155', marginBottom: '0.3rem' }}>
                      ACCOUNT STATUS *
                    </label>
                    <select
                      value={formData.status}
                      onChange={(e) => setFormData(prev => ({ ...prev, status: e.target.value }))}
                      style={{ width: '100%', padding: '0.6rem 0.85rem', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '0.88rem', outline: 'none', backgroundColor: '#FFFFFF', fontWeight: 700 }}
                    >
                      <option value="Active">Active (Eligible to Sign In)</option>
                      <option value="Suspended">Suspended (Access on Hold)</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '0.85rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#334155', marginBottom: '0.3rem' }}>
                      EMAIL ADDRESS
                    </label>
                    <input
                      type="text"
                      inputMode="email"
                      name="staff_registration_email"
                      autoComplete="off"
                      value={formData.email}
                      onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))}
                      placeholder="e.g. staff@rms.com"
                      style={{ width: '100%', padding: '0.6rem 0.85rem', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '0.88rem', outline: 'none' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#334155', marginBottom: '0.3rem' }}>
                      MOBILE (10 Digits)
                    </label>
                    <input
                      type="tel"
                      name="staff_registration_phone"
                      autoComplete="off"
                      maxLength={10}
                      value={formData.phone}
                      onChange={(e) => handlePhoneChange(e.target.value)}
                      placeholder="9876543210"
                      style={{ width: '100%', padding: '0.6rem 0.85rem', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '0.88rem', outline: 'none' }}
                    />
                    {phoneWarning && <div style={{ fontSize: '0.72rem', color: '#DC2626', fontWeight: 700, marginTop: '0.25rem' }}>{phoneWarning}</div>}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#334155', marginBottom: '0.3rem' }}>
                      SHIFT START TIME
                    </label>
                    <input
                      type="time"
                      value={formData.shiftStart}
                      onChange={(e) => setFormData(prev => ({ ...prev, shiftStart: e.target.value }))}
                      style={{ width: '100%', padding: '0.6rem 0.85rem', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '0.88rem', outline: 'none' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#334155', marginBottom: '0.3rem' }}>
                      SHIFT END TIME
                    </label>
                    <input
                      type="time"
                      value={formData.shiftEnd}
                      onChange={(e) => setFormData(prev => ({ ...prev, shiftEnd: e.target.value }))}
                      style={{ width: '100%', padding: '0.6rem 0.85rem', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '0.88rem', outline: 'none' }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#334155', marginBottom: '0.3rem' }}>
                    {editingStaff ? (
                      <>NEW PASSWORD <span style={{ fontWeight: 500, color: '#94A3B8' }}>(Leave blank to keep unchanged)</span></>
                    ) : (
                      'ACCOUNT PASSWORD *'
                    )}
                  </label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={showStaffPassword ? "text" : "password"}
                      name="staff_registration_password"
                      autoComplete="new-password"
                      required={!editingStaff}
                      value={formData.password}
                      onChange={(e) => setFormData(prev => ({ ...prev, password: e.target.value }))}
                      placeholder={editingStaff ? "Enter new password to reset..." : "Enter login password..."}
                      style={{ width: '100%', padding: '0.6rem 2.4rem 0.6rem 0.85rem', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '0.88rem', outline: 'none' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowStaffPassword(!showStaffPassword)}
                      style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'none', cursor: 'pointer', padding: 0 }}
                      title={showStaffPassword ? "Hide password" : "Show password"}
                    >
                      {showStaffPassword ? <EyeOff size={16} color="#64748B" /> : <Eye size={16} color="#64748B" />}
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ marginTop: '1.5rem', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  style={{ backgroundColor: '#F1F5F9', border: 'none', padding: '0.65rem 1.25rem', borderRadius: '10px', fontSize: '0.86rem', fontWeight: 800, cursor: 'pointer', color: '#475569' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ backgroundColor: '#0F2A1D', color: '#FFFFFF', border: 'none', padding: '0.65rem 1.5rem', borderRadius: '10px', fontSize: '0.86rem', fontWeight: 800, cursor: 'pointer' }}
                >
                  {editingStaff ? 'Save Changes' : 'Create Staff Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}


    </div>
  );
}
