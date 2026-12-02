import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck, X } from 'lucide-react';
import type { AuthStatus } from '../types/trips';

interface AdminAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (serverToken: string | null) => void;
}

interface StoredStaticAuth {
  salt: string;
  hash: string;
}

const STATIC_ADMIN_STORAGE_KEY = 'viajes.staticAdminAuth';

function bytesToHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return bytesToHex(digest);
}

function getBuildTimeAdminHash(): string | null {
  if (
    typeof import.meta !== 'undefined' &&
    typeof import.meta.env !== 'undefined' &&
    typeof import.meta.env.VITE_ADMIN_PASSCODE_HASH === 'string' &&
    import.meta.env.VITE_ADMIN_PASSCODE_HASH.trim().length > 0
  ) {
    return import.meta.env.VITE_ADMIN_PASSCODE_HASH.trim().toLowerCase();
  }
  return null;
}

function readStoredStaticAuth(): StoredStaticAuth | null {
  try {
    const raw = localStorage.getItem(STATIC_ADMIN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredStaticAuth>;
    if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return { salt: parsed.salt, hash: parsed.hash };
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function writeStoredStaticAuth(record: StoredStaticAuth): void {
  try {
    localStorage.setItem(STATIC_ADMIN_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage errors
  }
}

export const AdminAuthModal: React.FC<AdminAuthModalProps> = ({
  isOpen,
  onClose,
  onAuthenticated,
}) => {
  const [serverAvailable, setServerAvailable] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setPasscode('');
    setError(null);

    const buildHash = getBuildTimeAdminHash();

    fetch('/api/auth/status')
      .then(async (r) => {
        const ct = r.headers.get('content-type') || '';
        if (!r.ok || !ct.includes('application/json')) {
          setServerAvailable(false);
          setNeedsSetup(!buildHash && !readStoredStaticAuth());
          return;
        }
        setServerAvailable(true);
        const data = (await r.json()) as AuthStatus;
        setNeedsSetup(Boolean(data.needsSetup));
      })
      .catch(() => {
        setServerAvailable(false);
        setNeedsSetup(!buildHash && !readStoredStaticAuth());
      });
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = passcode.trim();
    if (trimmed.length < 6) {
      setError('La clave debe tener al menos 6 caracteres.');
      return;
    }

    setBusy(true);
    setError(null);

    try {
      if (serverAvailable) {
        const endpoint = needsSetup ? '/api/auth/setup' : '/api/auth/login';
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: trimmed }),
        });
        const data = (await res.json()) as { token?: string; error?: string };
        if (!res.ok || !data.token) {
          throw new Error(data.error || 'Clave de administrador incorrecta.');
        }
        onAuthenticated(data.token);
        onClose();
        return;
      }

      const buildHash = getBuildTimeAdminHash();
      if (buildHash) {
        const candidateHash = await sha256Hex(trimmed);
        if (candidateHash !== buildHash) {
          throw new Error('Clave de administrador incorrecta.');
        }
        onAuthenticated(null);
        onClose();
        return;
      }

      const existing = readStoredStaticAuth();
      if (!existing) {
        const saltBytes = new Uint8Array(16);
        crypto.getRandomValues(saltBytes);
        const salt = bytesToHex(saltBytes.buffer);
        const hash = await sha256Hex(`${salt}:${trimmed}`);
        writeStoredStaticAuth({ salt, hash });
        onAuthenticated(null);
        onClose();
        return;
      }

      const candidate = await sha256Hex(`${existing.salt}:${trimmed}`);
      if (candidate !== existing.hash) {
        throw new Error('Clave de administrador incorrecta.');
      }
      onAuthenticated(null);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo validar el acceso.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-auth-title"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <h2 id="admin-auth-title" className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Acceso de Administrador
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
            <Lock className="h-4 w-4 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
            <p className="leading-relaxed">
              {needsSetup
                ? 'Configura tu clave de administrador (mínimo 6 caracteres) para habilitar Exportar CSV y Actualizar Excel solo en tu sesión.'
                : 'Ingresa tu clave de administrador para mostrar las opciones de Exportar CSV y Actualizar Excel.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <div>
            <label htmlFor="admin-passcode-input" className="sr-only">
              Clave de administrador
            </label>
            <input
              id="admin-passcode-input"
              type="password"
              required
              minLength={6}
              autoFocus
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder={needsSetup ? 'Crea tu clave (mín. 6 caracteres)' : 'Clave de administrador'}
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="h-9 rounded-lg bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500 cursor-pointer"
            >
              {busy ? 'Validando...' : needsSetup ? 'Guardar y entrar' : 'Desbloquear'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
