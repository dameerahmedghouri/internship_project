import { createContext, useContext, useEffect, useMemo, useState } from 'react';

const ThemeContext = createContext(null);

export const THEME_PRESETS = [
  { id: 'dark', name: 'Obsidian Matte Black', mode: 'dark', bg: '#09090b', panel: '#0c0c0e', card: '#121214', border: '#1f1f23', accent: '#10B981', desc: 'Pure obsidian black with refined emerald accents' },
  { id: 'light', name: 'Clean Modern Light', mode: 'light', bg: '#F8F9FA', panel: '#FFFFFF', card: '#FFFFFF', border: '#E2E8F0', accent: '#16A34A', desc: 'Crisp light mode with high legibility' },
];

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => {
    if (typeof window === 'undefined') return 'dark';
    const saved = window.localStorage.getItem('weds-theme');
    // If the user previously had cyber, purple, emerald, or any old theme, migrate to pure dark
    if (saved === 'light') return 'light';
    return 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    const allThemes = ['dark', 'light', 'cyber', 'emerald', 'purple'];
    
    allThemes.forEach((t) => {
      root.classList.remove(t);
      document.body.classList.remove(`theme-${t}`);
    });

    const activeTheme = theme === 'light' ? 'light' : 'dark';
    root.classList.add(activeTheme);
    root.style.colorScheme = activeTheme === 'light' ? 'light' : 'dark';
    document.body.classList.add(`theme-${activeTheme}`);
    
    // Legacy Tailwind 'dark' class compatibility for non-light themes
    if (activeTheme !== 'light') {
      root.classList.add('dark');
    }

    window.localStorage.setItem('weds-theme', activeTheme);
  }, [theme]);

  const value = useMemo(() => ({
    theme,
    setTheme,
    toggleTheme: () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light')),
  }), [theme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
