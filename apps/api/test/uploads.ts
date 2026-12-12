import { randomUUID } from "node:crypto";
import request from "supertest";
import app from "../src/index.ts";

export function requestToken(
  cookie: string | undefined,
  file: {
    versionId?: string;
    documentId?: string;
    fileName?: string;
    sizeBytes?: number;
  } = {},
) {
  const upload = {
    versionId: randomUUID(),
    fileName: "handbook.md",
    sizeBytes: 100,
    ...file,
  };
  return request(app)
    .post("/api/uploads/token")
    .set("Cookie", cookie ?? "")
    .send({
      type: "blob.generate-client-token",
      payload: {
        pathname: `${upload.versionId}/${upload.fileName}`,
        clientPayload: JSON.stringify(upload),
        multipart: false,
      },
    });
}

export function processVersion(cookie: string | undefined, versionId: string) {
  return request(app)
    .post(`/api/documents/${versionId}/process`)
    .set("Cookie", cookie ?? "");
}

export async function listDocuments(cookie: string | undefined) {
  const response = await request(app)
    .get("/api/documents")
    .set("Cookie", cookie ?? "");
  return response.body.documents;
}

export function getDocument(cookie: string | undefined, documentId: string) {
  return request(app)
    .get(`/api/documents/${documentId}`)
    .set("Cookie", cookie ?? "");
}

export function retryOverview(cookie: string | undefined, versionId: string) {
  return request(app)
    .post(`/api/documents/${versionId}/overview`)
    .set("Cookie", cookie ?? "");
}

export function deleteDocument(cookie: string | undefined, documentId: string) {
  return request(app)
    .delete(`/api/documents/${documentId}`)
    .set("Cookie", cookie ?? "");
}
