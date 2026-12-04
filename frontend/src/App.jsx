import React, { useState, useEffect } from 'react';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import DemoModal from './components/DemoModal';
import BookTableModal from './components/BookTableModal';
import { useRestaurantBranding } from './context/RestaurantBrandingContext';
import { api, getAuthToken, refreshAccessToken, clearLocalSession } from './services/api';

import HomePage from './pages/HomePage';
import AboutUsPage from './pages/AboutUsPage';
import FeaturesPage from './pages/FeaturesPage';
import PerformancePage from './pages/PerformancePage';
import SecurityPage from './pages/SecurityPage';
import BlogsPage from './pages/BlogsPage';
import ContactUsPage from './pages/ContactUsPage';
import LoginPage from './pages/LoginPage';
import GalleryPage from './pages/GalleryPage';
import MenuPage from './pages/MenuPage';
import OffersPage from './pages/OffersPage';
import TermsConditionsPage from './pages/TermsConditionsPage';
import PrivacyPolicyPage from './pages/PrivacyPolicyPage';
import DeleteAccountPage from './pages/DeleteAccountPage';
import AdminLayout from './components/admin/AdminLayout';
import ManagerLayout from './components/manager/ManagerLayout';
import ChefLayout from './components/chef/ChefLayout';
import WaiterLayout from './components/waiter/WaiterLayout';
import ReceptionistLayout from './components/receptionist/ReceptionistLayout';

const getAuthState = () => {
  const token = getAuthToken();
  const loggedInFlag = sessionStorage.getItem('flavora_logged_in') === 'true' || localStorage.getItem('flavora_logged_in') === 'true';
  const role = (sessionStorage.getItem('flavora_user_role') || localStorage.getItem('flavora_user_role') || '').toLowerCase().trim();
  const isAuthenticated = Boolean(loggedInFlag && role);
  return { isAuthenticated, token, role };
};

const getAuthorizedDashboardPage = (targetRoute) => {
  const { isAuthenticated, role } = getAuthState();
  if (!isAuthenticated) return 'login';

  let roleDashboard = 'login';
  if (role === 'admin') roleDashboard = 'admin';
  else if (role === 'manager' || role === 'resto manager') roleDashboard = 'manager';
  else if (role === 'chef' || role === 'head chef') roleDashboard = 'chef';
  else if (role === 'waiter') roleDashboard = 'waiter';
  else if (role === 'receptionist' || role === 'host') roleDashboard = 'receptionist';

  if (targetRoute === 'admin') {
    return role === 'admin' ? 'admin' : roleDashboard;
  }
  if (targetRoute === 'manager') {
    return (role === 'manager' || role === 'resto manager' || role === 'admin') ? 'manager' : roleDashboard;
  }
  if (targetRoute === 'chef') {
    return (role === 'chef' || role === 'head chef' || role === 'admin') ? 'chef' : roleDashboard;
  }
  if (targetRoute === 'waiter') {
    return (role === 'waiter' || role === 'admin') ? 'waiter' : roleDashboard;
  }
  if (targetRoute === 'receptionist') {
    return (role === 'receptionist' || role === 'host' || role === 'admin') ? 'receptionist' : roleDashboard;
  }

  return roleDashboard;
};

const getPageFromPath = (pathname, search) => {
  const path = (pathname || '').toLowerCase().trim();
  const query = (search || '').toLowerCase().trim();

  // Public customer dining menu & table QR scan links (e.g. /?table=T-01 or /menu?table=T-01)
  if (path.includes('/menu') || query.includes('table=')) {
    return 'menu';
  }
  // Explicit public login page
  if (path.includes('/login')) {
    return 'login';
  }
  // Root / Home path resolves to public home page when no QR query is present
  if (path === '/' || path === '' || path === '/home' || path === '/index.html') {
    return 'home';
  }
  // Public marketing & info pages
  if (path.includes('/about')) return 'about';
  if (path.includes('/gallery')) return 'gallery';
  if (path.includes('/offer')) return 'offer';
  if (path.includes('/features')) return 'features';
  if (path.includes('/performance')) return 'performance';
  if (path.includes('/security')) return 'security';
  if (path.includes('/blogs')) return 'blogs';
  if (path.includes('/contact')) return 'contact';
  if (path.includes('/terms')) return 'terms';
  if (path.includes('/privacy')) return 'privacy';
  if (path.includes('/delete-account')) return 'delete-account';

  // Protected staff dashboards (require authentication)
  if (path.includes('/receptionist')) {
    return getAuthorizedDashboardPage('receptionist');
  }
  if (path.includes('/chef')) {
    return getAuthorizedDashboardPage('chef');
  }
  if (path.includes('/waiter')) {
    return getAuthorizedDashboardPage('waiter');
  }
  if (path.includes('/manager')) {
    return getAuthorizedDashboardPage('manager');
  }
  if (path.includes('/admin')) {
    return getAuthorizedDashboardPage('admin');
  }

  // Default fallback for any unrecognized route is the public Home page
  return 'home';
};

const PROTECTED_PAGES = ['admin', 'manager', 'chef', 'waiter', 'receptionist'];

export default function App() {
  const [activePage, setActivePageState] = useState(() => {
    return getPageFromPath(window.location.pathname, window.location.search);
  });

  const [sessionReady, setSessionReady] = useState(() => {
    const initialPage = getPageFromPath(window.location.pathname, window.location.search);
    if (!PROTECTED_PAGES.includes(initialPage)) return true;
    return Boolean(getAuthToken());
  });

  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [bookTableModalOpen, setBookTableModalOpen] = useState(false);

  useEffect(() => {
    const handleOpenBookTable = () => setBookTableModalOpen(true);
    window.addEventListener('flavora_open_book_table', handleOpenBookTable);
    return () => window.removeEventListener('flavora_open_book_table', handleOpenBookTable);
  }, []);

  // Validate and silently restore existing auth session via httpOnly refresh cookie + /auth/me
  useEffect(() => {
    const handleForceLogout = () => {
      clearLocalSession();
      setSessionReady(true);
      setActivePageState((prevPage) => {
        if (PROTECTED_PAGES.includes(prevPage)) {
          window.history.pushState({}, '', '/login');
          return 'login';
        }
        return prevPage || 'home';
      });
    };

    const handleStorageSync = (e) => {
      if (e.key === 'flavora_logout_sync') {
        handleForceLogout();
      }
    };

    window.addEventListener('flavora_session_expired', handleForceLogout);
    window.addEventListener('storage', handleStorageSync);

    const { isAuthenticated } = getAuthState();
    if (isAuthenticated) {
      (async () => {
        try {
          if (!getAuthToken()) {
            await refreshAccessToken();
          }
          const res = await api.getMe();
          const userObj = res.user || res;
          const role = userObj.role || res.role;
          if (userObj && role) {
            const normRole = String(role).toLowerCase().trim();
            const existingRaw = sessionStorage.getItem('flavora_user_data') || localStorage.getItem('flavora_user_data');
            let merged = userObj;
            if (existingRaw) {
              try {
                const existing = JSON.parse(existingRaw);
                if (existing && (String(existing._id || existing.id) === String(userObj._id || userObj.id) || (existing.email && existing.email.toLowerCase() === (userObj.email || '').toLowerCase()))) {
                  merged = { ...existing, ...userObj };
                }
              } catch (e) { }
            }
            sessionStorage.setItem('flavora_logged_in', 'true');
            sessionStorage.setItem('flavora_user_role', normRole);
            sessionStorage.setItem('flavora_user_data', JSON.stringify(merged));
            window.dispatchEvent(new CustomEvent('flavora_auth_synced', { detail: merged }));

            // Ensure activePage matches the authenticated user's actual role
            setActivePageState((prevPage) => {
              if (!PROTECTED_PAGES.includes(prevPage)) return prevPage;
              const authorized = getAuthorizedDashboardPage(prevPage);
              if (authorized !== prevPage) {
                const targetUrl =
                  authorized === 'receptionist' ? '/receptionist/desktop' :
                  authorized === 'admin' ? '/admin/dashboard' :
                  authorized === 'manager' ? '/manager/dashboard' :
                  authorized === 'chef' ? '/chef/dashboard' :
                  authorized === 'waiter' ? '/waiter/dashboard' : '/login';
                window.history.replaceState({}, '', targetUrl);
              }
              return authorized;
            });
          }
          setSessionReady(true);
        } catch (_) {
          handleForceLogout();
        }
      })();
    } else {
      setSessionReady(true);
    }

    return () => {
      window.removeEventListener('flavora_session_expired', handleForceLogout);
      window.removeEventListener('storage', handleStorageSync);
    };
  }, []);

  const setActivePage = (newPage) => {
    const authorizedPage = ['admin', 'manager', 'chef', 'waiter', 'receptionist'].includes(newPage)
      ? getAuthorizedDashboardPage(newPage)
      : newPage;

    setActivePageState(authorizedPage);
    localStorage.setItem('flavora_active_page', authorizedPage);

    const { isAuthenticated } = getAuthState();
    if (authorizedPage === 'home') {
      window.history.pushState({}, '', '/');
    } else if (authorizedPage === 'receptionist' && isAuthenticated) {
      window.history.pushState({}, '', '/receptionist/dashboard');
    } else if (authorizedPage === 'admin' && isAuthenticated) {
      window.history.pushState({}, '', '/admin/dashboard');
    } else if (authorizedPage === 'manager' && isAuthenticated) {
      window.history.pushState({}, '', '/manager/dashboard');
    } else if (authorizedPage === 'chef' && isAuthenticated) {
      window.history.pushState({}, '', '/chef/dashboard');
    } else if (authorizedPage === 'waiter' && isAuthenticated) {
      window.history.pushState({}, '', '/waiter/dashboard');
    } else if (authorizedPage === 'login') {
      window.history.pushState({}, '', '/login');
    } else if (authorizedPage === 'terms') {
      window.history.pushState({}, '', '/terms');
    } else if (authorizedPage === 'privacy') {
      window.history.pushState({}, '', '/privacy');
    } else if (authorizedPage === 'delete-account') {
      window.history.pushState({}, '', '/delete-account');
    }
  };

  useEffect(() => {
    const handleUrlRouting = () => {
      const page = getPageFromPath(window.location.pathname, window.location.search);
      setActivePageState(page);
    };

    handleUrlRouting();
    window.addEventListener('popstate', handleUrlRouting);
    return () => window.removeEventListener('popstate', handleUrlRouting);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activePage]);

  // Lock background scrolling across ALL containers whenever any modal popup is open
  useEffect(() => {
    const observer = new MutationObserver(() => {
      const modalOpen = document.querySelector('.admin-modal-backdrop, .modal-backdrop, [role="dialog"]');
      const containers = document.querySelectorAll('html, body, #root, main, .admin-content-viewport, .admin-dashboard-container, .admin-layout-main');

      if (modalOpen) {
        containers.forEach(el => {
          if (el) {
            el.style.overflow = 'hidden';
          }
        });
      } else {
        containers.forEach(el => {
          if (el) {
            el.style.overflow = '';
          }
        });
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  const renderCurrentPage = () => {
    if (PROTECTED_PAGES.includes(activePage) && !sessionReady) {
      return (
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0f172a', color: '#e2e8f0', fontSize: '0.95rem', fontWeight: 600 }}>
          Restoring secure session...
        </div>
      );
    }
    switch (activePage) {
      case 'home':
        return <HomePage setActivePage={setActivePage} onOpenDemoModal={() => setDemoModalOpen(true)} />;
      case 'about':
        return <AboutUsPage setActivePage={setActivePage} onOpenDemoModal={() => setDemoModalOpen(true)} />;
      case 'gallery':
        return <GalleryPage onOpenDemoModal={() => setDemoModalOpen(true)} />;
      case 'menu':
        return <MenuPage onOpenDemoModal={() => setDemoModalOpen(true)} />;
      case 'offer':
        return <OffersPage setActivePage={setActivePage} onOpenDemoModal={() => setDemoModalOpen(true)} />;
      case 'features':
        return <FeaturesPage setActivePage={setActivePage} onOpenDemoModal={() => setDemoModalOpen(true)} />;
      case 'performance':
        return <PerformancePage setActivePage={setActivePage} onOpenDemoModal={() => setDemoModalOpen(true)} />;
      case 'security':
        return <SecurityPage setActivePage={setActivePage} onOpenDemoModal={() => setDemoModalOpen(true)} />;
      case 'blogs':
        return <BlogsPage setActivePage={setActivePage} />;
      case 'contact':
        return <ContactUsPage onOpenDemoModal={() => setDemoModalOpen(true)} />;
      case 'terms':
        return <TermsConditionsPage setActivePage={setActivePage} />;
      case 'privacy':
        return <PrivacyPolicyPage setActivePage={setActivePage} />;
      case 'delete-account':
        return <DeleteAccountPage setActivePage={setActivePage} />;
      case 'login':
        return <LoginPage setActivePage={setActivePage} />;
      case 'admin':
        return <AdminLayout setActivePage={setActivePage} />;
      case 'manager':
        return <ManagerLayout setActivePage={setActivePage} />;
      case 'chef':
        return <ChefLayout setActivePage={setActivePage} />;
      case 'waiter':
        return <WaiterLayout setActivePage={setActivePage} />;
      case 'receptionist':
        return <ReceptionistLayout setActivePage={setActivePage} />;
      default:
        return (
          <HomePage
            setActivePage={setActivePage}
            onOpenDemoModal={() => setDemoModalOpen(true)}
            onOpenBookTable={() => setBookTableModalOpen(true)}
          />
        );
    }
  };

  const { branding } = useRestaurantBranding();
  const isBannerVisible = branding && branding.announcementEnabled !== false && Boolean(branding.announcementMessage || branding.announcementBadge);
  const isFullStandalonePage = activePage === 'login' || activePage === 'admin' || activePage === 'manager' || activePage === 'chef' || activePage === 'waiter' || activePage === 'receptionist';

  return (
    <div className="app-container">
      {!isFullStandalonePage && (
        <Navbar
          activePage={activePage}
          setActivePage={setActivePage}
          onOpenDemoModal={() => setDemoModalOpen(true)}
          onOpenBookTable={() => setBookTableModalOpen(true)}
        />
      )}

      <main className="main-content" style={isFullStandalonePage ? { minHeight: '100vh' } : { paddingTop: isBannerVisible ? '86px' : '50px', transition: 'padding-top 0.3s ease' }}>
        {renderCurrentPage()}
      </main>

      {!isFullStandalonePage && (
        <Footer
          setActivePage={setActivePage}
          onOpenDemoModal={() => setDemoModalOpen(true)}
          onOpenBookTable={() => setBookTableModalOpen(true)}
        />
      )}

      <DemoModal
        isOpen={demoModalOpen}
        onClose={() => setDemoModalOpen(false)}
      />

      <BookTableModal
        isOpen={bookTableModalOpen}
        onClose={() => setBookTableModalOpen(false)}
      />
    </div>
  );
}
