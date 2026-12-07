import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import BrandLogo from './BrandLogo';
import { useTheme } from '../../context/ThemeContext';
import { supabase } from '../../supabaseClient';
import { getStableAvatarColor } from '../../utils/format';
import { gsap, useGSAP, prefersReducedMotion } from '../../lib/gsap';
import { useDrawerMotion } from '../../hooks/useMotionPrimitives';
import { joinUser, onNotificationCreated, onNotificationChanged } from '../../services/socket';
import { memberPortalApi, tenantAdminApi } from '../../services/api';
import {
  initAudioUnlock,
  playNotificationSound,
  isNotificationSoundEnabled,
  toggleNotificationSound,
  requestBrowserNotificationPermission,
  showBrowserNotification,
} from '../../utils/notificationSound';
import {
  COMPANY_NAV,
  isCompanyRole,
  ADMIN_NAV,
  getAdminNav,
  getStaffNav,
  getRouteModuleKey,
  STAFF_NAV,
  MEMBER_NAV,
  FORMATEUR_NAV,
  SUPER_ADMIN_NAV,
  flattenNav,
  getHomePath,
  getRoleLabel,
  isAdminRole,
} from '../../utils/roles';
import ModuleLockedWall from '../common/ModuleLockedWall';

function getProfilePath(role, typeMembre = null) {
  if (role === 'super_admin') return '/super-admin/dashboard';
  if (isCompanyRole(role, typeMembre)) return '/company/profile';
  if (role === 'member') return '/dashboard/profile';
  if (role === 'formateur') return '/trainer/profile';
  if (isAdminRole(role)) return '/admin/profile-coworking';
  return '/dashboard/profile';
}

// Titres des pages hors navigation (breadcrumb / recherche)
const PAGE_TITLES = {
  '/book/step1': 'Réserver',
  '/book/step2': 'Réserver · Créneau',
  '/book/step3': 'Réserver · Confirmation',
  '/dashboard': 'Accueil',
  '/dashboard/qr': 'Mon accès',
  '/dashboard/bookings': 'Mes réservations',
  '/dashboard/abonnement': 'Mon abonnement',
  '/member/payments': 'Mes paiements',
  '/dashboard/formations': 'Formations',
  '/dashboard/messages': 'Messages',
  '/dashboard/profile': 'Mon compte',
  '/dashboard/documents': 'Mes documents',
  '/dashboard/rgpd': 'Données & RGPD',
  '/dashboard/notifications': 'Notifications',
  '/member/profile': 'Mon compte',
  '/admin/dashboard': "Aujourd'hui",
  '/admin/reservations': 'Réservations',
  '/admin/agenda': 'Réservations',
  '/admin/clients': 'Membres',
  '/admin/abonnements': 'Abonnements',
  '/admin/payments': 'Finance',
  '/admin/espaces': 'Espaces et offres',
  '/admin/pricing': 'Espaces et offres · Tarifs',
  '/admin/formations': 'Formations',
  '/admin/formateurs': 'Formations · Formateurs',
  '/admin/rapports': 'Analyses',
  '/admin/statistiques': 'Analyses · Visibilité Marketplace',
  '/admin/settings': 'Paramètres',
  '/admin/profile-coworking': 'Paramètres · Établissement',
  '/admin/cancellation-policy': "Paramètres · Politique d'annulation",
  '/admin/team': 'Paramètres · Équipe et rôles',
  '/admin/subscription': 'Paramètres · Mon abonnement DESKYWORK',
  '/admin/onboarding': 'Configuration initiale',
  '/admin/notifications': 'Notifications',
  '/admin/notifications-support': 'Aide et support',
  '/admin/messages': 'Messagerie',
  '/trainer-dashboard': 'Tableau de bord',
  '/trainer/notifications': 'Notifications',
  '/trainer/profile': 'Mon Profil',
};

function derivePageTitle(pathname, navItems) {
  if (PAGE_TITLES[pathname]) return PAGE_TITLES[pathname];
  const exact = navItems.find((item) => item.to === pathname);
  if (exact) return exact.label;
  // Préfixe le plus long hors '/dashboard' ou home générique pour éviter que '/dashboard' n'écrase '/dashboard/...'
  const prefixMatches = navItems
    .filter((item) => item.to && item.to !== '/dashboard' && pathname.startsWith(`${item.to}/`))
    .sort((a, b) => b.to.length - a.to.length);
  if (prefixMatches[0]) return prefixMatches[0].label;
  if (pathname.startsWith('/book')) return 'Réserver';
  const last = pathname.split('/').filter(Boolean).pop();
  if (!last) return 'Accueil';
  return last
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function deriveBreadcrumbs(pathname, navItems, { homePath, portalLabel, isRegularMember }) {
  const crumbs = [{ label: portalLabel, to: homePath }];
  if (pathname === homePath) {
    crumbs.push({ label: isRegularMember ? 'Accueil' : 'Tableau de bord', to: null });
    return crumbs;
  }
  if (isRegularMember && ['/dashboard/documents', '/dashboard/rgpd'].includes(pathname)) {
    crumbs.push({ label: 'Mon compte', to: '/dashboard/profile' });
  } else if (isRegularMember && pathname.startsWith('/book/step') && pathname !== '/book/step1') {
    crumbs.push({ label: 'Réserver', to: '/book/step1' });
  }
  crumbs.push({ label: derivePageTitle(pathname, navItems), to: null });
  return crumbs;
}

function getRelativeTime(dateStr) {
  if (!dateStr) return '';
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now - date;
  const diffMin = Math.floor(diffMs / 60000);
  const diffH = Math.floor(diffMin / 60);
  const diffD = Math.floor(diffH / 24);
  if (diffMin < 1) return "à l'instant";
  if (diffMin < 60) return `il y a ${diffMin} min`;
  if (diffH < 24) return `il y a ${diffH}h`;
  if (diffD < 7) return `il y a ${diffD}j`;
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

function getNotifIcon(type) {
  if (!type) return 'notifications';
  if (type.includes('reservation') || type.includes('session')) return 'calendar_month';
  if (type.includes('payment') || type.includes('paiement') || type.includes('facture')) return 'receipt_long';
  if (type.includes('formation') || type.includes('inscription') || type === 'nouvelle_formation') return 'school';
  if (type.includes('message')) return 'chat';
  if (type.includes('abonnement')) return 'payments';
  return 'notifications';
}

function getNotificationTarget(type, role) {
  const normalizedType = String(type || '').toLowerCase();
  const isAdmin = ['admin', 'staff'].includes(role);

  if (normalizedType.includes('nouveau_coworking') || normalizedType.includes('tenant')) {
    return role === 'super_admin' ? '/super-admin/tenants' : getHomePath(role);
  }
  if (normalizedType.includes('nouveau_membre') || normalizedType.includes('nouveau_formateur')) {
    return role === 'super_admin' ? '/super-admin/users' : (isAdmin ? '/admin/formateurs' : getHomePath(role));
  }
  if (normalizedType.includes('reservation') || normalizedType.includes('session')) {
    if (role === 'super_admin') return '/super-admin/reservations';
    if (isAdmin) return '/admin/reservations';
    return role === 'formateur' ? '/trainer/bookings' : '/dashboard/bookings';
  }
  if (normalizedType.includes('paiement') || normalizedType.includes('payment') || normalizedType.includes('facture')) {
    if (role === 'super_admin') return '/super-admin/payments';
    if (isAdmin) return '/admin/payments';
    return role === 'formateur' ? '/trainer/payments' : '/member/payments';
  }
  if (normalizedType.includes('message')) {
    if (role === 'super_admin') return '/super-admin/contacts';
    return isAdmin
      ? '/admin/messages'
      : role === 'formateur' ? '/trainer/messages' : '/dashboard/messages';
  }
  if (normalizedType.includes('formation') || normalizedType.includes('inscription')) {
    if (role === 'super_admin') return '/super-admin/formations';
    if (isAdmin) return '/admin/formations';
    return role === 'formateur' ? '/trainer/formations' : '/dashboard/formations';
  }
  if (normalizedType.includes('abonnement')) return '/dashboard/abonnement';

  return getHomePath(role);
}

const routeChunkPreloaders = {
  '/super-admin/dashboard': () => import('../../pages/SuperAdminDashboard'),
  '/super-admin/tenants': () => import('../../pages/TenantManagement'),
  '/super-admin/validations': () => import('../../pages/SuperAdminValidation'),
  '/super-admin/reservations': () => import('../../pages/SuperAdminReservations'),
  '/super-admin/payments': () => import('../../pages/SuperAdminPayments'),
  '/super-admin/formations': () => import('../../pages/SuperAdminFormationsList'),
  '/super-admin/espaces': () => import('../../pages/SuperAdminEspaces'),
  '/super-admin/billing': () => import('../../pages/TenantBilling'),
  '/super-admin/users': () => import('../../pages/SuperAdminUsers'),
  '/super-admin/monitoring': () => import('../../pages/SuperAdminMonitoring'),
  '/super-admin/contacts': () => import('../../pages/SuperAdminContacts'),
  '/admin/dashboard': () => import('../../pages/AdminDashboard'),
  '/admin/reservations': () => import('../../pages/AdminReservations'),
  '/admin/payments': () => import('../../pages/AdminPayments'),
  '/admin/abonnements': () => import('../../pages/AdminSubscriptions'),
  '/admin/settings': () => import('../../pages/AdminSettings'),
  '/admin/pricing': () => import('../../pages/AdminPricing'),
  '/admin/espaces': () => import('../../pages/AdminEspaces'),
  '/admin/formations': () => import('../../pages/AdminFormations'),
  '/admin/formateurs': () => import('../../pages/AdminFormateurs'),
  '/admin/messages': () => import('../../pages/AdminMessages'),
  '/admin/agenda': () => import('../../pages/AdminAgenda'),
  '/admin/notifications': () => import('../../pages/AdminNotifications'),
  '/admin/notifications-support': () => import('../../pages/AdminNotificationsSupport'),
  '/admin/clients': () => import('../../pages/AdminClients'),
  '/admin/team': () => import('../../pages/AdminTeam'),
  '/admin/subscription': () => import('../../pages/AdminSubscription'),
  '/admin/rapports': () => import('../../pages/AdminReports'),
  '/admin/statistiques': () => import('../../pages/AdminMarketplaceStats'),
  '/admin/multi-sites': () => import('../../pages/AdminMultiSites'),
  '/admin/profile-coworking': () => import('../../pages/AdminCoworkingProfile'),
  '/dashboard': () => import('../../pages/Dashboard'),
  '/book/step1': () => import('../../pages/BookingStep1'),
  '/dashboard/bookings': () => import('../../pages/MemberBookings'),
  '/dashboard/formations': () => import('../../pages/MemberFormations'),
  '/dashboard/abonnement': () => import('../../pages/MemberSubscription'),
  '/dashboard/messages': () => import('../../pages/MemberMessages'),
  '/dashboard/profile': () => import('../../pages/MemberProfile'),
  '/dashboard/qr': () => import('../../pages/QrCodeView'),
  '/dashboard/notifications': () => import('../../pages/MemberNotifications'),
  '/dashboard/documents': () => import('../../pages/MemberDocuments'),
  '/dashboard/rgpd': () => import('../../pages/MemberRGPD'),
  '/member/payments': () => import('../../pages/MemberPayments'),
  '/trainer-dashboard': () => import('../../pages/TrainerDashboard'),
  '/trainer/planning': () => import('../../pages/TrainerPlanning'),
  '/trainer/formations': () => import('../../pages/TrainerFormations'),
  '/trainer/bookings': () => import('../../pages/TrainerBookings'),
};

const prefetchedRoutes = new Set();
let prefetchTimer = null;

function prefetchRoute(to) {
  if (!to || prefetchedRoutes.has(to)) return;
  const loader = routeChunkPreloaders[to];
  if (loader) {
    prefetchedRoutes.add(to);
    loader().catch(() => { });
  }
}

function schedulePrefetch(to) {
  if (!to || prefetchedRoutes.has(to)) return;
  if (prefetchTimer) clearTimeout(prefetchTimer);
  prefetchTimer = setTimeout(() => {
    prefetchTimer = null;
    prefetchRoute(to);
  }, 150);
}

function cancelPrefetch() {
  if (prefetchTimer) {
    clearTimeout(prefetchTimer);
    prefetchTimer = null;
  }
}

const PORTAL_META_CACHE_TTL_MS = 30_000;
const tenantMetaCache = new Map();
const notificationsCache = new Map();

/* === NavLink Sidebar === */
function NavLink({ item, isActive, onClick, dark, collapsed = false }) {
  if (item.locked) {
    const inner = (
      <>
        <span className="material-symbols-outlined" style={{ fontSize: 19, flexShrink: 0 }}>
          {item.lockedByPlan ? 'lock' : item.icon}
        </span>
        {!collapsed && (
          <>
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {item.label}
            </span>
            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: 99,
                background: item.lockedByPlan
                  ? 'rgba(249,93,0,0.12)'
                  : (dark ? 'rgba(255,255,255,0.08)' : 'rgba(16,15,13,0.08)'),
                color: item.lockedByPlan ? '#f95d00' : (dark ? '#cbd5e1' : '#57534e'),
                flexShrink: 0,
              }}
            >
              {item.badge || 'Verrouillé'}
            </span>
          </>
        )}
      </>
    );

    const lockedStyle = {
      display: 'flex',
      alignItems: 'center',
      justifyContent: collapsed ? 'center' : 'flex-start',
      gap: 10,
      padding: collapsed ? '10px 0' : '10px 14px',
      borderRadius: 12,
      fontWeight: 600,
      fontSize: 13.5,
      opacity: item.lockedByPlan ? 0.72 : 0.55,
      cursor: item.lockedByPlan ? 'pointer' : 'not-allowed',
      userSelect: 'none',
      textDecoration: 'none',
      color: dark ? 'rgba(251,255,255,0.65)' : '#6b7280',
    };

    if (item.lockedByPlan && item.to) {
      return (
        <Link
          to={item.to}
          onClick={onClick}
          title="Module verrouillé par votre offre actuelle — cliquez pour voir les options"
          style={lockedStyle}
        >
          {inner}
        </Link>
      );
    }

    return (
      <div title="Fonctionnalité bientôt disponible" style={lockedStyle}>
        {inner}
      </div>
    );
  }

  const itemColor = isActive ? '#f95d00' : (dark ? '#fbffff' : '#100f0d');
  const translatedLabel = item.label;

  const handleMouseEnter = (e) => {
    schedulePrefetch(item.to);
    if (!isActive) {
      e.currentTarget.style.background = dark ? 'rgba(249,93,0,0.10)' : 'rgba(249,93,0,0.06)';
      e.currentTarget.style.color = '#f95d00';
      const span = e.currentTarget.querySelector('span');
      if (span) span.style.color = '#f95d00';
    }
  };

  return (
    <Link
      to={item.to}
      title={collapsed ? translatedLabel : undefined}
      onClick={onClick}
      onMouseEnter={handleMouseEnter}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: collapsed ? 'center' : 'flex-start',
        gap: collapsed ? 0 : 12,
        padding: collapsed ? '10px 0' : '10px 14px',
        borderRadius: 12,
        fontWeight: 600,
        fontSize: 14,
        textDecoration: 'none',
        transition: 'all 0.15s ease',
        background: isActive
          ? (dark ? 'rgba(249,93,0,0.18)' : 'rgba(249,93,0,0.10)')
          : 'transparent',
        color: itemColor,
      }}
      onMouseLeave={e => {
        cancelPrefetch();
        if (!isActive) {
          e.currentTarget.style.background = 'transparent';
          e.currentTarget.style.color = itemColor;
          const span = e.currentTarget.querySelector('span');
          if (span) span.style.color = itemColor;
        }
      }}
    >
      <span
        className="material-symbols-outlined"
        style={{
          fontSize: 20, flexShrink: 0,
          fontVariationSettings: isActive
            ? "'FILL' 1, 'wght' 500, 'GRAD' 0, 'opsz' 24"
            : "'FILL' 0, 'wght' 400, 'GRAD' 0, 'opsz' 24",
          color: itemColor,
        }}
      >
        {item.icon}
      </span>
      {!collapsed && <span style={{ flex: 1, color: itemColor, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{translatedLabel}</span>}
      {!collapsed && item.badge && (
        <span
          style={{
            fontSize: 12,
            fontWeight: 700,
            padding: '2px 6px',
            borderRadius: 99,
            background: isActive ? '#f95d00' : 'rgba(249,93,0,0.12)',
            color: isActive ? '#ffffff' : '#f95d00',
            flexShrink: 0,
            textTransform: 'uppercase',
          }}
        >
          {item.badge}
        </span>
      )}
      {!collapsed && isActive && !item.badge && (
        <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#f95d00', flexShrink: 0 }} />
      )}
    </Link>
  );
}


export default function PortalLayout({ children, profile, onLogout }) {
  const location = useLocation();
  const navigate = useNavigate();
  const defaultLogout = () => {
    supabase.auth.signOut()
      .then(() => navigate('/login'))
      .catch(() => navigate('/login'));
  };
  const handleLogout = onLogout || defaultLogout;
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(() => isNotificationSoundEnabled());
  const [bellRinging, setBellRinging] = useState(false);
  const [liveToasts, setLiveToasts] = useState([]);
  const [browserPerm, setBrowserPerm] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window ? window.Notification.permission : 'unsupported'
  );
  const [tenantLogo, setTenantLogo] = useState(null);
  const [tenantActivite, setTenantActivite] = useState(() => localStorage.getItem('active_org_activite') || 'mixte');
  const [moduleFormationsActif, setModuleFormationsActif] = useState(() => localStorage.getItem('active_org_formations') !== 'false');
  const [tenantEntitlements, setTenantEntitlements] = useState(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try { return localStorage.getItem('deskywork_sidebar_collapsed') === 'true'; } catch { return false; }
  });
  const [quickNewOpen, setQuickNewOpen] = useState(false);

  const dropdownRef = useRef(null);
  const notifRef = useRef(null);
  const searchRef = useRef(null);
  const quickNewRef = useRef(null);
  const notifPaneRef = useRef(null);
  const profilePaneRef = useRef(null);
  const sidebarDrawerRef = useRef(null);
  const mainViewRef = useRef(null);
  const seenNotifIdsRef = useRef(new Set());
  const initialNotifsLoadedRef = useRef(false);
  const bellTimerRef = useRef(null);

  useDrawerMotion(mobileMenuOpen, sidebarDrawerRef, { x: -28, duration: 0.28 });

  useGSAP(
    () => {
      if (!notifOpen || !notifPaneRef.current || prefersReducedMotion()) return;
      gsap.fromTo(
        notifPaneRef.current,
        { opacity: 0, y: -8, scale: 0.96 },
        { opacity: 1, y: 0, scale: 1, duration: 0.22, ease: 'power3.out', clearProps: 'transform,opacity' }
      );
    },
    { dependencies: [notifOpen] }
  );

  useGSAP(
    () => {
      if (!dropdownOpen || !profilePaneRef.current || prefersReducedMotion()) return;
      gsap.fromTo(
        profilePaneRef.current,
        { opacity: 0, y: -8, scale: 0.96 },
        { opacity: 1, y: 0, scale: 1, duration: 0.22, ease: 'power3.out', clearProps: 'transform,opacity' }
      );
    },
    { dependencies: [dropdownOpen] }
  );

  useGSAP(
    () => {
      if (prefersReducedMotion() || !mainViewRef.current) return;
      gsap.fromTo(
        mainViewRef.current,
        { opacity: 0, y: 8 },
        { opacity: 1, y: 0, duration: 0.28, ease: 'power2.out', clearProps: 'transform,opacity' }
      );
    },
    { scope: mainViewRef, dependencies: [location.pathname] }
  );
  const roleRef = useRef(profile?.role);
  roleRef.current = profile?.role;
  const [globalQuery, setGlobalQuery] = useState('');
  const [globalResults, setGlobalResults] = useState(null);
  const [globalSearching, setGlobalSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const { dark, toggle } = useTheme();

  // Fermer les résultats de recherche globale au clic extérieur
  useEffect(() => {
    const onDocClick = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Recherche globale débouclée (admin / staff)
  useEffect(() => {
    const q = globalQuery.trim();
    if (q.length < 2 || !['admin', 'staff'].includes(profile?.role)) {
      setGlobalResults(null);
      setGlobalSearching(false);
      return;
    }
    let cancelled = false;
    setGlobalSearching(true);
    const t = setTimeout(async () => {
      try {
        const res = await tenantAdminApi.globalSearch(q);
        if (!cancelled) {
          setGlobalResults(res);
          setSearchOpen(true);
        }
      } catch (_) {
        if (!cancelled) setGlobalResults({ membres: [], reservations: [], espaces: [] });
      } finally {
        if (!cancelled) setGlobalSearching(false);
      }
    }, 260);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [globalQuery, profile?.role]);

  // Fermer le menu mobile lors d'un changement d'URL
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  const initials = `${profile?.prenom?.[0] || ''}${profile?.nom?.[0] || ''}`.toUpperCase() || 'U';


  // Chargement du logo tenant fallback (déclenché uniquement quand tenant_id change, avec cache 30s)
  const loadedTenantRef = useRef(null);
  useEffect(() => {
    const tenantId = profile?.tenant_id;
    if (!tenantId || loadedTenantRef.current === tenantId) return;
    const cached = tenantMetaCache.get(tenantId);
    if (cached && cached.expiresAt > Date.now()) {
      loadedTenantRef.current = tenantId;
      if (cached.logoUrl && !profile?.photo_url && !profile?.avatar_url) {
        setTenantLogo(cached.logoUrl);
      }
      if (cached.activite) {
        setTenantActivite(cached.activite);
        localStorage.setItem('active_org_activite', cached.activite);
      }
      if (cached.moduleFormationsActif !== undefined) {
        setModuleFormationsActif(Boolean(cached.moduleFormationsActif));
        localStorage.setItem('active_org_formations', String(Boolean(cached.moduleFormationsActif)));
      }
      if (cached.entitlements) {
        setTenantEntitlements(cached.entitlements);
      }
      return;
    }

    let cancelled = false;
    async function loadTenantLogo() {
      try {
        let logoUrl = null;
        let activite = null;
        let modForm = true;
        let entitlements = null;

        if (['admin', 'staff'].includes(profile?.role)) {
          const tRes = await tenantAdminApi.getTenant().catch(() => null);
          if (tRes?.tenant) {
            logoUrl = tRes.tenant.logo_url || null;
            activite = tRes.tenant.settings?.activite || null;
            modForm = tRes.module_formations_actif !== false;
            entitlements = tRes.entitlements || null;
          }
        }

        if (!entitlements) {
          const { data: tenantData } = await supabase
            .from('tenants')
            .select('logo_url, settings')
            .eq('id', tenantId)
            .single();
          if (tenantData) {
            logoUrl = logoUrl || tenantData.logo_url || null;
            activite = activite || tenantData.settings?.activite || null;
            modForm = tenantData.settings?.module_formations_actif !== false;
          }
        }

        if (cancelled) return;
        loadedTenantRef.current = tenantId;
        tenantMetaCache.set(tenantId, {
          logoUrl,
          activite,
          moduleFormationsActif: modForm,
          entitlements,
          expiresAt: Date.now() + PORTAL_META_CACHE_TTL_MS,
        });
        if (logoUrl && !profile?.photo_url && !profile?.avatar_url) {
          setTenantLogo(logoUrl);
        }
        if (activite) {
          setTenantActivite(activite);
          localStorage.setItem('active_org_activite', activite);
        }
        setModuleFormationsActif(modForm);
        localStorage.setItem('active_org_formations', String(modForm));
        if (entitlements) setTenantEntitlements(entitlements);
      } catch (e) {
        // silencieux
      }
    }
    loadTenantLogo();
    return () => { cancelled = true; };
  }, [profile?.id, profile?.tenant_id, profile?.photo_url, profile?.avatar_url]);

  useEffect(() => {
    const onSettingsSync = (e) => {
      if (e?.detail?.activite) {
        setTenantActivite(e.detail.activite);
        localStorage.setItem('active_org_activite', e.detail.activite);
      }
      if (e?.detail?.module_formations_actif !== undefined) {
        const val = Boolean(e.detail.module_formations_actif);
        setModuleFormationsActif(val);
        localStorage.setItem('active_org_formations', String(val));
      }
      if (profile?.tenant_id) tenantMetaCache.delete(profile.tenant_id);
    };
    window.addEventListener('tenant-settings-updated', onSettingsSync);
    return () => window.removeEventListener('tenant-settings-updated', onSettingsSync);
  }, [profile?.tenant_id]);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try { localStorage.setItem('deskywork_sidebar_collapsed', String(next)); } catch (_) {}
      return next;
    });
  };

  // Déblocage AudioContext navigateur à la première interaction + badge onglet
  useEffect(() => {
    initAudioUnlock();
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    document.title = unreadCount > 0
      ? `(${unreadCount > 99 ? '99+' : unreadCount}) DeskyWork`
      : 'DeskyWork';
    return () => {
      document.title = 'DeskyWork';
    };
  }, [unreadCount]);

  // Chargement + Écoute Temps Réel des Notifications (Realtime + Socket.io + Polling 6s)
  useEffect(() => {
    if (!profile?.id) return;
    let cancelled = false;
    seenNotifIdsRef.current = new Set();
    initialNotifsLoadedRef.current = false;

    const triggerIncomingNotification = (notif, { silentAudio = false } = {}) => {
      if (!notif || !notif.id) return;
      if (seenNotifIdsRef.current.has(notif.id)) return;
      seenNotifIdsRef.current.add(notif.id);
      if (notif.lu) return;

      if (!silentAudio) {
        playNotificationSound(notif.type);
      }
      setBellRinging(true);
      if (bellTimerRef.current) clearTimeout(bellTimerRef.current);
      bellTimerRef.current = setTimeout(() => setBellRinging(false), 1400);

      showBrowserNotification(notif, (clicked) => {
        navigate(clicked?.target_url || clicked?.metadata?.target_url || getNotificationTarget(clicked?.type, roleRef.current));
      });

      window.dispatchEvent(new CustomEvent('deskywork-notification-received', { detail: notif }));

      const toastId = `${notif.id}-${Date.now()}`;
      setLiveToasts((prev) => [{ toastId, notif }, ...prev.filter((t) => t.notif.id !== notif.id)].slice(0, 3));
      setTimeout(() => {
        setLiveToasts((prev) => prev.filter((t) => t.toastId !== toastId));
      }, 6500);
    };

    async function fetchNotifications(force = false) {
      const cached = notificationsCache.get(profile.id);
      if (!force && cached && cached.expiresAt > Date.now()) {
        if (!initialNotifsLoadedRef.current) {
          (cached.notifications || []).forEach((n) => n?.id && seenNotifIdsRef.current.add(n.id));
          initialNotifsLoadedRef.current = true;
        }
        setNotifications(cached.notifications);
        setUnreadCount(cached.unreadCount);
        return;
      }
      try {
        const response = await memberPortalApi.getNotifications({ page: 1, limit: 20 });
        if (cancelled) return;
        const data = response.data?.notifications ?? response.notifications ?? [];
        const count = response.data?.unreadCount ?? response.unreadCount ?? data.filter(n => !n.lu).length;
        if (data) {
          if (!initialNotifsLoadedRef.current) {
            data.forEach((n) => n?.id && seenNotifIdsRef.current.add(n.id));
            initialNotifsLoadedRef.current = true;
          } else {
            const newOnes = [...data].reverse().filter((n) => n?.id && !seenNotifIdsRef.current.has(n.id));
            newOnes.forEach((n, idx) => triggerIncomingNotification(n, { silentAudio: idx > 0 }));
          }

          notificationsCache.set(profile.id, {
            notifications: data,
            unreadCount: count,
            expiresAt: Date.now() + PORTAL_META_CACHE_TTL_MS,
          });
          setNotifications(data);
          setUnreadCount(count);
        }
      } catch (err) {
        // silencieux
      }
    }

    fetchNotifications(false);

    if (['admin', 'staff'].includes(profile.role)) {
      tenantAdminApi.runAutomations({ force: false }).catch(() => {});
    }

    joinUser(profile.id);
    const removeCreatedListener = onNotificationCreated((notification) => {
      if (notification?.user_id !== profile.id) return;
      notificationsCache.delete(profile.id);
      setNotifications(prev => {
        const alreadyPresent = prev.some(item => item.id === notification.id);
        if (!alreadyPresent && !notification.lu) setUnreadCount(count => count + 1);
        return [notification, ...prev.filter(item => item.id !== notification.id)].slice(0, 20);
      });
      triggerIncomingNotification(notification);
    });
    const removeChangedListener = onNotificationChanged(() => fetchNotifications(true));

    // Realtime: écoute instantanée INSERT/UPDATE/DELETE sur public.notifications
    const channel = supabase
      .channel(`user-notifs-${profile.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${profile.id}`,
        },
        (payload) => {
          notificationsCache.delete(profile.id);
          if (payload.eventType === 'INSERT' && payload.new) {
            setNotifications(prev => {
              if (prev.some(item => item.id === payload.new.id)) return prev;
              if (!payload.new.lu) setUnreadCount(count => count + 1);
              return [payload.new, ...prev].slice(0, 20);
            });
            triggerIncomingNotification(payload.new);
          } else {
            fetchNotifications(true);
          }
        }
      )
      .subscribe((status, err) => {
        if (err) {
          console.warn('Notification realtime subscription error:', err.message);
        }
      });

    // Polling temps réel (6s si onglet actif) + resync immédiat au retour sur l'onglet
    const pollInterval = setInterval(() => {
      if (!cancelled && (typeof document === 'undefined' || !document.hidden)) {
        fetchNotifications(true);
      }
    }, 6000);

    const onVisibilityOrFocus = () => {
      if (!cancelled && (typeof document === 'undefined' || !document.hidden)) {
        fetchNotifications(true);
      }
    };
    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);

    return () => {
      cancelled = true;
      clearInterval(pollInterval);
      if (bellTimerRef.current) clearTimeout(bellTimerRef.current);
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      removeCreatedListener();
      removeChangedListener();
      supabase.removeChannel(channel);
    };
  }, [profile?.id, navigate]);

  const [livePhotoUrl, setLivePhotoUrl] = useState(profile?.photo_url || profile?.avatar_url || null);

  useEffect(() => {
    if (profile?.photo_url || profile?.avatar_url) {
      setLivePhotoUrl(profile.photo_url || profile.avatar_url);
    }
  }, [profile?.photo_url, profile?.avatar_url]);

  useEffect(() => {
    const handleProfileUpdate = (e) => {
      if (e?.detail?.photo_url) {
        setLivePhotoUrl(e.detail.photo_url);
      }
    };
    window.addEventListener('profile-updated', handleProfileUpdate);
    return () => window.removeEventListener('profile-updated', handleProfileUpdate);
  }, []);

  const isSuperAdmin = profile?.role === 'super_admin';
  const isStaff = profile?.role === 'staff';
  const adminView = isAdminRole(profile?.role);
  const isTrainer = profile?.role === 'formateur';
  const isCompany = isCompanyRole(profile?.role, profile?.type_membre);
  const isRegularMember = !isSuperAdmin && !adminView && !isTrainer && !isCompany;

  const avatarUrl = isRegularMember
    ? (livePhotoUrl || profile?.photo_url || profile?.avatar_url || profile?.avatar || null)
    : (livePhotoUrl || profile?.photo_url || profile?.avatar_url || profile?.avatar || profile?.tenant?.logo_url || tenantLogo || null);
  const stableAvatarBg = getStableAvatarColor(profile?.id || profile?.email || initials);
  const showStickyMemberReserveCta = isRegularMember && !location.pathname.startsWith('/book');
  const navSections = isSuperAdmin
    ? SUPER_ADMIN_NAV
    : isStaff
      ? getStaffNav(tenantEntitlements)
      : adminView
        ? getAdminNav(tenantActivite, moduleFormationsActif, tenantEntitlements)
        : isTrainer
          ? FORMATEUR_NAV
          : isCompany
            ? COMPANY_NAV
            : MEMBER_NAV;
  const currentRouteModuleKey = (adminView || isStaff) && !isSuperAdmin ? getRouteModuleKey(location.pathname) : null;
  const isCurrentRouteLocked = Boolean(
    currentRouteModuleKey &&
    tenantEntitlements?.modules &&
    tenantEntitlements.modules[currentRouteModuleKey] === false
  );
  const navItems = flattenNav(navSections);
  const homePath = getHomePath(profile?.role, profile?.type_membre);
  const profilePath = getProfilePath(profile?.role, profile?.type_membre);
  const portalLabel = isSuperAdmin
    ? 'DeskyWork Platform'
    : isStaff
      ? 'Réception'
      : adminView
        ? 'Administration'
        : isTrainer
          ? 'Espace Formateur'
          : isCompany
            ? 'Espace Entreprise'
            : 'Espace membre';
  const breadcrumbs = deriveBreadcrumbs(location.pathname, navItems, { homePath, portalLabel, isRegularMember });

  const isNavActive = (to) => {
    if (to === homePath) return location.pathname === to;
    if (to === '/dashboard/profile') {
      return ['/dashboard/profile', '/dashboard/documents', '/dashboard/rgpd'].some(
        (p) => location.pathname === p || location.pathname.startsWith(`${p}/`)
      );
    }
    return location.pathname === to || location.pathname.startsWith(`${to}/`);
  };

  const markAsRead = async (id) => {
    try {
      await memberPortalApi.markNotificationRead(id);
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, lu: true } : n));
      setUnreadCount(prev => Math.max(0, prev - 1));
    } catch (_) { }
  };

  const markAllAsRead = async () => {
    try {
      await memberPortalApi.markAllNotificationsRead();
      setNotifications(prev => prev.map(n => ({ ...n, lu: true })));
      setUnreadCount(0);
    } catch (_) { }
  };

  // Ouvrir/fermer le panneau — sans marquer comme lu automatiquement
  const handleOpenNotif = () => {
    const next = !notifOpen;
    setNotifOpen(next);
    setDropdownOpen(false);
  };

  const handleNotificationClick = async (n) => {
    if (!n.lu) await markAsRead(n.id);
    setNotifOpen(false);

    navigate(getNotificationTarget(n.type, profile?.role));
  };

  const handleToggleSound = () => {
    const next = toggleNotificationSound();
    setSoundEnabled(next);
    if (next) playNotificationSound('info', { force: true });
  };

  const handleEnableBrowserAlerts = async () => {
    const perm = await requestBrowserNotificationPermission();
    setBrowserPerm(perm);
  };

  const notifCenterUrl = ['super_admin', 'admin', 'staff'].includes(profile?.role)
    ? '/admin/notifications'
    : profile?.role === 'formateur'
      ? '/trainer/notifications'
      : '/dashboard/notifications';

  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setDropdownOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(event.target)) {
        setNotifOpen(false);
      }
      if (quickNewRef.current && !quickNewRef.current.contains(event.target)) {
        setQuickNewOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div style={{
      minHeight: '100vh',
      background: dark ? '#100f0d' : '#f6f4f1',
      color: dark ? '#fbffff' : '#100f0d',
      transition: 'background 0.3s ease, color 0.3s ease',
      fontFamily: 'Inter, sans-serif',
    }}>

      {/* Ambient blobs */}
      <div style={{ position: 'fixed', top: 0, right: 0, width: 384, height: 384, borderRadius: '50%', pointerEvents: 'none', zIndex: -1, background: 'radial-gradient(circle, rgba(249,93,0,0.05), transparent)', transform: 'translate(30%, -30%)' }} />
      <div style={{ position: 'fixed', bottom: 0, left: 0, width: 384, height: 384, borderRadius: '50%', pointerEvents: 'none', zIndex: -1, background: 'radial-gradient(circle, rgba(16,15,13,0.05), transparent)', transform: 'translate(-30%, 30%)' }} />

      {/* === HEADER === */}
      <header className="portal-header" style={{
        position: 'fixed', top: 0, left: 0, right: 0, zIndex: 50,
        height: 68, padding: '0 16px',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        background: dark ? 'rgba(16,15,13,0.92)' : 'rgba(251,255,255,0.88)',
        backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)',
        borderBottom: dark ? '1px solid rgba(255,255,255,0.07)' : '1px solid rgba(16,15,13,0.08)',
        boxShadow: '0 2px 12px rgba(16,15,13,0.05)',
        transition: 'background 0.3s ease',
        minWidth: 0,
      }}>
        {/* Left: Hamburger menu (mobile) + Brand Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(v => !v)}
            className="flex lg:hidden items-center justify-center"
            style={{
              width: 38,
              height: 38,
              borderRadius: 12,
              border: 'none',
              cursor: 'pointer',
              background: mobileMenuOpen
                ? (dark ? 'rgba(249,93,0,0.25)' : 'rgba(249,93,0,0.15)')
                : (dark ? 'rgba(255,255,255,0.08)' : 'rgba(16,15,13,0.06)'),
              color: mobileMenuOpen ? '#f95d00' : (dark ? '#fbffff' : '#100f0d'),
            }}
            aria-label="Menu de navigation"
          >
            <span className="material-symbols-outlined" style={{ fontSize: 22 }}>
              {mobileMenuOpen ? 'close' : 'menu'}
            </span>
          </button>
          <BrandLogo to={homePath} height={38} />
        </div>


        {/* Barre de recherche globale (Admin & Staff) */}
        {['admin', 'staff'].includes(profile?.role) && (
          <div ref={searchRef} className="hidden md:block" style={{ position: 'relative', width: 'min(420px, 36vw)', margin: '0 16px' }}>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <span
                className="material-symbols-outlined"
                style={{ position: 'absolute', left: 12, fontSize: 18, color: dark ? '#9ca3af' : '#6b7280', pointerEvents: 'none' }}
              >
                search
              </span>
              <input
                type="search"
                value={globalQuery}
                onFocus={() => { if (globalResults) setSearchOpen(true); }}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder="Rechercher un membre, une réservation, un espace..."
                style={{
                  width: '100%',
                  padding: '8px 34px 8px 38px',
                  borderRadius: 12,
                  fontSize: 13,
                  border: dark ? '1px solid rgba(255,255,255,0.12)' : '1px solid rgba(16,15,13,0.12)',
                  background: dark ? 'rgba(255,255,255,0.06)' : '#f7f5f2',
                  color: dark ? '#fbffff' : '#100f0d',
                  outline: 'none',
                }}
              />
              {globalSearching && (
                <span style={{ position: 'absolute', right: 10, fontSize: 12, color: '#f95d00', fontWeight: 700 }}>...</span>
              )}
            </div>

            {searchOpen && globalResults && (
              <div
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 8px)',
                  left: 0,
                  right: 0,
                  zIndex: 120,
                  borderRadius: 16,
                  padding: 10,
                  maxHeight: 380,
                  overflowY: 'auto',
                  background: dark ? '#1c1a17' : '#ffffff',
                  border: dark ? '1px solid rgba(255,255,255,0.12)' : '1px solid rgba(16,15,13,0.1)',
                  boxShadow: '0 18px 40px rgba(0,0,0,0.2)',
                }}
              >
                {globalResults.membres?.length === 0 && globalResults.reservations?.length === 0 && globalResults.espaces?.length === 0 ? (
                  <p style={{ margin: 0, padding: '12px 10px', fontSize: 12.5, color: '#6b7280', textAlign: 'center' }}>
                    Aucun résultat pour « {globalQuery} »
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {globalResults.membres?.length > 0 && (
                      <div>
                        <p style={{ margin: '2px 8px 4px', fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.1em', color: '#f95d00' }}>
                          Membres ({globalResults.membres.length})
                        </p>
                        {globalResults.membres.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setSearchOpen(false);
                              navigate(`/admin/clients/${m.id}`);
                            }}
                            style={{
                              width: '100%', textAlign: 'left', border: 'none', background: 'transparent',
                              padding: '7px 10px', borderRadius: 10, cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                              color: dark ? '#fbffff' : '#100f0d',
                            }}
                          >
                            <span style={{ fontSize: 13, fontWeight: 600 }}>{m.prenom} {m.nom}</span>
                            <span style={{ fontSize: 12, color: '#6b7280' }}>{m.email}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {globalResults.reservations?.length > 0 && (
                      <div>
                        <p style={{ margin: '2px 8px 4px', fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#f95d00' }}>
                          Réservations ({globalResults.reservations.length})
                        </p>
                        {globalResults.reservations.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => {
                              setSearchOpen(false);
                              navigate(`/admin/reservations?search=${encodeURIComponent(r.profiles?.email || r.guest_nom || r.spaces?.nom || '')}`);
                            }}
                            style={{
                              width: '100%', textAlign: 'left', border: 'none', background: 'transparent',
                              padding: '7px 10px', borderRadius: 10, cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                              color: dark ? '#fbffff' : '#100f0d',
                            }}
                          >
                            <span style={{ fontSize: 13, fontWeight: 600 }}>
                              {r.profiles ? `${r.profiles.prenom} ${r.profiles.nom}` : (r.guest_nom || 'Réservation')} · {r.spaces?.nom || 'Espace'}
                            </span>
                            <span style={{ fontSize: 12, color: '#6b7280' }}>
                              {new Date(r.date_debut).toLocaleDateString('fr-FR')}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {globalResults.espaces?.length > 0 && (
                      <div>
                        <p style={{ margin: '2px 8px 4px', fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.1em', color: '#10b981' }}>
                          Espaces ({globalResults.espaces.length})
                        </p>
                        {globalResults.espaces.map((e) => (
                          <button
                            key={e.id}
                            type="button"
                            onClick={() => {
                              setSearchOpen(false);
                              navigate('/admin/espaces');
                            }}
                            style={{
                              width: '100%', textAlign: 'left', border: 'none', background: 'transparent',
                              padding: '7px 10px', borderRadius: 10, cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                              color: dark ? '#fbffff' : '#100f0d',
                            }}
                          >
                            <span style={{ fontSize: 13, fontWeight: 600 }}>{e.nom}</span>
                            <span style={{ fontSize: 12, color: '#6b7280' }}>{e.capacite} pers. · {e.tarif_horaire} DT/h</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Right: Mon accès (QR 1-tap Membre) + Réserver (Membre) / + Nouveau (Admin/Staff) + Nom + Cloche + Mode sombre + Avatar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, position: 'relative', flexShrink: 0 }}>

          {isRegularMember && (
            <Link
              to="/dashboard/qr"
              title="Mon accès QR"
              className="inline-flex items-center gap-1.5"
              style={{
                height: 36,
                padding: '0 12px',
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 700,
                textDecoration: 'none',
                border: location.pathname === '/dashboard/qr'
                  ? '1.5px solid #f95d00'
                  : (dark ? '1px solid rgba(255,255,255,0.14)' : '1px solid rgba(16,15,13,0.14)'),
                backgroundColor: location.pathname === '/dashboard/qr'
                  ? 'rgba(249,93,0,0.14)'
                  : (dark ? 'rgba(255,255,255,0.06)' : '#ffffff'),
                color: location.pathname === '/dashboard/qr' ? '#f95d00' : (dark ? '#fbffff' : '#100f0d'),
                whiteSpace: 'nowrap',
              }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 18, color: '#f95d00' }}>qr_code_2</span>
              <span className="hidden sm:inline">Mon accès</span>
            </Link>
          )}

          {showStickyMemberReserveCta && (
            <Link
              to="/book/step1"
              className="hidden sm:inline-flex items-center gap-1.5"
              style={{
                height: 36, padding: '0 14px', borderRadius: 10,
                fontSize: 13, fontWeight: 700, textDecoration: 'none',
                backgroundColor: '#f95d00', color: '#ffffff',
                boxShadow: '0 2px 10px rgba(249,93,0,0.28)',
                whiteSpace: 'nowrap',
              }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>add</span>
              <span>Réserver</span>
            </Link>
          )}

          {['admin', 'staff'].includes(profile?.role) && (
            <div style={{ position: 'relative' }} ref={quickNewRef}>
              <button
                type="button"
                onClick={() => { setQuickNewOpen((v) => !v); setNotifOpen(false); setDropdownOpen(false); }}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  height: 36, padding: '0 14px', borderRadius: 10, border: 'none',
                  cursor: 'pointer', fontSize: 13, fontWeight: 700,
                  backgroundColor: '#f95d00', color: '#ffffff',
                  boxShadow: '0 2px 8px rgba(249,93,0,0.22)',
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 18 }}>add</span>
                <span className="hidden sm:inline">Nouveau</span>
              </button>
              {quickNewOpen && (
                <div
                  style={{
                    position: 'absolute', right: 0, top: 44, width: 220, zIndex: 120,
                    background: dark ? '#1d1b18' : '#ffffff',
                    border: dark ? '1px solid rgba(255,255,255,0.10)' : '1px solid rgba(16,15,13,0.10)',
                    borderRadius: 14, padding: 6,
                    boxShadow: '0 12px 32px rgba(0,0,0,0.16)',
                    display: 'flex', flexDirection: 'column', gap: 2,
                  }}
                >
                  {[
                    { label: 'Réservation', icon: 'event_available', to: '/admin/reservations?new=1' },
                    { label: 'Membre / Invité', icon: 'person_add', to: '/admin/clients?new=1' },
                    { label: 'Client sur place', icon: 'directions_walk', to: '/admin/reservations?walkin=1' },
                    { label: 'Paiement / Encaissement', icon: 'payments', to: '/admin/payments?new=1' },
                    { label: 'Incident maintenance', icon: 'build', to: '/admin/espaces?tab=incidents&new=1' },
                  ].map((act) => (
                    <button
                      key={act.label}
                      type="button"
                      onClick={() => { setQuickNewOpen(false); navigate(act.to); }}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 10,
                        padding: '9px 10px', borderRadius: 10, border: 'none',
                        background: 'transparent', cursor: 'pointer', textAlign: 'left',
                        fontSize: 13, fontWeight: 600, color: dark ? '#fbffff' : '#100f0d',
                      }}
                      onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(249,93,0,0.10)'; e.currentTarget.style.color = '#f95d00'; }}
                      onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = dark ? '#fbffff' : '#100f0d'; }}
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: 18, color: '#f95d00' }}>{act.icon}</span>
                      <span>{act.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Nom et rôle */}
          <div
            className="flex"
            onClick={() => { setDropdownOpen(v => !v); setNotifOpen(false); }}
            style={{ flexDirection: 'column', alignItems: 'flex-end', cursor: 'pointer', maxWidth: 150 }}
          >
            <span className="truncate max-w-[110px] sm:max-w-[150px]" style={{ fontSize: 13, fontWeight: 600, color: dark ? '#fbffff' : '#100f0d', lineHeight: 1.2 }}>
              {profile?.prenom} {profile?.nom}
            </span>
            <span className="hidden sm:block" style={{ fontSize: 12, color: dark ? 'rgba(251,255,255,0.6)' : '#44474d', marginTop: 2 }}>
              {getRoleLabel(profile?.role)}
            </span>
          </div>

          {/* 🛎️ BOUTON NOTIFICATION AVEC COMPTEUR TEMPS RÉEL */}
          <div style={{ position: 'relative' }} ref={notifRef}>
            <button
              onClick={handleOpenNotif}
              title="Notifications"
              style={{
                position: 'relative',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                width: 38, height: 38, borderRadius: 12, border: 'none',
                cursor: 'pointer', transition: 'all 0.2s ease',
                background: notifOpen
                  ? (dark ? 'rgba(249,93,0,0.25)' : 'rgba(249,93,0,0.15)')
                  : (dark ? 'rgba(255,255,255,0.08)' : 'rgba(16,15,13,0.06)'),
                color: notifOpen ? '#f95d00' : (dark ? '#fbffff' : '#100f0d'),
                boxShadow: dark ? 'inset 0 1px 2px rgba(255,255,255,0.1)' : 'inset 0 1px 2px rgba(0,0,0,0.05)',
              }}
              onMouseEnter={e => {
                if (!notifOpen) {
                  e.currentTarget.style.background = dark ? 'rgba(249,93,0,0.2)' : 'rgba(249,93,0,0.12)';
                  e.currentTarget.style.color = '#f95d00';
                }
              }}
              onMouseLeave={e => {
                if (!notifOpen) {
                  e.currentTarget.style.background = dark ? 'rgba(255,255,255,0.08)' : 'rgba(16,15,13,0.06)';
                  e.currentTarget.style.color = dark ? '#fbffff' : '#100f0d';
                }
              }}
            >
              <span
                className="material-symbols-outlined"
                style={{
                  fontSize: 20,
                  animation: bellRinging ? 'dwBellRing 0.85s ease-in-out' : undefined,
                  color: bellRinging ? '#f95d00' : undefined,
                }}
              >
                notifications
              </span>

              {bellRinging && (
                <span
                  style={{
                    position: 'absolute',
                    inset: -4,
                    borderRadius: 14,
                    border: '2px solid #f95d00',
                    animation: 'ping 1s cubic-bezier(0,0,0.2,1) infinite',
                    pointerEvents: 'none',
                  }}
                />
              )}

              {unreadCount > 0 && (
                <span style={{
                  position: 'absolute', top: -3, right: -3,
                  minWidth: 18, height: 18, padding: '0 4px',
                  borderRadius: 99, background: '#f95d00', color: '#ffffff',
                  fontSize: 12, fontWeight: 800,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  boxShadow: '0 2px 6px rgba(249,93,0,0.5)',
                  border: dark ? '2px solid #100f0d' : '2px solid #ffffff',
                  animation: 'pulseNotif 2s infinite',
                }}>
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            {/* POP-UP NOTIFICATIONS */}
            {notifOpen && (
              <div
                ref={notifPaneRef}
                style={{
                  position: 'fixed',
                  top: 68,
                  right: 8,
                  width: 'min(360px, calc(100vw - 16px))',
                  background: dark ? '#1b1a18' : '#ffffff',
                  color: dark ? '#fbffff' : '#100f0d',
                  borderRadius: 20,
                  border: dark ? '1px solid rgba(255,255,255,0.1)' : '1px solid rgba(16,15,13,0.08)',
                  boxShadow: dark ? '0 16px 40px rgba(0,0,0,0.6)' : '0 16px 40px rgba(16,15,13,0.15)',
                  zIndex: 100, overflow: 'hidden',
                }}
              >
                <style>{`
                  @keyframes popDropdown { from { opacity: 0; transform: translateY(-8px) scale(0.96); } to { opacity: 1; transform: translateY(0) scale(1); } }
                  @keyframes dwBellRing {
                    0%, 100% { transform: rotate(0deg); }
                    15% { transform: rotate(16deg); }
                    30% { transform: rotate(-14deg); }
                    45% { transform: rotate(10deg); }
                    60% { transform: rotate(-8deg); }
                    75% { transform: rotate(4deg); }
                  }
                `}</style>

                <div style={{
                  padding: '14px 18px',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
                  borderBottom: dark ? '1px solid rgba(255,255,255,0.08)' : '1px solid rgba(16,15,13,0.08)',
                  background: dark ? 'rgba(255,255,255,0.02)' : 'rgba(16,15,13,0.02)',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 15, fontWeight: 700 }}>Notifications</span>
                    {unreadCount > 0 && (
                      <span style={{ fontSize: 12, fontWeight: 700, padding: '2px 8px', borderRadius: 99, background: 'rgba(249,93,0,0.12)', color: '#f95d00' }}>
                        {unreadCount} nouvelle{unreadCount > 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <button
                      type="button"
                      onClick={handleToggleSound}
                      title={soundEnabled ? 'Couper le son des notifications' : 'Activer le son des notifications'}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 3,
                        padding: '4px 7px', borderRadius: 8, border: 'none', cursor: 'pointer',
                        fontSize: 12, fontWeight: 700,
                        background: soundEnabled ? 'rgba(47,190,143,0.12)' : (dark ? 'rgba(255,255,255,0.06)' : 'rgba(16,15,13,0.06)'),
                        color: soundEnabled ? '#2fbe8f' : (dark ? '#a3a09b' : '#64748b'),
                      }}
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: 14 }}>
                        {soundEnabled ? 'volume_up' : 'volume_off'}
                      </span>
                    </button>
                    {browserPerm === 'default' && (
                      <button
                        type="button"
                        onClick={handleEnableBrowserAlerts}
                        title="Activer aussi les alertes bureau quand l'onglet est en arrière-plan"
                        style={{
                          padding: '4px 7px', borderRadius: 8, border: 'none', cursor: 'pointer',
                          fontSize: 12, fontWeight: 700,
                          background: dark ? 'rgba(255,255,255,0.08)' : 'rgba(16,15,13,0.06)',
                          color: dark ? '#fbffff' : '#100f0d',
                        }}
                      >
                        Bureau
                      </button>
                    )}
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllAsRead}
                        style={{ fontSize: 12, fontWeight: 600, color: '#f95d00', border: 'none', background: 'transparent', cursor: 'pointer', paddingLeft: 4 }}
                      >
                        Tout lire
                      </button>
                    )}
                  </div>
                </div>

                <div style={{ maxHeight: 340, overflowY: 'auto' }}>
                  {notifications.length === 0 ? (
                    <div style={{ padding: '36px 20px', textAlign: 'center', color: dark ? 'rgba(251,255,255,0.5)' : '#666' }}>
                      <span className="material-symbols-outlined" style={{ fontSize: 36, opacity: 0.4, marginBottom: 8, display: 'block' }}>notifications_off</span>
                      <p style={{ fontSize: 13, margin: 0 }}>Aucune notification pour le moment.</p>
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        onClick={() => handleNotificationClick(n)}
                        style={{
                          padding: '14px 18px',
                          display: 'flex', alignItems: 'flex-start', gap: 12,
                          cursor: 'pointer', transition: 'background 0.15s ease',
                          background: n.lu
                            ? 'transparent'
                            : (dark ? 'rgba(249,93,0,0.08)' : 'rgba(249,93,0,0.04)'),
                          borderBottom: dark ? '1px solid rgba(255,255,255,0.05)' : '1px solid rgba(16,15,13,0.04)',
                        }}
                      >
                        <div style={{
                          width: 34, height: 34, borderRadius: 10,
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          flexShrink: 0,
                          background: n.lu
                            ? (dark ? 'rgba(255,255,255,0.06)' : 'rgba(16,15,13,0.05)')
                            : 'rgba(249,93,0,0.12)',
                          color: n.lu ? (dark ? 'rgba(251,255,255,0.6)' : '#666') : '#f95d00',
                        }}>
                          <span className="material-symbols-outlined" style={{ fontSize: 18 }}>{getNotifIcon(n.type)}</span>
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ fontSize: 13, fontWeight: n.lu ? 500 : 700, margin: 0, lineHeight: 1.35, color: dark ? '#fbffff' : '#100f0d' }}>
                            {n.message || n.title || 'Notification'}
                          </p>
                          <span style={{ fontSize: 12, color: dark ? 'rgba(251,255,255,0.5)' : '#888', marginTop: 4, display: 'block' }}>
                            {getRelativeTime(n.created_at)}
                          </span>
                        </div>
                        {!n.lu && (
                          <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#f95d00', flexShrink: 0, marginTop: 4 }} />
                        )}
                      </div>
                    ))
                  )}
                </div>

                <div style={{
                  padding: '12px 20px', textAlign: 'center',
                  borderTop: dark ? '1px solid rgba(255,255,255,0.08)' : '1px solid rgba(16,15,13,0.08)',
                  background: dark ? 'rgba(255,255,255,0.02)' : 'rgba(16,15,13,0.02)',
                }}>
                  <Link
                    to={notifCenterUrl}
                    onClick={() => setNotifOpen(false)}
                    style={{ fontSize: 12, fontWeight: 700, color: '#f95d00', textDecoration: 'none' }}
                  >
                    Voir toutes les notifications →
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* Bouton Toggle Mode Sombre / Clair ajusté */}
          <button
            onClick={toggle}
            title={dark ? 'Mode clair' : 'Mode sombre'}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              width: 38, height: 38, borderRadius: 12, border: 'none',
              cursor: 'pointer', transition: 'all 0.2s ease',
              background: dark ? 'rgba(255,255,255,0.08)' : 'rgba(16,15,13,0.06)',
              color: dark ? '#ffd966' : '#100f0d',
              boxShadow: dark ? 'inset 0 1px 2px rgba(255,255,255,0.1)' : 'inset 0 1px 2px rgba(0,0,0,0.05)',
            }}
            onMouseEnter={e => {
              e.currentTarget.style.background = dark ? 'rgba(249,93,0,0.2)' : 'rgba(249,93,0,0.12)';
              e.currentTarget.style.color = '#f95d00';
            }}
            onMouseLeave={e => {
              e.currentTarget.style.background = dark ? 'rgba(255,255,255,0.08)' : 'rgba(16,15,13,0.06)';
              e.currentTarget.style.color = dark ? '#ffd966' : '#100f0d';
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: 20, fontVariationSettings: "'FILL' 1" }}>
              {dark ? 'light_mode' : 'dark_mode'}
            </span>
          </button>

          {/* Cercle Photo / Logo cliquable */}
          <div style={{ position: 'relative' }} ref={dropdownRef}>
            <button
              onClick={() => { setDropdownOpen(v => !v); setNotifOpen(false); }}
              title="Menu profil"
              style={{
                position: 'relative',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                width: 40, height: 40, borderRadius: '50%',
                flexShrink: 0, border: '2px solid #ffffff',
                boxShadow: dropdownOpen ? '0 0 0 3px #f95d00' : '0 2px 10px rgba(16,15,13,0.15)',
                background: avatarUrl ? '#ffffff' : stableAvatarBg,
                color: '#fbffff', cursor: 'pointer', overflow: 'hidden',
                transition: 'all 0.2s ease', padding: 0,
                fontFamily: 'Sora, sans-serif', fontWeight: 700, fontSize: 14,
              }}
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={`${profile?.prenom || ''} ${profile?.nom || ''}`}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                <span>{initials}</span>
              )}
            </button>

            {/* === MENU DÉROULANT DU PROFIL === */}
            {dropdownOpen && (
              <div
                ref={profilePaneRef}
                style={{
                  position: 'fixed',
                  top: 68,
                  right: 8,
                  width: 'min(260px, calc(100vw - 16px))',
                  background: dark ? '#1b1a18' : '#ffffff',
                  color: dark ? '#fbffff' : '#100f0d',
                  borderRadius: 20,
                  border: dark ? '1px solid rgba(255,255,255,0.1)' : '1px solid rgba(16,15,13,0.08)',
                  boxShadow: dark ? '0 16px 40px rgba(0,0,0,0.6)' : '0 16px 40px rgba(16,15,13,0.15)',
                  padding: '16px',
                  zIndex: 100,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, paddingBottom: 14, marginBottom: 12, borderBottom: dark ? '1px solid rgba(255,255,255,0.08)' : '1px solid rgba(16,15,13,0.08)' }}>
                  <div style={{
                    width: 44, height: 44, borderRadius: '50%',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontFamily: 'Sora, sans-serif', fontWeight: 700, fontSize: 15,
                    background: avatarUrl ? '#ffffff' : stableAvatarBg, color: '#fbffff',
                    overflow: 'hidden', flexShrink: 0, border: '1px solid rgba(249,93,0,0.2)',
                  }}>
                    {avatarUrl ? (
                      <img src={avatarUrl} alt="Avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : initials}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 14, fontWeight: 700, margin: 0, textOverflow: 'ellipsis', overflow: 'hidden', whitespace: 'nowrap' }}>
                      {profile?.prenom} {profile?.nom}
                    </p>
                    <p style={{ fontSize: 12, color: dark ? 'rgba(251,255,255,0.6)' : '#666', margin: '2px 0 4px 0', textOverflow: 'ellipsis', overflow: 'hidden', whitespace: 'nowrap' }}>
                      {profile?.email || ''}
                    </p>
                    <span style={{
                      display: 'inline-block', fontSize: 12, fontWeight: 700,
                      padding: '2px 8px', borderRadius: 99,
                      background: 'rgba(249,93,0,0.12)', color: '#f95d00',
                    }}>
                      {getRoleLabel(profile?.role)}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {adminView && !isSuperAdmin && (
                    <>
                      <Link
                        to="/admin/settings"
                        onClick={() => setDropdownOpen(false)}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 10,
                          padding: '10px 12px', borderRadius: 12,
                          fontSize: 13, fontWeight: 600,
                          textDecoration: 'none',
                          color: dark ? '#fbffff' : '#100f0d',
                          transition: 'background 0.15s ease',
                        }}
                        onMouseEnter={e => e.currentTarget.style.background = dark ? 'rgba(255,255,255,0.08)' : 'rgba(16,15,13,0.05)'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: 18, color: '#f95d00' }}>settings</span>
                        <span>Paramètres</span>
                      </Link>
                      <Link
                        to="/admin/notifications-support"
                        onClick={() => setDropdownOpen(false)}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 10,
                          padding: '10px 12px', borderRadius: 12,
                          fontSize: 13, fontWeight: 600,
                          textDecoration: 'none',
                          color: dark ? '#fbffff' : '#100f0d',
                          transition: 'background 0.15s ease',
                        }}
                        onMouseEnter={e => e.currentTarget.style.background = dark ? 'rgba(255,255,255,0.08)' : 'rgba(16,15,13,0.05)'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: 18, color: '#f95d00' }}>support_agent</span>
                        <span>Aide et support</span>
                      </Link>
                      <Link
                        to="/admin/messages"
                        onClick={() => setDropdownOpen(false)}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 10,
                          padding: '10px 12px', borderRadius: 12,
                          fontSize: 13, fontWeight: 600,
                          textDecoration: 'none',
                          color: dark ? '#fbffff' : '#100f0d',
                          transition: 'background 0.15s ease',
                        }}
                        onMouseEnter={e => e.currentTarget.style.background = dark ? 'rgba(255,255,255,0.08)' : 'rgba(16,15,13,0.05)'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: 18, color: '#f95d00' }}>chat</span>
                        <span>Messagerie</span>
                      </Link>
                    </>
                  )}
                  <Link
                    to="/select-space"
                    onClick={() => setDropdownOpen(false)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 10,
                      padding: '10px 12px', borderRadius: 12,
                      fontSize: 13, fontWeight: 600,
                      textDecoration: 'none',
                      color: dark ? '#fbffff' : '#100f0d',
                      transition: 'background 0.15s ease',
                    }}
                    onMouseEnter={e => e.currentTarget.style.background = dark ? 'rgba(255,255,255,0.08)' : 'rgba(16,15,13,0.05)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 18, color: '#f95d00' }}>swap_horiz</span>
                    <span>Changer d'espace</span>
                  </Link>

                  {(!adminView || isSuperAdmin) && (
                    <Link
                      to={profilePath}
                      onClick={() => setDropdownOpen(false)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 10,
                        padding: '10px 12px', borderRadius: 12,
                        fontSize: 13, fontWeight: 600,
                        textDecoration: 'none',
                        color: dark ? '#fbffff' : '#100f0d',
                        transition: 'background 0.15s ease',
                      }}
                      onMouseEnter={e => e.currentTarget.style.background = dark ? 'rgba(255,255,255,0.08)' : 'rgba(16,15,13,0.05)'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: 18, color: '#f95d00' }}>account_circle</span>
                      <span>{isRegularMember ? 'Mon compte' : 'Mon Profil'}</span>
                    </Link>
                  )}

                  {isRegularMember && (
                    <Link
                      to="/dashboard/qr"
                      onClick={() => setDropdownOpen(false)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 10,
                        padding: '10px 12px', borderRadius: 12,
                        fontSize: 13, fontWeight: 600,
                        textDecoration: 'none',
                        color: dark ? '#fbffff' : '#100f0d',
                        transition: 'background 0.15s ease',
                      }}
                      onMouseEnter={e => e.currentTarget.style.background = dark ? 'rgba(255,255,255,0.08)' : 'rgba(16,15,13,0.05)'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: 18, color: '#f95d00' }}>qr_code_2</span>
                      <span>Mon accès</span>
                    </Link>
                  )}

                  <div style={{ margin: '6px 0', borderTop: dark ? '1px solid rgba(255,255,255,0.08)' : '1px solid rgba(16,15,13,0.08)' }} />

                  <button
                    onClick={() => { setDropdownOpen(false); handleLogout(); }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 10,
                      padding: '10px 12px', borderRadius: 12,
                      fontSize: 13, fontWeight: 600,
                      border: 'none', background: 'transparent',
                      color: '#ba1a1a', cursor: 'pointer', textAlign: 'left',
                      transition: 'background 0.15s ease',
                    }}
                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(186,26,26,0.08)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 18, color: '#ba1a1a' }}>logout</span>
                    <span>Déconnexion</span>
                  </button>
                </div>

              </div>
            )}
          </div>

        </div>
      </header>

      <div className="portal-shell" style={{ display: 'flex', paddingTop: 68 }}>

        {/* Mobile Overlay Backdrop */}
        {mobileMenuOpen && (
          <div
            onClick={() => setMobileMenuOpen(false)}
            style={{
              position: 'fixed', inset: 0, zIndex: 90,
              background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)',
            }}
            className="lg:hidden"
          />
        )}

        {/* Sidebar (Desktop réductible en icônes + Mobile Drawer) */}
        <aside
          ref={sidebarDrawerRef}
          className={`portal-sidebar ${mobileMenuOpen ? 'portal-sidebar-open' : 'portal-sidebar-desktop'}`}
          style={{
            flexDirection: 'column',
            flexShrink: 0,
            width: mobileMenuOpen ? 250 : (sidebarCollapsed ? 74 : 244),
            maxWidth: '85vw',
            minHeight: mobileMenuOpen ? '100vh' : 'calc(100vh - 68px)',
            position: mobileMenuOpen ? 'fixed' : 'sticky',
            top: mobileMenuOpen ? 0 : 68,
            left: 0,
            bottom: mobileMenuOpen ? 0 : 'auto',
            height: mobileMenuOpen ? '100vh' : 'auto',
            zIndex: mobileMenuOpen ? 100 : 20,
            alignSelf: 'flex-start',
            background: dark ? '#131210' : '#ffffff',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            borderRight: dark ? '1px solid rgba(255,255,255,0.07)' : '1px solid rgba(16,15,13,0.08)',
            padding: mobileMenuOpen ? '20px 14px' : (sidebarCollapsed ? '16px 10px' : '18px 12px'),
            overflowY: mobileMenuOpen ? 'auto' : 'visible',
            boxShadow: mobileMenuOpen ? '4px 0 30px rgba(0,0,0,0.35)' : 'none',
            transition: 'width 0.2s ease, background 0.3s ease',
          }}
        >
          {mobileMenuOpen && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, padding: '0 4px 12px', borderBottom: dark ? '1px solid rgba(255,255,255,0.08)' : '1px solid rgba(16,15,13,0.08)' }}>
              <BrandLogo to={homePath} height={32} />
              <button
                onClick={() => setMobileMenuOpen(false)}
                style={{
                  width: 32, height: 32, borderRadius: 10, border: 'none',
                  cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: dark ? 'rgba(255,255,255,0.08)' : 'rgba(16,15,13,0.06)',
                  color: dark ? '#fbffff' : '#100f0d',
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 18 }}>close</span>
              </button>
            </div>
          )}

          {/* En-tête sidebar + bouton réduire en icônes (desktop) */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: !mobileMenuOpen && sidebarCollapsed ? 'center' : 'space-between',
            padding: !mobileMenuOpen && sidebarCollapsed ? '0 0 12px' : '0 8px 12px',
          }}>
            {(mobileMenuOpen || !sidebarCollapsed) && (
              <p style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.12em', margin: 0, color: dark ? 'rgba(251,255,255,0.6)' : '#44474d' }}>
                {portalLabel}
              </p>
            )}
            {!mobileMenuOpen && (
              <button
                type="button"
                onClick={toggleSidebarCollapsed}
                title={sidebarCollapsed ? 'Déplier le menu' : 'Réduire en icônes'}
                aria-label={sidebarCollapsed ? 'Déplier le menu' : 'Réduire en icônes'}
                className="hidden lg:flex items-center justify-center"
                style={{
                  width: 30, height: 30, borderRadius: 8, border: 'none', cursor: 'pointer',
                  background: dark ? 'rgba(255,255,255,0.06)' : 'rgba(16,15,13,0.05)',
                  color: dark ? '#fbffff' : '#44474d',
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
                  {sidebarCollapsed ? 'chevron_right' : 'chevron_left'}
                </span>
              </button>
            )}
          </div>

          {/* Navigation links — Menu / Sous-menu */}
          <nav style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {navSections.map((section, idx) => (
              <div key={section.group || idx}>
                {(!sidebarCollapsed || mobileMenuOpen) && navSections.length > 1 && (
                  <p style={{
                    fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.1em',
                    color: dark ? 'rgba(251,255,255,0.55)' : '#5e5a55',
                    margin: '0 0 6px 12px',
                  }}>
                    {section.group}
                  </p>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {(section.items || []).map((item) => (
                    <NavLink
                      key={item.id}
                      item={item}
                      isActive={isNavActive(item.to)}
                      onClick={() => setMobileMenuOpen(false)}
                      dark={dark}
                      collapsed={!mobileMenuOpen && sidebarCollapsed}
                    />
                  ))}
                </div>
              </div>
            ))}
          </nav>

          {/* Logout button at bottom of sidebar */}
          <div style={{
            marginTop: 'auto',
            paddingTop: 16,
            borderTop: dark ? '1px solid rgba(255,255,255,0.08)' : '1px solid rgba(16,15,13,0.08)',
          }}>
            <button
              onClick={() => { setMobileMenuOpen(false); handleLogout(); }}
              title={!mobileMenuOpen && sidebarCollapsed ? 'Déconnexion' : undefined}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: !mobileMenuOpen && sidebarCollapsed ? 'center' : 'flex-start',
                gap: !mobileMenuOpen && sidebarCollapsed ? 0 : 12,
                padding: !mobileMenuOpen && sidebarCollapsed ? '10px 0' : '11px 14px',
                borderRadius: 12,
                fontWeight: 600,
                fontSize: 14,
                border: '1px solid rgba(186,26,26,0.2)',
                background: 'rgba(186,26,26,0.05)',
                cursor: 'pointer',
                width: '100%',
                textAlign: 'left',
                color: '#ba1a1a',
                transition: 'all 0.15s ease',
              }}
              onMouseEnter={e => {
                e.currentTarget.style.background = '#ba1a1a';
                e.currentTarget.style.color = '#ffffff';
                const spans = e.currentTarget.querySelectorAll('span');
                spans.forEach(s => s.style.color = '#ffffff');
              }}
              onMouseLeave={e => {
                e.currentTarget.style.background = 'rgba(186,26,26,0.05)';
                e.currentTarget.style.color = '#ba1a1a';
                const spans = e.currentTarget.querySelectorAll('span');
                spans.forEach(s => s.style.color = '#ba1a1a');
              }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 20, flexShrink: 0, color: '#ba1a1a' }}>logout</span>
              {(mobileMenuOpen || !sidebarCollapsed) && <span style={{ color: '#ba1a1a' }}>Déconnexion</span>}
            </button>
          </div>
        </aside>


        {/* Main content */}
        <main className="portal-main px-3 sm:px-5 py-4 sm:py-6" style={{
          flex: 1, overflowX: 'hidden',
          minHeight: 'calc(100vh - 68px)',
          minWidth: 0,
        }}>
          <div style={{ maxWidth: 1280, margin: '0 auto', width: '100%' }}>
            {/* Breadcrumb — Fil d'Ariane dynamique */}
            <nav aria-label="Fil d'ariane" style={{
              display: 'flex', alignItems: 'center', gap: 6,
              fontSize: 12, fontWeight: 500,
              color: dark ? 'rgba(251,255,255,0.55)' : '#6b7280',
              margin: '-4px 0 16px',
              flexWrap: 'wrap',
              minWidth: 0,
            }}>
              {breadcrumbs.map((crumb, idx) => (
                <span key={`${crumb.label}-${idx}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  {idx > 0 && <span className="material-symbols-outlined" style={{ fontSize: 14 }}>chevron_right</span>}
                  {crumb.to ? (
                    <Link to={crumb.to} style={{ color: '#f95d00', textDecoration: 'none', fontWeight: 600 }}>
                      {crumb.label}
                    </Link>
                  ) : (
                    <span style={{ color: dark ? '#fbffff' : '#100f0d', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 'calc(100vw - 120px)' }}>
                      {crumb.label}
                    </span>
                  )}
                </span>
              ))}
            </nav>
            {isCurrentRouteLocked ? (
              <ModuleLockedWall moduleKey={currentRouteModuleKey} entitlements={tenantEntitlements} />
            ) : (
              <div ref={mainViewRef}>{children}</div>
            )}
          </div>
        </main>
      </div>

      {/* Bouton collant mobile "+ Réserver" (Membre) */}
      {showStickyMemberReserveCta && (
        <Link
          to="/book/step1"
          className="sm:hidden fixed bottom-5 right-4 z-40 inline-flex items-center gap-1.5 px-4 py-3 rounded-full text-sm font-bold text-white shadow-xl active:scale-95 transition-transform"
          style={{
            backgroundColor: '#f95d00',
            textDecoration: 'none',
            boxShadow: '0 10px 26px rgba(249,93,0,0.38)',
          }}
        >
          <span className="material-symbols-outlined" style={{ fontSize: 20 }}>add</span>
          <span>Réserver</span>
        </Link>
      )}

      {/* ── Toasts Temps Réel + Barre de progression (Portal document.body) ── */}
      {liveToasts.length > 0 && typeof document !== 'undefined' && createPortal(
        <div
          style={{
            position: 'fixed',
            top: 78,
            right: 16,
            zIndex: 9998,
            width: 'min(370px, calc(100vw - 24px))',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            pointerEvents: 'none',
          }}
        >
          <style>{`
            @keyframes dwToastIn { from { opacity: 0; transform: translateX(28px) scale(0.96); } to { opacity: 1; transform: translateX(0) scale(1); } }
            @keyframes dwToastDrain { from { transform: scaleX(1); } to { transform: scaleX(0); } }
            @keyframes dwBellRing {
              0%, 100% { transform: rotate(0deg); }
              15% { transform: rotate(16deg); }
              30% { transform: rotate(-14deg); }
              45% { transform: rotate(10deg); }
              60% { transform: rotate(-8deg); }
              75% { transform: rotate(4deg); }
            }
          `}</style>
          {liveToasts.map(({ toastId, notif }) => (
            <div
              key={toastId}
              onClick={() => {
                setLiveToasts((prev) => prev.filter((t) => t.toastId !== toastId));
                handleNotificationClick(notif);
              }}
              style={{
                pointerEvents: 'auto',
                cursor: 'pointer',
                position: 'relative',
                overflow: 'hidden',
                borderRadius: 18,
                padding: '13px 15px 15px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12,
                background: dark ? 'rgba(27,26,24,0.96)' : 'rgba(255,255,255,0.97)',
                color: dark ? '#fbffff' : '#100f0d',
                border: '1px solid rgba(249,93,0,0.32)',
                boxShadow: dark ? '0 18px 44px rgba(0,0,0,0.6)' : '0 18px 44px rgba(15,23,42,0.16)',
                backdropFilter: 'blur(12px)',
                animation: 'dwToastIn 0.28s cubic-bezier(0.22,1,0.36,1) both',
              }}
            >
              <span
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 11,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  background: 'rgba(249,93,0,0.14)',
                  color: '#f95d00',
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 19 }}>
                  {getNotifIcon(notif.type)}
                </span>
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                  <span style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#f95d00' }}>
                    Nouvelle alerte
                  </span>
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#2fbe8f' }} />
                </div>
                <p style={{ margin: 0, fontSize: 12.5, fontWeight: 600, lineHeight: 1.4, wordBreak: 'break-word' }}>
                  {notif.message || notif.title || 'Nouvelle notification reçue'}
                </p>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLiveToasts((prev) => prev.filter((t) => t.toastId !== toastId));
                }}
                aria-label="Fermer"
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: dark ? '#a3a09b' : '#64748b',
                  cursor: 'pointer',
                  padding: 2,
                  lineHeight: 1,
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 16 }}>close</span>
              </button>
              <span
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: 0,
                  height: 3,
                  background: 'linear-gradient(90deg, #f95d00, #ff8a3d)',
                  transformOrigin: 'left center',
                  animation: 'dwToastDrain 6.5s linear forwards',
                }}
              />
            </div>
          ))}
        </div>,
        document.body
      )}
    </div>
  );
}
