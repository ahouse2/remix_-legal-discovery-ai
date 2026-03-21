import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import ConnectDrive from './pages/ConnectDrive';
import Timeline from './pages/Timeline';
import Graph from './pages/Graph';
import GraphQuality from './pages/GraphQuality';
import Files from './pages/Files';
import LegalResearch from './pages/LegalResearch';
import Agents from './pages/Agents';
import BoardRoom from './pages/BoardRoom';
import Settings from './pages/Settings';
import { CasesProvider } from './context/CasesContext';
import { AuthProvider } from './context/AuthContext';

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="connect" element={<ConnectDrive />} />
        <Route path="timeline" element={<Timeline />} />
        <Route path="graph" element={<Graph />} />
        <Route path="files" element={<Files />} />
        <Route path="research" element={<LegalResearch />} />
        <Route path="agents" element={<Agents />} />
        <Route path="board" element={<BoardRoom />} />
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
