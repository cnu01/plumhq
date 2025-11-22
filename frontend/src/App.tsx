import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { Layout, ConfigProvider } from 'antd';
import Navbar from './components/Navbar';
import HomePage from './pages/HomePage';
import ClaimSubmitPage from './pages/ClaimSubmitPage';
import ClaimStatusPage from './pages/ClaimStatusPage';
import TrackClaimPage from './pages/TrackClaimPage';
import AdminDashboard from './pages/AdminDashboard';
import './App.css';

const { Content, Footer } = Layout;

const App: React.FC = () => {
  return (
    <ConfigProvider
      theme={{
        token: {
          colorPrimary: '#a855f7',
          colorLink: '#a855f7',
          colorSuccess: '#10b981',
          colorWarning: '#f59e0b',
          colorError: '#ef4444',
          fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif',
          borderRadius: 12,
          fontSize: 13,
        },
        components: {
          Button: {
            borderRadius: 8,
            controlHeight: 36,
            fontWeight: 500,
            fontSize: 13,
          },
          Card: {
            borderRadius: 16,
          },
          Input: {
            borderRadius: 8,
            controlHeight: 38,
            fontSize: 13,
          },
          Select: {
            fontSize: 13,
          },
          Table: {
            fontSize: 12,
          },
          Descriptions: {
            fontSize: 12,
          },
          Tag: {
            fontSize: 11,
          },
        },
      }}
    >
      <Router>
        {/* <Layout> */}
          <Navbar />
          <Content>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/claim/submit" element={<ClaimSubmitPage />} />
              <Route path="/claim/status/:claimId" element={<ClaimStatusPage />} />
              <Route path="/track-claim" element={<TrackClaimPage />} />
              <Route path="/admin" element={<AdminDashboard />} />
            </Routes>
          </Content>
        {/* </Layout> */}
      </Router>
    </ConfigProvider>
  );
};

export default App;
