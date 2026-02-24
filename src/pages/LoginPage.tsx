/**
 * Login Page - Enter player name
 * Version: 1.0.0
 */

import { useState } from 'react';
import type { PlayerData } from '../types';
import { loginPlayer } from '../api';

interface LoginPageProps {
  onLogin: (player: PlayerData) => void;
}

export default function LoginPage({ onLogin }: LoginPageProps) {
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (name.trim().length < 2) {
      setError('Name must be at least 2 characters');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const player = await loginPlayer(name.trim());
      onLogin(player);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold text-white mb-2">
            <span className="text-red-500">Black</span>
            <span className="text-white">jack</span>
            <span className="text-amber-400 ml-2">21</span>
          </h1>
          <p className="text-slate-400">Multiplayer Card Game</p>
        </div>

        {/* Login Form */}
        <form onSubmit={handleSubmit} className="bg-slate-800/50 backdrop-blur-sm rounded-2xl p-8 shadow-xl border border-slate-700">
          <div className="mb-6">
            <label htmlFor="name" className="block text-slate-300 text-sm font-medium mb-2">
              Enter your name
            </label>
            <input
              id="name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your nickname"
              maxLength={20}
              className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all"
              autoFocus
              disabled={loading}
            />
          </div>

          {error && (
            <div className="mb-4 p-3 bg-red-500/20 border border-red-500/50 rounded-lg text-red-400 text-sm">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || name.trim().length < 2}
            className="w-full py-3 px-4 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-900 font-bold rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-amber-500/25"
          >
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
                Loading...
              </span>
            ) : (
              'Start Playing'
            )}
          </button>

          <p className="mt-4 text-center text-slate-500 text-xs">
            New players start with 1,000 coins
          </p>
        </form>

        {/* Card decoration */}
        <div className="flex justify-center gap-2 mt-8 opacity-50">
          <span className="text-4xl">♠</span>
          <span className="text-4xl text-red-500">♥</span>
          <span className="text-4xl text-red-500">♦</span>
          <span className="text-4xl">♣</span>
        </div>
      </div>
    </div>
  );
}
