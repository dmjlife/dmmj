import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  // Declare your Neon services here
  preview: {
    // Realtime live queries. Browser origins that may open a subscription:
    // keep in sync with the hosts the app runs on (neon deploy --update-existing
    // applies a changed list).
    realtime: {
      allowedOrigins: [
        'http://localhost:3000',
        'https://dmmj.vercel.app',
      ],
    },
  },
  auth: true,
  aiGateway: true,
  functions: {
    hello: { name: 'Hello World', source: './hello.ts' },
  },
  buckets: {
    // public_read: workspace images render from any signed-in device via
    // plain <img src=…> URLs (unguessable keys: <userId>/<uuid>.<ext>).
    uploads: { access: 'public_read' },
  },
  // Branch policy: per-branch tuning
  branch: (branch) => {
    if (branch.isDefault) {
      // Default branch: no overrides, uses project defaults
      return {};
    }
    if (!branch.exists) {
      // New non-default branches: auto-expire
      // Run `neon checkout <name>` to create a new branch with these settings
      return { ttl: "7d" };
    }
    // Existing branch: no changes
    return {};
  },
});
