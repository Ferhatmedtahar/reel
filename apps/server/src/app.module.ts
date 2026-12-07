import { CommonModule } from './common/common.module.ts';
import { ConfigModule } from './config/config.module.ts';
import { defineModule } from './core/index.ts';
import { DatabaseModule } from './database/database.module.ts';
import { AuthModule } from './modules/auth/auth.module.ts';
import { HealthModule } from './modules/health/health.module.ts';
import { MarksModule } from './modules/marks/marks.module.ts';
import { PinsModule } from './modules/pins/pins.module.ts';
import { PreferencesModule } from './modules/preferences/preferences.module.ts';
import { ProjectsModule } from './modules/projects/projects.module.ts';
import { SessionsModule } from './modules/sessions/sessions.module.ts';
import { TagsModule } from './modules/tags/tags.module.ts';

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
    PinsModule,
    TagsModule,
    MarksModule,
  ],
});
