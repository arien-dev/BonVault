import "server-only";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client
} from "@aws-sdk/client-s3";
import { randomUUID } from "node:crypto";
import { config } from "./config";

const client = new S3Client({
  endpoint: config.S3_ENDPOINT,
  region: config.S3_REGION,
  forcePathStyle: config.S3_FORCE_PATH_STYLE === "true",
  credentials: {
    accessKeyId: config.S3_ACCESS_KEY_ID,
    secretAccessKey: config.S3_SECRET_ACCESS_KEY
  }
});

function safeFilename(filename: string): string {
  return filename.normalize("NFKC").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "upload";
}

export async function putFile(input: {
  workspaceId: string;
  filename: string;
  contentType: string;
  body: Buffer;
}): Promise<string> {
  const key = `${input.workspaceId}/${randomUUID()}-${safeFilename(input.filename)}`;
  const command: ConstructorParameters<typeof PutObjectCommand>[0] = {
    Bucket: config.S3_BUCKET,
    Key: key,
    Body: input.body,
    ContentType: input.contentType
  };
  if (config.S3_SERVER_SIDE_ENCRYPTION === "true") command.ServerSideEncryption = "AES256";
  await client.send(new PutObjectCommand(command));
  return key;
}

export async function getFile(key: string): Promise<Buffer> {
  const result = await client.send(new GetObjectCommand({ Bucket: config.S3_BUCKET, Key: key }));
  if (!result.Body) throw new Error("Stored file has no response body");
  return Buffer.from(await result.Body.transformToByteArray());
}

export async function deleteFile(key: string): Promise<void> {
  await client.send(new DeleteObjectCommand({ Bucket: config.S3_BUCKET, Key: key }));
}
