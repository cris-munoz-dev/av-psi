import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createHoliday,
  deleteHoliday,
  listHolidays,
  syncHolidays,
  updateHoliday,
} from '../../api/admin';
import type {
  HolidayEntry,
  HolidayType,
} from '../../api/admin';
import { getTodayInChile } from '../../lib/date';
import {
  formatCLPDate,
  HOLIDAY_SOURCE_LABELS,
  HOLIDAY_TYPE_LABELS,
} from '../admin-labels';
import {
  Card,
  ErrorState,
  FieldLabel,
  LoadingState,
  Notice,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  StatusBadge,
} from '../components/AdminUi';

const HOLIDAY_TYPES: HolidayType[] = [
  'NATIONAL',
  'REGIONAL',
  'CLINIC_CLOSURE',
];

interface HolidayFormState {
  date: string;
  name: string;
  type: HolidayType;
  active: boolean;
}

const EMPTY_FORM: HolidayFormState = {
  date: '',
  name: '',
  type: 'NATIONAL',
  active: true,
};

const INPUT_CLASS =
  'bg-transparent border border-outline-variant/60 rounded px-3 py-2 font-body-md text-sm text-on-surface focus:outline-none focus:border-primary';

export default function HolidaysPage() {
  const queryClient = useQueryClient();
  const currentYear = Number(getTodayInChile().slice(0, 4));
  const [year, setYear] = useState(currentYear);
  const [form, setForm] = useState<HolidayFormState | null>(null);
  const [editingHoliday, setEditingHoliday] = useState<HolidayEntry | null>(
    null,
  );
  const [notice, setNotice] = useState<{
    tone: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const holidaysQuery = useQuery({
    queryKey: ['admin-holidays', year],
    queryFn: ({ signal }) => listHolidays(year, signal),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: ['admin-holidays', year],
    });
  };

  const syncMutation = useMutation({
    mutationFn: () => syncHolidays(year),
    onSuccess: (result) => {
      setNotice({
        tone: 'success',
        text: `Sincronización ${result.year}: ${result.created} creados, ${result.updated} actualizados y ${result.skipped} omitidos por ser manuales.`,
      });
      invalidate();
    },
    onError: (error: Error) => {
      setNotice({ tone: 'error', text: error.message });
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (payload: {
      editingId: string | null;
      values: HolidayFormState;
    }) => {
      if (payload.editingId) {
        return updateHoliday(payload.editingId, payload.values);
      }
      return createHoliday(payload.values);
    },
    onSuccess: () => {
      setNotice({
        tone: 'success',
        text: editingHoliday
          ? 'El feriado fue actualizado.'
          : 'El feriado fue creado.',
      });
      closeForm();
      invalidate();
    },
    onError: (error: Error) => {
      setNotice({ tone: 'error', text: error.message });
    },
  });

  const toggleMutation = useMutation({
    mutationFn: (holiday: HolidayEntry) => {
      if (!holiday.id) {
        throw new Error('Sincroniza el año antes de modificar un feriado.');
      }
      return updateHoliday(holiday.id, { active: !holiday.active });
    },
    onSuccess: (updated) => {
      setNotice({
        tone: 'success',
        text: updated.active
          ? `El feriado ${updated.name} fue reactivado.`
          : `El feriado ${updated.name} fue desactivado.`,
      });
      invalidate();
    },
    onError: (error: Error) => {
      setNotice({ tone: 'error', text: error.message });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteHoliday(id),
    onSuccess: () => {
      setNotice({
        tone: 'success',
        text: 'El registro de feriado fue eliminado.',
      });
      invalidate();
    },
    onError: (error: Error) => {
      setNotice({ tone: 'error', text: error.message });
    },
  });

  const openCreateForm = () => {
    setEditingHoliday(null);
    setForm({ ...EMPTY_FORM, date: `${year}-01-01` });
    setNotice(null);
  };

  const openEditForm = (holiday: HolidayEntry) => {
    if (!holiday.id) {
      setNotice({
        tone: 'info',
        text: 'Este feriado proviene del cálculo local. Sincroniza el año para guardarlo y poder editarlo o desactivarlo.',
      });
      return;
    }
    setEditingHoliday(holiday);
    setForm({
      date: holiday.date,
      name: holiday.name,
      type: holiday.type,
      active: holiday.active,
    });
    setNotice(null);
  };

  const closeForm = () => {
    setForm(null);
    setEditingHoliday(null);
  };

  const handleSave = () => {
    if (!form) {
      return;
    }
    if (!form.date) {
      setNotice({ tone: 'error', text: 'Ingresa la fecha del feriado.' });
      return;
    }
    if (!form.name.trim()) {
      setNotice({ tone: 'error', text: 'Ingresa el nombre del feriado.' });
      return;
    }
    saveMutation.mutate({
      editingId: editingHoliday?.id ?? null,
      values: { ...form, name: form.name.trim() },
    });
  };

  const handleDelete = (holiday: HolidayEntry) => {
    if (!holiday.id) {
      return;
    }
    const confirmed = window.confirm(
      `¿Eliminar el registro "${holiday.name}" del ${holiday.date}?`,
    );
    if (confirmed) {
      deleteMutation.mutate(holiday.id);
    }
  };

  const handleYearChange = (delta: number) => {
    setYear((current) => Math.min(2100, Math.max(2000, current + delta)));
    setNotice(null);
    closeForm();
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Feriados de Chile"
        description="Consulta los feriados nacionales calculados, sincronízalos con la base de datos y administra feriados regionales o cierres internos."
        actions={
          <>
            <SecondaryButton
              onClick={() => handleYearChange(-1)}
              disabled={year <= 2000}
            >
              Año anterior
            </SecondaryButton>
            <span className="inline-flex items-center px-2 font-label-md text-label-md text-on-surface">
              {year}
            </span>
            <SecondaryButton
              onClick={() => handleYearChange(1)}
              disabled={year >= 2100}
            >
              Año siguiente
            </SecondaryButton>
            <PrimaryButton
              onClick={() => {
                setNotice(null);
                syncMutation.mutate();
              }}
              disabled={syncMutation.isPending}
            >
              {syncMutation.isPending
                ? 'Sincronizando…'
                : `Sincronizar ${year}`}
            </PrimaryButton>
            <SecondaryButton onClick={openCreateForm}>
              Agregar feriado
            </SecondaryButton>
          </>
        }
      />

      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}

      {form && (
        <Card className="flex flex-col gap-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-headline-md text-headline-md text-on-surface">
                {editingHoliday ? 'Editar feriado' : 'Nuevo feriado'}
              </h2>
              <p className="text-sm text-on-surface-variant">
                Los registros creados o editados manualmente no serán
                sobrescritos al sincronizar.
              </p>
            </div>
            <button
              type="button"
              aria-label="Cerrar formulario"
              className="text-on-surface-variant hover:text-on-surface"
              onClick={closeForm}
            >
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="flex flex-col gap-1">
              <FieldLabel htmlFor="holiday-date">Fecha</FieldLabel>
              <input
                id="holiday-date"
                type="date"
                className={INPUT_CLASS}
                value={form.date}
                onChange={(event) => {
                  setForm({ ...form, date: event.target.value });
                  setNotice(null);
                }}
              />
            </div>
            <div className="flex flex-col gap-1 sm:col-span-2">
              <FieldLabel htmlFor="holiday-name">Nombre</FieldLabel>
              <input
                id="holiday-name"
                type="text"
                className={INPUT_CLASS}
                placeholder="Ej: Aniversario regional"
                value={form.name}
                onChange={(event) => {
                  setForm({ ...form, name: event.target.value });
                  setNotice(null);
                }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <FieldLabel htmlFor="holiday-type">Tipo</FieldLabel>
              <select
                id="holiday-type"
                className={INPUT_CLASS}
                value={form.type}
                onChange={(event) => {
                  setForm({
                    ...form,
                    type: event.target.value as HolidayType,
                  });
                  setNotice(null);
                }}
              >
                {HOLIDAY_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {HOLIDAY_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-on-surface cursor-pointer">
            <input
              type="checkbox"
              className="accent-primary h-4 w-4"
              checked={form.active}
              onChange={(event) => {
                setForm({ ...form, active: event.target.checked });
                setNotice(null);
              }}
            />
            Feriado activo (bloquea la atención en esa fecha)
          </label>
          <div className="flex flex-wrap justify-end gap-3">
            <SecondaryButton onClick={closeForm}>Cancelar</SecondaryButton>
            <PrimaryButton
              onClick={handleSave}
              disabled={saveMutation.isPending}
            >
              {saveMutation.isPending ? 'Guardando…' : 'Guardar feriado'}
            </PrimaryButton>
          </div>
        </Card>
      )}

      {holidaysQuery.isLoading ? (
        <LoadingState label="Cargando feriados…" />
      ) : holidaysQuery.isError ? (
        <ErrorState
          message="No fue posible cargar los feriados."
          onRetry={() => void holidaysQuery.refetch()}
        />
      ) : (
        <Card className="p-0 overflow-hidden">
          {(holidaysQuery.data ?? []).length === 0 ? (
            <p className="text-sm text-on-surface-variant px-6 py-10 text-center">
              No hay feriados registrados para {year}.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-surface-container-low">
                  <tr className="text-tertiary font-label-md text-label-md">
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-4 py-3">Nombre</th>
                    <th className="px-4 py-3">Tipo</th>
                    <th className="px-4 py-3">Origen</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {(holidaysQuery.data ?? []).map((holiday) => (
                    <tr
                      key={`${holiday.date}-${holiday.type}`}
                      className={`border-t border-outline-variant/20 ${
                        holiday.active ? '' : 'opacity-60'
                      }`}
                    >
                      <td className="px-4 py-3 text-on-surface-variant capitalize whitespace-nowrap">
                        {formatCLPDate(holiday.date)}
                      </td>
                      <td className="px-4 py-3 text-on-surface">
                        {holiday.name}
                      </td>
                      <td className="px-4 py-3 text-on-surface-variant">
                        {HOLIDAY_TYPE_LABELS[holiday.type]}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          label={HOLIDAY_SOURCE_LABELS[holiday.source]}
                          tone={
                            holiday.source === 'MANUAL'
                              ? 'primary'
                              : holiday.source === 'SYNCED'
                                ? 'success'
                                : 'neutral'
                          }
                        />
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          label={holiday.active ? 'Activo' : 'Inactivo'}
                          tone={holiday.active ? 'success' : 'neutral'}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end flex-wrap gap-2">
                          {holiday.id ? (
                            <>
                              <SecondaryButton
                                className="!px-3 !py-1.5"
                                onClick={() => toggleMutation.mutate(holiday)}
                                disabled={toggleMutation.isPending}
                              >
                                {holiday.active ? 'Desactivar' : 'Activar'}
                              </SecondaryButton>
                              <SecondaryButton
                                className="!px-3 !py-1.5"
                                onClick={() => openEditForm(holiday)}
                              >
                                Editar
                              </SecondaryButton>
                              <button
                                type="button"
                                className="border border-error/40 text-error font-label-md text-label-md px-3 py-1.5 rounded hover:bg-error-container/40 transition-colors"
                                onClick={() => handleDelete(holiday)}
                                disabled={deleteMutation.isPending}
                              >
                                Eliminar
                              </button>
                            </>
                          ) : (
                            <span className="text-caption text-caption text-on-surface-variant">
                              Sincroniza para editar
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <Notice tone="info">
        Los feriados nacionales se calculan automáticamente para Chile. Al
        sincronizar se guardan en la base de datos; los feriados marcados como
        manuales no se sobrescriben. Para anular un feriado nacional, sincroniza
        el año y luego desactívalo. Los cierres internos se crean con tipo
        &quot;Cierre interno&quot;.
      </Notice>
    </div>
  );
}
