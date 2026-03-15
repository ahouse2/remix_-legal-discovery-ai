import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import ConnectDrive from './pages/ConnectDrive';
import Timeline from './pages/Timeline';
import Graph from './pages/Graph';
import Files from './pages/Files';
import LegalResearch from './pages/LegalResearch';
import Agents from './pages/Agents';
import Settings from './pages/Settings';
import Auth from './pages/Auth';
import { CasesProvider } from './context/CasesContext';
import { AuthProvider, useAuth } from './context/AuthContext';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  
  if (loading) {
    return <div className="min-h-screen bg-black flex items-center justify-center text-white">Loading...</div>;
  }
  
  if (!user) {
    return <Navigate to="/auth" replace />;
  }
  
  return <>{children}</>;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/auth" element={<Auth />} />
      <Route path="/" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route index element={<Dashboard />} />
        <Route path="connect" element={<ConnectDrive />} />
        <Route path="timeline" element={<Timeline />} />
        <Route path="graph" element={<Graph />} />
        <Route path="files" element={<Files />} />
        <Route path="research" element={<LegalResearch />} />
        <Route path="agents" element={<Agents />} />
        <Route path="settings" element={<Settings />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <CasesProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </CasesProvider>
    </AuthProvider>
  );
}
