import { dispatchFirestoreApiRequest } from './firestoreStore';
import { compressImageFileToDataUrl } from './imageCompressor';

let memoryAuthToken: string | null = null;
let memoryOwnerToken: string | null = null;

export function setAuthToken(token: string | null) {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export function setOwnerToken(token: string | null) {
  memoryOwnerToken = token;
}

export function getOwnerToken(): string | null {
  return memoryOwnerToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  return dispatchFirestoreApiRequest<T>(url, options);
}

export async function ownerApiRequest<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  return dispatchFirestoreApiRequest<T>(url, options);
}

export async function uploadImageFile(file: File): Promise<string> {
  return compressImageFileToDataUrl(file);
}

export async function uploadOwnerImageFile(file: File): Promise<string> {
  return compressImageFileToDataUrl(file);
}
