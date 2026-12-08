// drizzle-kit's settings for generating the app's SQLite migrations.
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'sqlite',
  driver: 'expo',
  schema: './src/schema.ts',
  out: './drizzle',
});
