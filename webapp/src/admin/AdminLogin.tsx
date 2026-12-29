import { useState } from 'react';
import avLogo from '../assets/av_logo.png';
import {
  Card,
  FieldLabel,
  Notice,
  PrimaryButton,
} from './components/AdminUi';

export default function AdminLogin({
  configured,
  onSendMagicLink,
}: {
  configured: boolean;
  onSendMagicLink: (email: string) => Promise<string | null>;
}) {
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const handleSubmit = async () => {
    const cleanEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Ingresa un correo electrónico válido.');
      return;
    }
    setSending(true);
    setError(null);
    const result = await onSendMagicLink(cleanEmail);
    setSending(false);
    if (result) {
      setError(result);
      return;
    }
    setSentTo(cleanEmail);
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-6 py-12">
      <Card className="w-full max-w-md flex flex-col gap-5">
        <div className="flex flex-col items-center text-center gap-3">
          <img alt="Alejandra Valenzuela" className="h-12 w-auto" src={avLogo} />
          <div>
            <h1 className="font-headline-md text-headline-md text-on-surface">
              Acceso administración
            </h1>
            <p className="text-sm text-on-surface-variant mt-1">
              Ingresa con tu correo de administración para recibir un enlace de
              acceso.
            </p>
          </div>
        </div>

        {!configured && (
          <Notice tone="error">
            Falta configurar Supabase en la webapp. Define{' '}
            <code>VITE_SUPABASE_URL</code> y{' '}
            <code>VITE_SUPABASE_ANON_KEY</code> en el archivo{' '}
            <code>.env</code> de <code>webapp</code> y reinicia el servidor de
            desarrollo.
          </Notice>
        )}

        {error && <Notice tone="error">{error}</Notice>}

        {sentTo ? (
          <div className="flex flex-col gap-4">
            <Notice tone="success">
              Enviamos un enlace de acceso a <strong>{sentTo}</strong>. Revisa
              tu correo y ábrelo en este mismo navegador.
            </Notice>
            <button
              type="button"
              className="self-center text-primary font-label-md text-label-md hover:underline"
              onClick={() => {
                setSentTo(null);
                setError(null);
              }}
            >
              Usar otro correo
            </button>
          </div>
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void handleSubmit();
            }}
          >
            <div className="flex flex-col gap-1">
              <FieldLabel htmlFor="admin-email">
                Correo electrónico
              </FieldLabel>
              <input
                id="admin-email"
                type="email"
                autoComplete="email"
                className="bg-transparent border border-outline-variant/60 rounded px-3 py-2 font-body-md text-sm text-on-surface focus:outline-none focus:border-primary disabled:opacity-50"
                placeholder="admin@ejemplo.cl"
                value={email}
                disabled={!configured || sending}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setError(null);
                }}
              />
            </div>
            <PrimaryButton
              type="submit"
              disabled={!configured || sending}
              className="w-full"
            >
              {sending ? 'Enviando enlace…' : 'Enviar enlace de acceso'}
            </PrimaryButton>
          </form>
        )}

        <p className="text-caption text-caption text-on-surface-variant text-center">
          Solo las cuentas con rol ADMIN pueden acceder al panel.
        </p>
      </Card>
    </div>
  );
}
