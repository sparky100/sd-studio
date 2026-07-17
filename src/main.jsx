import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './ui/App.jsx';
import { ThemeProvider } from './ui/shared/ThemeContext.jsx';

function AppRoot() {
  const [themeId, setThemeId] = useState(
    () => (typeof localStorage !== 'undefined' && localStorage.getItem('sd.themeId')) || 'system'
  );
  return React.createElement(ThemeProvider, { themeId, onThemeChange: setThemeId },
    React.createElement(App),
  );
}

const root = createRoot(document.getElementById('root'));
root.render(React.createElement(AppRoot));
