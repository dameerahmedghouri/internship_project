import { useEffect, useState } from 'react';
import Navbar from './Navbar';
import Sidebar from './Sidebar';

export default function ProtectedLayout({ children, hideSidebar = false }) {
  const [fullScreen, setFullScreen] = useState(false);

  useEffect(() => {
    const handler = (event) => {
      if (typeof event?.detail === 'boolean') {
        setFullScreen(event.detail);
      } else {
        setFullScreen((value) => !value);
      }
    };
    window.addEventListener('weds:toggle-fullscreen', handler);
    return () => window.removeEventListener('weds:toggle-fullscreen', handler);
  }, []);

  const shouldHideSidebar = hideSidebar || fullScreen;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'row',
        height: '100vh',
        width: '100vw',
        overflow: 'hidden',
        background: 'var(--ch-canvas)',
        color: 'var(--ch-text-primary)',
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        WebkitFontSmoothing: 'antialiased',
      }}
    >
      {/* Left Sidebar — fixed 260px */}
      {!shouldHideSidebar && <Sidebar />}

      {/* Right: Navbar + Main content */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          minWidth: 0,
          height: '100%',
          overflow: 'hidden',
          background: 'var(--ch-canvas)',
        }}
      >
        <Navbar />

        {/* Main scrollable content area */}
        <main
          style={{
            flex: 1,
            overflowY: 'auto',
            overflowX: 'hidden',
            padding: '14px 20px',
            background: 'var(--ch-canvas)',
          }}
          className="custom-scrollbar"
        >
          <div style={{ width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
