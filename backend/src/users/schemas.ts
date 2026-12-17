import { z } from 'zod';

const name = z
  .string()
  .trim()
  .min(1, 'Required')
  .max(50, 'At most 50 characters')
  .regex(/^[\p{L}\p{M}' -]+$/u, 'Only letters, spaces, apostrophes and hyphens');

export const profileFields = {
  email: z.email('Enter a valid email').max(254),
  username: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_.-]{3,30}$/, '3 to 30 letters, numbers, dots, dashes or underscores'),
  firstName: name,
  lastName: name,
  language: z.enum(['en', 'fr']),
};
