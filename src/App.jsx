import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import JoinPage from "./pages/JoinPage";
import TvPage from "./pages/TvPage";
import HostPage from "./pages/HostPage";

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