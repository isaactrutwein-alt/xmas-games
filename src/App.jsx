import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import JoinPage from './src/pages/JoinPage';
import TvPage from './src/pages/TvPage';
import HostPage from './src/pages/HostPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/tv" replace />} />
        <Route path="/join" element={<JoinPage />} />
        <Route path="/tv" element={<TvPage />} />
        <Route path="/host" element={<HostPage />} />
      </Routes>
    </BrowserRouter>
  );
}