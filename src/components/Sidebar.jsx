import { useState, useEffect } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Pill,
  LayoutDashboard,
  Receipt,
  Package,
  Settings,
  X,
  TrendingUp,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  UserCheck,
  LogOut,
  User,
  BarChart3,
  IndianRupee,
  Users,
  ArrowLeftRight,
  FileSpreadsheet,
  Lock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDialog } from '../context/DialogContext';
import {
  getAnalyticsUnlocked,
  setAnalyticsUnlocked,
  resetAllPinLocks,
} from '../utils/pinLockState';

const GROUPS_STORAGE_KEY = 'inventory_sidebar_groups_v1';

const MAIN_NAV_GROUPS = [
  {
    id: 'operations',
    label: 'OPERATIONS',
    collapsible: false,
    items: [
      { path: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
      { path: '/collection_bill', label: 'Medicine Collection', icon: Receipt },
      { path: '/selling_bill', label: 'Medicine Selling', icon: TrendingUp },
      { path: '/stock', label: 'Medicine Stock', icon: Package },
      { path: '/doctors', label: 'Doctor Accounts', icon: UserCheck },
    ],
  },
  {
    id: 'analytics',
    label: 'ANALYTICS',
    collapsible: true,
    items: [
      { path: '/analytics/overview', label: 'Business Overview', icon: BarChart3 },
      { path: '/analytics/profit', label: 'Profit Analysis', icon: IndianRupee },
      { path: '/analytics/doctors', label: 'Doctor Analysis', icon: Users },
      { path: '/analytics/stock', label: 'Stock & Medicine Flow', icon: ArrowLeftRight },
      { path: '/analytics/tax', label: 'Tax & GST Reports', icon: FileSpreadsheet },
    ],
  },
];

const SYSTEM_GROUP = {
  id: 'system',
  label: 'SYSTEM',
  collapsible: true,
  items: [
    { path: '/settings', label: 'Settings', icon: Settings },
  ],
};

function loadGroupState() {
  try {
    const raw = localStorage.getItem(GROUPS_STORAGE_KEY);
    if (!raw) return { operations: true, analytics: getAnalyticsUnlocked(), system: true };
    const parsed = JSON.parse(raw);
    return {
      operations: true,
      analytics: getAnalyticsUnlocked(),
      system: parsed.system !== undefined ? Boolean(parsed.system) : true,
    };
  } catch {
    return { operations: true, analytics: getAnalyticsUnlocked(), system: true };
  }
}

function isRouteInGroup(pathname, group) {
  return group.items.some((item) =>
    item.end ? pathname === item.path : pathname.startsWith(item.path)
  );
}

function formatDisplayName(email) {
  if (!email) return 'Admin';
  const local = email.split('@')[0] || 'Admin';
  return local
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function Sidebar({ isOpen, onClose, isCollapsed = false, onToggleCollapse }) {
  const { currentUser, logout } = useAuth();
  const { triggerConfirm } = useDialog();
  const location = useLocation();
  const navigate = useNavigate();
  const [groupOpen, setGroupOpen] = useState(loadGroupState);
  const [isAnalyticsUnlocked, setIsAnalyticsUnlocked] = useState(() => getAnalyticsUnlocked());

  useEffect(() => {
    const syncLockState = () => {
      const unlocked = getAnalyticsUnlocked();
      setIsAnalyticsUnlocked(unlocked);
      setGroupOpen((prev) => ({ ...prev, analytics: unlocked }));
    };
    window.addEventListener('analytics-lock-changed', syncLockState);
    return () => window.removeEventListener('analytics-lock-changed', syncLockState);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify({ system: groupOpen.system }));
    } catch {
      // Ignore storage errors
    }
  }, [groupOpen.system]);

  const toggleGroup = (groupId) => {
    if (groupId === 'analytics' && !isAnalyticsUnlocked) {
      if (!location.pathname.startsWith('/analytics')) {
        navigate('/analytics/overview');
      }
      onClose();
      return;
    }
    setGroupOpen((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const handleLockAnalytics = (e) => {
    e.stopPropagation();
    setAnalyticsUnlocked(false);
  };

  const handleLogout = async () => {
    const confirmed = await triggerConfirm(
      'Sign Out',
      'Are you sure you want to log out of the system?',
      'warning',
      'Sign Out'
    );
    if (confirmed) {
      resetAllPinLocks();
      onClose();
      logout();
    }
  };

  const displayName = formatDisplayName(currentUser?.email);
  const systemHasActiveRoute = isRouteInGroup(location.pathname, SYSTEM_GROUP);
  const isSystemExpanded = groupOpen.system || systemHasActiveRoute;

  return (
    <aside
      className={`fixed inset-y-0 left-0 z-50 bg-zinc-950 border-r border-zinc-800/90 flex flex-col justify-between h-screen lg:h-full shrink-0 text-zinc-300 select-none transition-all duration-300 ease-in-out lg:static lg:translate-x-0 ${
        isCollapsed ? 'lg:w-16 w-64' : 'w-64'
      } ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}
    >
      {/* Top Brand Header */}
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        <div
          className={`h-16 flex items-center border-b border-zinc-800/80 shrink-0 ${
            isCollapsed ? 'lg:justify-center px-3' : 'justify-between px-5'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-zinc-900 border border-zinc-700/70 flex items-center justify-center text-zinc-100 shadow-sm shrink-0">
              <Pill className="h-4.5 w-4.5" />
            </div>
            {!isCollapsed && (
              <div className="animate-fadeIn min-w-0">
                <div className="flex items-center gap-1.5">
                  <h1 className="font-semibold text-zinc-100 tracking-tight leading-none text-base">
                    Inventory
                  </h1>
                  <span className="text-[10px] font-bold bg-zinc-900 border border-zinc-800 text-zinc-400 px-1.5 py-0.5 rounded-md font-mono leading-none">
                    v1.1.0
                  </span>
                </div>
                <span className="text-[11px] text-zinc-500 font-medium">
                  Inventory &amp; Analytics
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="lg:hidden p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 transition-colors cursor-pointer"
            title="Close Menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Use-Case Grouped Navigation (Operations + Analytics) */}
        <nav className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-3 space-y-1">
          {MAIN_NAV_GROUPS.map((group, groupIdx) => {
            const hasActiveRoute = isRouteInGroup(location.pathname, group);
            const isAnalyticsGroup = group.id === 'analytics';
            // Analytics group stays locked/collapsed until Analytics PIN is verified
            const isExpanded = isAnalyticsGroup
              ? isAnalyticsUnlocked && (groupOpen.analytics || hasActiveRoute)
              : !group.collapsible || groupOpen[group.id] || hasActiveRoute;
            const isFirstGroup = groupIdx === 0;

            return (
              <div
                key={group.id}
                className={
                  isFirstGroup
                    ? 'pb-2'
                    : 'pt-3 pb-2 border-t border-zinc-800/70'
                }
              >
                {/* Section Header */}
                {isCollapsed ? (
                  isFirstGroup && (
                    <div className="hidden lg:flex justify-center mb-2">
                      <button
                        type="button"
                        onClick={onToggleCollapse}
                        className="p-1.5 rounded-lg hover:bg-zinc-900 text-zinc-500 hover:text-zinc-200 transition-colors cursor-pointer"
                        title="Expand Sidebar"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  )
                ) : (
                  <div className="flex items-center justify-between px-2.5 mb-1.5">
                    {group.collapsible ? (
                      <div className="flex-1 flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => toggleGroup(group.id)}
                          className="flex-1 flex items-center justify-between py-1 text-[10px] font-semibold text-zinc-500 hover:text-zinc-300 uppercase tracking-wider transition-colors cursor-pointer"
                          aria-expanded={isExpanded}
                          title={isAnalyticsGroup && !isAnalyticsUnlocked ? 'Open Analytics PIN page to unlock' : undefined}
                        >
                          <span className="flex items-center gap-1.5">
                            <span>{group.label}</span>
                            {isAnalyticsGroup && !isAnalyticsUnlocked && (
                              <Lock className="h-3 w-3 text-amber-400/80" />
                            )}
                          </span>
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5 text-zinc-500" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 text-zinc-500" />
                          )}
                        </button>
                        {isAnalyticsGroup && isAnalyticsUnlocked && (
                          <button
                            type="button"
                            onClick={handleLockAnalytics}
                            className="p-1 rounded-md text-zinc-500 hover:text-amber-400 hover:bg-zinc-900 transition-colors cursor-pointer"
                            title="Lock Analytics"
                          >
                            <Lock className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    ) : (
                      <>
                        <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-wider py-1">
                          {group.label}
                        </span>
                        {isFirstGroup && (
                          <button
                            type="button"
                            onClick={onToggleCollapse}
                            className="hidden lg:inline-flex p-1 rounded-md hover:bg-zinc-900 text-zinc-500 hover:text-zinc-200 transition-colors shrink-0 cursor-pointer"
                            title="Collapse Sidebar"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* Group Items */}
                {(isCollapsed || isExpanded) && (
                  <div className="space-y-1">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <NavLink
                          key={item.path}
                          to={item.path}
                          end={Boolean(item.end)}
                          onClick={onClose}
                          title={isCollapsed ? item.label : undefined}
                          className={({ isActive }) =>
                            `flex items-center transition-all duration-150 ${
                              isCollapsed
                                ? 'lg:justify-center lg:h-10 lg:w-10 lg:mx-auto px-3 py-2.5 lg:p-0 rounded-xl'
                                : 'w-full px-3 py-2.5 rounded-xl'
                            } text-[13px] font-medium ${
                              isActive
                                ? 'bg-gradient-to-b from-zinc-800/90 to-zinc-900/95 text-zinc-50 border border-zinc-700/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_2px_8px_rgba(0,0,0,0.45)]'
                                : 'text-zinc-400 border border-transparent hover:bg-zinc-900/70 hover:text-zinc-100'
                            }`
                          }
                        >
                          {({ isActive }) => (
                            <div className="flex items-center gap-3 min-w-0">
                              <Icon
                                className={`h-4 w-4 shrink-0 transition-colors ${
                                  isActive ? 'text-zinc-100' : 'text-zinc-500'
                                }`}
                              />
                              {!isCollapsed && (
                                <span className="truncate animate-fadeIn">
                                  {item.label}
                                </span>
                              )}
                            </div>
                          )}
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </div>

      {/* Pinned System Section (right above Profile) */}
      <div className="px-3 pt-2.5 pb-2 border-t border-zinc-800/70 bg-zinc-950 shrink-0">
        {!isCollapsed && (
          <div className="flex items-center justify-between px-2.5 mb-1.5">
            <button
              type="button"
              onClick={() => toggleGroup(SYSTEM_GROUP.id)}
              className="flex-1 flex items-center justify-between py-1 text-[10px] font-semibold text-zinc-500 hover:text-zinc-300 uppercase tracking-wider transition-colors cursor-pointer"
              aria-expanded={isSystemExpanded}
            >
              <span>{SYSTEM_GROUP.label}</span>
              {isSystemExpanded ? (
                <ChevronUp className="h-3.5 w-3.5 text-zinc-500" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-zinc-500" />
              )}
            </button>
          </div>
        )}

        {(isCollapsed || isSystemExpanded) && (
          <div className="space-y-1">
            {SYSTEM_GROUP.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  onClick={onClose}
                  title={isCollapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    `flex items-center transition-all duration-150 ${
                      isCollapsed
                        ? 'lg:justify-center lg:h-10 lg:w-10 lg:mx-auto px-3 py-2.5 lg:p-0 rounded-xl'
                        : 'w-full px-3 py-2.5 rounded-xl'
                    } text-[13px] font-medium ${
                      isActive
                        ? 'bg-gradient-to-b from-zinc-800/90 to-zinc-900/95 text-zinc-50 border border-zinc-700/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_2px_8px_rgba(0,0,0,0.45)]'
                        : 'text-zinc-400 border border-transparent hover:bg-zinc-900/70 hover:text-zinc-100'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon
                        className={`h-4 w-4 shrink-0 transition-colors ${
                          isActive ? 'text-zinc-100' : 'text-zinc-500'
                        }`}
                      />
                      {!isCollapsed && (
                        <span className="truncate animate-fadeIn">
                          {item.label}
                        </span>
                      )}
                    </div>
                  )}
                </NavLink>
              );
            })}
          </div>
        )}
      </div>

      {/* Pinned Profile & Sign Out Footer */}
      {currentUser && (
        <div
          className={`p-3 border-t border-zinc-800/80 bg-zinc-950 shrink-0 ${
            isCollapsed ? 'flex justify-center' : ''
          }`}
        >
          {isCollapsed ? (
            <button
              type="button"
              onClick={handleLogout}
              className="p-2 rounded-xl text-zinc-400 hover:text-rose-400 hover:bg-zinc-900 transition-colors cursor-pointer"
              title={`Sign Out (${currentUser.email || 'Admin'})`}
            >
              <LogOut className="h-4 w-4" />
            </button>
          ) : (
            <div className="flex items-center justify-between gap-2.5 px-1.5 py-1">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-8 w-8 rounded-full bg-zinc-900 border border-zinc-700/70 flex items-center justify-center text-zinc-300 shrink-0">
                  <User className="h-4 w-4 text-zinc-300" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-zinc-100 truncate leading-tight">
                    {displayName}
                  </div>
                  <div className="text-[10px] text-zinc-500 truncate mt-0.5">
                    {currentUser.email || 'Signed In'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-zinc-900 transition-colors shrink-0 cursor-pointer"
                title="Sign Out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      )}

    </aside>
  );
}
