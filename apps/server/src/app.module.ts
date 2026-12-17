import { CommonModule } from './common/common.module.ts';
import { ConfigModule } from './config/config.module.ts';
import { defineModule } from './core/index.ts';
import { DatabaseModule } from './database/database.module.ts';
import { AlertsModule } from './modules/alerts/alerts.module.ts';
import { AnalyticsModule } from './modules/analytics/analytics.module.ts';
import { AssistantModule } from './modules/assistant/assistant.module.ts';
import { AuthModule } from './modules/auth/auth.module.ts';
import { ErrorsModule } from './modules/errors/errors.module.ts';
import { HeatmapsModule } from './modules/heatmaps/heatmaps.module.ts';
import { HealthModule } from './modules/health/health.module.ts';
import { IngestModule } from './modules/ingest/ingest.module.ts';
import { MarksModule } from './modules/marks/marks.module.ts';
import { McpModule } from './modules/mcp/mcp.module.ts';
import { PrivacyModule } from './modules/privacy/privacy.module.ts';
import { ObservabilityModule } from './modules/observability/observability.module.ts';
import { OAuthModule } from './modules/oauth/oauth.module.ts';
import { ReplayModule } from './modules/replay/replay.module.ts';
import { PinsModule } from './modules/pins/pins.module.ts';
import { PreferencesModule } from './modules/preferences/preferences.module.ts';
import { ProjectsModule } from './modules/projects/projects.module.ts';
import { SettingsModule } from './modules/settings/settings.module.ts';
import { SessionsModule } from './modules/sessions/sessions.module.ts';
import { TagsModule } from './modules/tags/tags.module.ts';
import { UsersModule } from './modules/users/users.module.ts';

export const AppModule = defineModule({
  name: 'AppModule',
  imports: [
    ConfigModule,
    CommonModule,
    DatabaseModule,
    HealthModule,
    AuthModule,
    ProjectsModule,
    SessionsModule,
    PreferencesModule,
    SettingsModule,
    PinsModule,
    TagsModule,
    MarksModule,
    IngestModule,
    AnalyticsModule,
    UsersModule,
    ErrorsModule,
    AlertsModule,
    ReplayModule,
    HeatmapsModule,
    OAuthModule,
    McpModule,
    AssistantModule,
    ObservabilityModule,
    PrivacyModule,
  ],
});
