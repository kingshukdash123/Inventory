import { useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import Sidebar from './components/Sidebar';
import Navbar from './components/Navbar';
import { DialogProvider } from './context/DialogContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PeriodFilterProvider } from './context/PeriodFilterContext';
import { AnalyticsDataProvider } from './context/AnalyticsDataContext';
import LoginPage from './pages/LoginPage';

// Page Components
import DashboardPage from './pages/DashboardPage';
import CollectionPage from './pages/CollectionPage';
import SellingPage from './pages/SellingPage';
import PaymentCollectionPage from './pages/PaymentCollectionPage';
import InventoryPage from './pages/InventoryPage';
import SettingsPage from './pages/SettingsPage';
import AnalyticsPage from './pages/AnalyticsPage';

function AppContent() {
  const { isAuthenticated, loading } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  // Show clean spinner while Firebase Auth is checking existing session
  if (loading) {
    return (
      <div className="h-screen w-screen bg-zinc-950 flex flex-col items-center justify-center gap-3">
        <Loader2 className="h-8 w-8 text-zinc-400 animate-spin" />
        <span className="text-xs text-zinc-500 font-mono">Loading session...</span>
      </div>
    );
  }

  // If not authenticated, lock the entire app and render the login page
  if (!isAuthenticated) {
    return <LoginPage />;
  }

  return (
    <div className="h-screen w-screen bg-zinc-950 text-zinc-100 flex font-sans antialiased selection:bg-white selection:text-black overflow-hidden">
      {/* Mobile Sidebar Overlay */}
      {isSidebarOpen && (
        <div
          onClick={() => setIsSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px] lg:hidden"
        />
      )}

      {/* Sidebar Navigation */}
      <Sidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <Navbar
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
        />

        <main className="flex-1 overflow-y-auto">
          <Routes>
            {/* Operations */}
            <Route path="/" element={<DashboardPage searchQuery={searchQuery} />} />
            <Route path="/collection_bill" element={<CollectionPage searchQuery={searchQuery} />} />
            <Route path="/selling_bill" element={<SellingPage searchQuery={searchQuery} />} />
            <Route path="/doctors" element={<PaymentCollectionPage searchQuery={searchQuery} />} />
            <Route path="/payments" element={<Navigate to="/doctors" replace />} />
            <Route path="/stock" element={<InventoryPage searchQuery={searchQuery} />} />
            <Route path="/suppliers" element={<Navigate to="/stock" replace />} />

            {/* Dedicated Analytics Suite */}
            <Route path="/analytics" element={<Navigate to="/analytics/overview" replace />} />
            <Route
              path="/analytics/:section"
              element={<AnalyticsPage searchQuery={searchQuery} />}
            />

            {/* System Preferences */}
            <Route path="/settings" element={<SettingsPage />} />

            {/* Fallback Route */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <DialogProvider>
        <PeriodFilterProvider>
          <AnalyticsDataProvider>
            <AppContent />
          </AnalyticsDataProvider>
        </PeriodFilterProvider>
      </DialogProvider>
    </AuthProvider>
  );
}
