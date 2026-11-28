import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, setOnUnauthorized, setToken } from './api';

const TOKEN_KEY = 'lf_token';
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  // Set when the server can't be reached at startup: the saved login is kept and the app offers Retry
  const [startupError, setStartupError] = useState('');
  // Why the user was logged out (e.g. suspended), shown on the login screen
  const [authMessage, setAuthMessage] = useState('');

  const signOut = useCallback(async (reason = '') => {
    setToken(null);
    setUser(null);
    setAuthMessage(typeof reason === 'string' ? reason : '');
    await AsyncStorage.removeItem(TOKEN_KEY);
  }, []);

  const saveSession = useCallback(async ({ token, user }) => {
    setToken(token);
    await AsyncStorage.setItem(TOKEN_KEY, token);
    setAuthMessage('');
    setUser(user);
  }, []);

  // endpoint: 'login' | 'register' | 'verify' | 'reset'
  // Returns the server's reply when no session is created yet (e.g. { needsVerification, email } after sign-up)
  const signIn = useCallback(async (endpoint, fields) => {
    const data = await api(`/auth/${endpoint}`, { method: 'POST', body: fields });
    if (data.token) await saveSession(data);
    return data;
  }, [saveSession]);

  // Checks the saved login with the server
  const restore = useCallback(async () => {
    setLoading(true);
    setStartupError('');
    try {
      const saved = await AsyncStorage.getItem(TOKEN_KEY);
      if (saved) {
        setToken(saved);
        const { user } = await api('/auth/me');
        setUser(user);
      }
    } catch (e) {
      if (e.status === 401 || e.data?.suspended) await signOut(e.data?.suspended ? e.message : '');
      // Server down or no internet: keep the saved login and let the user retry, instead of showing the login screen
      else setStartupError(e.message);
    } finally {
      setLoading(false);
    }
  }, [signOut]);

  useEffect(() => {
    setOnUnauthorized(signOut);
    restore();
  }, [signOut, restore]);

  return (
    <AuthContext.Provider value={{ user, setUser, loading, signIn, signOut, startupError, retry: restore, authMessage }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
