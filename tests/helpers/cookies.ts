import type { Response } from 'supertest';

/** All Set-Cookie headers of a response joined into one searchable string. */
export function setCookieHeader(res: Response): string {
  return [res.headers['set-cookie'] ?? []].flat().join(';');
}
