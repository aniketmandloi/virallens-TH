import app from "./index.ts";

const { port } = new URL(process.env.API_ORIGIN ?? "");

app.listen(Number(port));
