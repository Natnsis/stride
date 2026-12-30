import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useSession, useStore } from '../store';
import Avatar from './Avatar';
import EntryModal from './EntryModal';
import Icon from './Icon';
import Logo from './Logo';
import Notifications from './Notifications';
import Problem from './Problem';

const links = [
  { to: '/board', label: 'Board', icon: 'chart' },
  { to: '/activity', label: 'Activity', icon: 'list' },
  { to: '/group', label: 'Group', icon: 'users' },
] as const;

export default function Layout() {
  const { me } = useStore();
  const { offline } = useSession();
  const [adding, setAdding] = useState(false);

  return (
    <div className="relative min-h-dvh">
      <div className="relative z-10 min-h-dvh flex flex-col items-center">
        <header className="w-full pt-[max(8px,env(safe-area-inset-top))] sm:pt-gutter-md pl-[max(16px,env(safe-area-inset-left))] pr-[max(16px,env(safe-area-inset-right))] sm:px-gutter-lg sticky top-0 z-20">
          <div className="relative max-w-4xl w-full mx-auto bg-surface-container-lowest/95 rounded-md px-gutter-sm sm:px-gutter-md h-14 flex items-center justify-between gap-gutter-sm sm:gap-gutter-md">
            <Link to="/board" aria-label="Stride board" className="tap flex items-center gap-gutter-sm shrink-0">
              <Logo className="w-8 h-8" stroke={28} />
              <span className="font-headline text-title-md">Stride</span>
            </Link>
            <nav aria-label="Primary" className="hidden sm:flex items-center gap-gutter-xs">
              {links.map((l) => (
                <NavLink
                  key={l.to}
                  to={l.to}
                  className={({ isActive }) =>
                    `tap inline-flex items-center px-gutter-md py-gutter-xs rounded font-label text-label-md transition-colors duration-state-change ${
                      isActive ? 'bg-primary-tint text-on-primary-tint' : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
                    }`
                  }
                >
                  {l.label}
                </NavLink>
              ))}
            </nav>
            <div className="flex items-center gap-gutter-sm shrink-0">
              <button type="button" aria-label="Add income" onClick={() => setAdding(true)} className="btn-primary min-w-11">
                <Icon name="plus" className="text-title-md" />
                <span className="hidden sm:inline">Add income</span>
              </button>
              <Notifications />
              <Link to="/group" title={me.name} className="tap flex items-center">
                <Avatar person={me} labelled />
              </Link>
            </div>
          </div>
        </header>
        <main className="flex-1 pt-gutter-lg pb-[calc(88px+env(safe-area-inset-bottom))] sm:pb-gutter-lg pl-[max(16px,env(safe-area-inset-left))] pr-[max(16px,env(safe-area-inset-right))] sm:px-gutter-lg max-w-4xl w-full mx-auto flex flex-col gap-gutter-lg">
          <Problem />
          {offline && <p role="status" className="panel p-gutter-sm text-center font-body text-body-sm">Stride cannot be reached. You are seeing the last data that loaded.</p>}
          <Outlet />
        </main>
      </div>
      <nav aria-label="Primary" className="sm:hidden fixed inset-x-0 bottom-0 z-20 grid grid-cols-3 bg-surface-container-lowest border-t border-outline-variant pb-[env(safe-area-inset-bottom)]">
        {links.map((l) => (
          <NavLink key={l.to} to={l.to} className={({ isActive }) => `h-16 flex flex-col items-center justify-center gap-gutter-xs font-label text-label-md ${isActive ? 'text-on-surface' : 'text-on-surface-variant'}`}>
            {({ isActive }) => (
              <>
                <span className={`px-gutter-md py-0.5 rounded-full ${isActive ? 'bg-primary text-on-primary' : ''}`}><Icon name={l.icon} className="text-title-md" /></span>
                {l.label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      {adding && <EntryModal onClose={() => setAdding(false)} />}
    </div>
  );
}
