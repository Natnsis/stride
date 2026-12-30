import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import Activity from './pages/Activity';
import Board from './pages/Board';
import GroupSettings from './pages/GroupSettings';
import SignIn from './pages/SignIn';
import Logo from './components/Logo';
import { useSession } from './store';

export default function App() {
  const { data, offline, refresh } = useSession();
  if (data === undefined) {
    return (
      <main className="min-h-dvh p-gutter-md flex flex-col items-center justify-center text-center gap-gutter-md">
        <Logo className="w-20 h-20" stroke={14} />
        {offline ? (
          <>
            <p role="alert" className="font-body text-body-md">Stride cannot be reached. Check your connection.</p>
            <button type="button" onClick={refresh} className="btn-primary">Try again</button>
          </>
        ) : (
          <p role="status" className="sr-only">Loading</p>
        )}
      </main>
    );
  }
  if (!data) {
    return (
      <Routes>
        <Route path="/sign-in" element={<SignIn />} />
        <Route path="*" element={<Navigate to="/sign-in" replace />} />
      </Routes>
    );
  }
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/board" element={<Board />} />
        <Route path="/activity" element={<Activity />} />
        <Route path="/group" element={<GroupSettings />} />
      </Route>
      <Route path="*" element={<Navigate to="/board" replace />} />
    </Routes>
  );
}
