import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { MODULE_CONFIGS } from './config/navigation';
import {
  HomeRedirect,
  PublicOnly,
  RequireAuth,
  RequireRole,
} from './routes/RouteGuards';
import { AuthPage } from './pages/auth/AuthPage';
import { OrganisationSetupPage } from './pages/setup/OrganisationSetupPage';
import { OrgAdminDashboard } from './pages/dashboards/OrgAdminDashboard';
import { KitchenStaffDashboard } from './pages/dashboards/KitchenStaffDashboard';
import { NgoDashboard } from './pages/dashboards/NgoDashboard';
import { PlatformAdminDashboard } from './pages/dashboards/PlatformAdminDashboard';
import { SettingsPage } from './pages/settings/SettingsPage';
import { MenuManagementPage } from './pages/modules/MenuManagementPage';
import { AttendanceOrdersPage } from './pages/modules/AttendanceOrdersPage';
import { DemandPredictionPage } from './pages/modules/DemandPredictionPage';
import { FoodPreparationPage } from './pages/modules/FoodPreparationPage';
import { WasteManagementPage } from './pages/modules/WasteManagementPage';
import { SafetyVerificationPage } from './pages/modules/SafetyVerificationPage';
import { SurplusRedistributionPage } from './pages/modules/SurplusRedistributionPage';
import { DeliveryTrackingPage } from './pages/modules/DeliveryTrackingPage';
import { AnalyticsReportsPage } from './pages/modules/AnalyticsReportsPage';
import { InventoryPage } from './pages/modules/InventoryPage';
import { FoodMonitoringPage } from './pages/modules/FoodMonitoringPage';
import { RecipientManagementPage } from './pages/modules/RecipientManagementPage';
import { ModuleComingSoonPage } from './pages/modules/ModuleComingSoonPage';
import { UnauthorizedPage } from './pages/UnauthorizedPage';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomeRedirect />} />

          <Route
            path="/login"
            element={
              <PublicOnly>
                <AuthPage />
              </PublicOnly>
            }
          />

          <Route
            path="/setup/organisation"
            element={
              <RequireAuth allowMissingOrganisation>
                <OrganisationSetupPage />
              </RequireAuth>
            }
          />

          {/* Role Dashboards */}
          <Route
            path="/dashboard/admin"
            element={
              <RequireAuth>
                <RequireRole allowedRoles={['org_admin']}>
                  <OrgAdminDashboard />
                </RequireRole>
              </RequireAuth>
            }
          />
          <Route
            path="/dashboard/staff"
            element={
              <RequireAuth>
                <RequireRole allowedRoles={['kitchen_staff']}>
                  <KitchenStaffDashboard />
                </RequireRole>
              </RequireAuth>
            }
          />
          <Route
            path="/dashboard/ngo"
            element={
              <RequireAuth>
                <RequireRole allowedRoles={['ngo_recipient']}>
                  <NgoDashboard />
                </RequireRole>
              </RequireAuth>
            }
          />
          <Route
            path="/dashboard/platform"
            element={
              <RequireAuth>
                <RequireRole allowedRoles={['platform_admin']}>
                  <PlatformAdminDashboard />
                </RequireRole>
              </RequireAuth>
            }
          />

          {/* Settings */}
          <Route
            path="/settings"
            element={
              <RequireAuth>
                <SettingsPage />
              </RequireAuth>
            }
          />

          {/* 12 Navigation Modules (All 12 active!) */}
          {MODULE_CONFIGS.map((mod) => {
            const page =
              mod.slug === 'menu-management' ? (
                <MenuManagementPage />
              ) : mod.slug === 'attendance-orders' ? (
                <AttendanceOrdersPage />
              ) : mod.slug === 'demand-prediction' ? (
                <DemandPredictionPage />
              ) : mod.slug === 'food-preparation' ? (
                <FoodPreparationPage />
              ) : mod.slug === 'waste-management' ? (
                <WasteManagementPage />
              ) : mod.slug === 'safety-verification' ? (
                <SafetyVerificationPage />
              ) : mod.slug === 'surplus-redistribution' ? (
                <SurplusRedistributionPage />
              ) : mod.slug === 'delivery-tracking' ? (
                <DeliveryTrackingPage />
              ) : mod.slug === 'analytics-reports' ? (
                <AnalyticsReportsPage />
              ) : mod.slug === 'inventory' ? (
                <InventoryPage />
              ) : mod.slug === 'food-monitoring' ? (
                <FoodMonitoringPage />
              ) : mod.slug === 'recipient-management' ? (
                <RecipientManagementPage />
              ) : (
                <ModuleComingSoonPage module={mod} />
              );

            return (
              <Route
                key={mod.slug}
                path={mod.path}
                element={
                  <RequireAuth>
                    <RequireRole allowedRoles={mod.allowedRoles}>
                      {page}
                    </RequireRole>
                  </RequireAuth>
                }
              />
            );
          })}

          {/* Explicit Access-Blocked Route */}
          <Route
            path="/unauthorized"
            element={
              <RequireAuth>
                <UnauthorizedPage />
              </RequireAuth>
            }
          />

          {/* Catch-all redirects home */}
          <Route path="*" element={<HomeRedirect />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
