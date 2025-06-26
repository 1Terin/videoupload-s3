// src/app.ts (Corrected and Final Version for Deployment & Testing)
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';

// --- REMOVE THIS LINE from its current position ---
// const s3Client = new S3Client({ region: process.env.AWS_REGION });

interface RequestBody {
    key: string;
    contentType: string;
}

export const lambdaHandler = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    // Handle CORS preflight OPTIONS request
    if (event.httpMethod === 'OPTIONS') {
        return {
            statusCode: 200,
            headers: {
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Headers': 'Content-Type',
                'Access-Control-Allow-Methods': 'POST,OPTIONS',
            },
            body: '',
        };
    }

    // --- CRITICAL CHANGE: Instantiate S3Client HERE, inside the handler ---
    // This ensures it's created correctly per invocation and can use current environment variables.
    const s3Client = new S3Client({ region: process.env.AWS_REGION });

    try {
        const requestBody: RequestBody = JSON.parse(event.body || '{}');
        const { key, contentType } = requestBody;

        const bucket = process.env.BUCKET_NAME;

        if (!key || !contentType || !bucket) {
            return {
                statusCode: 400,
                headers: {
                    "Content-Type": "application/json",
                    'Access-Control-Allow-Origin': '*',
                    'Access-Control-Allow-Headers': 'Content-Type',
                },
                body: JSON.stringify({ error: "Missing key, contentType, or BUCKET_NAME environment variable." }),
            };
        }

        const command = new PutObjectCommand({
            Bucket: bucket,
            Key: key,
            ContentType: contentType,
        });

        const url = await getSignedUrl(s3Client, command, { expiresIn: 3600 });

        return {
            statusCode: 200,
            headers: {
                "Content-Type": "application/json",
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Headers': 'Content-Type',
            },
            body: JSON.stringify({ url }),
        };
    } catch (error) {
        console.error("Error generating presigned URL:", error);
        return {
            statusCode: 500,
            headers: {
                "Content-Type": "application/json",
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Headers': 'Content-Type',
            },
            body: JSON.stringify({ error: "Failed to generate presigned URL.", details: (error as Error).message }),
        };
    }
};