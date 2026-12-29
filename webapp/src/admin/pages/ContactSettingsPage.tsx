import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DEFAULT_CONTACT_SETTINGS,
  getContactSettings,
  updateContactSettings,
} from '../../api/admin';
import type { ContactSettings } from '../../api/admin';
import {
  Card,
  ErrorState,
  FieldLabel,
  LoadingState,
  Notice,
  PageHeader,
  PrimaryButton,
} from '../components/AdminUi';

const INPUT_CLASS =
  'bg-transparent border border-outline-variant/60 rounded px-3 py-2 font-body-md text-sm text-on-surface focus:outline-none focus:border-primary';

function ContactEditor({ initial }: { initial: ContactSettings }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<ContactSettings>({ ...initial });
  const [notice, setNotice] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const saveMutation = useMutation({
    mutationFn: (value: ContactSettings) => updateContactSettings(value),
    onSuccess: () => {
      setNotice({
        tone: 'success',
        text: 'La información de contacto fue actualizada.',
      });
      void queryClient.invalidateQueries({ queryKey: ['admin-contact'] });
      void queryClient.invalidateQueries({
        queryKey: ['public-setting', 'contact'],
      });
    },
    onError: (error: Error) => {
      setNotice({ tone: 'error', text: error.message });
    },
  });

  const handleSave = () => {
    const email = form.email.trim();
    const phone = form.phone.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setNotice({
        tone: 'error',
        text: 'Ingresa un correo electrónico válido.',
      });
      return;
    }
    if (!phone) {
      setNotice({ tone: 'error', text: 'Ingresa un teléfono de contacto.' });
      return;
    }
    saveMutation.mutate({ email, phone });
  };

  return (
    <div className="flex flex-col gap-6">
      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
      <Card className="flex flex-col gap-5 max-w-2xl">
        <div>
          <h2 className="font-headline-md text-headline-md text-on-surface">
            Datos de contacto públicos
          </h2>
          <p className="text-sm text-on-surface-variant mt-1">
            Se muestran en la sección de contacto del sitio público.
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <FieldLabel htmlFor="contact-email">Correo electrónico</FieldLabel>
          <input
            id="contact-email"
            type="email"
            className={INPUT_CLASS}
            value={form.email}
            onChange={(event) => {
              setForm({ ...form, email: event.target.value });
              setNotice(null);
            }}
          />
        </div>
        <div className="flex flex-col gap-1">
          <FieldLabel htmlFor="contact-phone">Teléfono</FieldLabel>
          <input
            id="contact-phone"
            type="tel"
            className={INPUT_CLASS}
            value={form.phone}
            onChange={(event) => {
              setForm({ ...form, phone: event.target.value });
              setNotice(null);
            }}
          />
        </div>
        <div className="flex justify-end">
          <PrimaryButton
            onClick={handleSave}
            disabled={saveMutation.isPending}
          >
            {saveMutation.isPending ? 'Guardando…' : 'Guardar contacto'}
          </PrimaryButton>
        </div>
      </Card>
    </div>
  );
}

export default function ContactSettingsPage() {
  const contactQuery = useQuery({
    queryKey: ['admin-contact'],
    queryFn: ({ signal }) => getContactSettings(signal),
  });

  if (contactQuery.isLoading) {
    return <LoadingState label="Cargando información de contacto…" />;
  }
  if (contactQuery.isError) {
    return (
      <ErrorState
        message="No fue posible cargar la información de contacto."
        onRetry={() => void contactQuery.refetch()}
      />
    );
  }

  const initial = { ...DEFAULT_CONTACT_SETTINGS, ...(contactQuery.data ?? {}) };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Contacto"
        description="Actualiza el correo y teléfono que se muestran a los visitantes del sitio."
      />
      <ContactEditor
        key={`${initial.email}-${initial.phone}`}
        initial={initial}
      />
    </div>
  );
}
