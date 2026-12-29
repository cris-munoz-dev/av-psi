import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DEFAULT_AVAILABILITY_CONFIG,
  getAvailabilityConfig,
  updateAvailabilityConfig,
} from '../../api/admin';
import type {
  AdminAvailabilityConfig,
  AdminAvailabilityBlock,
} from '../../api/admin';
import type { Modality } from '../../api/appointments';
import { MODALITY_LABELS, WEEKDAY_OPTIONS } from '../admin-labels';
import {
  Card,
  ErrorState,
  FieldLabel,
  LoadingState,
  Notice,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
} from '../components/AdminUi';

const HOUR_CHOICES = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18];
const MODALITIES: Modality[] = ['ONLINE', 'PRESENCIAL'];

interface HourState {
  enabled: boolean;
  modalities: Modality[];
}

function buildHourOptions(config: AdminAvailabilityConfig): number[] {
  const hours = new Set(HOUR_CHOICES);
  for (const block of config.blocks) {
    hours.add(block.hour);
  }
  return Array.from(hours).sort((first, second) => first - second);
}

function buildInitialHours(
  config: AdminAvailabilityConfig,
  hourOptions: number[],
): Record<number, HourState> {
  const result: Record<number, HourState> = {};
  for (const hour of hourOptions) {
    const block = config.blocks.find((item) => item.hour === hour);
    result[hour] = {
      enabled: Boolean(block),
      modalities: block ? [...block.modalities] : [...MODALITIES],
    };
  }
  return result;
}

function AvailabilityEditor({
  initial,
}: {
  initial: AdminAvailabilityConfig;
}) {
  const queryClient = useQueryClient();
  const [days, setDays] = useState<number[]>([...initial.days]);
  const hourOptions = useMemo(() => buildHourOptions(initial), [initial]);
  const [hours, setHours] = useState<Record<number, HourState>>(() =>
    buildInitialHours(initial, buildHourOptions(initial)),
  );
  const [excludedDates, setExcludedDates] = useState<string[]>([
    ...initial.excludedDates,
  ]);
  const [newExcludedDate, setNewExcludedDate] = useState('');
  const [message, setMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const saveMutation = useMutation({
    mutationFn: (value: AdminAvailabilityConfig) =>
      updateAvailabilityConfig(value),
    onSuccess: () => {
      setMessage({
        tone: 'success',
        text: 'La disponibilidad fue guardada correctamente.',
      });
      void queryClient.invalidateQueries({ queryKey: ['admin-availability'] });
      void queryClient.invalidateQueries({ queryKey: ['availability'] });
    },
    onError: (error: Error) => {
      setMessage({ tone: 'error', text: error.message });
    },
  });

  const toggleDay = (day: number) => {
    setDays((current) =>
      current.includes(day)
        ? current.filter((item) => item !== day)
        : [...current, day].sort((first, second) => first - second),
    );
    setMessage(null);
  };

  const toggleHour = (hour: number) => {
    setHours((current) => ({
      ...current,
      [hour]: {
        ...current[hour],
        enabled: !current[hour].enabled,
      },
    }));
    setMessage(null);
  };

  const toggleModality = (hour: number, modality: Modality) => {
    setHours((current) => {
      const entry = current[hour];
      if (!entry.enabled) {
        return current;
      }
      const hasModality = entry.modalities.includes(modality);
      if (hasModality && entry.modalities.length === 1) {
        return current;
      }
      return {
        ...current,
        [hour]: {
          ...entry,
          modalities: hasModality
            ? entry.modalities.filter((item) => item !== modality)
            : [...entry.modalities, modality],
        },
      };
    });
    setMessage(null);
  };

  const addExcludedDate = () => {
    if (!newExcludedDate) {
      setMessage({ tone: 'error', text: 'Selecciona una fecha para excluir.' });
      return;
    }
    if (excludedDates.includes(newExcludedDate)) {
      setMessage({
        tone: 'error',
        text: 'La fecha ya está en la lista de exclusiones.',
      });
      return;
    }
    setExcludedDates((current) =>
      [...current, newExcludedDate].sort((first, second) =>
        first.localeCompare(second),
      ),
    );
    setNewExcludedDate('');
    setMessage(null);
  };

  const removeExcludedDate = (date: string) => {
    setExcludedDates((current) => current.filter((item) => item !== date));
    setMessage(null);
  };

  const handleSave = () => {
    if (days.length === 0) {
      setMessage({
        tone: 'error',
        text: 'Selecciona al menos un día de atención.',
      });
      return;
    }
    const blocks: AdminAvailabilityBlock[] = [];
    for (const hour of hourOptions) {
      const entry = hours[hour];
      if (entry?.enabled) {
        if (entry.modalities.length === 0) {
          setMessage({
            tone: 'error',
            text: `Selecciona al menos una modalidad para las ${hour}:00 h.`,
          });
          return;
        }
        blocks.push({ hour, modalities: [...entry.modalities] });
      }
    }
    if (blocks.length === 0) {
      setMessage({
        tone: 'error',
        text: 'Selecciona al menos un bloque horario.',
      });
      return;
    }

    saveMutation.mutate({
      days: [...days].sort((first, second) => first - second),
      blocks,
      sessionDurationMinutes: 45,
      excludedDates,
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {message && <Notice tone={message.tone}>{message.text}</Notice>}

      <Card className="flex flex-col gap-4">
        <div>
          <h2 className="font-headline-md text-headline-md text-on-surface">
            Días de atención
          </h2>
          <p className="text-sm text-on-surface-variant mt-1">
            Marca los días hábiles en que se ofrecerán horarios. Los feriados y
            fechas excluidas se aplican por sobre esta selección.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {WEEKDAY_OPTIONS.map((weekday) => {
            const selected = days.includes(weekday.value);
            return (
              <button
                key={weekday.value}
                type="button"
                aria-pressed={selected}
                onClick={() => toggleDay(weekday.value)}
                className={`rounded-full border px-4 py-2 text-sm transition-colors ${
                  selected
                    ? 'border-primary bg-primary text-on-primary'
                    : 'border-outline-variant/60 text-on-surface-variant hover:border-primary'
                }`}
              >
                {weekday.label}
              </button>
            );
          })}
        </div>
      </Card>

      <Card className="flex flex-col gap-4">
        <div>
          <h2 className="font-headline-md text-headline-md text-on-surface">
            Bloques horarios y modalidades
          </h2>
          <p className="text-sm text-on-surface-variant mt-1">
            Cada bloque corresponde a una sesión de 45 minutos que comienza al
            inicio de la hora. Activa las modalidades disponibles por horario.
          </p>
        </div>
        <div className="flex flex-col divide-y divide-outline-variant/20">
          {hourOptions.map((hour) => {
            const entry = hours[hour];
            return (
              <div
                key={hour}
                className="py-3 flex flex-col sm:flex-row sm:items-center gap-3"
              >
                <label className="flex items-center gap-3 min-w-[120px] cursor-pointer">
                  <input
                    type="checkbox"
                    className="accent-primary h-4 w-4"
                    checked={entry.enabled}
                    onChange={() => toggleHour(hour)}
                  />
                  <span className="font-label-md text-label-md text-on-surface">
                    {hour.toString().padStart(2, '0')}:00 h
                  </span>
                </label>
                <div className="flex flex-wrap gap-2">
                  {MODALITIES.map((modality) => {
                    const active =
                      entry.enabled && entry.modalities.includes(modality);
                    const isLast =
                      entry.modalities.length === 1 &&
                      entry.modalities.includes(modality);
                    return (
                      <button
                        key={modality}
                        type="button"
                        disabled={!entry.enabled || isLast}
                        aria-pressed={active}
                        onClick={() => toggleModality(hour, modality)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-caption font-caption transition-colors disabled:cursor-not-allowed ${
                          active
                            ? 'border-primary bg-primary-fixed/50 text-on-surface'
                            : 'border-outline-variant/50 text-on-surface-variant/60'
                        } ${!entry.enabled ? 'opacity-40' : ''}`}
                      >
                        <span className="material-symbols-outlined text-[16px]">
                          {modality === 'ONLINE' ? 'videocam' : 'location_on'}
                        </span>
                        {MODALITY_LABELS[modality]}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <Card className="flex flex-col gap-4">
        <div>
          <h2 className="font-headline-md text-headline-md text-on-surface">
            Fechas excluidas
          </h2>
          <p className="text-sm text-on-surface-variant mt-1">
            Cierres propios del profesional que no corresponden a feriados
            nacionales. Los feriados se administran en la sección Feriados.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <FieldLabel htmlFor="new-excluded-date">Agregar fecha</FieldLabel>
            <input
              id="new-excluded-date"
              type="date"
              value={newExcludedDate}
              onChange={(event) => setNewExcludedDate(event.target.value)}
              className="bg-transparent border border-outline-variant/60 rounded px-3 py-2 text-sm focus:outline-none focus:border-primary"
            />
          </div>
          <SecondaryButton onClick={addExcludedDate}>Agregar</SecondaryButton>
        </div>
        {excludedDates.length === 0 ? (
          <p className="text-sm text-on-surface-variant rounded bg-surface-container-low px-4 py-4">
            No hay fechas excluidas configuradas.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-outline-variant/20">
            {excludedDates.map((date) => (
              <li
                key={date}
                className="py-2 flex items-center justify-between gap-3 text-sm"
              >
                <span className="text-on-surface">{date}</span>
                <button
                  type="button"
                  className="text-error hover:underline"
                  onClick={() => removeExcludedDate(date)}
                >
                  Quitar
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="flex justify-end">
        <PrimaryButton
          onClick={handleSave}
          disabled={saveMutation.isPending}
        >
          {saveMutation.isPending
            ? 'Guardando…'
            : 'Guardar disponibilidad'}
        </PrimaryButton>
      </div>
    </div>
  );
}

export default function AvailabilityPage() {
  const availabilityQuery = useQuery({
    queryKey: ['admin-availability'],
    queryFn: ({ signal }) => getAvailabilityConfig(signal),
  });

  if (availabilityQuery.isLoading) {
    return <LoadingState label="Cargando disponibilidad…" />;
  }
  if (availabilityQuery.isError) {
    return (
      <ErrorState
        message="No fue posible cargar la configuración de disponibilidad."
        onRetry={() => void availabilityQuery.refetch()}
      />
    );
  }

  const initial = availabilityQuery.data ?? DEFAULT_AVAILABILITY_CONFIG;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Disponibilidad"
        description="Configura los días hábiles, bloques de 45 minutos, modalidades y fechas excluidas del calendario de atención."
      />
      <AvailabilityEditor
        key={`${initial.days.join('-')}-${initial.blocks.map((block) => `${block.hour}:${block.modalities.join(',')}`).join('|')}-${initial.excludedDates.join(',')}`}
        initial={initial}
      />
    </div>
  );
}
