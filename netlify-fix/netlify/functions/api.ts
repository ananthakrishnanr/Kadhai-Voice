import serverless from "serverless-http";
import app from "../../app.ts";

export const handler = serverless(app, {
  request(req: { url: string }) {
    // Netlify may pass the internal function path; Express expects /api/...
    req.url = req.url.replace(/^\/\.netlify\/functions\/api/, "/api");
  },
});
