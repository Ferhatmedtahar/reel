import { createBrowserRouter, Navigate } from 'react-router';
import { SessionsPage } from '../features/demo/sessions-page.tsx';
import { StateView } from '../shared/ui/state-view.tsx';
import { AppShell } from './app-shell.tsx';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
    errorElement: (
      <StateView
        tone="error"
        title="Something broke on this page"
        description="Reload to try again."
      />
    ),
    children: [
      { index: true, element: <Navigate to="/sessions" replace /> },
      { path: 'sessions', element: <SessionsPage /> },
      {
        path: '*',
        element: <StateView title="Page not found" description="That address does not exist." />,
      },
    ],
  },
]);
