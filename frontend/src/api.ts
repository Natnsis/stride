export class ApiError extends Error {
  /** 0 means the server could not be reached. */
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Sends JSON, or a file as it is. Throws an ApiError whose message can be shown to the person. */
export async function api<T = void>(method: string, path: string, body?: unknown): Promise<T> {
  const isFile = body instanceof Blob;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      body: body === undefined ? undefined : isFile ? body : JSON.stringify(body),
      headers: body === undefined || isFile ? undefined : { 'Content-Type': 'application/json' },
    });
  } catch {
    throw new ApiError(0, 'Stride cannot be reached. Check your connection.');
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (response.ok) return data as T;
  // Without our own message, the answer came from something in front of the server.
  throw new ApiError(data?.error ? response.status : 0, data?.error ?? 'Stride is not available right now. Try again soon.');
}
