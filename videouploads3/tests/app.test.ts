// tests/app.test.ts


// Declare variables to hold the mock functions so we can access them outside the mock block
let MockS3Client: jest.Mock;
let MockPutObjectCommand: jest.Mock;
let MockGetSignedUrl: jest.Mock;

// Mock @aws-sdk/client-s3
jest.mock('@aws-sdk/client-s3', () => {
  // Initialize the mock functions within the factory
  MockS3Client = jest.fn(() => ({
    send: jest.fn(), // S3Client instances will have a .send method
  }));
  MockPutObjectCommand = jest.fn((input) => input); // PutObjectCommand constructor receives input
  return {
    S3Client: MockS3Client,
    PutObjectCommand: MockPutObjectCommand,
  };
});

// Mock @aws-sdk/s3-request-presigner
jest.mock('@aws-sdk/s3-request-presigner', () => {
  // Initialize the mock function within the factory
  MockGetSignedUrl = jest.fn(() => Promise.resolve('https://mocked-presigned-url.s3.amazonaws.com/test-key?signature=mock'));
  return {
    getSignedUrl: MockGetSignedUrl,
  };
});

// No need to import these again if they are mocked above and not directly used in the test file outside the mocks
// import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
// import { getSignedUrl } from '@aws-sdk/s3-request-presigner';


describe('lambdaHandler', () => {
  beforeEach(() => {
    // Clear mocks before each test to reset call counts and mock implementations
    jest.clearAllMocks();
    // Re-set default mock implementations if needed (e.g., after a mockImplementationOnce)
    MockS3Client.mockImplementation(() => ({ send: jest.fn() }));
    MockPutObjectCommand.mockImplementation((input) => input);
    MockGetSignedUrl.mockImplementation(() => Promise.resolve('https://mocked-presigned-url.s3.amazonaws.com/test-key?signature=mock'));

    // Set environment variables for the test
    process.env.AWS_REGION = 'mock-region';
    process.env.BUCKET_NAME = 'test-video-uploads-bucket';
  });

  afterEach(() => {
    // Clean up environment variables after each test
    delete process.env.AWS_REGION;
    delete process.env.BUCKET_NAME;
  });

  it('should return a 200 with a pre-signed URL for a valid POST request', async () => {
    const mockEvent: APIGatewayProxyEvent = {
      httpMethod: 'POST',
      body: JSON.stringify({ key: 'my-test-video.mp4', contentType: 'video/mp4' }),
      headers: { 'Content-Type': 'application/json' },
      isBase64Encoded: false,
      multiValueHeaders: {},
      path: '/generate-upload-url',
      pathParameters: null,
      queryStringParameters: null,
      multiValueQueryStringParameters: null,
      requestContext: {
        accountId: '123456789012', apiId: 'mock-api-id', authorizer: null, protocol: 'HTTP/1.1',
        httpMethod: 'POST',
        identity: {
          accessKey: null, accountId: null, apiKey: null, apiKeyId: null,
          caller: null, clientCert: null, cognitoAuthenticationProvider: null,
          cognitoAuthenticationType: null, cognitoIdentityId: null,
          cognitoIdentityPoolId: null, principalOrgId: null, sourceIp: '127.0.0.1',
          user: null, userAgent: 'test-agent', userArn: null,
        },
        path: '/generate-upload-url', stage: 'Prod', requestId: 'mock-request-id',
        requestTimeEpoch: 1678886400, resourceId: 'mock-resource-id', resourcePath: '/generate-upload-url',
      },
      resource: '/generate-upload-url',
      stageVariables: null,
    };

    const result = await lambdaHandler(mockEvent);

    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body || '{}')).toEqual({
      url: 'https://mocked-presigned-url.s3.amazonaws.com/test-key?signature=mock',
    });
    expect(result.headers).toEqual(
      expect.objectContaining({
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      })
    );

    // Assertions for S3Client and its methods
    expect(MockS3Client).toHaveBeenCalledTimes(1);
    expect(MockS3Client).toHaveBeenCalledWith({ region: 'mock-region' });

    // Assertions for PutObjectCommand
    expect(MockPutObjectCommand).toHaveBeenCalledTimes(1);
    expect(MockPutObjectCommand).toHaveBeenCalledWith({
      Bucket: 'test-video-uploads-bucket',
      Key: 'my-test-video.mp4',
      ContentType: 'video/mp4',
    });

    // Assertions for getSignedUrl
    expect(MockGetSignedUrl).toHaveBeenCalledTimes(1);
    expect(MockGetSignedUrl).toHaveBeenCalledWith(
      expect.objectContaining({ send: expect.any(Function) }),
      expect.objectContaining({ Bucket: 'test-video-uploads-bucket', Key: 'my-test-video.mp4', ContentType: 'video/mp4' }),
      { expiresIn: 3600 }
    );
  });

  it('should return a 400 for missing key or contentType in POST request', async () => {
    const mockEvent: APIGatewayProxyEvent = {
      httpMethod: 'POST',
      body: JSON.stringify({ }),
      headers: { 'Content-Type': 'application/json' },
      isBase64Encoded: false,
      multiValueHeaders: {},
      path: '/generate-upload-url',
      pathParameters: null,
      queryStringParameters: null,
      multiValueQueryStringParameters: null,
      requestContext: {} as any,
      resource: '',
      stageVariables: null,
    };

    const result = await lambdaHandler(mockEvent);

    expect(result.statusCode).toBe(400);
    expect(JSON.parse(result.body || '{}')).toEqual({
      error: "Missing key, contentType, or BUCKET_NAME environment variable."
    });
    // S3Client should still be called once because it's instantiated at the start of the handler
    expect(MockS3Client).toHaveBeenCalledTimes(1);
    expect(MockPutObjectCommand).not.toHaveBeenCalled();
    expect(MockGetSignedUrl).not.toHaveBeenCalled();
  });

  it('should handle OPTIONS preflight request', async () => {
    const mockEvent: APIGatewayProxyEvent = {
      httpMethod: 'OPTIONS',
      body: null,
      headers: {},
      isBase64Encoded: false,
      multiValueHeaders: {},
      path: '/generate-upload-url',
      pathParameters: null,
      queryStringParameters: null,
      multiValueQueryStringParameters: null,
      requestContext: {} as any,
      resource: '',
      stageVariables: null,
    };

    const result = await lambdaHandler(mockEvent);

    expect(result.statusCode).toBe(200);
    expect(result.headers).toEqual(
      expect.objectContaining({
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'POST,OPTIONS',
      })
    );
    expect(result.body).toBe('');
    // For OPTIONS, S3Client and related mocks should NOT be called
    expect(MockS3Client).not.toHaveBeenCalled();
    expect(MockPutObjectCommand).not.toHaveBeenCalled();
    expect(MockGetSignedUrl).not.toHaveBeenCalled();
  });

  it('should return a 400 for missing BUCKET_NAME environment variable', async () => {
    delete process.env.BUCKET_NAME; // Simulate missing environment variable

    const mockEvent: APIGatewayProxyEvent = {
      httpMethod: 'POST',
      body: JSON.stringify({ key: 'my-test-video.mp4', contentType: 'video/mp4' }),
      headers: { 'Content-Type': 'application/json' },
      isBase64Encoded: false,
      multiValueHeaders: {},
      path: '/generate-upload-url',
      pathParameters: null,
      queryStringParameters: null,
      multiValueQueryStringParameters: null,
      requestContext: {} as any,
      resource: '',
      stageVariables: null,
    };

    const result = await lambdaHandler(mockEvent);

    expect(result.statusCode).toBe(400);
    expect(JSON.parse(result.body || '{}')).toEqual({
      error: "Missing key, contentType, or BUCKET_NAME environment variable."
    });
    // S3Client should still be called once
    expect(MockS3Client).toHaveBeenCalledTimes(1);
    expect(MockPutObjectCommand).not.toHaveBeenCalled();
    expect(MockGetSignedUrl).not.toHaveBeenCalled();
  });

  it('should return a 500 if getSignedUrl throws an error', async () => {
    // Mock getSignedUrl to throw an error
    MockGetSignedUrl.mockImplementationOnce(() => {
      throw new Error('Mock S3 signing error');
    });

    const mockEvent: APIGatewayProxyEvent = {
      httpMethod: 'POST',
      body: JSON.stringify({ key: 'my-test-video.mp4', contentType: 'video/mp4' }),
      headers: { 'Content-Type': 'application/json' },
      isBase64Encoded: false,
      multiValueHeaders: {},
      path: '/generate-upload-url',
      pathParameters: null,
      queryStringParameters: null,
      multiValueQueryStringParameters: null,
      requestContext: {} as any,
      resource: '',
      stageVariables: null,
    };

    const result = await lambdaHandler(mockEvent);

    expect(result.statusCode).toBe(500);
    expect(JSON.parse(result.body || '{}')).toEqual(
      expect.objectContaining({
        error: "Failed to generate presigned URL.",
        details: "Mock S3 signing error"
      })
    );
    // All S3-related mocks should have been called
    expect(MockS3Client).toHaveBeenCalledTimes(1);
    expect(MockPutObjectCommand).toHaveBeenCalledTimes(1);
    expect(MockGetSignedUrl).toHaveBeenCalledTimes(1);
  });
});

import { APIGatewayProxyEvent } from 'aws-lambda';
import { lambdaHandler } from '../src/app';