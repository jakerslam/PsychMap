import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir:"./browser", timeout:30000, use:{baseURL:"http://127.0.0.1:5173",headless:true},
  webServer:[
    {command:"node --env-file=.env --import tsx src/server.ts",url:"http://127.0.0.1:3100/health",reuseExistingServer:true},
    {command:"pnpm web --host 127.0.0.1",url:"http://127.0.0.1:5173",reuseExistingServer:true}
  ]
});
