import { createBrowserRouter, Navigate } from 'react-router';
import { AuthGate } from '../features/auth/auth-gate.tsx';
import { StateView } from '../shared/ui/state-view.tsx';
import { AppShell } from './app-shell.tsx';

export const router = createBrowserRouter([
  {
    element: <AuthGate />,
    errorElement: (
      <StateView
        tone="error"
        title="Something broke on this page"
        description="Reload to try again."
      />
    ),
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <Navigate to="/projects" replace /> },
          {
            path: 'projects',
            lazy: async () => ({
              Component: (await import('../features/projects/projects-page.tsx')).ProjectsPage,
            }),
          },
          {
            path: 'sessions',
            lazy: async () => ({
              Component: (await import('../features/demo/sessions-page.tsx')).SessionsPage,
            }),
          },
          {
            path: '*',
            element: (
              <StateView title="Page not found" description="That address does not exist." />
            ),
          },
        ],
      },
    ],
  },
]);
