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
        // The OAuth consent screen: full page, no navigation, so the decision stands alone.
        path: 'authorize',
        lazy: async () => ({
          Component: (await import('../features/ai/consent-page.tsx')).ConsentPage,
        }),
      },
      {
        // First-run setup: full page, no sidebar. Must stay outside AppShell and ProjectGate (redirect loop).
        path: 'onboarding',
        lazy: async () => ({
          Component: (await import('../features/onboarding/onboarding-page.tsx')).OnboardingPage,
        }),
      },
      {
        element: <AppShell />,
        children: [
          { index: true, element: <Navigate to="/overview" replace /> },
          {
            path: 'projects',
            lazy: async () => ({
              Component: (await import('../features/projects/projects-page.tsx')).ProjectsPage,
            }),
          },
          {
            path: 'overview',
            lazy: async () => ({
              Component: (await import('../features/analytics/overview-page.tsx')).OverviewPage,
            }),
          },
          {
            path: 'users',
            lazy: async () => ({
              Component: (await import('../features/users/users-page.tsx')).UsersPage,
            }),
          },
          {
            path: 'users/:id',
            lazy: async () => ({
              Component: (await import('../features/users/user-page.tsx')).UserPage,
            }),
          },
          {
            path: 'routes',
            lazy: async () => ({
              Component: (await import('../features/analytics/routes-page.tsx')).RoutesPage,
            }),
          },
          {
            path: 'heatmaps',
            lazy: async () => ({
              Component: (await import('../features/heatmaps/heatmaps-page.tsx')).HeatmapsPage,
            }),
          },
          {
            path: 'sessions',
            lazy: async () => ({
              Component: (await import('../features/sessions/sessions-page.tsx')).SessionsPage,
            }),
          },
          {
            path: 'sessions/:id',
            lazy: async () => ({
              Component: (await import('../features/sessions/session-page.tsx')).SessionPage,
            }),
          },
          {
            path: 'errors',
            lazy: async () => ({
              Component: (await import('../features/errors/errors-page.tsx')).ErrorsPage,
            }),
          },
          {
            path: 'errors/:id',
            lazy: async () => ({
              Component: (await import('../features/errors/issue-page.tsx')).IssuePage,
            }),
          },
          {
            // One route for the new-chat page and each chat, so the page stays mounted while a new chat
            // gets its id mid-reply.
            path: 'assistant/:chatId?',
            lazy: async () => ({
              Component: (await import('../features/assistant/assistant-page.tsx')).AssistantPage,
            }),
          },
          {
            path: 'ai',
            lazy: async () => ({
              Component: (await import('../features/ai/ai-page.tsx')).AiPage,
            }),
          },
          {
            path: 'alerts',
            lazy: async () => ({
              Component: (await import('../features/alerts/alerts-page.tsx')).AlertsPage,
            }),
          },
          {
            path: 'recording',
            lazy: async () => ({
              Component: (await import('../features/recording/recording-page.tsx')).RecordingPage,
            }),
          },
          {
            path: 'settings',
            lazy: async () => ({
              Component: (await import('../features/settings/settings-page.tsx')).SettingsPage,
            }),
          },
          {
            path: 'integrations',
            lazy: async () => ({
              Component: (await import('../features/integrations/integrations-page.tsx'))
                .IntegrationsPage,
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
