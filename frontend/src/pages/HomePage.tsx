import React from 'react';
import { Button } from 'antd';
import { Link } from 'react-router-dom';

const HomePage: React.FC = () => {
  return (
    <div className="flex flex-col">
      {/* Hero Section with Cosmic Gradient */}
      <div className="relative min-h-screen flex items-center justify-center overflow-hidden bg-linear-to-br from-plum-900 via-plum-700 to-pink-600 text-white">
        <div className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAwIiBoZWlnaHQ9IjIwMCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48ZGVmcz48cGF0dGVybiBpZD0iZ3JpZCIgd2lkdGg9IjQwIiBoZWlnaHQ9IjQwIiBwYXR0ZXJuVW5pdHM9InVzZXJTcGFjZU9uVXNlIj48cGF0aCBkPSJNIDQwIDAgTCAwIDAgMCA0MCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSJ3aGl0ZSIgc3Ryb2tlLW9wYWNpdHk9IjAuMDUiIHN0cm9rZS13aWR0aD0iMSIvPjwvcGF0dGVybj48L2RlZnM+PHJlY3Qgd2lkdGg9IjEwMCUiIGhlaWdodD0iMTAwJSIgZmlsbD0idXJsKCNncmlkKSIvPjwvc3ZnPg==')] opacity-30"></div>
        
        <div className="relative max-w-7xl mx-auto px-8 text-center">
          <div className="inline-block mb-6 px-4 py-2 bg-white/10 backdrop-blur-sm rounded-full border border-white/20">
            <span className="text-sm font-medium">Powered by AI · Trusted by Thousands</span>
          </div>
          
          <h1 className="text-7xl font-bold mb-8 leading-tight">
            OPD Claims,
            <br />
            <span className="bg-linear-to-r from-white to-plum-200 bg-clip-text text-transparent">
              Simplified
            </span>
          </h1>
          
          <p className="text-2xl text-plum-100 max-w-3xl mx-auto mb-12 leading-relaxed">
            AI-powered claim adjudication for fast, accurate, and transparent 
            healthcare reimbursements. Get decisions in minutes, not days.
          </p>
          
          <Link to="/claim/submit">
            <Button 
              type="primary" 
              size="large" 
              className="h-14 px-10 text-lg font-semibold shadow-2xl hover:shadow-plum-lg transition-all"
              style={{ background: 'white', color: '#7e22ce', border: 'none' }}
            >
              Submit New Claim →
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
};

export default HomePage;
