import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { env } from "../../config/env.js";

const credentials = env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY
  ? { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY }
  : undefined;

export const docClient = DynamoDBDocumentClient.from(
  new DynamoDBClient({ region: env.AWS_REGION, ...(credentials ? { credentials } : {}) }),
  { marshallOptions: { removeUndefinedValues: true } }
);
export const KEEP_TABLE = env.DYNAMODB_KEEP_TABLE;
export const LEARN_LATER_TABLE = env.DYNAMODB_LEARN_LATER_TABLE;
export const SEARCHES_TABLE = env.DYNAMODB_SEARCHES_TABLE;
export const USER_ACTIVITIES_TABLE = env.DYNAMODB_USER_ACTIVITIES_TABLE;
