import { Routes, Route, Navigate } from 'react-router-dom';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import DashboardPage from './pages/DashboardPage';
import LandlordDashboardPage from './pages/LandlordDashboardPage';
import MyListingsPage from './pages/MyListingsPage';
import PostListingPage from './pages/PostListingPage';
import EditListingPage from './pages/EditListingPage';
import AdminDashboardPage from './pages/AdminDashboardPage';
import AdminModerationPage from './pages/AdminModerationPage';
import BecomeLandlordPage from './pages/BecomeLandlordPage';
import SearchPage from './pages/SearchPage';
import ListingDetailPage from './pages/ListingDetailPage';
import ProtectedRoute from './routes/ProtectedRoute';
import { AuthProvider, useAuth } from './context/AuthContext';

function RoleRoute({ allowedRoles, children, redirectTo = '/dashboard' }) {
  const { user } = useAuth();

  if (!user) return <Navigate to="/login" replace />;
  if (!allowedRoles.includes(user.role)) return <Navigate to={redirectTo} replace />;
  return children;
}

function AppShell() {
  const { user } = useAuth();

  return (
    <Routes>
      <Route path="/search" element={<SearchPage />} />
      <Route path="/listings/:id" element={<ListingDetailPage />} />
      <Route
        path="/"
        element={<Navigate to={user ? '/dashboard' : '/login'} replace />}
      />
      <Route
        path="/login"
        element={user ? <Navigate to="/dashboard" replace /> : <LoginPage />}
      />
      <Route
        path="/register"
        element={user ? <Navigate to="/dashboard" replace /> : <RegisterPage />}
      />
      <Route
        path="/forgot-password"
        element={user ? <Navigate to="/dashboard" replace /> : <ForgotPasswordPage />}
      />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <DashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/become-landlord"
        element={<ProtectedRoute><RoleRoute allowedRoles={['tenant']}><BecomeLandlordPage /></RoleRoute></ProtectedRoute>}
      />
      <Route
        path="/landlord"
        element={
          <ProtectedRoute>
            <RoleRoute allowedRoles={['landlord']} redirectTo="/dashboard">
              <LandlordDashboardPage />
            </RoleRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/landlord/listings"
        element={
          <ProtectedRoute>
            <RoleRoute allowedRoles={['landlord']} redirectTo="/dashboard">
              <MyListingsPage />
            </RoleRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/landlord/listings/create"
        element={
          <ProtectedRoute>
            <RoleRoute allowedRoles={['landlord']} redirectTo="/dashboard">
              <PostListingPage />
            </RoleRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/landlord/listings/:id/edit"
        element={
          <ProtectedRoute>
            <RoleRoute allowedRoles={['landlord']} redirectTo="/dashboard">
              <EditListingPage />
            </RoleRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <ProtectedRoute>
            <RoleRoute allowedRoles={['admin']} redirectTo="/dashboard">
              <AdminDashboardPage />
            </RoleRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/moderation"
        element={
          <ProtectedRoute>
            <RoleRoute allowedRoles={['admin']} redirectTo="/dashboard">
              <AdminModerationPage />
            </RoleRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="*"
        element={<Navigate to={user ? '/dashboard' : '/login'} replace />}
      />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
