import { NavLink, Outlet } from 'react-router-dom';
import avLogo from '../assets/av_logo.png';

const NAV_ITEMS = [
  { to: '/admin', label: 'Resumen', icon: 'dashboard', end: true },
  { to: '/admin/citas', label: 'Citas', icon: 'calendar_month' },
  { to: '/admin/disponibilidad', label: 'Disponibilidad', icon: 'schedule' },
  { to: '/admin/feriados', label: 'Feriados', icon: 'celebration' },
  { to: '/admin/contacto', label: 'Contacto', icon: 'mail' },
];

export default function AdminLayout({
  email,
  onSignOut,
}: {
  email: string;
  onSignOut: () => void;
}) {
  return (
    <div className="min-h-screen bg-background text-on-background font-body-md flex flex-col">
      <header className="border-b border-outline-variant/30 bg-surface-container-lowest">
        <div className="max-w-7xl mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img alt="Alejandra Valenzuela" className="h-9 w-auto" src={avLogo} />
            <div>
              <p className="font-label-md text-label-md text-on-surface">
                Panel de administración
              </p>
              <p className="text-caption text-caption text-on-surface-variant">
                Alejandra Valenzuela
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-on-surface-variant hidden sm:inline">
              {email}
            </span>
            <NavLink
              to="/"
              className="text-primary font-label-md text-label-md hover:underline"
            >
              Ver sitio
            </NavLink>
            <button
              type="button"
              className="border border-outline-variant/60 text-on-surface font-label-md text-label-md px-3 py-1.5 rounded hover:bg-surface-container transition-colors"
              onClick={onSignOut}
            >
              Cerrar sesión
            </button>
          </div>
        </div>
        <nav
          aria-label="Secciones del panel"
          className="max-w-7xl mx-auto px-6 flex gap-1 overflow-x-auto"
        >
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `inline-flex items-center gap-2 px-4 py-3 text-sm border-b-2 whitespace-nowrap transition-colors ${
                  isActive
                    ? 'border-primary text-primary font-semibold'
                    : 'border-transparent text-on-surface-variant hover:text-on-surface'
                }`
              }
            >
              <span className="material-symbols-outlined text-[20px]">
                {item.icon}
              </span>
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="flex-1 w-full max-w-7xl mx-auto px-6 py-8">
        <Outlet />
      </main>
    </div>
  );
}
