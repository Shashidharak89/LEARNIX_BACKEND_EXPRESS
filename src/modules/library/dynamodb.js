import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

export const docClient = DynamoDBDocumentClient.from(
  new DynamoDBClient({ region: process.env.AWS_REGION || "ap-south-1" }),
  { marshallOptions: { removeUndefinedValues: true } }
);
export const KEEP_TABLE = process.env.DYNAMODB_KEEP_TABLE || "LearnixKeep";
export const LEARN_LATER_TABLE = process.env.DYNAMODB_LEARN_LATER_TABLE || "LearnixLearnLater";
