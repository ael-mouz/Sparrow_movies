import { Router } from 'express';
import { requireAuth } from '../auth/session.js';
import { HttpError } from '../http/errors.js';
import type { ApiClientsRepo } from './clients.js';

/** Lets a signed-in user create and revoke OAuth2 client credentials for the public API. */
export function apiClientRoutes(clients: ApiClientsRepo) {
  const r = Router();
  r.use('/api-clients', requireAuth);

  r.get('/api-clients', async (req, res) => {
    const list = await clients.list(req.userId!);
    res.json({ clients: list.map((c) => ({ clientId: c.client_id, createdAt: c.created_at })) });
  });

  r.post('/api-clients', async (req, res) => {
    if ((await clients.list(req.userId!)).length >= 5) throw new HttpError(409, 'You can have at most 5 API clients');
    res.status(201).json(await clients.create(req.userId!));
  });

  r.delete('/api-clients/:clientId', async (req, res) => {
    if (!(await clients.remove(req.userId!, String(req.params.clientId)))) throw new HttpError(404, 'Client not found');
    res.status(204).end();
  });

  return r;
}
