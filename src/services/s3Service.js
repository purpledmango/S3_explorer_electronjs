import { S3Client, ListObjectsV2Command, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, CopyObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

let s3Client = null;

export const initClient = (endpoint, accessKey, secretKey, region = 'us-east-1') => {
  s3Client = new S3Client({
    region,
    endpoint,
    credentials: { accessKeyId: accessKey, secretAccessKey: secretKey },
    forcePathStyle: true,
  });
};

export const testConnection = async (bucketName) => {
  try {
    await s3Client.send(new ListObjectsV2Command({ Bucket: bucketName, MaxKeys: 1 }));
    return true;
  } catch {
    return false;
  }
};

export const listAllObjects = async (bucketName, prefix = '') => {
  let allObjects = [];
  let continuationToken = null;
  try {
    do {
      const cmd = new ListObjectsV2Command({
        Bucket: bucketName,
        Prefix: prefix,
        ContinuationToken: continuationToken,
      });
      const res = await s3Client.send(cmd);
      allObjects.push(...(res.Contents || []));
      continuationToken = res.NextContinuationToken;
    } while (continuationToken);
  } catch (err) {
    console.error('Error listing objects:', err);
  }
  return allObjects;
};

export const uploadObject = async (bucketName, key, body, onProgress) => {
  try {
    await s3Client.send(new PutObjectCommand({ Bucket: bucketName, Key: key, Body: body }));
    return true;
  } catch (err) {
    console.error('Upload failed:', err);
    return false;
  }
};

export const downloadObject = async (bucketName, key) => {
  try {
    const res = await s3Client.send(new GetObjectCommand({ Bucket: bucketName, Key: key }));
    return await res.Body.transformToByteArray();
  } catch (err) {
    console.error('Download failed:', err);
    return null;
  }
};

export const deleteObject = async (bucketName, key) => {
  try {
    await s3Client.send(new DeleteObjectCommand({ Bucket: bucketName, Key: key }));
    return true;
  } catch (err) {
    console.error('Delete failed:', err);
    return false;
  }
};

export const createFolder = async (bucketName, folderName) => {
  return uploadObject(bucketName, folderName.replace(/\/$/, '') + '/', new Uint8Array(0));
};

export const renameObject = async (bucketName, oldKey, newKey) => {
  try {
    await s3Client.send(new CopyObjectCommand({
      Bucket: bucketName,
      CopySource: `${bucketName}/${oldKey}`,
      Key: newKey,
    }));
    await deleteObject(bucketName, oldKey);
    return true;
  } catch (err) {
    console.error('Rename failed:', err);
    return false;
  }
};

export const moveObject = async (bucketName, oldKey, newKey) => {
  return renameObject(bucketName, oldKey, newKey);
};

export const getPresignedUrl = async (bucketName, key, expiresIn = 3600) => {
  try {
    const url = await getSignedUrl(s3Client, new GetObjectCommand({ Bucket: bucketName, Key: key }), { expiresIn });
    return url;
  } catch (err) {
    console.error('Presigned URL generation failed:', err);
    return null;
  }
};
